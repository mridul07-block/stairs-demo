import { sql } from 'drizzle-orm';
import { check, index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { branch, timestamps } from './org';

export const CLIENT_SOURCES = [
  'meta_ad',
  'google',
  'instagram',
  'whatsapp',
  'referral',
  'walk_in',
] as const;
export const clientSource = pgEnum('client_source', CLIENT_SOURCES);

export const client = pgTable(
  'client',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fullName: text('full_name').notNull(),
    /** With country code, for example +919800000000. Optional: Meta can hide numbers. */
    phone: text('phone').unique(),
    /** Meta's own ID for the person on WhatsApp, when they have written to us. */
    waUserId: text('wa_user_id').unique(),
    homeBranchId: uuid('home_branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'restrict' }),
    source: clientSource('source').notNull().default('walk_in'),
    /** One line on why they come, for example "Left knee pain, runner". Health data. */
    need: text('need'),
    ...timestamps,
  },
  (table) => [
    check('client_phone_format', sql`${table.phone} ~ '^\\+[1-9][0-9]{7,14}$'`),
    index('client_branch_idx').on(table.homeBranchId),
    index('client_name_idx').on(sql`lower(${table.fullName})`),
  ],
).enableRLS();

export const CLIENT_LINK_PURPOSES = ['intake', 'plan'] as const;
export const clientLinkPurpose = pgEnum('client_link_purpose', CLIENT_LINK_PURPOSES);

/** A private page for a client, opened by a link with a secret in it. No login. */
export const clientLink = pgTable(
  'client_link',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'cascade' }),
    purpose: clientLinkPurpose('purpose').notNull(),
    /** Only a hash of the secret is kept, so the table cannot be used to open anyone's page. */
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('client_link_client_idx').on(table.clientId)],
).enableRLS();
