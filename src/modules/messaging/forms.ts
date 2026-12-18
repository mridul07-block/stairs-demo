import 'server-only';
import { and, eq, gte } from 'drizzle-orm';
import type { Db } from '@/db';
import {
  ad,
  appointment,
  branch,
  campaign,
  client,
  conversation,
  flowSession,
  lead,
  service,
  staff,
} from '@/db/schema';
import { serverEnv } from '@/lib/env';
import { addDays, atIst, clockOf, istDay, istMinutes, shortDay } from '@/lib/ist';
import { rupees } from '@/lib/money';
import { SYSTEM } from '@/modules/access';
import { enrolLead } from '@/modules/clients';
import { createLink } from '@/modules/links';
import { walletOf } from '@/modules/packages';
import {
  BookingError,
  bookableServices,
  bookVisit,
  cancelVisit,
  changeCost,
  freeTimes,
  keepSlot,
  moveVisit,
} from '@/modules/scheduling';
import { loadSettings, type Settings } from '@/modules/settings';
import { say } from './chat';
import { BOOKING_SCREENS, CHANGE_SCREENS } from './forms.screens';
import { serviceForCampaign } from './intent';
import type { FormKind, Outgoing } from './outgoing';
import { activeBranches, upcomingVisits } from './people';
import { capital, costWords, first, ruleWords, TEXT, whenWords } from './texts';

/**
 * The two forms that open inside WhatsApp: book a visit, and change or cancel one. Each press of
 * "Continue" comes here with the screen it was pressed on, and we answer with the next screen and
 * what to show on it. Meta's encrypted endpoint and the in-app phone both call `formExchange`, so
 * what the meeting shows on the in-app phone is what a real phone does.
 *
 * What was chosen is kept on our side, in the form session. Nothing the phone sends back from an
 * earlier screen is trusted. Booking, moving and cancelling go through the same functions the
 * front desk uses.
 */

export interface Option {
  id: string;
  title: string;
  description?: string;
  /** False shows the line but does not let it be picked. */
  enabled?: boolean;
}

/** BACK is the back arrow on a screen that asks to be refreshed: here, the day and time screen. */
export type FormAction = 'INIT' | 'data_exchange' | 'BACK';

export type FormAnswer =
  | { ok: true; screen: string; data: Record<string, unknown>; done: boolean }
  /** The form is not ours, too old, or already finished and closed. */
  | { ok: false };

/** The screen name Meta treats as "the form is finished, close it". */
export const DONE = 'SUCCESS';

interface Chosen {
  branchId?: string;
  serviceId?: string;
  name?: string;
  day?: string;
  startMin?: number;
  staffId?: string;
  appointmentId?: string;
  doing?: 'move' | 'cancel';
}

interface Session {
  id: string;
  token: string;
  kind: FormKind;
  chatId: string;
  clientId: string | null;
  leadId: string | null;
  chosen: Chosen;
}

