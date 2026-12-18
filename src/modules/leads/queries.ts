import 'server-only';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { ad, branch, conversation, lead, message, staff } from '@/db/schema';
import { AccessDeniedError, assertCan, inBranch, type CurrentUser } from '@/modules/access';
import {
  COLUMN_CAP,
  COLUMN_CAP_MORE,
  minutesBetween,
  periodStart,
  STAGES,
  type ChatState,
  type LeadSource,
  type LeadStage,
  type ReplyBucket,
  type SourceCount,
} from './rules';

/**
 * Reads for the Leads screen. There are two sets. The people who work leads (owner, branch
 * manager, front desk) get the board with chats, answers and who is waiting. Marketing gets its
 * own, narrower read: name, source, ad and stage, and nothing else leaves the database for them.
 * No health data (a client's need, form answers, notes, pain scores) is read here for anyone.
 */

/** Which leads are being looked at: one branch, or (null) every branch the person may see. */
export interface LeadScope {
  branchId: string | null;
}

/**
 * The branch rule as a filter. A lead with no branch yet (the person has not said which one)
 * belongs to nobody in particular, so it shows in every branch until it has one.
 */
function inScope(user: CurrentUser, scope: LeadScope): SQL | undefined {
  if (scope.branchId) {
    if (!inBranch(user, scope.branchId)) throw new AccessDeniedError('leads.view');
    return or(eq(lead.branchId, scope.branchId), isNull(lead.branchId));
  }
  // The owner and marketing are not tied to a branch; everyone else sees only their own.
  if (user.role === 'owner' || user.role === 'marketing') return undefined;
  const own = user.staff.branchIds;
  return own.length > 0
    ? or(inArray(lead.branchId, own), isNull(lead.branchId))
    : isNull(lead.branchId);
}

/**
 * Chats, answers and summaries are for the roles that work leads. There is no separate "read
 * chats" permission: whoever may reply to a chat may read it, and nobody else.
 */
function assertWorksLeads(user: CurrentUser): void {
  assertCan(user, 'leads.view');
  assertCan(user, 'leads.work');
}

// ---- Who is waiting ----

/**
 * A time worked out in SQL, read the way a stored time is. A null comes back as null whatever the
 * decoder's type says, so the type here says it too.
 */
function timeOrNull(expression: SQL): SQL<Date | null> {
  return expression.mapWith(message.createdAt);
}

/** Who sent the last message of a chat: 'in' is the person, 'out' is us. */
const lastDirection = sql`(select m.direction from message m where m.conversation_id = ${conversation.id} order by m.created_at desc, m.id desc limit 1)`;

/**
 * A chat is waiting for a reply when it is not closed and its last message is from the person.
 * They have waited since the first message they sent after our last one.
 */
const isWaiting = and(ne(conversation.state, 'closed'), sql`${lastDirection} = 'in'`);

const waitingSince = timeOrNull(sql`(
  select min(i.created_at) from message i
   where i.conversation_id = ${conversation.id} and i.direction = 'in'
     and i.created_at > coalesce(
       (select max(o.created_at) from message o
         where o.conversation_id = ${conversation.id} and o.direction = 'out'),
       '-infinity'::timestamptz))`);

/** True on a lead's row when one of its chats is waiting. Needs `lead` in the query. */
const leadIsWaiting = sql<boolean>`exists (
  select 1 from conversation c
   where c.lead_id = ${lead.id} and c.state <> 'closed'
     and (select m.direction from message m where m.conversation_id = c.id
           order by m.created_at desc, m.id desc limit 1) = 'in')`;

async function waitingSummary(db: Db | Tx, where: SQL | undefined) {
  const [row] = await db
    .select({
      count: count(),
      oldest: timeOrNull(sql`min(${waitingSince})`),
    })
    .from(conversation)
    .innerJoin(lead, eq(lead.id, conversation.leadId))
    .where(and(isWaiting, where));
  return { count: row?.count ?? 0, oldest: row?.oldest ?? null };
}

