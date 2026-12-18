import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { appointment } from './bookings';
import { client } from './clients';
import { staff, timestamps } from './org';

/**
 * Health data: the short form, session notes and exercises. Read only through the care module,
 * which checks the `health.read` permission. Marketing and the front desk have no path here.
 */

export const intake = pgTable(
  'intake',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'cascade' }),
    appointmentId: uuid('appointment_id').references(() => appointment.id, {
      onDelete: 'set null',
    }),
    /** The answers as given: body areas, how long, what makes it worse, history, goal. */
    answers: jsonb('answers').notNull(),
    pain: smallint('pain'),
    /** Warning signs the person ticked. Any entry alerts the physio. */
    warningSigns: text('warning_signs')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    consentAt: timestamp('consent_at', { withTimezone: true }).notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('intake_pain', sql`${table.pain} between 0 and 10`),
    index('intake_client_idx').on(table.clientId, table.submittedAt),
  ],
).enableRLS();

export const sessionNote = pgTable(
  'session_note',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appointmentId: uuid('appointment_id')
      .notNull()
      .unique()
      .references(() => appointment.id, { onDelete: 'restrict' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'restrict' }),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'restrict' }),
    firstVisit: boolean('first_visit').notNull().default(false),
    pain: smallint('pain'),
    /** First visit: movement, strength, finding, plan. Later visits: what was done, next visit. */
    body: jsonb('body').notNull(),
    ...timestamps,
  },
  (table) => [
    check('session_note_pain', sql`${table.pain} between 0 and 10`),
    index('session_note_client_idx').on(table.clientId, table.createdAt),
    index('session_note_staff_idx').on(table.staffId, table.createdAt),
  ],
).enableRLS();

/** Our own short exercise list, written for the demo. */
export const exercise = pgTable('exercise', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  how: text('how').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
}).enableRLS();

export const clientExercise = pgTable(
  'client_exercise',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'cascade' }),
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercise.id, { onDelete: 'restrict' }),
    staffId: uuid('staff_id').references(() => staff.id, { onDelete: 'set null' }),
    /** For example "3 sets of 10, once a day". */
    dose: text('dose').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('client_exercise_client_idx').on(table.clientId)],
).enableRLS();
