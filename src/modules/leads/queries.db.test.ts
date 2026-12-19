import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db, Tx } from '@/db';
import { localTestDb } from '@/db/testing';
import { UserError } from '@/lib/result';
import { AccessDeniedError, type Actor } from '@/modules/access';
import { testUser } from '@/modules/access/testing';
import {
  leadBoard,
  leadDetail,
  leadSources,
  marketingBoard,
  replySpeed,
  unansweredLeads,
  waitingLeads,
} from './queries';
import { COLUMN_CAP, COLUMN_CAP_MORE, REPLY_BUCKETS, STAGES, type LeadStage } from './rules';
import { handBackChat, loseLead, moveLead, reopenLead, takeOverChat } from './service';

/**
 * The Leads figures against the sample data on this PC, each checked against a count written a
 * second, plainer way. The reads change nothing. The write tests run inside a transaction that is
 * always rolled back, so the database is left exactly as it was found.
 */
const local = localTestDb();

/** Thrown on purpose to undo everything a write test did. */
class Undo extends Error {}

describe.skipIf(!local)('leads, against the database', () => {
  const db = local?.db as Db;
  const now = new Date();
  const owner = testUser('owner');
  const marketing = testUser('marketing');
  let kora = '';
  let whitefield = '';
  /** A real owner, so that the audit line and the chat can point at a staff row. */
  let ownerId = '';

  /** The start of a period, worked out by the database and not by our own code. */
  const since = (days: number) =>
    sql`((date_trunc('day', ${now.toISOString()}::timestamptz at time zone 'Asia/Kolkata')
          - make_interval(days => ${days - 1})) at time zone 'Asia/Kolkata')`;

  const plainCounts = async (days: number, branchId: string | null) => {
    const rows = await db.execute<{ stage: LeadStage; n: number }>(sql`
      select stage, count(*)::int as n from lead
       where first_message_at >= ${since(days)}
         and (${branchId}::uuid is null or branch_id = ${branchId}::uuid or branch_id is null)
       group by stage`);
    return new Map(rows.map((row) => [row.stage, row.n]));
  };

  /** Runs writes and then undoes them all, whatever happened. */
  const undone = async (work: (tx: Tx) => Promise<void>) => {
    await expect(
      db.transaction(async (tx) => {
        await work(tx);
        throw new Undo();
      }),
    ).rejects.toBeInstanceOf(Undo);
  };

  const leadRow = async (on: Db | Tx, id: string) => {
    const [row] = await on.execute<{ stage: LeadStage; lost_reason: string | null }>(
      sql`select stage, lost_reason from lead where id = ${id}`,
    );
    if (!row) throw new Error('no such lead');
    return row;
  };

  const oneLead = async (where: string) => {
    const [row] = await db.execute<{ id: string; branch_id: string }>(
      sql`select id, branch_id from lead where ${sql.raw(where)} order by first_message_at desc, id limit 1`,
    );
    if (!row) throw new Error(`Fill the database first: no lead where ${where}`);
    return row;
  };

  beforeAll(async () => {
    const branches = await db.execute<{ id: string; slug: string }>(
      sql`select id, slug from branch where slug in ('koramangala', 'whitefield')`,
    );
    kora = branches.find((row) => row.slug === 'koramangala')?.id ?? '';
    whitefield = branches.find((row) => row.slug === 'whitefield')?.id ?? '';
    const [person] = await db.execute<{ id: string }>(
      sql`select id from staff where role = 'owner' and active limit 1`,
    );
    ownerId = person?.id ?? '';
    if (!kora || !whitefield || !ownerId)
      throw new Error('Fill the database first: pnpm demo:reset');
  });

  describe('the board', () => {
    it.each([14, 30, 60])(
      'counts each column for %i days the way a plain query does',
      async (days) => {
        for (const branchId of [kora, whitefield, null]) {
          const board = await leadBoard(db, owner, { branchId }, { days }, now);
          const plain = await plainCounts(days, branchId);
          for (const column of board.columns) {
            expect(column.count, `${column.stage} ${String(branchId)}`).toBe(
              plain.get(column.stage) ?? 0,
            );
          }
          expect(board.total).toBe([...plain.values()].reduce((sum, n) => sum + n, 0));
        }
      },
    );

    it('has the six columns in order, with real numbers in them', async () => {
      const board = await leadBoard(db, owner, { branchId: kora }, { days: 14 }, now);
      expect(board.columns.map((column) => column.stage)).toEqual([...STAGES]);
      expect(board.total).toBeGreaterThan(100);
      const all = await leadBoard(db, owner, { branchId: null }, { days: 14 }, now);
      expect(all.total).toBeGreaterThan(board.total);
    });

    it('shows the newest few cards of a column, and more when asked', async () => {
      const board = await leadBoard(db, owner, { branchId: kora }, { days: 60 }, now);
      for (const column of board.columns) {
        expect(column.cards).toHaveLength(Math.min(column.count, COLUMN_CAP));
        const times = column.cards.map((card) => card.firstMessageAt.getTime());
        expect(times).toEqual([...times].sort((a, b) => b - a));
        expect(column.cards.every((card) => card.stage === column.stage)).toBe(true);
      }
      const more = await leadBoard(db, owner, { branchId: kora }, { days: 60, more: 'lost' }, now);
      const lost = more.columns.find((column) => column.stage === 'lost');
      expect(lost?.cards).toHaveLength(Math.min(lost?.count ?? 0, COLUMN_CAP_MORE));
      expect(
        more.columns.find((column) => column.stage === 'new')?.cards.length,
      ).toBeLessThanOrEqual(COLUMN_CAP);
    });

    it('names the ad on a card that came from an ad, and on no other', async () => {
      const board = await leadBoard(db, owner, { branchId: null }, { days: 60, more: 'lost' }, now);
      const cards = board.columns.flatMap((column) => column.cards);
      const fromAd = cards.filter((card) => card.source === 'meta_ad');
      expect(fromAd.length).toBeGreaterThan(0);
      expect(fromAd.every((card) => Boolean(card.adName))).toBe(true);
      expect(cards.filter((card) => card.source !== 'meta_ad').every((card) => !card.adName)).toBe(
        true,
      );
    });
  });

  describe('waiting for a reply', () => {
    /** Worked out here from every message, not by the query under test. */
    const plainWaiting = async () => {
      const rows = await db.execute<{
        lead_id: string;
        direction: 'in' | 'out';
        created_at: string;
      }>(sql`
        select c.lead_id, m.direction, m.created_at
          from message m join conversation c on c.id = m.conversation_id
         where c.lead_id is not null and c.state <> 'closed'
         order by c.lead_id, m.created_at, m.id`);
      const since = new Map<string, Date | null>();
      for (const row of rows) {
        if (row.direction === 'out') since.set(row.lead_id, null);
        else if (!since.get(row.lead_id)) since.set(row.lead_id, new Date(row.created_at));
      }
      return [...since]
        .flatMap(([id, at]) => (at ? [{ id, at }] : []))
        .sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
    };

    it('finds the chats where the person wrote last, the longest wait first', async () => {
      const plain = await plainWaiting();
      expect(plain.length).toBeGreaterThan(0);
      const waiting = await waitingLeads(db, owner, { branchId: null }, { limit: 50 }, now);
      expect(waiting.count).toBe(plain.length);
      expect(waiting.people.map((person) => person.id)).toEqual(plain.map((row) => row.id));
      expect(waiting.people.map((person) => person.waitingSince.getTime())).toEqual(
        plain.map((row) => row.at.getTime()),
      );
      const first = plain[0];
      expect(waiting.oldestWaitingMin).toBe(
        first ? Math.floor((now.getTime() - first.at.getTime()) / 60_000) : null,
      );
    });

    it('gives the home screen the same count and the same longest wait', async () => {
      const waiting = await waitingLeads(db, owner, { branchId: null }, {}, now);
      const home = await unansweredLeads(db, owner, now);
      expect(home).toEqual({ count: waiting.count, oldestWaitingMin: waiting.oldestWaitingMin });
    });

    it('counts only the branches a person works in', async () => {
      const all = await unansweredLeads(db, owner, now);
      const here = await unansweredLeads(db, testUser('front_desk', [kora]), now);
      const there = await unansweredLeads(db, testUser('front_desk', [whitefield]), now);
      const [plain] = await db.execute<{ kora: number; whitefield: number }>(sql`
        select count(*) filter (where l.branch_id = ${kora} or l.branch_id is null)::int as kora,
               count(*) filter (where l.branch_id = ${whitefield} or l.branch_id is null)::int
                 as whitefield
          from conversation c join lead l on l.id = c.lead_id
         where c.state <> 'closed'
           and (select m.direction from message m where m.conversation_id = c.id
                 order by m.created_at desc, m.id desc limit 1) = 'in'`);
      expect(here.count).toBe(plain?.kora);
      expect(there.count).toBe(plain?.whitefield);
      expect(here.count + there.count).toBeLessThanOrEqual(all.count * 2);
      if (there.count === 0) expect(there.oldestWaitingMin).toBeNull();
    });

    it('marks the same people on their cards', async () => {
      const waiting = await waitingLeads(db, owner, { branchId: null }, { limit: 50 }, now);
      const ids = new Set(waiting.people.map((person) => person.id));
      const board = await leadBoard(
        db,
        owner,
        { branchId: null },
        { days: 60, more: 'qualified' },
        now,
      );
      const cards = board.columns.flatMap((column) => column.cards);
      const marked = cards.filter((card) => card.waiting);
      expect(marked.every((card) => ids.has(card.id))).toBe(true);
      expect(cards.filter((card) => ids.has(card.id)).every((card) => card.waiting)).toBe(true);
      expect(marked.length).toBeGreaterThan(0);
    });
  });

  describe('the charts', () => {
    it('counts leads by source the way a plain query does', async () => {
      for (const branchId of [kora, null]) {
        const sources = await leadSources(db, owner, { branchId }, { days: 30 }, now);
        const plain = await db.execute<{ source: string; n: number }>(sql`
          select source, count(*)::int as n from lead
           where first_message_at >= ${since(30)}
             and (${branchId}::uuid is null or branch_id = ${branchId}::uuid or branch_id is null)
           group by source`);
        expect(new Map(sources.map((row) => [row.source as string, row.count]))).toEqual(
          new Map(plain.map((row) => [row.source, row.n])),
        );
      }
    });

    it('puts every lead of the period in exactly one reply group, or in "not answered"', async () => {
      for (const days of [14, 60]) {
        const speed = await replySpeed(db, owner, { branchId: kora }, { days }, now);
        const board = await leadBoard(db, owner, { branchId: kora }, { days }, now);
        const grouped = REPLY_BUCKETS.reduce((sum, key) => sum + speed[key], 0);
        expect(grouped + speed.unanswered).toBe(board.total);
        expect(grouped).toBeGreaterThan(0);
      }
    });

    it('times replies from the messages, and from the lead where a chat holds none', async () => {
      const speed = await replySpeed(db, owner, { branchId: null }, { days: 60 }, now);
      // The same, a plainer way: every lead with its two times, then the chats laid over them.
      const leads = await db.execute<{ id: string; asked: string; replied: string | null }>(sql`
        select id, first_message_at as asked, first_reply_at as replied from lead
         where first_message_at >= ${since(60)}`);
      const chats = await db.execute<{ lead_id: string; direction: string; at: string }>(sql`
        select c.lead_id, m.direction, m.created_at as at
          from message m join conversation c on c.id = m.conversation_id
         where c.lead_id is not null order by m.created_at, m.id`);
      const fromChat = new Map<string, { asked: Date; replied: Date | null }>();
      for (const row of chats) {
        const seen = fromChat.get(row.lead_id);
        if (!seen && row.direction === 'in') {
          fromChat.set(row.lead_id, { asked: new Date(row.at), replied: null });
        } else if (seen && !seen.replied && row.direction === 'out') {
          seen.replied = new Date(row.at);
        }
      }
      const indiaDay = (at: Date) =>
        new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
      const plain = { within5: 0, withinHour: 0, sameDay: 0, later: 0, unanswered: 0 };
      for (const row of leads) {
        const chat = fromChat.get(row.id);
        const asked = chat ? chat.asked : new Date(row.asked);
        const replied = chat ? chat.replied : row.replied ? new Date(row.replied) : null;
        if (!replied) plain.unanswered += 1;
        else {
          const gap = replied.getTime() - asked.getTime();
          if (gap <= 5 * 60_000) plain.within5 += 1;
          else if (gap <= 60 * 60_000) plain.withinHour += 1;
          else if (indiaDay(replied) === indiaDay(asked)) plain.sameDay += 1;
          else plain.later += 1;
        }
      }
      expect(speed).toEqual(plain);
      expect(fromChat.size).toBeGreaterThan(0);
    });
  });

  describe('one lead', () => {
    it('shows the chat oldest first, saying who wrote each message', async () => {
      const waiting = await waitingLeads(db, owner, { branchId: null }, { limit: 1 }, now);
      const id = waiting.people[0]?.id ?? '';
      const detail = await leadDetail(db, owner, id);
      const plain = await db.execute<{ id: string; direction: string; staff: string | null }>(sql`
        select m.id, m.direction, m.sent_by_staff_id as staff
          from message m join conversation c on c.id = m.conversation_id
         where c.lead_id = ${id} order by m.created_at, m.id`);
      expect(detail?.chat?.messages.map((item) => item.id)).toEqual(plain.map((row) => row.id));
      expect(detail?.chat?.messages.map((item) => item.from)).toEqual(
        plain.map((row) => (row.direction === 'in' ? 'person' : row.staff ? 'staff' : 'assistant')),
      );
      expect(detail?.chat?.earlier).toBe(0);
      expect(detail?.chat?.waitingSince?.getTime()).toBe(waiting.people[0]?.waitingSince.getTime());
      expect(detail?.name).toBe(waiting.people[0]?.name);
    });

    it('has no chat for a lead who never wrote on WhatsApp, and says so with null', async () => {
      const quiet = await oneLead(
        `stage = 'bought' and not exists (select 1 from conversation c where c.lead_id = lead.id)`,
      );
      const detail = await leadDetail(db, owner, quiet.id);
      expect(detail?.chat).toBeNull();
      expect(detail?.clientId).toBeTruthy();
      expect(detail?.branchName).toBeTruthy();
    });

    it('is not found for a branch the person does not work in', async () => {
      const there = await oneLead(`branch_id = '${whitefield}'`);
      expect(await leadDetail(db, testUser('front_desk', [kora]), there.id)).toBeNull();
      expect(await leadDetail(db, testUser('front_desk', [whitefield]), there.id)).not.toBeNull();
      expect(await leadDetail(db, owner, '00000000-0000-4000-8000-000000000000')).toBeNull();
    });
  });

  describe('who may see what', () => {
    it('gives marketing a name, a source, an ad and a stage, and nothing else', async () => {
      const board = await marketingBoard(
        db,
        marketing,
        { branchId: null },
        { days: 60, more: 'qualified' },
        now,
      );
      const cards = board.columns.flatMap((column) => column.cards);
      expect(cards.length).toBeGreaterThan(COLUMN_CAP);
      for (const card of cards) {
        expect(Object.keys(card).sort()).toEqual(['adName', 'id', 'name', 'source', 'stage']);
      }
      // Same counts as everyone else: marketing sees fewer facts, not fewer leads.
      const full = await leadBoard(db, owner, { branchId: null }, { days: 60 }, now);
      expect(board.columns.map((column) => column.count)).toEqual(
        full.columns.map((column) => column.count),
      );
    });

    it('refuses marketing the chat, the answers, the waiting list and the full board', async () => {
      const someone = await oneLead(`stage = 'qualified'`);
      await expect(leadDetail(db, marketing, someone.id)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(waitingLeads(db, marketing, { branchId: null })).rejects.toBeInstanceOf(
        AccessDeniedError,
      );
      await expect(
        leadBoard(db, marketing, { branchId: null }, { days: 14 }, now),
      ).rejects.toBeInstanceOf(AccessDeniedError);
    });

    it('refuses marketing every change', async () => {
      const someone = await oneLead(`stage = 'qualified'`);
      const actor: Actor = { kind: 'staff', user: marketing };
      await undone(async (tx) => {
        const ask = { leadId: someone.id };
        await expect(moveLead(tx, actor, { ...ask, stage: 'booked' })).rejects.toBeInstanceOf(
          AccessDeniedError,
        );
        await expect(loseLead(tx, actor, { ...ask, reason: 'Price' })).rejects.toBeInstanceOf(
          AccessDeniedError,
        );
        await expect(reopenLead(tx, actor, ask)).rejects.toBeInstanceOf(AccessDeniedError);
        await expect(takeOverChat(tx, actor, ask)).rejects.toBeInstanceOf(AccessDeniedError);
        await expect(handBackChat(tx, actor, ask)).rejects.toBeInstanceOf(AccessDeniedError);
        expect((await leadRow(tx, someone.id)).stage).toBe('qualified');
      });
    });

    it('refuses a physio everything', async () => {
      const physio = testUser('physio', [kora]);
      await expect(
        leadBoard(db, physio, { branchId: kora }, { days: 14 }, now),
      ).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(
        marketingBoard(db, physio, { branchId: kora }, { days: 14 }, now),
      ).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(unansweredLeads(db, physio, now)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(
        replySpeed(db, physio, { branchId: kora }, { days: 14 }, now),
      ).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(
        leadSources(db, physio, { branchId: kora }, { days: 14 }, now),
      ).rejects.toBeInstanceOf(AccessDeniedError);
    });

    it('keeps the front desk and a manager to their own branches', async () => {
      for (const role of ['front_desk', 'branch_manager'] as const) {
        const user = testUser(role, [kora]);
        await expect(
          leadBoard(db, user, { branchId: whitefield }, { days: 14 }, now),
        ).rejects.toBeInstanceOf(AccessDeniedError);
        await expect(waitingLeads(db, user, { branchId: whitefield })).rejects.toBeInstanceOf(
          AccessDeniedError,
        );
        // "Every branch" means every branch of theirs.
        const mine = await leadBoard(db, user, { branchId: null }, { days: 14 }, now);
        const here = await leadBoard(db, user, { branchId: kora }, { days: 14 }, now);
        expect(mine.columns.map((column) => column.count)).toEqual(
          here.columns.map((column) => column.count),
        );
      }
    });
  });

  describe('changes, each one undone afterwards', () => {
    const boss = (): Actor => ({ kind: 'staff', user: testUser('owner', [], ownerId) });
    const audits = async (tx: Tx, leadId: string) => {
      const rows = await tx.execute<{ action: string }>(
        sql`select action from audit_event where entity = 'lead' and entity_id = ${leadId} order by id`,
      );
      return rows.map((row) => row.action);
    };

    it('moves a lead forward, never back, and never to "Bought"', async () => {
      const someone = await oneLead(`stage = 'new'`);
      await undone(async (tx) => {
        const before = (await audits(tx, someone.id)).length;
        expect(await moveLead(tx, boss(), { leadId: someone.id, stage: 'qualified' })).toBe(
          'qualified',
        );
        expect((await leadRow(tx, someone.id)).stage).toBe('qualified');
        await expect(
          moveLead(tx, boss(), { leadId: someone.id, stage: 'new' }),
        ).rejects.toBeInstanceOf(UserError);
        await expect(
          moveLead(tx, boss(), { leadId: someone.id, stage: 'bought' }),
        ).rejects.toBeInstanceOf(UserError);
        expect((await leadRow(tx, someone.id)).stage).toBe('qualified');
        expect((await audits(tx, someone.id)).slice(before)).toEqual(['lead.move']);
      });
      expect((await leadRow(db, someone.id)).stage).toBe('new');
    });

    it('marks a lead lost only with a reason, and reopens it', async () => {
      const someone = await oneLead(`stage = 'qualified' and wants is not null`);
      await undone(async (tx) => {
        const before = (await audits(tx, someone.id)).length;
        await expect(
          loseLead(tx, boss(), { leadId: someone.id, reason: '  ' }),
        ).rejects.toBeInstanceOf(UserError);
        expect((await leadRow(tx, someone.id)).stage).toBe('qualified');
        await loseLead(tx, boss(), { leadId: someone.id, reason: ' Price ' });
        expect(await leadRow(tx, someone.id)).toEqual({ stage: 'lost', lost_reason: 'Price' });
        await expect(
          moveLead(tx, boss(), { leadId: someone.id, stage: 'booked' }),
        ).rejects.toBeInstanceOf(UserError);
        await expect(
          loseLead(tx, boss(), { leadId: someone.id, reason: 'Price' }),
        ).rejects.toBeInstanceOf(UserError);
        expect(await reopenLead(tx, boss(), { leadId: someone.id })).toBe('qualified');
        expect(await leadRow(tx, someone.id)).toEqual({ stage: 'qualified', lost_reason: null });
        await expect(reopenLead(tx, boss(), { leadId: someone.id })).rejects.toBeInstanceOf(
          UserError,
        );
        expect((await audits(tx, someone.id)).slice(before)).toEqual(['lead.lose', 'lead.reopen']);
      });
      expect(await leadRow(db, someone.id)).toEqual({ stage: 'qualified', lost_reason: null });
    });

    it('does not let someone who has bought be marked lost', async () => {
      const buyer = await oneLead(`stage = 'bought'`);
      await undone(async (tx) => {
        await expect(
          loseLead(tx, boss(), { leadId: buyer.id, reason: 'Price' }),
        ).rejects.toBeInstanceOf(UserError);
      });
    });

    it('takes a chat over and hands it back', async () => {
      const waiting = await waitingLeads(db, owner, { branchId: null }, { limit: 1 }, now);
      const id = waiting.people[0]?.id ?? '';
      const chat = async (on: Db | Tx) => {
        const [row] = await on.execute<{ state: string; assigned_staff_id: string | null }>(
          sql`select state, assigned_staff_id from conversation where lead_id = ${id}`,
        );
        return row;
      };
      const before = await chat(db);
      await undone(async (tx) => {
        await takeOverChat(tx, boss(), { leadId: id });
        expect(await chat(tx)).toEqual({ state: 'staff', assigned_staff_id: ownerId });
        expect((await leadDetail(tx, owner, id))?.chat?.assignedStaffId).toBe(ownerId);
        await expect(takeOverChat(tx, boss(), { leadId: id })).rejects.toBeInstanceOf(UserError);
        await handBackChat(tx, boss(), { leadId: id });
        expect(await chat(tx)).toEqual({ state: 'bot', assigned_staff_id: null });
        await expect(handBackChat(tx, boss(), { leadId: id })).rejects.toBeInstanceOf(UserError);
        // Still waiting: handing back does not answer anybody.
        expect((await unansweredLeads(tx, owner, now)).count).toBe(waiting.count);
        expect((await audits(tx, id)).slice(-2)).toEqual(['lead.take_over', 'lead.hand_back']);
      });
      expect(await chat(db)).toEqual(before);
    });

    it('has nothing to take over when the person never wrote on WhatsApp', async () => {
      const quiet = await oneLead(
        `stage = 'qualified' and not exists (select 1 from conversation c where c.lead_id = lead.id)`,
      );
      await undone(async (tx) => {
        await expect(takeOverChat(tx, boss(), { leadId: quiet.id })).rejects.toBeInstanceOf(
          UserError,
        );
      });
    });

    it('refuses a front desk from another branch', async () => {
      const there = await oneLead(`stage = 'qualified' and branch_id = '${whitefield}'`);
      const desk: Actor = { kind: 'staff', user: testUser('front_desk', [kora], ownerId) };
      await undone(async (tx) => {
        await expect(
          moveLead(tx, desk, { leadId: there.id, stage: 'booked' }),
        ).rejects.toBeInstanceOf(AccessDeniedError);
        await expect(
          loseLead(tx, desk, { leadId: there.id, reason: 'Price' }),
        ).rejects.toBeInstanceOf(AccessDeniedError);
        expect((await leadRow(tx, there.id)).stage).toBe('qualified');
      });
    });
  });
});