export interface Unanswered {
  /** Chats where the person wrote last and nobody has answered. */
  count: number;
  /** Minutes the one waiting longest has waited, or null when nobody is waiting. */
  oldestWaitingMin: number | null;
}

/**
 * People waiting for a reply, across every branch this person may see: a chat linked to a lead,
 * not closed, whose last message is from the person. For the owner's home screen.
 */
export async function unansweredLeads(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
): Promise<Unanswered> {
  assertCan(user, 'leads.view');
  const found = await waitingSummary(db, inScope(user, { branchId: null }));
  return {
    count: found.count,
    oldestWaitingMin: found.oldest ? minutesBetween(found.oldest, now) : null,
  };
}

export interface WaitingLead {
  id: string;
  name: string;
  stage: LeadStage;
  source: LeadSource;
  /** The service they asked about, when they have said. */
  wants: string | null;
  waitingSince: Date;
}

export interface Waiting extends Unanswered {
  /** The ones waiting longest, oldest first. */
  people: WaitingLead[];
}

const NO_NAME = 'No name yet';

/** The chats waiting for a reply in this scope, the longest wait first. */
export async function waitingLeads(
  db: Db | Tx,
  user: CurrentUser,
  scope: LeadScope,
  input: { limit?: number } = {},
  now = new Date(),
): Promise<Waiting> {
  assertWorksLeads(user);
  const where = inScope(user, scope);
  const found = await waitingSummary(db, where);
  if (found.count === 0) return { count: 0, oldestWaitingMin: null, people: [] };
  const rows = await db
    .select({
      id: lead.id,
      fullName: lead.fullName,
      displayName: conversation.displayName,
      stage: lead.stage,
      source: lead.source,
      wants: lead.wants,
      waitingSince,
    })
    .from(conversation)
    .innerJoin(lead, eq(lead.id, conversation.leadId))
    .where(and(isWaiting, where))
    .orderBy(asc(waitingSince), asc(lead.id))
    .limit(input.limit ?? 8);
  return {
    count: found.count,
    oldestWaitingMin: found.oldest ? minutesBetween(found.oldest, now) : null,
    people: rows.flatMap((row) =>
      row.waitingSince
        ? [
            {
              id: row.id,
              name: row.fullName ?? row.displayName ?? NO_NAME,
              stage: row.stage,
              source: row.source,
              wants: row.wants,
              waitingSince: row.waitingSince,
            },
          ]
        : [],
    ),
  };
}

// ---- The board ----

export interface BoardInput {
  /** How many days back the board looks, today included. */
  days: number;
  /** A column that shows more than the first few cards. */
  more?: LeadStage | null;
}

export interface BoardColumn<Card> {
  stage: LeadStage;
  /** Every lead in this stage in the period, not only the cards shown. */
  count: number;
  /** The newest ones. */
  cards: Card[];
}

export interface Board<Card> {
  /** The first moment of the period. */
  since: Date;
  total: number;
  columns: BoardColumn<Card>[];
}

/** What marketing sees of a lead. Nothing else about the person is read for them. */
export interface MarketingCard {
  id: string;
  name: string;
  source: LeadSource;
  /** The ad's name, when the lead came from an ad. */
  adName: string | null;
  stage: LeadStage;
}

/** What the people who work leads see on a card. */
export interface LeadCard extends MarketingCard {
  /** The service they asked about. Never anything about their health. */
  wants: string | null;
  firstMessageAt: Date;
  /** Their last message has not been answered. */
  waiting: boolean;
}

/** The period a lead belongs to is set by its first message. */
function inPeriod(user: CurrentUser, scope: LeadScope, since: Date): SQL | undefined {
  return and(gte(lead.firstMessageAt, since), inScope(user, scope));
}

