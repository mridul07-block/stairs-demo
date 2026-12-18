import { sql } from 'drizzle-orm';
import {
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
import { client } from './clients';
import { lead } from './growth';
import { staff } from './org';

/** WhatsApp: who we talk to, every message in and out, and the forms in progress. */

export const CONVERSATION_STATES = ['bot', 'staff', 'closed'] as const;
export const conversationState = pgEnum('conversation_state', CONVERSATION_STATES);

export const conversation = pgTable(
  'conversation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Meta's ID for the person. Phone numbers can be hidden, so this is the main key. */
    waUserId: text('wa_user_id').unique(),
    phone: text('phone').unique(),
    displayName: text('display_name'),
    clientId: uuid('client_id').references(() => client.id, { onDelete: 'set null' }),
    leadId: uuid('lead_id').references(() => lead.id, { onDelete: 'set null' }),
    /** "staff": a person has taken over and the bot stays quiet. */
    state: conversationState('state').notNull().default('bot'),
    assignedStaffId: uuid('assigned_staff_id').references(() => staff.id, {
      onDelete: 'set null',
    }),
    /** Where the bot is in a short exchange, for example which qualifying question is open. */
    step: jsonb('step'),
    /** We may write freely for 24 hours after the person's last message; after that, templates. */
    lastInboundAt: timestamp('last_inbound_at', { withTimezone: true }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    unread: integer('unread').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('conversation_someone', sql`num_nonnulls(${table.waUserId}, ${table.phone}) >= 1`),
    check('conversation_unread', sql`${table.unread} >= 0`),
    index('conversation_recent_idx').on(table.lastMessageAt),
    index('conversation_client_idx').on(table.clientId),
    index('conversation_lead_idx').on(table.leadId),
  ],
).enableRLS();

export const MESSAGE_DIRECTIONS = ['in', 'out'] as const;
export const messageDirection = pgEnum('message_direction', MESSAGE_DIRECTIONS);

export const MESSAGE_STATUSES = [
  'received',
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'not_configured',
] as const;
export const messageStatus = pgEnum('message_status', MESSAGE_STATUSES);

export const message = pgTable(
  'message',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    direction: messageDirection('direction').notNull(),
    /** "text", "buttons", "list", "form", "template", "location". */
    kind: text('kind').notNull().default('text'),
    /** What a person reading the chat sees. */
    body: text('body').notNull(),
    /** What was sent to or received from Meta, for buttons, forms and templates. */
    payload: jsonb('payload'),
    /** Meta's message ID. One message is stored once, however often Meta repeats it. */
    waMessageId: text('wa_message_id').unique(),
    status: messageStatus('status').notNull(),
    /** Why a send failed, shown in the chat and on the lead. */
    error: text('error'),
    sentByStaffId: uuid('sent_by_staff_id').references(() => staff.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('message_conversation_idx').on(table.conversationId, table.createdAt)],
).enableRLS();

/** Every webhook delivery, kept once by its own key, so a repeat is recognised and skipped. */
export const whatsappEvent = pgTable(
  'whatsapp_event',
  {
    key: text('key').primaryKey(),
    kind: text('kind').notNull(),
    payload: jsonb('payload').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    error: text('error'),
  },
  (table) => [
    index('whatsapp_event_pending_idx')
      .on(table.receivedAt)
      .where(sql`${table.processedAt} is null`),
  ],
).enableRLS();

/** A booking or change form open inside WhatsApp. */
export const flowSession = pgTable(
  'flow_session',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The `flow_token` Meta sends back with every screen of the form. */
    token: text('token').notNull().unique(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    /** What has been chosen so far. */
    data: jsonb('data')
      .notNull()
      .default(sql`'{}'::jsonb`),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('flow_session_conversation_idx').on(table.conversationId)],
).enableRLS();

/** The messages we send outside the 24 hour window, as approved by Meta. */
export const messageTemplate = pgTable('message_template', {
  key: text('key').primaryKey(),
  /** The name registered with Meta. */
  metaName: text('meta_name').notNull(),
  language: text('language').notNull().default('en'),
  body: text('body').notNull(),
  /** "local" until uploaded; then Meta's own status. */
  status: text('status').notNull().default('local'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();
