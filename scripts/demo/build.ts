/**
 * Builds the whole sample story in memory: staff, clients, packages, visits, credit lines,
 * money, leads and ads. Nothing here touches a database, so the story can be checked by tests
 * (build.test.ts) before a single row is written.
 *
 * How it works: for every week and every team, a share of the working hours is picked to be
 * booked (the branch's fullness). Those hours are then walked in time order, each person serving
 * their own returning clients, and a new client arriving whenever nobody is due. Every figure
 * the screens show is counted from the rows this produces.
 */
import type {
  ad,
  adDay,
  appointment,
  campaign,
  client,
  clientExercise,
  clientPackage,
  conversation,
  creditEntry,
  exercise,
  fee,
  intake,
  lead,
  message,
  packageType,
  packageTypeItem,
  payment,
  roster,
  service,
  sessionNote,
  staff,
  staffBranch,
  staffService,
} from '@/db/schema';
import { addDays, atIst, daysBetween, istDay, istMinutes, mondayOf, weekdayOf } from '@/lib/ist';
import {
  ADS,
  EXERCISES,
  FIRST_NAMES,
  LAST_NAMES,
  AD_NEEDS,
  CARE,
  NEEDS,
  PACKAGES,
  SERVICES,
  type ServiceKey,
} from './catalogue';
import { createRng } from './rng';

type Row<T extends { $inferInsert: unknown }> = T['$inferInsert'];
type Kind = 'physio' | 'strength' | 'massage';
type Source = NonNullable<Row<typeof client>['source']>;

export interface BuildInput {
  seed: number;
  now: Date;
  branches: { id: string; slug: string }[];
  /** Staff who already exist because they have a login. */
  logins: { id: string; role: string; fullName: string; branchSlug: string | null }[];
}

/** Three months: enough for "this month against last month" and for packages to run out. */
export const HISTORY_DAYS = 90;
export const AHEAD_DAYS = 14;
/** Leads and ad figures are kept for this many days back. */
export const LEAD_DAYS = 90;

/**
 * A small core team per branch, so every figure on screen is easy to follow in a meeting (20
 * people in all; their website lists about 43). Koramangala is still the biggest and fullest.
 */
const TEAMS: Record<string, { physio: number; coach: number; scientist: number; massage: number }> =
  {
    koramangala: { physio: 4, coach: 2, scientist: 0, massage: 1 },
    indiranagar: { physio: 3, coach: 1, scientist: 0, massage: 0 },
    ulsoor: { physio: 3, coach: 1, scientist: 0, massage: 1 },
    'new-bel-road': { physio: 2, coach: 0, scientist: 0, massage: 0 },
    whitefield: { physio: 2, coach: 0, scientist: 0, massage: 0 },
  };

/** The share of working hours booked in the current week. The story: Koramangala is too full, Whitefield has room. */
const FULLNESS: Record<string, Record<Kind, number>> = {
  koramangala: { physio: 0.89, strength: 0.74, massage: 0.7 },
  indiranagar: { physio: 0.81, strength: 0.71, massage: 0.64 },
  ulsoor: { physio: 0.76, strength: 0.68, massage: 0.6 },
  'new-bel-road': { physio: 0.64, strength: 0, massage: 0 },
  whitefield: { physio: 0.58, strength: 0, massage: 0 },
};

const SERVICE_OF: Record<Kind, ServiceKey> = {
  physio: 'physio',
  strength: 'strength',
  massage: 'massage',
};
const SOURCES: readonly (readonly [Source, number])[] = [
  ['meta_ad', 38],
  ['google', 14],
  ['instagram', 6],
  ['whatsapp', 12],
  ['referral', 20],
  ['walk_in', 10],
];

interface StaffSeed {
  id: string;
  branchId: string;
  branchSlug: string;
  kind: Kind;
  senior: boolean;
  startMin: number;
  endMin: number;
  days: number[];
}

interface Pack {
  id: string;
  left: Map<ServiceKey, number>;
  expiresOn: string;
  soldAt: Date;
  typeName: string;
  /** While a cancelled visit still holds a session, nothing later is booked against the package. */
  freeFrom: number;
}

interface Regular {
  clientId: string;
  pack: Pack;
  lastDay: string;
  gap: number;
  visits: number;
  painStart: number;
}

interface Slot {
  person: StaffSeed;
  day: string;
  startMin: number;
  cancel: boolean;
}

/**
 * How sought-after an hour is. People come before work and after it, and on Saturday morning;
 * the middle of a weekday and Saturday afternoon are the quiet times. An hour with twice the
 * pull is about twice as likely to be taken first.
 */
function pull(day: string, startMin: number): number {
  const hour = Math.floor(startMin / 60);
  if (weekdayOf(day) === 6) return hour < 12 ? 1.7 : 0.55;
  if (hour <= 9) return 1.5;
  if (hour >= 17) return 1.8;
  if (hour >= 12 && hour <= 14) return 0.45;
  return 0.9;
}