async function buildBoard<Card>(
  db: Db | Tx,
  where: SQL | undefined,
  since: Date,
  input: BoardInput,
  cardsOf: (stage: LeadStage, limit: number) => Promise<Card[]>,
): Promise<Board<Card>> {
  const counted = await db
    .select({ stage: lead.stage, count: count() })
    .from(lead)
    .where(where)
    .groupBy(lead.stage);
  const countOf = new Map(counted.map((row) => [row.stage, row.count]));
  const columns: BoardColumn<Card>[] = [];
  // One after another: the app has a single connection, so nothing is gained by asking at once.
  for (const stage of STAGES) {
    const total = countOf.get(stage) ?? 0;
    const limit = input.more === stage ? COLUMN_CAP_MORE : COLUMN_CAP;
    columns.push({ stage, count: total, cards: total > 0 ? await cardsOf(stage, limit) : [] });
  }
  return { since, total: columns.reduce((sum, column) => sum + column.count, 0), columns };
}

/** The board for the people who work leads: counts per stage and the newest cards of each. */
export async function leadBoard(
  db: Db | Tx,
  user: CurrentUser,
  scope: LeadScope,
  input: BoardInput,
  now = new Date(),
): Promise<Board<LeadCard>> {
  assertWorksLeads(user);
  const since = periodStart(input.days, now);
  const where = inPeriod(user, scope, since);
  return buildBoard(db, where, since, input, async (stage, limit) => {
    // The join to `ad` matters twice: for the ad's name, and because with a join the columns
    // inside `leadIsWaiting` are written with their table, which its inner query relies on.
    const rows = await db
      .select({
        id: lead.id,
        fullName: lead.fullName,
        source: lead.source,
        adName: ad.name,
        stage: lead.stage,
        wants: lead.wants,
        firstMessageAt: lead.firstMessageAt,
        waiting: leadIsWaiting,
      })
      .from(lead)
      .leftJoin(ad, eq(ad.id, lead.adId))
      .where(and(where, eq(lead.stage, stage)))
      .orderBy(desc(lead.firstMessageAt), asc(lead.id))
      .limit(limit);
    return rows.map(({ fullName, ...row }) => ({ ...row, name: fullName ?? NO_NAME }));
  });
}

/**
 * The board for marketing: the same counts, and cards that carry a name, a source, an ad and a
 * stage only. The query itself selects nothing more, so there is nothing to hide on screen.
 */
export async function marketingBoard(
  db: Db | Tx,
  user: CurrentUser,
  scope: LeadScope,
  input: BoardInput,
  now = new Date(),
): Promise<Board<MarketingCard>> {
  assertCan(user, 'leads.view');
  const since = periodStart(input.days, now);
  const where = inPeriod(user, scope, since);
  return buildBoard(db, where, since, input, async (stage, limit) => {
    const rows = await db
      .select({
        id: lead.id,
        fullName: lead.fullName,
        source: lead.source,
        adName: ad.name,
        stage: lead.stage,
      })
      .from(lead)
      .leftJoin(ad, eq(ad.id, lead.adId))
      .where(and(where, eq(lead.stage, stage)))
      .orderBy(desc(lead.firstMessageAt), asc(lead.id))
      .limit(limit);
    return rows.map(({ fullName, ...row }) => ({ ...row, name: fullName ?? NO_NAME }));
  });
}

// ---- The two charts ----

/** Leads in the period by where they came from. Every role that sees the board may see this. */
export async function leadSources(
  db: Db | Tx,
  user: CurrentUser,
  scope: LeadScope,
  input: { days: number },
  now = new Date(),
): Promise<SourceCount[]> {
  assertCan(user, 'leads.view');
  return db
    .select({ source: lead.source, count: count() })
    .from(lead)
    .where(inPeriod(user, scope, periodStart(input.days, now)))
    .groupBy(lead.source);
}

export type ReplySpeed = Record<ReplyBucket, number> & {
  /** Leads in the period nobody has answered yet. They are in none of the four groups. */
  unanswered: number;
};

