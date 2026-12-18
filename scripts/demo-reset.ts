/**
 * Empties the sample data and builds it again around "now", so the demo always looks like today.
 * Branches, the six logins and the settings are kept. Nothing here touches sign-in accounts.
 *
 *   pnpm demo:reset --target local
 *   pnpm demo:reset --target local --at "2026-12-22 10:20"     (pretend it is that moment in India)
 */
import { getTableName, isNotNull, isNull, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { createDb, type Tx } from '@/db/client';
import * as tables from '@/db/schema';
import { serverEnv } from '@/lib/env';
import { atIst, isDay } from '@/lib/ist';
import { buildDemo } from './demo/build';
import { readTarget } from './lib/target';

/** Everything except branches, staff, their branch links, the settings and the record of which
 * messages Meta has approved. */
const EMPTIED: PgTable[] = [
  tables.message,
  tables.conversation,
  tables.whatsappEvent,
  tables.flowSession,
  tables.job,
  tables.auditEvent,
  tables.sessionNote,
  tables.intake,
  tables.clientExercise,
  tables.exercise,
  tables.lead,
  tables.adDay,
  tables.ad,
  tables.campaign,
  tables.payment,
  tables.fee,
  tables.creditEntry,
  tables.slotHold,
  tables.appointment,
  tables.clientPackage,
  tables.clientLink,
  tables.client,
  tables.leave,
  tables.roster,
  tables.staffService,
  tables.packageTypeItem,
  tables.packageType,
  tables.service,
];

function readMoment(argv: readonly string[]): Date {
  const at = argv.indexOf('--at');
  if (at < 0) return new Date();
  const [day, time] = (argv[at + 1] ?? '').split(/[ T]/);
  const [hour, minute] = (time ?? '10:20').split(':').map(Number);
  if (!day || !isDay(day) || hour === undefined || minute === undefined) {
    throw new Error('--at needs a day and time, for example --at "2026-12-22 10:20".');
  }
  return atIst(day, hour * 60 + minute);
}

async function insertAll<T extends PgTable>(tx: Tx, table: T, rows: T['$inferInsert'][]) {
  // Postgres takes at most 65,535 values in one statement; 800 rows keeps the widest table well under.
  for (let from = 0; from < rows.length; from += 800) {
    await tx.insert(table).values(rows.slice(from, from + 800));
  }
}

async function main() {
  const env = serverEnv();
  const argv = process.argv.slice(2);
  const target = readTarget(argv, env.DATABASE_URL);
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  const now = readMoment(argv);
  const { db, close } = createDb(env.DATABASE_URL, { max: 1 });

  try {
    const branches = await db.select().from(tables.branch);
    if (branches.length === 0) throw new Error('No branches yet. Run pnpm demo:users first.');
    const links = await db.select().from(tables.staffBranch);
    const logins = (
      await db.select().from(tables.staff).where(isNotNull(tables.staff.authUserId))
    ).map((person) => ({
      id: person.id,
      role: person.role,
      fullName: person.fullName,
      branchSlug:
        branches.find(
          (place) => place.id === links.find((link) => link.staffId === person.id)?.branchId,
        )?.slug ?? null,
    }));

    const data = buildDemo({
      seed: 20261218,
      now,
      branches: branches.map((place) => ({ id: place.id, slug: place.slug })),
      logins,
    });

    await db.transaction(async (tx) => {
      const names = EMPTIED.map((table) => `"${getTableName(table)}"`).join(', ');
      await tx.execute(sql.raw(`truncate table ${names}`));
      await tx.delete(tables.staff).where(isNull(tables.staff.authUserId));

      await insertAll(tx, tables.service, data.services);
      await insertAll(tx, tables.packageType, data.packageTypes);
      await insertAll(tx, tables.packageTypeItem, data.packageTypeItems);
      await insertAll(tx, tables.staff, data.staff);
      await insertAll(tx, tables.staffBranch, data.staffBranch);
      await insertAll(tx, tables.staffService, data.staffService);
      await insertAll(tx, tables.roster, data.roster);
      await insertAll(tx, tables.client, data.clients);
      await insertAll(tx, tables.clientPackage, data.clientPackages);
      await insertAll(tx, tables.appointment, data.appointments);
      await insertAll(tx, tables.creditEntry, data.credits);
      await insertAll(tx, tables.fee, data.fees);
      await insertAll(tx, tables.payment, data.payments);
      await insertAll(tx, tables.exercise, data.exercises);
      await insertAll(tx, tables.clientExercise, data.clientExercises);
      await insertAll(tx, tables.intake, data.intakes);
      await insertAll(tx, tables.sessionNote, data.notes);
      await insertAll(tx, tables.campaign, data.campaigns);
      await insertAll(tx, tables.ad, data.ads);
      await insertAll(tx, tables.adDay, data.adDays);
      await insertAll(tx, tables.lead, data.leads);
      await insertAll(tx, tables.conversation, data.conversations);
      await insertAll(tx, tables.message, data.messages);
    });

    console.log(
      `Sample data is ready on the ${target} database, as of ${data.today}: ` +
        `${String(data.staff.length + logins.length)} staff, ${String(data.clients.length)} clients, ` +
        `${String(data.appointments.length)} visits, ${String(data.leads.length)} leads.`,
    );
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
