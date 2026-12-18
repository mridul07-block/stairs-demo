/**
 * Every table, one file per group (docs/development-plan.md, section 5). `pnpm db:generate` turns
 * changes here into a migration. Keep imports in these files relative: drizzle-kit reads them
 * without the app's path aliases.
 */
export * from './org';
export * from './catalogue';
export * from './clients';
export * from './scheduling';
export * from './bookings';
export * from './growth';
export * from './care';
export * from './messaging';
export * from './system';