/**
 * How fast leads in the period got their first reply. Counts only; no message text is read.
 *
 * Reply time is the gap between a person's first message and our first message after it (from
 * the assistant or a staff member), both taken from the `message` table. A lead whose chat holds
 * no messages (older and imported leads) falls back to the two times kept on the lead itself,
 * `first_message_at` and `first_reply_at`, which are stamped from those same two messages.
 * "Same day" means later than an hour but on the same India calendar day as the first message.
 */
export async function replySpeed(
  db: Db | Tx,
  user: CurrentUser,
  scope: LeadScope,
  input: { days: number },
  now = new Date(),
): Promise<ReplySpeed> {
  assertCan(user, 'leads.view');
  const since = periodStart(input.days, now).toISOString();
  const [row] = await db.execute<Record<ReplyBucket | 'unanswered', number>>(sql`
    with first_in as (
      select c.lead_id, c.id as conversation_id, min(m.created_at) as asked_at
        from conversation c
        join message m on m.conversation_id = c.id and m.direction = 'in'
       where c.lead_id is not null
       group by c.lead_id, c.id),
    chat as (
      select distinct on (f.lead_id) f.lead_id, f.asked_at,
             (select min(o.created_at) from message o
               where o.conversation_id = f.conversation_id and o.direction = 'out'
                 and o.created_at >= f.asked_at) as replied_at
        from first_in f
       order by f.lead_id, f.asked_at),
    timed as (
      select coalesce(chat.asked_at, ${lead.firstMessageAt}) as asked_at,
             case when chat.lead_id is not null then chat.replied_at
                  else ${lead.firstReplyAt} end as replied_at
        from ${lead}
        left join chat on chat.lead_id = ${lead.id}
       where ${lead.firstMessageAt} >= ${since}::timestamptz
         and ${inScope(user, scope) ?? sql`true`}),
    gaps as (
      select replied_at - asked_at as gap,
             (replied_at at time zone 'Asia/Kolkata')::date
               = (asked_at at time zone 'Asia/Kolkata')::date as same_day
        from timed)
    select count(*) filter (where gap is null)::int as "unanswered",
           count(*) filter (where gap <= interval '5 minutes')::int as "within5",
           count(*) filter (where gap > interval '5 minutes' and gap <= interval '1 hour')::int
             as "withinHour",
           count(*) filter (where gap > interval '1 hour' and same_day)::int as "sameDay",
           count(*) filter (where gap > interval '1 hour' and not same_day)::int as "later"
      from gaps`);
  return {
    within5: row?.within5 ?? 0,
    withinHour: row?.withinHour ?? 0,
    sameDay: row?.sameDay ?? 0,
    later: row?.later ?? 0,
    unanswered: row?.unanswered ?? 0,
  };
}

// ---- One lead ----

export interface ChatMessage {
  id: string;
  /** Who wrote it: the person, the assistant, or a staff member (then `staffName` is set). */
  from: 'person' | 'assistant' | 'staff';
  staffName: string | null;
  body: string;
  at: Date;
  /** Why it could not be sent, when it could not. */
  error: string | null;
}

export interface LeadChat {
  id: string;
  /** 'bot': the assistant answers. 'staff': a person has taken over and the assistant is quiet. */
  state: ChatState;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  /** Since when their last message has gone unanswered, or null when we wrote last. */
  waitingSince: Date | null;
  /** Oldest first. */
  messages: ChatMessage[];
  /** Older messages left out because the chat is very long. */
  earlier: number;
}

export interface LeadDetail {
  id: string;
  name: string;
  /** Shown only when we have one; people can write to us without showing their number. */
  phone: string | null;
  stage: LeadStage;
  source: LeadSource;
  adName: string | null;
  /** True when the ad click was played on the test phone, not a real click on Meta. */
  simulated: boolean;
  branchId: string | null;
  branchName: string | null;
  /** The four answers. `wants` is a service, never a symptom. */
  wants: string | null;
  howSoon: string | null;
  beenBefore: boolean | null;
  /** One line the assistant wrote from those answers. */
  summary: string | null;
  lostReason: string | null;
  /** Set once they have become a client. */
  clientId: string | null;
  firstMessageAt: Date;
  /** Null when this person has no WhatsApp chat with us. */
  chat: LeadChat | null;
}