interface Ctx {
  db: Db;
  session: Session;
  settings: Settings;
  now: Date;
  today: string;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const NO_ERROR = { error: '', has_error: false };
/** The ID of the one hidden line in a list that would otherwise be empty. */
const NONE = 'none';
const withError = (message: string) => ({ error: message, has_error: true });

const DECLARED: Record<string, readonly string[]> = { ...BOOKING_SCREENS, ...CHANGE_SCREENS };

/** One screen and its values. A value the form file does not declare would break a real phone. */
function screen(name: string, data: Record<string, unknown>): FormAnswer {
  const declared = DECLARED[name] ?? [];
  const sent = Object.keys(data);
  if (sent.length !== declared.length || sent.some((key) => !declared.includes(key))) {
    throw new Error(`The ${name} screen was given values its form file does not declare.`);
  }
  return { ok: true, screen: name, data, done: false };
}

async function keep(ctx: Ctx, changes: Chosen): Promise<void> {
  ctx.session.chosen = { ...ctx.session.chosen, ...changes };
  await ctx.db
    .update(flowSession)
    .set({ data: ctx.session.chosen })
    .where(eq(flowSession.id, ctx.session.id));
}

async function finish(ctx: Ctx, result: string): Promise<FormAnswer> {
  await ctx.db
    .update(flowSession)
    .set({ completedAt: ctx.now })
    .where(eq(flowSession.id, ctx.session.id));
  return {
    ok: true,
    screen: DONE,
    data: { extension_message_response: { params: { flow_token: ctx.session.token, result } } },
    done: true,
  };
}

function dayTitle(day: string, today: string): string {
  if (day === today) return `Today, ${shortDay(day)}`;
  if (day === addDays(today, 1)) return `Tomorrow, ${shortDay(day)}`;
  return shortDay(day);
}

function siteUrl(path: string): string {
  return `${serverEnv().APP_URL ?? 'http://127.0.0.1:3100'}${path}`;
}

/** The change-and-cancel rule for a visit at this time, said truthfully for a visit that is near. */
function ruleFor(ctx: Ctx, day: string, startMin: number): string {
  const notice = ctx.settings['cancel.notice_hours'];
  const away = atIst(day, startMin).getTime() - ctx.now.getTime();
  return ruleWords(notice, ctx.settings['fee.late_cancel_paise'], away < notice * 3_600_000);
}

/* ---------- Shared screens: day and time, then who ---------- */

interface Slot {
  branchId: string;
  serviceId: string;
  ignoreAppointmentId?: string;
}

function slotOf(ctx: Ctx): Slot | null {
  const { branchId, serviceId, appointmentId } = ctx.session.chosen;
  if (!branchId || !serviceId) return null;
  return {
    branchId,
    serviceId,
    ...(ctx.session.kind === 'change' && appointmentId
      ? { ignoreAppointmentId: appointmentId }
      : {}),
  };
}

async function freeOn(ctx: Ctx, slot: Slot, day: string) {
  return freeTimes(
    ctx.db,
    { ...slot, day, holder: ctx.session.token, notBefore: ctx.now },
    ctx.now,
  );
}

async function whenScreen(ctx: Ctx, wanted: string | null, problem?: string): Promise<FormAnswer> {
  const slot = slotOf(ctx);
  if (!slot) return firstScreen(ctx);
  const ahead = Math.max(1, Math.min(ctx.settings['booking.days_ahead'], 30));
  const days = Array.from({ length: ahead + 1 }, (_, index) => addDays(ctx.today, index));

  let day = wanted && days.includes(wanted) ? wanted : null;
  let people = day ? await freeOn(ctx, slot, day) : [];
  if (!day) {
    // Open on the first day that has a free time, looking at most a week ahead.
    for (const candidate of days.slice(0, 8)) {
      people = await freeOn(ctx, slot, candidate);
      day = candidate;
      if (people.some((person) => person.starts.length > 0)) break;
    }
  }
  const starts = [...new Set(people.flatMap((person) => person.starts))].sort((a, b) => a - b);
  const [place] = await ctx.db
    .select({ name: branch.name })
    .from(branch)
    .where(eq(branch.id, slot.branchId));
  const [offered] = await ctx.db
    .select({ name: service.name })
    .from(service)
    .where(eq(service.id, slot.serviceId));
  return screen('WHEN', {
    heading: `${offered?.name ?? 'Visit'} at ${place?.name ?? 'STAIRS'}`,
    days: days.map((item) => ({ id: item, title: dayTitle(item, ctx.today) })),
    day: day ?? ctx.today,
    // A list on a WhatsApp form may not be empty, so a full day shows one line that cannot be picked.
    times:
      starts.length > 0
        ? starts.map((start) => ({ id: String(start), title: clockOf(start) }))
        : [{ id: NONE, title: 'No free times on this day', enabled: false }],
    has_times: starts.length > 0,
    no_times: starts.length === 0,
    none_note: 'There are no free times on this day. Please pick another day.',
    ...(problem ? withError(problem) : NO_ERROR),
  });
}

async function afterWhen(ctx: Ctx, data: Record<string, unknown>): Promise<FormAnswer> {
  const slot = slotOf(ctx);
  if (!slot) return firstScreen(ctx);
  const day = text(data.day);
  const picked = text(data.time);
  if (data.trigger === 'day' || !picked || picked === NONE) return whenScreen(ctx, day || null);
  const startMin = Number(picked);
  const people = (await freeOn(ctx, slot, day)).filter((person) =>
    person.starts.includes(startMin),
  );
  if (people.length === 0) {
    return whenScreen(ctx, day, 'That time has just been taken. Here are the times still free.');
  }
  await keep(ctx, { day, startMin, staffId: undefined });
  return whoScreen(ctx, day, startMin, people);
}

/**
 * WhatsApp only lets a form move forwards, so when a time has gone the person is told on the
 * screen they are on and uses the back arrow; the day and time screen then shows fresh times.
 */
const GO_BACK = 'Please go back and pick another time.';

function whoScreen(
  ctx: Ctx,
  day: string,
  startMin: number,
  people: { staffId: string; staffName: string }[],
  problem?: string,
): FormAnswer {
  const none = people.length === 0;
  return screen('WHO', {
    heading: capital(whenWords(day, startMin, ctx.today)),
    people: none
      ? [{ id: NONE, title: 'Nobody is free at this time now' }]
      : [
          ...(people.length > 1 ? [{ id: 'any', title: 'First available' }] : []),
          ...people.map((person) => ({ id: person.staffId, title: person.staffName })),
        ],
    person: none ? NONE : people.length > 1 ? 'any' : (people[0]?.staffId ?? 'any'),
    ...(problem ? withError(problem) : NO_ERROR),
  });
}

async function staffNameOf(ctx: Ctx, staffId: string): Promise<string> {
  const [row] = await ctx.db
    .select({ fullName: staff.fullName })
    .from(staff)
    .where(eq(staff.id, staffId))
    .limit(1);
  return row?.fullName ?? '';
}

/** Keeps the chosen time for a few minutes and shows what is about to happen. */
async function afterWho(ctx: Ctx, data: Record<string, unknown>): Promise<FormAnswer> {
  const slot = slotOf(ctx);
  const { day, startMin } = ctx.session.chosen;
  if (!slot || !day || startMin === undefined) return firstScreen(ctx);
  const people = (await freeOn(ctx, slot, day)).filter((person) =>
    person.starts.includes(startMin),
  );
  const asked = text(data.person);
  const person =
    people.find((item) => item.staffId === asked) ?? (asked === 'any' ? people[0] : undefined);
  if (!person) {
    return whoScreen(ctx, day, startMin, people, `That time has just been taken. ${GO_BACK}`);
  }
  try {
    await keepSlot(
      ctx.db,
      {
        ...slot,
        staffId: person.staffId,
        startsAt: atIst(day, startMin),
        holder: ctx.session.token,
      },
      ctx.now,
    );
  } catch (error) {
    if (error instanceof BookingError) {
      return whoScreen(ctx, day, startMin, people, `${error.message} ${GO_BACK}`);
    }
    throw error;
  }
  await keep(ctx, { staffId: person.staffId });
  return ctx.session.kind === 'booking'
    ? confirmScreen(ctx, person.staffName)
    : moveConfirmScreen(ctx, person.staffName);
}

/* ---------- Booking ---------- */

/**
 * The service the ad a new person came from was for, so the form opens on it. An ad's campaign
 * is named after what it sells ("Physiotherapy, Bengaluru", "Massage", "Fit2Run"), so the first
 * service whose name shares a word with the campaign is the one.
 */
async function adServiceId(
  ctx: Ctx,
  options: readonly { id: string; title: string }[],
): Promise<string | undefined> {
  if (!ctx.session.leadId) return undefined;
  const [from] = await ctx.db
    .select({ campaign: campaign.name })
    .from(lead)
    .innerJoin(ad, eq(ad.id, lead.adId))
    .innerJoin(campaign, eq(campaign.id, ad.campaignId))
    .where(eq(lead.id, ctx.session.leadId));
  return from ? serviceForCampaign(from.campaign, options) : undefined;
}

async function clientName(ctx: Ctx): Promise<string> {
  if (!ctx.session.clientId) return '';
  const [person] = await ctx.db
    .select({ fullName: client.fullName })
    .from(client)
    .where(eq(client.id, ctx.session.clientId));
  return person?.fullName ?? '';
}

async function whatScreen(
  ctx: Ctx,
  branchId: string | null,
  problem?: string,
): Promise<FormAnswer> {
  const branches = await activeBranches(ctx.db);
  let wanted = branchId ?? ctx.session.chosen.branchId ?? null;
  if (!wanted && ctx.session.clientId) {
    const [person] = await ctx.db
      .select({ homeBranchId: client.homeBranchId })
      .from(client)
      .where(eq(client.id, ctx.session.clientId));
    wanted = person?.homeBranchId ?? null;
  }
  if (!wanted && ctx.session.leadId) {
    const [asked] = await ctx.db
      .select({ branchId: lead.branchId })
      .from(lead)
      .where(eq(lead.id, ctx.session.leadId));
    wanted = asked?.branchId ?? null;
  }
  const place = branches.find((item) => item.id === wanted) ?? branches[0];
  if (!place) return { ok: false };
  const services = await bookableServices(ctx.db, place.id);
  const held = ctx.session.clientId
    ? (await walletOf(ctx.db, ctx.session.clientId, ctx.today)).flatMap((pack) => pack.lines)
    : [];
  const options = services.map((item) => {
    const left = held
      .filter((line) => line.serviceId === item.id && line.bookable)
      .reduce((sum, line) => sum + line.left, 0);
    return {
      id: item.id,
      title: item.name,
      description:
        left > 0
          ? `${String(item.durationMin)} minutes. ${String(left)} left in your package`
          : `${String(item.durationMin)} minutes. ${rupees(item.pricePaise)}`,
      left,
    };
  });
  const chosen = ctx.session.chosen.serviceId ?? (await adServiceId(ctx, options));
  const preset =
    options.find((item) => item.id === chosen) ??
    options.find((item) => item.left > 0) ??
    options[0];
  return screen('WHAT', {
    branches: branches.map((item) => ({ id: item.id, title: item.name })),
    branch: place.id,
    services: options.map(({ id, title, description }) => ({ id, title, description })),
    service: preset?.id ?? '',
    ask_name: ctx.session.clientId === null,
    // WhatsApp needs the name box filled in, so a client sees their own name already there.
    name: ctx.session.chosen.name ?? (await clientName(ctx)),
    ...(problem ? withError(problem) : NO_ERROR),
  });
}

async function afterWhat(ctx: Ctx, data: Record<string, unknown>): Promise<FormAnswer> {
  const branchId = text(data.branch);
  if (data.trigger === 'branch') return whatScreen(ctx, branchId || null);
  const branches = await activeBranches(ctx.db);
  if (!branches.some((item) => item.id === branchId)) {
    return whatScreen(ctx, null, 'Please choose a branch.');
  }
  const services = await bookableServices(ctx.db, branchId);
  const wanted = services.find((item) => item.id === text(data.service));
  if (!wanted) {
    return whatScreen(ctx, branchId, 'That is not offered at this branch. Please choose again.');
  }
  const name = text(data.name).replace(/\s+/g, ' ').slice(0, 80);
  if (ctx.session.clientId === null && name.length < 2) {
    return whatScreen(ctx, branchId, 'Please tell us your name.');
  }
  await keep(ctx, {
    branchId,
    serviceId: wanted.id,
    ...(ctx.session.clientId === null ? { name } : {}),
  });
  return whenScreen(ctx, null);
}

async function namesOf(ctx: Ctx) {
  const { branchId, serviceId } = ctx.session.chosen;
  const [place] = branchId ? await ctx.db.select().from(branch).where(eq(branch.id, branchId)) : [];
  const [offered] = serviceId
    ? await ctx.db.select().from(service).where(eq(service.id, serviceId))
    : [];
  return { place, offered };
}

async function confirmScreen(ctx: Ctx, staffName: string, problem?: string): Promise<FormAnswer> {
  const { day, startMin, serviceId } = ctx.session.chosen;
  const { place, offered } = await namesOf(ctx);
  if (!day || startMin === undefined || !place || !offered) return firstScreen(ctx);
  const left = ctx.session.clientId
    ? (await walletOf(ctx.db, ctx.session.clientId, ctx.today))
        .flatMap((pack) => pack.lines)
        .filter((line) => line.serviceId === serviceId && line.bookable)
        .reduce((sum, line) => sum + line.left, 0)
    : 0;
  return screen('CONFIRM', {
    what: `${offered.name}, ${String(offered.durationMin)} minutes`,
    where: place.address ? `${place.name}: ${place.address}` : place.name,
    when: capital(whenWords(day, startMin, ctx.today)),
    who: `With ${staffName}`,
    pay:
      left > 0
        ? `This uses 1 of the ${String(left)} sessions left in your package.`
        : `${rupees(offered.pricePaise)}, paid at the clinic.`,
    rule: ruleFor(ctx, day, startMin),
    ...(problem ? withError(problem) : NO_ERROR),
  });
}

async function book(ctx: Ctx): Promise<FormAnswer> {
  const { branchId, serviceId, staffId, day, startMin, name } = ctx.session.chosen;
  if (!branchId || !serviceId || !staffId || !day || startMin === undefined) {
    return firstScreen(ctx);
  }
  let clientId = ctx.session.clientId;
  if (!clientId) {
    const leadId = ctx.session.leadId;
    if (!leadId || !name) return whatScreen(ctx, branchId, 'Please tell us your name.');
    clientId = await ctx.db.transaction(async (tx) => {
      const id = await enrolLead(tx, { leadId, fullName: name, branchId });
      await tx
        .update(conversation)
        .set({ clientId: id, step: null })
        .where(eq(conversation.id, ctx.session.chatId));
      return id;
    });
    ctx.session.clientId = clientId;
  }
  let booked;
  try {
    booked = await bookVisit(
      ctx.db,
      { kind: 'client', clientId },
      {
        clientId,
        branchId,
        staffId,
        serviceId,
        startsAt: atIst(day, startMin),
        source: 'whatsapp',
        holder: ctx.session.token,
      },
      ctx.now,
    );
  } catch (error) {
    if (error instanceof BookingError) {
      return confirmScreen(ctx, await staffNameOf(ctx, staffId), `${error.message} ${GO_BACK}`);
    }
    throw error;
  }
  const answer = await finish(ctx, 'booked');

  const { place, offered } = await namesOf(ctx);
  const [visit] = await upcomingVisits(ctx.db, clientId, ctx.now, 20).then((rows) =>
    rows.filter((row) => row.id === booked.id),
  );
  const list: Outgoing[] = [
    {
      kind: 'text',
      body: TEXT.booked({
        serviceName: offered?.name ?? 'Visit',
        branchName: place?.name ?? 'STAIRS',
        day,
        startMin,
        staffName: visit?.staffName ?? '',
        today: ctx.today,
        pay: booked.fromPackage
          ? 'Covered by your package (one session reserved)'
          : `${rupees(booked.pricePaise)}, payable at the clinic`,
        rule: ruleFor(ctx, day, startMin),
      }),
    },
  ];
  if (place && place.latitude !== null && place.longitude !== null) {
    list.push({
      kind: 'location',
      name: `STAIRS ${place.name}`,
      address: place.address ?? place.name,
      latitude: place.latitude,
      longitude: place.longitude,
    });
  }
  if (booked.firstVisit) {
    const link = await createLink(ctx.db, SYSTEM, { clientId, purpose: 'intake' }, ctx.now);
    list.push({ kind: 'text', body: TEXT.formLink(siteUrl(link.path)) });
  }
  await say(ctx.db, ctx.session.chatId, list, ctx.now);
  return answer;
}

/* ---------- Change or cancel ---------- */

async function pickScreen(ctx: Ctx, problem?: string): Promise<FormAnswer> {
  const visits = ctx.session.clientId
    ? await upcomingVisits(ctx.db, ctx.session.clientId, ctx.now, 10)
    : [];
  return screen('PICK', {
    visits:
      visits.length > 0
        ? visits.map((visit) => ({
            id: visit.id,
            title: capital(whenWords(visit.day, visit.startMin, ctx.today)),
            description: `${visit.serviceName} with ${first(visit.staffName)}, ${visit.branchName}`,
          }))
        : [{ id: NONE, title: 'No visits booked' }],
    visit: visits[0]?.id ?? NONE,
    has_visits: visits.length > 0,
    no_visits: visits.length === 0,
    none_note: TEXT.nothingToChange,
    doings: [
      { id: 'move', title: 'Move it to another time' },
      { id: 'cancel', title: 'Cancel it' },
    ],
    doing: 'move',
    ...(problem ? withError(problem) : NO_ERROR),
  });
}

/** The visit being changed, only if it is this person's and still booked for a later time. */
async function ownVisit(ctx: Ctx, appointmentId: string) {
  if (!ctx.session.clientId || !appointmentId) return null;
  const visits = await upcomingVisits(ctx.db, ctx.session.clientId, ctx.now, 50);
  return visits.find((visit) => visit.id === appointmentId) ?? null;
}

async function afterPick(ctx: Ctx, data: Record<string, unknown>): Promise<FormAnswer> {
  const visit = await ownVisit(ctx, text(data.visit));
  if (!visit) return pickScreen(ctx, 'Please choose a visit.');
  const doing = data.doing === 'cancel' ? 'cancel' : 'move';
  await keep(ctx, {
    appointmentId: visit.id,
    doing,
    branchId: visit.branchId,
    serviceId: visit.serviceId,
    day: undefined,
    startMin: undefined,
    staffId: undefined,
  });
  if (doing === 'move') return whenScreen(ctx, null);
  return cancelScreen(ctx, visit);
}

type OwnVisit = NonNullable<Awaited<ReturnType<typeof ownVisit>>>;

async function cancelScreen(ctx: Ctx, visit: OwnVisit, problem?: string): Promise<FormAnswer> {
  const cost = await changeCost(ctx.db, visit.id, ctx.now);
  return screen('CANCEL', {
    summary: `${visit.serviceName} with ${first(visit.staffName)}, ${whenWords(visit.day, visit.startMin, ctx.today)}, ${visit.branchName}`,
    cost: cost ? costWords(cost, ctx.settings['cancel.notice_hours'], 'cancel') : '',
    late: cost?.late ?? false,
    ...(problem ? withError(problem) : NO_ERROR),
  });
}

async function cancel(ctx: Ctx): Promise<FormAnswer> {
  const visit = await ownVisit(ctx, ctx.session.chosen.appointmentId ?? '');
  const clientId = ctx.session.clientId;
  if (!visit || !clientId) return { ok: false };
  let outcome;
  try {
    outcome = await cancelVisit(
      ctx.db,
      { kind: 'client', clientId },
      { appointmentId: visit.id },
      ctx.now,
    );
  } catch (error) {
    if (error instanceof BookingError) return cancelScreen(ctx, visit, error.message);
    throw error;
  }
  const answer = await finish(ctx, 'cancelled');
  await say(
    ctx.db,
    ctx.session.chatId,
    [
      {
        kind: 'text',
        body: TEXT.cancelled({
          day: visit.day,
          startMin: visit.startMin,
          today: ctx.today,
          feePaise: outcome.feePaise,
          credit:
            outcome.credit === 'release'
              ? 'Your session is back in your package.'
              : outcome.credit === 'use'
                ? 'The session counts as used.'
                : '',
        }),
      },
    ],
    ctx.now,
  );
  return answer;
}

async function moveConfirmScreen(
  ctx: Ctx,
  staffName: string,
  problem?: string,
): Promise<FormAnswer> {
  const { day, startMin, appointmentId } = ctx.session.chosen;
  const visit = await ownVisit(ctx, appointmentId ?? '');
  if (!visit || !day || startMin === undefined) return pickScreen(ctx);
  const cost = await changeCost(ctx.db, visit.id, ctx.now);
  return screen('MOVE_CONFIRM', {
    was: `Now: ${whenWords(visit.day, visit.startMin, ctx.today)}, with ${first(visit.staffName)}`,
    becomes: `New time: ${whenWords(day, startMin, ctx.today)}, with ${first(staffName)}`,
    what: `${visit.serviceName}, ${visit.branchName}`,
    cost: cost ? costWords(cost, ctx.settings['cancel.notice_hours'], 'move') : '',
    late: cost?.late ?? false,
    ...(problem ? withError(problem) : NO_ERROR),
  });
}

async function move(ctx: Ctx): Promise<FormAnswer> {
  const { appointmentId, staffId, day, startMin } = ctx.session.chosen;
  const clientId = ctx.session.clientId;
  const visit = await ownVisit(ctx, appointmentId ?? '');
  if (!visit || !clientId || !staffId || !day || startMin === undefined) {
    return { ok: false };
  }
  let outcome;
  try {
    outcome = await moveVisit(
      ctx.db,
      { kind: 'client', clientId },
      {
        appointmentId: visit.id,
        staffId,
        startsAt: atIst(day, startMin),
        holder: ctx.session.token,
      },
      ctx.now,
    );
  } catch (error) {
    if (error instanceof BookingError) {
      return moveConfirmScreen(ctx, await staffNameOf(ctx, staffId), `${error.message} ${GO_BACK}`);
    }
    throw error;
  }
  const answer = await finish(ctx, 'moved');
  const [moved] = await ctx.db
    .select({ startsAt: appointment.startsAt })
    .from(appointment)
    .where(and(eq(appointment.id, visit.id), gte(appointment.startsAt, ctx.now)));
  const after = await ownVisit(ctx, visit.id);
  await say(
    ctx.db,
    ctx.session.chatId,
    [
      {
        kind: 'text',
        body: TEXT.moved({
          day: moved ? istDay(moved.startsAt) : day,
          startMin: moved ? istMinutes(moved.startsAt) : startMin,
          today: ctx.today,
          staffName: after?.staffName ?? '',
          feePaise: outcome.feePaise,
        }),
      },
    ],
    ctx.now,
  );
  return answer;
}

/* ---------- The one way in ---------- */

function firstScreen(ctx: Ctx): Promise<FormAnswer> {
  return ctx.session.kind === 'booking' ? whatScreen(ctx, null) : pickScreen(ctx);
}

export async function formExchange(
  db: Db,
  input: { token: string; action: FormAction; screen?: string; data?: Record<string, unknown> },
  now = new Date(),
): Promise<FormAnswer> {
  const [row] = await db
    .select({
      id: flowSession.id,
      token: flowSession.token,
      kind: flowSession.kind,
      chatId: flowSession.conversationId,
      data: flowSession.data,
      expiresAt: flowSession.expiresAt,
      completedAt: flowSession.completedAt,
      clientId: conversation.clientId,
      leadId: conversation.leadId,
    })
    .from(flowSession)
    .innerJoin(conversation, eq(conversation.id, flowSession.conversationId))
    .where(eq(flowSession.token, input.token))
    .limit(1);
  if (!row || row.completedAt || row.expiresAt.getTime() <= now.getTime()) return { ok: false };
  if (row.kind !== 'booking' && row.kind !== 'change') return { ok: false };

  const ctx: Ctx = {
    db,
    session: {
      id: row.id,
      token: row.token,
      kind: row.kind,
      chatId: row.chatId,
      clientId: row.clientId,
      leadId: row.leadId,
      chosen: row.data as Chosen,
    },
    settings: await loadSettings(db),
    now,
    today: istDay(now),
  };
  const data = input.data ?? {};
  if (input.action === 'INIT') return firstScreen(ctx);
  if (input.action === 'BACK') return whenScreen(ctx, ctx.session.chosen.day ?? null);

  if (ctx.session.kind === 'booking') {
    switch (input.screen) {
      case 'WHAT':
        return afterWhat(ctx, data);
      case 'WHEN':
        return afterWhen(ctx, data);
      case 'WHO':
        return afterWho(ctx, data);
      case 'CONFIRM':
        return book(ctx);
      default:
        return firstScreen(ctx);
    }
  }
  switch (input.screen) {
    case 'PICK':
      return afterPick(ctx, data);
    case 'CANCEL':
      return cancel(ctx);
    case 'WHEN':
      return afterWhen(ctx, data);
    case 'WHO':
      return afterWho(ctx, data);
    case 'MOVE_CONFIRM':
      return move(ctx);
    default:
      return firstScreen(ctx);
  }
}
