import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { authUsers } from 'drizzle-orm/supabase';

/**
 * Places and people. Every table has row-level security on and no policies, so Supabase's public
 * data address returns nothing; our server connects as the owner and is the only reader and
 * writer. Who may do what is decided in src/modules/access.
 */

/**
 * Times are stored in UTC and shown in India time. `updated_at` is kept right by the database:
 * every table that has it gets the `set_updated_at` trigger in its migration (hand-written SQL,
 * which drizzle-kit does not track).
 */
export const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const STAFF_ROLES = [
  'owner',
  'branch_manager',
  'front_desk',
  'physio',
  'coach',
  'marketing',
] as const;

export const staffRole = pgEnum('staff_role', STAFF_ROLES);

export const branch = pgTable(
  'branch',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Short name for addresses and commands, for example "koramangala"; never changes. */
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    /** One line, as on their website. */
    address: text('address'),
    /** For the map pin in the WhatsApp confirmation; both or neither. */
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    sortOrder: integer('sort_order').notNull().default(0),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (table) => [check('branch_slug_format', sql`${table.slug} ~ '^[a-z0-9-]+$'`)],
).enableRLS();

export const staff = pgTable(
  'staff',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /**
     * The Supabase sign-in user, for staff who have a login. Sample staff have none. Deleting the
     * sign-in user leaves the person, without a login.
     */
    authUserId: uuid('auth_user_id')
      .unique()
      .references(() => authUsers.id, { onDelete: 'set null' }),
    fullName: text('full_name').notNull(),
    email: text('email').unique(),
    role: staffRole('role').notNull(),
    /** What clients see under the name, for example "Physiotherapist". */
    title: text('title').notNull(),
    /** The senior consultant: a late cancellation with them costs the higher fee (a setting). */
    senior: boolean('senior').notNull().default(false),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  // Emails are kept in lower case, so the unique rule cannot be dodged with capitals.
  (table) => [check('staff_email_lower', sql`${table.email} = lower(${table.email})`)],
).enableRLS();

/** Where each person works. The owner and marketing are not tied to branches. */
export const staffBranch = pgTable(
  'staff_branch',
  {
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.staffId, table.branchId] }),
    index('staff_branch_branch_idx').on(table.branchId),
  ],
).enableRLS();
