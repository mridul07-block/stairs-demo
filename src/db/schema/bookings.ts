import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { packageType, service } from './catalogue';
import { client } from './clients';
import { branch, staff, timestamps } from './org';

/**
 * Visits, packages, credits and money. They sit in one file because they point at each other.
 * The database itself refuses two live visits for one person at one time, any change to a
 * credit line, and a second hold, use or release for the same visit (see the "rules" migration).
 */

export const APPOINTMENT_STATUSES = [
  'booked',
  'arrived',
  'in_session',
  'done',
  'cancelled',
  'no_show',
] as const;
export const appointmentStatus = pgEnum('appointment_status', APPOINTMENT_STATUSES);

export const APPOINTMENT_SOURCES = ['desk', 'whatsapp', 'sample'] as const;
export const appointmentSource = pgEnum('appointment_source', APPOINTMENT_SOURCES);

/** A package a client bought. Its price and name are kept as sold, whatever changes later. */
export const clientPackage = pgTable(
  'client_package',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'restrict' }),
    packageTypeId: uuid('package_type_id')
      .notNull()
      .references(() => packageType.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    pricePaise: integer('price_paise').notNull(),
    soldBy: uuid('sold_by').references(() => staff.id, { onDelete: 'set null' }),
    soldAt: timestamp('sold_at', { withTimezone: true }).notNull().defaultNow(),
    /** Days in India. The last day it can be used is `expiresOn`. */
    startsOn: date('starts_on').notNull(),
    expiresOn: date('expires_on').notNull(),
    ...timestamps,
  },
  (table) => [
    check('client_package_price', sql`${table.pricePaise} >= 0`),
    check('client_package_dates', sql`${table.expiresOn} >= ${table.startsOn}`),
    index('client_package_client_idx').on(table.clientId),
    index('client_package_expiry_idx').on(table.expiresOn),
    index('client_package_branch_idx').on(table.branchId, table.soldAt),
    index('client_package_type_idx').on(table.packageTypeId),
    // So a visit can point at "this package of this client" and nobody else's.
    unique('client_package_of_client').on(table.id, table.clientId),
  ],
).enableRLS();

export const appointment = pgTable(
  'appointment',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'restrict' }),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'restrict' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'restrict' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => service.id, { onDelete: 'restrict' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: appointmentStatus('status').notNull().default('booked'),
    source: appointmentSource('source').notNull().default('desk'),
    firstVisit: boolean('first_visit').notNull().default(false),
    /** The package whose credit this visit holds. Empty: the visit is paid for on its own. */
    clientPackageId: uuid('client_package_id').references(() => clientPackage.id, {
      onDelete: 'restrict',
    }),
    /** The list price when it was booked; what is owed when no package covers it. */
    pricePaise: integer('price_paise').notNull(),
    arrivedAt: timestamp('arrived_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    /** Who booked it at the desk. Empty for WhatsApp and sample data. */
    createdBy: uuid('created_by').references(() => staff.id, { onDelete: 'set null' }),
    /** Set by the database on every change, so open calendars can ask "anything new?". */
    changeNo: bigint('change_no', { mode: 'number' }).notNull().default(0),
    ...timestamps,
  },
  (table) => [
    check('appointment_range', sql`${table.endsAt} > ${table.startsAt}`),
    check('appointment_price', sql`${table.pricePaise} >= 0`),
    // The status and its times always agree.
    check(
      'appointment_cancel_time',
      sql`(${table.status} = 'cancelled') = (${table.cancelledAt} is not null)`,
    ),
    check(
      'appointment_arrive_time',
      sql`${table.status} not in ('arrived', 'in_session', 'done') or ${table.arrivedAt} is not null`,
    ),
    check(
      'appointment_finish_time',
      sql`${table.status} <> 'done' or ${table.finishedAt} is not null`,
    ),
    // A visit can only use a package that belongs to its own client.
    foreignKey({
      name: 'appointment_own_package_fk',
      columns: [table.clientPackageId, table.clientId],
      foreignColumns: [clientPackage.id, clientPackage.clientId],
    }).onDelete('restrict'),
    unique('appointment_with_package').on(table.id, table.clientPackageId),
    index('appointment_service_idx').on(table.serviceId),
    index('appointment_branch_time_idx').on(table.branchId, table.startsAt),
    index('appointment_staff_time_idx').on(table.staffId, table.startsAt),
    index('appointment_client_time_idx').on(table.clientId, table.startsAt),
    index('appointment_branch_change_idx').on(table.branchId, table.changeNo),
    index('appointment_package_idx').on(table.clientPackageId),
  ],
).enableRLS();

/** A time kept for a few minutes while someone finishes booking it on WhatsApp. */
export const slotHold = pgTable(
  'slot_hold',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** Who holds it, for example a WhatsApp form session. Their own hold never blocks them. */
    holder: text('holder').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('slot_hold_range', sql`${table.endsAt} > ${table.startsAt}`),
    index('slot_hold_staff_idx').on(table.staffId, table.startsAt),
    index('slot_hold_holder_idx').on(table.holder),
    index('slot_hold_expiry_idx').on(table.expiresAt),
  ],
).enableRLS();

