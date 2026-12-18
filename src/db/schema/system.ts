import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { staff } from './org';

/** A business rule STAIRS can change. Code holds the default; a row here overrides it. */
export const setting = pgTable('setting', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedBy: uuid('updated_by').references(() => staff.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

/** Who changed what. Lines are only ever added. */
export const auditEvent = pgTable(
  'audit_event',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    /** "staff", "client", "bot" or "system". */
    actorKind: text('actor_kind').notNull(),
    /** Lines are never changed, so a person named on one is switched off, never deleted. */
    actorStaffId: uuid('actor_staff_id').references(() => staff.id, { onDelete: 'restrict' }),
    /** Set when the owner did it while viewing the app as this person. */
    viewingAsStaffId: uuid('viewing_as_staff_id').references(() => staff.id, {
      onDelete: 'restrict',
    }),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    detail: jsonb('detail'),
  },
  (table) => [
    index('audit_event_entity_idx').on(table.entity, table.entityId),
    index('audit_event_at_idx').on(table.at),
  ],
).enableRLS();

export const JOB_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export const jobStatus = pgEnum('job_status', JOB_STATUSES);

/** Work to do later: reminders, the evening summary, sends that failed and are tried again. */
export const job = pgTable(
  'job',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    kind: text('kind').notNull(),
    payload: jsonb('payload')
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** The same key is accepted once, so nothing is ever sent twice. */
    idempotencyKey: text('idempotency_key').notNull().unique(),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    status: jobStatus('status').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    doneAt: timestamp('done_at', { withTimezone: true }),
  },
  (table) => [
    check('job_attempts', sql`${table.attempts} >= 0 and ${table.maxAttempts} between 1 and 20`),
    index('job_due_idx')
      .on(table.runAt)
      .where(sql`${table.status} = 'queued'`),
  ],
).enableRLS();
