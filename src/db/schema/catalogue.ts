import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { timestamps } from './org';

/** What STAIRS sells: services, and packages made of services. Money is whole paise. */

export const SERVICE_KINDS = ['physio', 'massage', 'strength', 'nutrition', 'running'] as const;
/** The kind picks the colour everywhere; the name is always written beside it. */
export const serviceKind = pgEnum('service_kind', SERVICE_KINDS);

export const service = pgTable(
  'service',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Short name for code and commands, for example "physio"; never changes. */
    key: text('key').notNull().unique(),
    name: text('name').notNull(),
    kind: serviceKind('kind').notNull(),
    /** True for sessions booked with a person. False for plans that run by the calendar. */
    bookable: boolean('bookable').notNull().default(true),
    durationMin: integer('duration_min').notNull().default(60),
    /** What one unit is called in a wallet: "session", "month" or "plan". */
    unit: text('unit').notNull().default('session'),
    /** The list price of one unit. */
    pricePaise: integer('price_paise').notNull(),
    /** Tax in hundredths of a percent. 0 until STAIRS confirms what applies to each service. */
    taxBp: integer('tax_bp').notNull().default(0),
    sortOrder: integer('sort_order').notNull().default(0),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (table) => [
    check('service_price', sql`${table.pricePaise} >= 0`),
    check('service_duration', sql`${table.durationMin} between 5 and 480`),
    check('service_tax', sql`${table.taxBp} between 0 and 10000`),
  ],
).enableRLS();

export const packageType = pgTable(
  'package_type',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull().unique(),
    /**
     * Packages that are the same thing in different sizes share a family, and `familySize` says
     * how big each is (months or sessions). The builder compares them to warn about odd pricing.
     */
    family: text('family'),
    familySize: integer('family_size'),
    validityDays: integer('validity_days').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (table) => [
    check('package_type_validity', sql`${table.validityDays} between 1 and 1100`),
    check('package_type_family', sql`(${table.family} is null) = (${table.familySize} is null)`),
  ],
).enableRLS();

/**
 * One line of a package: so many units of a service for one line price. The package's price is
 * the sum of its lines and is never typed in. The price of one unit is the line price divided by
 * the quantity (their own "36 sessions for ₹12,500" does not divide evenly, so the line is what
 * we keep).
 */
export const packageTypeItem = pgTable(
  'package_type_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    packageTypeId: uuid('package_type_id')
      .notNull()
      .references(() => packageType.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => service.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    linePricePaise: integer('line_price_paise').notNull(),
  },
  (table) => [
    unique('package_type_item_once').on(table.packageTypeId, table.serviceId),
    check('package_type_item_quantity', sql`${table.quantity} between 1 and 500`),
    check('package_type_item_price', sql`${table.linePricePaise} >= 0`),
  ],
).enableRLS();