export const CREDIT_KINDS = ['grant', 'hold', 'release', 'use', 'adjust'] as const;
export const creditKind = pgEnum('credit_kind', CREDIT_KINDS);

/**
 * The credit ledger. Lines are only ever added. Sessions left for a service in a package is the
 * sum of `delta`: a sale grants +n, a booking holds -1, a cancellation releases +1, and a
 * finished session or no-show uses the held one (0, the hold is not given back).
 */
export const creditEntry = pgTable(
  'credit_entry',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    clientPackageId: uuid('client_package_id')
      .notNull()
      .references(() => clientPackage.id, { onDelete: 'restrict' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => service.id, { onDelete: 'restrict' }),
    kind: creditKind('kind').notNull(),
    delta: integer('delta').notNull(),
    appointmentId: uuid('appointment_id').references(() => appointment.id, {
      onDelete: 'restrict',
    }),
    /** Needed for a waiver or an adjustment: why, in the person's words. */
    reason: text('reason'),
    /** Lines are never changed, so a person named on one is switched off, never deleted. */
    actorStaffId: uuid('actor_staff_id').references(() => staff.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'credit_entry_delta',
      sql`(${table.kind} = 'grant' and ${table.delta} > 0)
        or (${table.kind} = 'hold' and ${table.delta} = -1)
        or (${table.kind} = 'release' and ${table.delta} = 1)
        or (${table.kind} = 'use' and ${table.delta} = 0)
        or (${table.kind} = 'adjust' and ${table.delta} <> 0 and ${table.reason} is not null)`,
    ),
    check(
      'credit_entry_visit',
      sql`(${table.kind} in ('hold', 'release', 'use')) = (${table.appointmentId} is not null)`,
    ),
    // A line for a visit belongs to the same package the visit is booked against.
    foreignKey({
      name: 'credit_entry_visit_package_fk',
      columns: [table.appointmentId, table.clientPackageId],
      foreignColumns: [appointment.id, appointment.clientPackageId],
    }).onDelete('restrict'),
    index('credit_entry_balance_idx').on(table.clientPackageId, table.serviceId),
    index('credit_entry_appointment_idx').on(table.appointmentId),
    index('credit_entry_service_idx').on(table.serviceId),
    // A visit holds one credit once, and that credit is used or released once.
    uniqueIndex('credit_entry_one_hold')
      .on(table.appointmentId)
      .where(sql`${table.kind} = 'hold'`),
    uniqueIndex('credit_entry_one_end')
      .on(table.appointmentId)
      .where(sql`${table.kind} in ('use', 'release')`),
  ],
).enableRLS();

export const FEE_KINDS = ['late_cancel', 'no_show'] as const;
export const feeKind = pgEnum('fee_kind', FEE_KINDS);
export const FEE_STATUSES = ['due', 'paid', 'waived'] as const;
export const feeStatus = pgEnum('fee_status', FEE_STATUSES);

export const fee = pgTable(
  'fee',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'restrict' }),
    appointmentId: uuid('appointment_id')
      .notNull()
      .unique()
      .references(() => appointment.id, { onDelete: 'restrict' }),
    kind: feeKind('kind').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    status: feeStatus('status').notNull().default('due'),
    waivedBy: uuid('waived_by').references(() => staff.id, { onDelete: 'set null' }),
    waiveReason: text('waive_reason'),
    settledAt: timestamp('settled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('fee_amount', sql`${table.amountPaise} > 0`),
    check('fee_settled', sql`(${table.status} = 'due') = (${table.settledAt} is null)`),
    check(
      'fee_waiver',
      sql`${table.status} <> 'waived' or (${table.waivedBy} is not null and ${table.waiveReason} is not null)`,
    ),
    index('fee_client_idx').on(table.clientId),
    index('fee_branch_status_idx').on(table.branchId, table.status),
  ],
).enableRLS();

export const PAYMENT_METHODS = ['upi', 'card', 'cash', 'link'] as const;
export const paymentMethod = pgEnum('payment_method', PAYMENT_METHODS);

/** Money received. In the demo no real money moves; a "link" payment is marked simulated. */
export const payment = pgTable(
  'payment',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'restrict' }),
    clientPackageId: uuid('client_package_id').references(() => clientPackage.id, {
      onDelete: 'restrict',
    }),
    appointmentId: uuid('appointment_id').references(() => appointment.id, {
      onDelete: 'restrict',
    }),
    feeId: uuid('fee_id').references(() => fee.id, { onDelete: 'restrict' }),
    amountPaise: integer('amount_paise').notNull(),
    method: paymentMethod('method').notNull(),
    simulated: boolean('simulated').notNull().default(false),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    receivedBy: uuid('received_by').references(() => staff.id, { onDelete: 'set null' }),
  },
  (table) => [
    check('payment_amount', sql`${table.amountPaise} > 0`),
    check(
      'payment_for_one_thing',
      sql`num_nonnulls(${table.clientPackageId}, ${table.appointmentId}, ${table.feeId}) = 1`,
    ),
    index('payment_branch_time_idx').on(table.branchId, table.receivedAt),
    index('payment_client_idx').on(table.clientId),
    index('payment_package_idx').on(table.clientPackageId),
    index('payment_appointment_idx').on(table.appointmentId),
    index('payment_fee_idx').on(table.feeId),
  ],
).enableRLS();
