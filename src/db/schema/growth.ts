import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { client } from './clients';
import { branch, staff, timestamps } from './org';

/** Ads and leads. Ad figures use Meta's own field names, so real ones can replace the sample. */

export const campaign = pgTable('campaign', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  /** Meta's campaign ID once a real ad account is connected. */
  metaId: text('meta_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export const ad = pgTable(
  'ad',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaign.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Meta's ad ID (`source_id` on a click-to-WhatsApp message). */
    metaId: text('meta_id').unique(),
    /** Short code in the demo's QR link, standing in for a real ad click. */
    code: text('code').notNull().unique(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('ad_campaign_idx').on(table.campaignId)],
).enableRLS();

/** One day of one ad, as Meta's Insights reports it. */
export const adDay = pgTable(
  'ad_day',
  {
    adId: uuid('ad_id')
      .notNull()
      .references(() => ad.id, { onDelete: 'cascade' }),
    dateStart: date('date_start').notNull(),
    /** Meta reports spend in the account's currency; we keep whole paise. */
    spendPaise: bigint('spend_paise', { mode: 'number' }).notNull(),
    impressions: integer('impressions').notNull(),
    clicks: integer('clicks').notNull(),
    /** Meta's `onsite_conversion.messaging_conversation_started_7d`. */
    conversationsStarted: integer('conversations_started').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.adId, table.dateStart] }),
    check(
      'ad_day_not_negative',
      sql`${table.spendPaise} >= 0 and ${table.impressions} >= 0 and ${table.clicks} >= 0 and ${table.conversationsStarted} >= 0`,
    ),
    index('ad_day_date_idx').on(table.dateStart),
  ],
).enableRLS();

export const LEAD_STAGES = ['new', 'qualified', 'booked', 'came_in', 'bought', 'lost'] as const;
export const leadStage = pgEnum('lead_stage', LEAD_STAGES);

export const LEAD_SOURCES = [
  'meta_ad',
  'google',
  'instagram',
  'whatsapp',
  'referral',
  'walk_in',
] as const;
export const leadSource = pgEnum('lead_source', LEAD_SOURCES);

/**
 * Someone who asked about STAIRS. Holds no health answers: only what they want (a service), the
 * branch, how soon and whether they have been before. Marketing may read every column here.
 */
export const lead = pgTable(
  'lead',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fullName: text('full_name'),
    phone: text('phone'),
    waUserId: text('wa_user_id'),
    branchId: uuid('branch_id').references(() => branch.id, { onDelete: 'set null' }),
    stage: leadStage('stage').notNull().default('new'),
    source: leadSource('source').notNull(),
    adId: uuid('ad_id').references(() => ad.id, { onDelete: 'set null' }),
    /** Meta's click ID on a click-to-WhatsApp message; can be empty. */
    ctwaClid: text('ctwa_clid'),
    /** True when the ad click came from the demo's QR code, not from Meta. */
    simulated: boolean('simulated').notNull().default(false),
    /** The four qualifying answers. */
    wants: text('wants'),
    howSoon: text('how_soon'),
    beenBefore: boolean('been_before'),
    /** One line written by the bot from those answers. */
    summary: text('summary'),
    clientId: uuid('client_id').references(() => client.id, { onDelete: 'set null' }),
    assignedStaffId: uuid('assigned_staff_id').references(() => staff.id, { onDelete: 'set null' }),
    firstMessageAt: timestamp('first_message_at', { withTimezone: true }).notNull().defaultNow(),
    /** When a person or the bot first answered, for "how fast do we reply". */
    firstReplyAt: timestamp('first_reply_at', { withTimezone: true }),
    lostReason: text('lost_reason'),
    ...timestamps,
  },
  (table) => [
    check('lead_reply_after_message', sql`${table.firstReplyAt} >= ${table.firstMessageAt}`),
    index('lead_stage_idx').on(table.stage, table.firstMessageAt),
    index('lead_branch_idx').on(table.branchId),
    index('lead_ad_idx').on(table.adId),
    index('lead_client_idx').on(table.clientId),
    index('lead_phone_idx').on(table.phone),
    index('lead_wa_user_idx').on(table.waUserId),
  ],
).enableRLS();
