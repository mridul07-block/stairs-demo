import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { service } from './catalogue';
import { branch, staff } from './org';

/** Who can give which service. */
export const staffService = pgTable(
  'staff_service',
  {
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => service.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.staffId, table.serviceId] }),
    index('staff_service_service_idx').on(table.serviceId),
  ],
).enableRLS();

/** Weekly working hours, in minutes from midnight in India. 0 is Sunday. */
export const roster = pgTable(
  'roster',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'restrict' }),
    weekday: smallint('weekday').notNull(),
    startMin: smallint('start_min').notNull(),
    endMin: smallint('end_min').notNull(),
  },
  (table) => [
    check('roster_weekday', sql`${table.weekday} between 0 and 6`),
    check(
      'roster_hours',
      sql`${table.startMin} >= 0 and ${table.endMin} <= 1440 and ${table.endMin} > ${table.startMin}`,
    ),
    index('roster_staff_idx').on(table.staffId, table.weekday),
    index('roster_branch_idx').on(table.branchId, table.weekday),
  ],
).enableRLS();

export const leave = pgTable(
  'leave',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    reason: text('reason'),
  },
  (table) => [
    check('leave_range', sql`${table.endsAt} > ${table.startsAt}`),
    index('leave_staff_idx').on(table.staffId, table.startsAt),
  ],
).enableRLS();