const CHAT_LIMIT = 200;

/**
 * One lead with its chat, for the people who work leads. Null when there is no such lead, or it
 * belongs to a branch this person may not see.
 */
export async function leadDetail(
  db: Db | Tx,
  user: CurrentUser,
  leadId: string,
): Promise<LeadDetail | null> {
  assertWorksLeads(user);
  const [row] = await db
    .select({
      id: lead.id,
      fullName: lead.fullName,
      phone: lead.phone,
      stage: lead.stage,
      source: lead.source,
      adName: ad.name,
      simulated: lead.simulated,
      branchId: lead.branchId,
      branchName: branch.name,
      wants: lead.wants,
      howSoon: lead.howSoon,
      beenBefore: lead.beenBefore,
      summary: lead.summary,
      lostReason: lead.lostReason,
      clientId: lead.clientId,
      firstMessageAt: lead.firstMessageAt,
    })
    .from(lead)
    .leftJoin(ad, eq(ad.id, lead.adId))
    .leftJoin(branch, eq(branch.id, lead.branchId))
    .where(eq(lead.id, leadId))
    .limit(1);
  if (!row) return null;
  if (row.branchId && !inBranch(user, row.branchId)) return null;

  const [talk] = await db
    .select({
      id: conversation.id,
      state: conversation.state,
      displayName: conversation.displayName,
      phone: conversation.phone,
      assignedStaffId: conversation.assignedStaffId,
      assignedStaffName: staff.fullName,
      lastDirection: sql<string | null>`${lastDirection}`,
      waitingSince,
    })
    .from(conversation)
    .leftJoin(staff, eq(staff.id, conversation.assignedStaffId))
    .where(eq(conversation.leadId, leadId))
    .orderBy(desc(conversation.lastMessageAt))
    .limit(1);

  let chat: LeadChat | null = null;
  if (talk) {
    const [{ total } = { total: 0 }] = await db
      .select({ total: count() })
      .from(message)
      .where(eq(message.conversationId, talk.id));
    const newest = await db
      .select({
        id: message.id,
        direction: message.direction,
        body: message.body,
        at: message.createdAt,
        error: message.error,
        staffId: message.sentByStaffId,
        staffName: staff.fullName,
      })
      .from(message)
      .leftJoin(staff, eq(staff.id, message.sentByStaffId))
      .where(eq(message.conversationId, talk.id))
      .orderBy(desc(message.createdAt), desc(message.id))
      .limit(CHAT_LIMIT);
    const waiting = talk.state !== 'closed' && talk.lastDirection === 'in';
    chat = {
      id: talk.id,
      state: talk.state,
      assignedStaffId: talk.assignedStaffId,
      assignedStaffName: talk.assignedStaffName,
      waitingSince: waiting ? talk.waitingSince : null,
      messages: newest.reverse().map((item) => ({
        id: item.id,
        from: item.direction === 'in' ? 'person' : item.staffId ? 'staff' : 'assistant',
        staffName: item.direction === 'out' ? item.staffName : null,
        body: item.body,
        at: item.at,
        error: item.error,
      })),
      earlier: Math.max(0, total - newest.length),
    };
  }

  return {
    id: row.id,
    name: row.fullName ?? talk?.displayName ?? NO_NAME,
    phone: row.phone ?? talk?.phone ?? null,
    stage: row.stage,
    source: row.source,
    adName: row.adName,
    simulated: row.simulated,
    branchId: row.branchId,
    branchName: row.branchName,
    wants: row.wants,
    howSoon: row.howSoon,
    beenBefore: row.beenBefore,
    summary: row.summary,
    lostReason: row.lostReason,
    clientId: row.clientId,
    firstMessageAt: row.firstMessageAt,
    chat,
  };
}