export function buildDemo(input: BuildInput) {
  const rng = createRng(input.seed);
  const today = istDay(input.now);
  const nowMin = istMinutes(input.now);
  const firstDay = addDays(today, -HISTORY_DAYS);
  const lastDay = addDays(today, AHEAD_DAYS);
  const leadsFrom = addDays(today, -LEAD_DAYS);
  const branchId = new Map(input.branches.map((item) => [item.slug, item.id]));

  // ---- What is sold ----
  const services: Row<typeof service>[] = SERVICES.map((item, sortOrder) => ({
    id: rng.uuid(),
    key: item.key,
    name: item.name,
    kind: item.kind,
    bookable: item.bookable,
    unit: item.unit,
    durationMin: 60,
    pricePaise: item.price * 100,
    sortOrder,
  }));
  const serviceId = (key: ServiceKey) => {
    const found = services.find((item) => item.key === key)?.id;
    if (!found) throw new Error(`No service ${key}`);
    return found;
  };
  const packageTypes: Row<typeof packageType>[] = [];
  const packageTypeItems: Row<typeof packageTypeItem>[] = [];
  const packageSeed = new Map<
    string,
    { id: string; price: number; seed: (typeof PACKAGES)[number] }
  >();
  PACKAGES.forEach((seed, sortOrder) => {
    const id = rng.uuid();
    packageTypes.push({
      id,
      name: seed.name,
      family: seed.family,
      familySize: seed.size,
      validityDays: seed.days,
      sortOrder,
    });
    for (const [key, quantity, line] of seed.items) {
      packageTypeItems.push({
        packageTypeId: id,
        serviceId: serviceId(key),
        quantity,
        linePricePaise: line * 100,
      });
    }
    packageSeed.set(seed.name, {
      id,
      seed,
      price: seed.items.reduce((sum, [, , line]) => sum + line * 100, 0),
    });
  });

  // ---- People ----
  const taken = new Set(input.logins.map((login) => login.fullName));
  taken.add('Arjun Mehta');
  const names = rng.shuffle(
    FIRST_NAMES.flatMap((first) => LAST_NAMES.map((last) => `${first} ${last}`)),
  );
  let nameAt = 0;
  // Once every first-and-last pair is used, the list goes round again with a middle initial.
  const INITIALS = 'KSRMNPVAGDTBHJL';
  const nextName = () => {
    for (;;) {
      const plain = names[nameAt % names.length] ?? 'Sample Person';
      const round = Math.floor(nameAt / names.length);
      nameAt += 1;
      const letter = INITIALS[(round - 1) % INITIALS.length] ?? 'K';
      const name = round === 0 ? plain : plain.replace(' ', ` ${letter}. `);
      if (round > INITIALS.length) return `${plain} ${String(nameAt)}`;
      if (!taken.has(name)) {
        taken.add(name);
        return name;
      }
    }
  };

  const staffRows: Row<typeof staff>[] = [];
  const staffBranchRows: Row<typeof staffBranch>[] = [];
  const staffServiceRows: Row<typeof staffService>[] = [];
  const rosterRows: Row<typeof roster>[] = [];
  const team: StaffSeed[] = [];
  const weekdays = [1, 2, 3, 4, 5, 6];

  for (const place of input.branches) {
    const plan = TEAMS[place.slug];
    if (!plan) continue;
    const wanted: { kind: Kind; role: 'physio' | 'coach'; title: string }[] = [
      ...Array.from({ length: plan.physio }, () => ({
        kind: 'physio' as const,
        role: 'physio' as const,
        title: 'Physiotherapist',
      })),
      ...Array.from({ length: plan.coach }, () => ({
        kind: 'strength' as const,
        role: 'coach' as const,
        title: 'Strength coach',
      })),
      ...Array.from({ length: plan.scientist }, () => ({
        kind: 'strength' as const,
        role: 'coach' as const,
        title: 'Sports scientist',
      })),
      ...Array.from({ length: plan.massage }, () => ({
        kind: 'massage' as const,
        role: 'physio' as const,
        title: 'Massage therapist',
      })),
    ];
    const logins = input.logins.filter((login) => login.branchSlug === place.slug);
    const used = new Set<string>();
    wanted.forEach((want, index) => {
      const login = logins.find(
        (item) =>
          !used.has(item.id) && item.role === want.role && want.title !== 'Massage therapist',
      );
      const senior =
        place.slug === 'koramangala' && want.kind === 'physio' && !login && index === 1;
      const id = login?.id ?? rng.uuid();
      if (login) used.add(login.id);
      else {
        staffRows.push({
          id,
          fullName: nextName(),
          role: want.role,
          title: senior ? 'Senior consultant physiotherapist' : want.title,
          senior,
        });
        staffBranchRows.push({ staffId: id, branchId: place.id });
      }
      // Two shifts of six hours, six days a week: 36 hours each. The senior consultant works 30.
      const early = index % 2 === 0;
      const person: StaffSeed = {
        id,
        branchId: place.id,
        branchSlug: place.slug,
        kind: want.kind,
        senior,
        startMin: senior ? 9 * 60 : early ? 8 * 60 : 13 * 60,
        endMin: senior ? 15 * 60 : early ? 14 * 60 : 19 * 60,
        days: senior ? [1, 2, 3, 4, 5] : weekdays,
      };
      team.push(person);
      for (const weekday of person.days) {
        rosterRows.push({
          staffId: id,
          branchId: place.id,
          weekday,
          startMin: person.startMin,
          endMin: person.endMin,
        });
      }
      const gives: ServiceKey[] =
        want.kind === 'strength' ? ['strength', 'strength-semi'] : [SERVICE_OF[want.kind]];
      for (const key of gives) staffServiceRows.push({ staffId: id, serviceId: serviceId(key) });
    });
  }

  // ---- Which hours are booked ----
  const slotsByPerson = new Map<string, Slot[]>();
  const firstWeek = mondayOf(firstDay);
  for (const place of input.branches) {
    for (const kind of ['physio', 'strength', 'massage'] as const) {
      const people = team.filter((person) => person.branchId === place.id && person.kind === kind);
      const full = FULLNESS[place.slug]?.[kind] ?? 0;
      if (people.length === 0 || full === 0) continue;
      for (let monday = firstWeek; monday <= lastDay; monday = addDays(monday, 7)) {
        const open: Slot[] = [];
        for (let offset = 0; offset < 7; offset += 1) {
          const day = addDays(monday, offset);
          if (day < firstDay || day > lastDay) continue;
          for (const person of people) {
            if (!person.days.includes(weekdayOf(day))) continue;
            for (let startMin = person.startMin; startMin < person.endMin; startMin += 60) {
              open.push({ person, day, startMin, cancel: false });
            }
          }
        }
        const weeksAhead = Math.round(daysBetween(mondayOf(today), monday) / 7);
        const weeksIn = Math.round(daysBetween(firstWeek, monday) / 7);
        // The first weeks fill up gradually, as a clinic does; later weeks are booked less far ahead.
        const share =
          weeksAhead >= 2
            ? 0.3
            : weeksAhead === 1
              ? 0.6
              : weeksAhead === 0
                ? 1
                : Math.min(1, 0.35 + weeksIn * 0.13) * (0.9 + 0.1 * Math.min(1, weeksIn / 24));
        // Sought-after hours come first, so they are the ones that get booked (see `pull`).
        const mixed = open
          .map((slot) => ({ slot, key: rng.next() ** (1 / pull(slot.day, slot.startMin)) }))
          .sort((a, b) => b.key - a.key)
          .map((entry) => entry.slot);
        const booked = Math.round(open.length * full * share);
        const cancelled = Math.round(booked * 0.08);
        mixed.slice(0, booked + cancelled).forEach((slot, index) => {
          const isCancel = index >= booked;
          if (isCancel && slot.day > addDays(today, 2)) return;
          const list = slotsByPerson.get(slot.person.id) ?? [];
          list.push({ ...slot, cancel: isCancel });
          slotsByPerson.set(slot.person.id, list);
        });
      }
    }
  }

  // ---- Walk the booked hours in time order ----
  const clients: Row<typeof client>[] = [];
  /** Each client's need, so their form, exercises and notes fit it. */
  const needOf = new Map<string, string>();
  const careFor = (clientId: string) => {
    const need = needOf.get(clientId);
    return need && need in CARE ? CARE[need as keyof typeof CARE] : null;
  };
  const clientPackages: Row<typeof clientPackage>[] = [];
  const appointments: Row<typeof appointment>[] = [];
  const credits: (Row<typeof creditEntry> & { createdAt: Date })[] = [];
  const fees: Row<typeof fee>[] = [];
  const payments: Row<typeof payment>[] = [];
  const intakes: Row<typeof intake>[] = [];
  const notes: Row<typeof sessionNote>[] = [];
  const clientExercises: Row<typeof clientExercise>[] = [];
  const exercises: Row<typeof exercise>[] = EXERCISES.map(([name, how], sortOrder) => ({
    id: rng.uuid(),
    name,
    how,
    sortOrder,
  }));
  /** For each client: when they first wrote, where they came from, and how far they got. */
  const journeys: {
    clientId: string;
    branchId: string;
    source: Source;
    ad: string | null;
    firstAt: Date;
    stage: 'booked' | 'came_in' | 'bought';
    wants: Kind | 'running';
  }[] = [];
  const busy = new Map<string, Set<string>>();
  const regulars = new Map<string, Regular[]>();
  const fit2run = new Map<
    string,
    { clientId: string; pack: Pack; last: Map<ServiceKey, string> }[]
  >();
  const method = () =>
    rng.weighted([
      ['upi', 60],
      ['card', 25],
      ['cash', 15],
    ] as const);
  const isBusy = (clientId: string, day: string) => busy.get(clientId)?.has(day) ?? false;
  const setBusy = (clientId: string, day: string) => {
    const days = busy.get(clientId) ?? new Set<string>();
    days.add(day);
    busy.set(clientId, days);
  };

  const sell = (clientId: string, place: string, name: string, soldAt: Date, day: string): Pack => {
    const type = packageSeed.get(name);
    if (!type) throw new Error(`No package ${name}`);
    const id = rng.uuid();
    const expiresOn = addDays(day, type.seed.days);
    clientPackages.push({
      id,
      clientId,
      packageTypeId: type.id,
      branchId: place,
      name,
      pricePaise: type.price,
      soldAt,
      startsOn: day,
      expiresOn,
      createdAt: soldAt,
      updatedAt: soldAt,
    });
    payments.push({
      clientId,
      branchId: place,
      clientPackageId: id,
      amountPaise: type.price,
      method: method(),
      receivedAt: soldAt,
    });
    const left = new Map<ServiceKey, number>();
    for (const [key, quantity] of type.seed.items) {
      left.set(key, quantity);
      credits.push({
        clientPackageId: id,
        serviceId: serviceId(key),
        kind: 'grant',
        delta: quantity,
        createdAt: soldAt,
      });
    }
    return { id, left, expiresOn, soldAt, typeName: name, freeFrom: soldAt.getTime() + 60_000 };
  };

  const newClient = (
    place: string,
    kind: Kind | 'running',
    firstAt: Date,
    source = rng.weighted(SOURCES),
  ) => {
    const id = rng.uuid();
    const adCode =
      source !== 'meta_ad'
        ? null
        : kind === 'running'
          ? 'F2R'
          : kind === 'physio'
            ? rng.weighted([
                ['KNEE', 62],
                ['DESK', 22],
                ['F2R', 16],
              ] as const)
            : 'F2R';
    // Someone who tapped an ad came for what the ad was about.
    const need = kind === 'physio' && adCode ? rng.pick(AD_NEEDS[adCode]) : rng.pick(NEEDS[kind]);
    needOf.set(id, need);
    clients.push({
      id,
      fullName: nextName(),
      homeBranchId: place,
      source,
      need,
      createdAt: firstAt,
      updatedAt: firstAt,
    });
    const journey = {
      clientId: id,
      branchId: place,
      source,
      ad: adCode,
      firstAt,
      stage: 'booked' as 'booked' | 'came_in' | 'bought',
      wants: kind,
    };
    journeys.push(journey);
    return journey;
  };

  const people = [...team].sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === 'physio' ? -1 : b.kind === 'physio' ? 1 : 0,
  );
  for (const person of people) {
    const mine = regulars.get(person.id) ?? [];
    regulars.set(person.id, mine);
    const pool = fit2run.get(person.branchId) ?? [];
    fit2run.set(person.branchId, pool);
    const slots = (slotsByPerson.get(person.id) ?? []).sort((a, b) =>
      a.day === b.day ? a.startMin - b.startMin : a.day < b.day ? -1 : 1,
    );
    for (const slot of slots) {
      const startsAt = atIst(slot.day, slot.startMin);
      const endsAt = atIst(slot.day, slot.startMin + 60);
      const baseKey = SERVICE_OF[person.kind];

      // Who is due? A returning client of this person first, then a Fit2Run member, then someone new.
      for (let i = mine.length - 1; i >= 0; i -= 1)
        if ((mine[i]?.pack.expiresOn ?? '') < slot.day) mine.splice(i, 1);
      const due = mine
        .filter(
          (item) =>
            (item.pack.left.get(baseKey) ?? 0) > 0 &&
            daysBetween(item.lastDay, slot.day) >= item.gap &&
            !isBusy(item.clientId, slot.day),
        )
        .sort((a, b) => (a.lastDay < b.lastDay ? -1 : 1));
      // Visits still to come are mostly returning clients, some coming a little sooner than
      // usual; about one in ten is someone new.
      const upcoming = endsAt.getTime() > input.now.getTime();
      const someoneNew = upcoming && !slot.cancel && rng.chance(0.1);
      const sooner =
        due.length === 0 && upcoming
          ? mine
              .filter(
                (item) =>
                  (item.pack.left.get(baseKey) ?? 0) > 0 &&
                  daysBetween(item.lastDay, slot.day) >= 2 &&
                  !isBusy(item.clientId, slot.day),
              )
              .sort((x, y) => (x.lastDay < y.lastDay ? -1 : 1))[0]
          : undefined;
      const regular = someoneNew ? undefined : (due[0] ?? sooner);
      let key: ServiceKey = baseKey;
      let pack: Pack | null = regular?.pack ?? null;
      let clientId = regular?.clientId;
      if (!regular && !someoneNew && !slot.cancel && person.kind !== 'physio') {
        const memberKey: ServiceKey = person.kind === 'massage' ? 'massage' : 'strength-semi';
        const member = pool.find(
          (item) =>
            (item.pack.left.get(memberKey) ?? 0) > 0 &&
            item.pack.expiresOn >= slot.day &&
            istDay(item.pack.soldAt) < slot.day &&
            daysBetween(item.last.get(memberKey) ?? '2000-01-01', slot.day) >= 9 &&
            !isBusy(item.clientId, slot.day),
        );
        if (member) {
          key = memberKey;
          pack = member.pack;
          clientId = member.clientId;
          member.last.set(memberKey, slot.day);
        }
      }
      if (!clientId && slot.cancel) continue;

      let firstVisit = false;
      let journey: (typeof journeys)[number] | undefined;
      if (!clientId) {
        journey = newClient(
          person.branchId,
          person.kind,
          // They first wrote a day or so before the visit, and never in the future.
          new Date(
            Math.min(
              startsAt.getTime() - rng.int(20, 120) * 3_600_000,
              input.now.getTime() - rng.int(11, 40) * 3_600_000,
            ),
          ),
        );
        clientId = journey.clientId;
        firstVisit = true;
      }
      setBusy(clientId, slot.day);

      const isPast = endsAt.getTime() <= input.now.getTime();
      const isNow = !isPast && startsAt.getTime() <= input.now.getTime();
      const soon = slot.day === today && slot.startMin - nowMin > 0 && slot.startMin - nowMin <= 45;
      const noShow = isPast && !firstVisit && !slot.cancel && rng.chance(0.03);
      const status: Row<typeof appointment>['status'] = slot.cancel
        ? 'cancelled'
        : noShow
          ? 'no_show'
          : isPast
            ? 'done'
            : isNow
              ? rng.chance(0.75)
                ? 'in_session'
                : 'arrived'
              : soon && rng.chance(0.4)
                ? 'arrived'
                : 'booked';
      const earliest = pack
        ? pack.freeFrom
        : journey
          ? journey.firstAt.getTime() + rng.int(3, 40) * 60_000
          : Math.min(startsAt.getTime(), input.now.getTime()) - 5 * 86_400_000;
      // Nothing is booked or cancelled in the future, and nothing before its package was sold.
      const latest = input.now.getTime() - rng.int(10, 600) * 60_000;
      const bookedAt = new Date(
        Math.max(earliest, Math.min(latest, startsAt.getTime() - rng.int(20, 130) * 3_600_000)),
      );
      const wantLate = slot.cancel && rng.chance(0.4);
      const cancelledAt = slot.cancel
        ? new Date(
            Math.max(
              bookedAt.getTime() + 60_000,
              Math.min(
                input.now.getTime() - 5 * 60_000,
                startsAt.getTime() - (wantLate ? rng.int(1, 20) : rng.int(26, 70)) * 3_600_000,
              ),
            ),
          )
        : null;
      const late =
        cancelledAt !== null && startsAt.getTime() - cancelledAt.getTime() < 24 * 3_600_000;
      if (pack && cancelledAt) pack.freeFrom = cancelledAt.getTime() + 60_000;
      const id = rng.uuid();
      const price = services.find((item) => item.key === key)?.pricePaise ?? 0;
      appointments.push({
        id,
        branchId: person.branchId,
        staffId: person.id,
        clientId,
        serviceId: serviceId(key),
        startsAt,
        endsAt,
        status,
        source: daysBetween(slot.day, today) < 45 && rng.chance(0.3) ? 'whatsapp' : 'desk',
        firstVisit,
        clientPackageId: pack?.id ?? null,
        pricePaise: price,
        arrivedAt: ['done', 'in_session', 'arrived'].includes(status)
          ? new Date(startsAt.getTime() - rng.int(2, 12) * 60_000)
          : null,
        startedAt: ['done', 'in_session'].includes(status) ? startsAt : null,
        finishedAt: status === 'done' ? endsAt : null,
        cancelledAt,
        createdAt: bookedAt,
        updatedAt: cancelledAt ?? (isPast ? endsAt : bookedAt),
      });

      if (pack) {
        credits.push({
          clientPackageId: pack.id,
          serviceId: serviceId(key),
          kind: 'hold',
          delta: -1,
          appointmentId: id,
          createdAt: bookedAt,
        });
        if (cancelledAt)
          credits.push({
            clientPackageId: pack.id,
            serviceId: serviceId(key),
            kind: 'release',
            delta: 1,
            appointmentId: id,
            createdAt: cancelledAt,
          });
        else {
          pack.left.set(key, (pack.left.get(key) ?? 0) - 1);
          if (status === 'done' || status === 'no_show')
            credits.push({
              clientPackageId: pack.id,
              serviceId: serviceId(key),
              kind: 'use',
              delta: 0,
              appointmentId: id,
              createdAt: endsAt,
            });
        }
      }
      if (late) {
        const settledAt = new Date(cancelledAt.getTime() + rng.int(1, 72) * 3_600_000);
        const wanted = rng.weighted([
          ['due', 50],
          ['paid', 30],
          ['waived', 20],
        ] as const);
        const state = settledAt.getTime() > input.now.getTime() ? 'due' : wanted;
        const feeId = rng.uuid();
        const amountPaise = person.senior ? 120_000 : 60_000;
        fees.push({
          id: feeId,
          clientId,
          branchId: person.branchId,
          appointmentId: id,
          kind: 'late_cancel',
          amountPaise,
          status: state,
          waivedBy:
            state === 'waived'
              ? (input.logins.find((login) => login.role === 'branch_manager')?.id ?? person.id)
              : null,
          waiveReason:
            state === 'waived'
              ? rng.pick([
                  'Unwell, told us the same morning',
                  'Family emergency',
                  'Our mistake with the time',
                ])
              : null,
          settledAt: state === 'due' ? null : settledAt,
          createdAt: cancelledAt,
        });
        if (state === 'paid')
          payments.push({
            clientId,
            branchId: person.branchId,
            feeId,
            amountPaise,
            method: method(),
            receivedAt: settledAt,
          });
      }
      if (slot.cancel) continue;
      if (regular) regular.lastDay = slot.day;
      if (!(status === 'done' || status === 'no_show')) continue;

      // After a finished visit.
      if (status === 'done' && person.kind !== 'massage') {
        const visits = regular ? regular.visits + 1 : 1;
        const pain =
          person.kind === 'physio'
            ? Math.max(
                1,
                Math.round(
                  (regular?.painStart ?? 7) - 0.55 * (visits - 1) + rng.next() * 1.6 - 0.8,
                ),
              )
            : null;
        const onTime = rng.chance(0.93);
        const written = new Date(
          endsAt.getTime() + (onTime ? rng.int(4, 170) * 60_000 : rng.int(20, 44) * 3_600_000),
        );
        if (written.getTime() <= input.now.getTime()) {
          notes.push({
            appointmentId: id,
            clientId,
            staffId: person.id,
            firstVisit,
            pain,
            body: firstVisit
              ? {
                  movement: 'Limited at end of range',
                  strength: 'Weaker on the sore side',
                  finding: 'Overload, no warning signs',
                  plan: 'Twice a week for five weeks, with home exercises',
                }
              : {
                  done: rng.pick(
                    person.kind !== 'physio'
                      ? [
                          'Full-body strength session, steady effort',
                          'Lower-body strength, added load',
                          'Loaded strength work, added one set',
                        ]
                      : careFor(clientId)?.runner
                        ? [
                            'Hands-on work and progressed exercises',
                            'Mobility, then running drills',
                            'Loaded strength work, added one set',
                          ]
                        : [
                            'Hands-on work and progressed exercises',
                            'Loaded strength work, added one set',
                            'Reviewed home exercises, added one',
                          ],
                  ),
                  next: rng.pick(
                    person.kind === 'physio' && careFor(clientId)?.runner
                      ? ['Same again, add load', 'Start jogging intervals', 'Check in a week']
                      : ['Same again, add load', 'Check in a week', 'Add one exercise'],
                  ),
                },
            createdAt: written,
            updatedAt: written,
          });
        }
        if (regular) {
          regular.visits = visits;
        }
      }
      if (regular) {
        const left = regular.pack.left.get(baseKey) ?? 0;
        const index = mine.indexOf(regular);
        if (left <= 0) {
          // Out of sessions: just over half buy again on the day.
          if (rng.chance(0.56) && slot.day <= today)
            regular.pack = sell(
              regular.clientId,
              person.branchId,
              regular.pack.typeName.startsWith('Fit2Run')
                ? '10 physiotherapy sessions'
                : regular.pack.typeName,
              new Date(endsAt.getTime() - 2 * 60_000),
              slot.day,
            );
          else mine.splice(index, 1);
        } else if (rng.chance(0.035) && slot.day < addDays(today, -21)) {
          // Some people simply stop coming, with sessions still paid for.
          mine.splice(index, 1);
        }
      } else if (journey && status === 'done') {
        // A first visit is paid for on its own. Most people then buy a package.
        payments.push({
          clientId,
          branchId: person.branchId,
          appointmentId: id,
          amountPaise: price,
          method: method(),
          receivedAt: endsAt,
        });
        journey.stage = 'came_in';
        const painStart = rng.int(5, 8);
        if (person.kind === 'physio') {
          const care = careFor(clientId);
          intakes.push({
            clientId,
            appointmentId: id,
            answers: {
              areas: [...(care?.areas ?? ['lower_back'])],
              since: rng.pick([
                '1 to 2 weeks',
                '3 to 6 weeks',
                '2 to 6 months',
                'More than 6 months',
              ]),
              worse: rng.pick(care?.worse ?? ['Sitting for long']),
              history: care?.history ?? 'Nothing to report',
              goal: rng.pick(care?.goals ?? ['Work without pain']),
            },
            pain: painStart,
            warningSigns: rng.chance(0.02) ? ['Numbness or tingling'] : [],
            consentAt: new Date(startsAt.getTime() - 15 * 60_000),
            submittedAt: new Date(startsAt.getTime() - 14 * 60_000),
          });
        }
        if (rng.chance(0.88)) {
          const name =
            person.kind === 'physio'
              ? rng.weighted([
                  ['10 physiotherapy sessions', 55],
                  ['6 physiotherapy sessions', 30],
                  ['Fit2Run all-inclusive, 3 months', 12],
                  ['Fit2Run all-inclusive, 6 months', 3],
                ] as const)
              : person.kind === 'strength'
                ? '12 strength sessions'
                : '6 massage sessions';
          const bought = sell(
            clientId,
            person.branchId,
            name,
            new Date(endsAt.getTime() - 2 * 60_000),
            slot.day,
          );
          journey.stage = 'bought';
          mine.push({
            clientId,
            pack: bought,
            lastDay: slot.day,
            gap: rng.pick([3, 3, 4, 5, 7]),
            visits: 1,
            painStart,
          });
          if (name.startsWith('Fit2Run')) pool.push({ clientId, pack: bought, last: new Map() });
          if (person.kind === 'physio') {
            const fitting = careFor(clientId)?.exercises as readonly string[] | undefined;
            const choice = fitting
              ? exercises.filter((item) => fitting.includes(item.name))
              : exercises;
            for (const item of rng.shuffle(choice).slice(0, rng.int(2, 3))) {
              clientExercises.push({
                clientId,
                exerciseId: item.id ?? '',
                staffId: person.id,
                dose: rng.pick([
                  '3 sets of 10, once a day',
                  '2 sets of 12, twice a day',
                  'Hold 30 seconds, 3 times',
                ]),
                createdAt: endsAt,
              });
            }
          }
        }
      }
    }
  }

  // ---- Plans with no visits: running, online classes, nutrition ----
  const plans: readonly (readonly [string, number])[] = [
    ['Fit2Run running plan, 3 months', 78],
    ['Fit2Run running plan, 6 months', 26],
    ['Fit2Run running plan, 12 months', 6],
    ['Online strength, 12 sessions', 22],
    ['Online strength, 36 sessions', 18],
    ['Online strength, 72 sessions', 4],
    ['Nutrition plan, 3 months', 11],
    ['Nutrition plan, 6 months', 3],
  ];
  for (const [name, count] of plans) {
    for (let i = 0; i < count; i += 1) {
      const day = addDays(today, -rng.int(0, HISTORY_DAYS - 1));
      const place = branchId.get(
        rng.weighted([
          ['koramangala', 50],
          ['ulsoor', 30],
          ['indiranagar', 20],
        ] as const),
      );
      if (!place) continue;
      const soldAt = atIst(day, rng.int(9 * 60, 18 * 60));
      if (soldAt.getTime() > input.now.getTime()) continue;
      const journey = newClient(
        place,
        'running',
        new Date(soldAt.getTime() - rng.int(4, 90) * 3_600_000),
      );
      journey.stage = 'bought';
      sell(journey.clientId, place, name, soldAt, day);
    }
  }

  // ---- Leads and ads, counted from the clients above plus the chats that came to nothing ----
  const campaigns: Row<typeof campaign>[] = [...new Set(ADS.map((item) => item.campaign))].map(
    (name) => ({ id: rng.uuid(), name }),
  );
  const ads: Row<typeof ad>[] = ADS.map((item) => ({
    id: rng.uuid(),
    campaignId: campaigns.find((c) => c.name === item.campaign)?.id ?? '',
    name: item.name,
    code: item.code,
  }));
  const adId = (code: string | null) => ads.find((item) => item.code === code)?.id ?? null;
  const leads: (Row<typeof lead> & { id: string; firstMessageAt: Date })[] = [];
  const replyAfter = (at: Date) => {
    const hour = Math.floor(istMinutes(at) / 60);
    const [min, max] =
      hour < 9 ? [2, 4] : hour < 13 ? [4, 8] : hour < 17 ? [6, 12] : hour < 21 ? [3, 5] : [2, 4];
    return new Date(at.getTime() + (rng.int(min * 60, max * 60) + rng.int(0, 59) / 60) * 1000);
  };
  const wantsText: Record<string, string> = {
    physio: 'Physiotherapy',
    strength: 'Strength training',
    massage: 'Massage',
    running: 'Running plan',
  };
  const branchName = (id: string | null | undefined) =>
    input.branches.find((item) => item.id === id)?.slug.replace(/-/g, ' ') ?? 'any branch';
  const addLead = (row: {
    clientId: string | null;
    branchId: string;
    source: Source;
    ad: string | null;
    at: Date;
    stage: Row<typeof lead>['stage'];
    wants: string;
    replied: boolean;
    name: string | null;
    lostReason?: string;
  }) => {
    const soon = rng.pick(['This week', 'In the next two weeks', 'Just looking']);
    const before = rng.chance(0.12);
    leads.push({
      id: rng.uuid(),
      fullName: row.name,
      branchId: row.branchId,
      stage: row.stage,
      source: row.source,
      adId: adId(row.ad),
      simulated: false,
      wants: wantsText[row.wants] ?? row.wants,
      howSoon: soon,
      beenBefore: before,
      summary: `Wants ${(wantsText[row.wants] ?? row.wants).toLowerCase()} at ${branchName(row.branchId)}. ${soon}. ${before ? 'Has been to STAIRS before.' : 'New to STAIRS.'}`,
      clientId: row.clientId,
      firstMessageAt: row.at,
      firstReplyAt: row.replied ? replyAfter(row.at) : null,
      lostReason: row.lostReason ?? null,
      createdAt: row.at,
      updatedAt: row.at,
    });
  };
  // Evenings and early mornings are when people write.
  const writeMinute = () =>
    rng.weighted([
      [rng.int(6 * 60, 9 * 60), 14],
      [rng.int(9 * 60, 13 * 60), 22],
      [rng.int(13 * 60, 17 * 60), 18],
      [rng.int(17 * 60, 21 * 60), 30],
      [rng.int(21 * 60, 23 * 60 + 50), 16],
    ] as const);
  const clientName = new Map(clients.map((item) => [item.id ?? '', item.fullName]));
  for (const journey of journeys) {
    if (istDay(journey.firstAt) < leadsFrom) continue;
    addLead({
      clientId: journey.clientId,
      branchId: journey.branchId,
      source: journey.source,
      ad: journey.ad,
      at: journey.firstAt,
      stage: journey.stage,
      wants: journey.wants,
      replied: true,
      name: clientName.get(journey.clientId) ?? null,
    });
    // Chats that came to nothing, kept to about half of a real ad's share so the lists stay short.
    const extra = journey.ad ? (ADS.find((item) => item.code === journey.ad)?.extra ?? 0) : 1.2;
    const count = Math.round(extra * (0.3 + rng.next() * 0.4));
    for (let i = 0; i < count; i += 1) {
      const day = addDays(istDay(journey.firstAt), rng.int(-2, 2));
      if (day < leadsFrom || day > today) continue;
      const at = atIst(day, writeMinute());
      if (at.getTime() > input.now.getTime() - 3 * 3_600_000) continue;
      const age = daysBetween(day, today);
      const stage =
        age > 10
          ? 'lost'
          : age > 1
            ? rng.weighted([
                ['new', 25],
                ['qualified', 40],
                ['lost', 35],
              ] as const)
            : rng.weighted([
                ['new', 60],
                ['qualified', 40],
              ] as const);
      addLead({
        clientId: null,
        branchId: journey.branchId,
        source: journey.source,
        ad: journey.ad,
        at,
        stage,
        wants: journey.wants,
        replied: true,
        name: nextName(),
        lostReason:
          stage === 'lost'
            ? rng.weighted([
                ['Stopped replying', 50],
                ['Price', 20],
                ['Too far from a branch', 15],
                ['Chose another clinic', 15],
              ] as const)
            : undefined,
      });
    }
  }
  // An ad that brings chats but no clients.
  const kora = branchId.get('koramangala') ?? input.branches[0]?.id ?? '';
  for (let age = 45; age >= 1; age -= 1) {
    for (let i = rng.int(0, 2); i > 0; i -= 1) {
      addLead({
        clientId: null,
        branchId: kora,
        source: 'meta_ad',
        ad: 'MSG',
        at: atIst(addDays(today, -age), writeMinute()),
        stage: age > 6 ? 'lost' : 'new',
        wants: 'massage',
        replied: true,
        name: nextName(),
        lostReason: age > 6 ? rng.pick(['Stopped replying', 'Price']) : undefined,
      });
    }
  }
  // Six people who asked for a person and are still waiting.
  const conversations: Row<typeof conversation>[] = [];
  const messages: Row<typeof message>[] = [];
  for (let i = 0; i < 6; i += 1) {
    const at = new Date(input.now.getTime() - rng.int(6, 170) * 60_000);
    const want = rng.pick(['physio', 'physio', 'strength', 'massage'] as const);
    const name = nextName();
    addLead({
      clientId: null,
      branchId: kora,
      source: rng.pick(['whatsapp', 'google', 'instagram'] as const),
      ad: null,
      at,
      stage: 'qualified',
      wants: want,
      replied: true,
      name,
    });
    const made = leads[leads.length - 1];
    if (!made) continue;
    const conversationId = rng.uuid();
    conversations.push({
      id: conversationId,
      waUserId: `sample-${made.id}`,
      displayName: name,
      leadId: made.id,
      state: 'staff',
      lastInboundAt: at,
      lastMessageAt: at,
      unread: 1,
      createdAt: new Date(at.getTime() - 8 * 60_000),
    });
    const say = (direction: 'in' | 'out', body: string, minute: number) =>
      messages.push({
        conversationId,
        direction,
        body,
        kind: 'text',
        status: direction === 'in' ? 'received' : 'delivered',
        createdAt: new Date(at.getTime() - (8 - minute) * 60_000),
      });
    say('in', 'Hi, I saw your page. Can I get some details?', 0);
    say(
      'out',
      'Hello! This is STAIRS. What would you like help with: physiotherapy, strength training, massage or running?',
      1,
    );
    say('in', wantsText[want] ?? want, 3);
    say('out', 'Which branch is closest to you, and how soon would you like to start?', 4);
    say('in', 'Koramangala. Can I talk to someone about timings and price?', 8);
  }

  const adDays: Row<typeof adDay>[] = [];
  for (const item of ads) {
    const seed = ADS.find((one) => one.code === item.code);
    const mine = leads.filter((one) => one.adId === item.id);
    const firstAd = item.code === 'MSG' ? addDays(today, -45) : leadsFrom;
    for (let day = firstAd; day <= today; day = addDays(day, 1)) {
      const chats = mine.filter((one) => istDay(one.firstMessageAt) === day).length;
      const spend =
        Math.round(
          (chats * (seed?.chat ?? 200) * (0.85 + rng.next() * 0.3) + rng.int(250, 520)) / 10,
        ) * 10;
      adDays.push({
        adId: item.id ?? '',
        dateStart: day,
        spendPaise: spend * 100,
        impressions: spend * rng.int(8, 12),
        clicks: Math.round(chats * (2.2 + rng.next() * 0.8)) + rng.int(2, 9),
        conversationsStarted: chats,
      });
    }
  }

  credits.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return {
    today,
    services,
    packageTypes,
    packageTypeItems,
    staff: staffRows,
    staffBranch: staffBranchRows,
    staffService: staffServiceRows,
    roster: rosterRows,
    clients,
    clientPackages,
    appointments,
    credits,
    fees,
    payments,
    exercises,
    clientExercises,
    intakes,
    notes,
    campaigns,
    ads,
    adDays,
    leads,
    conversations,
    messages,
    team,
  };
}

export type DemoData = ReturnType<typeof buildDemo>;
