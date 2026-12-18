import 'server-only';
import { cache } from 'react';
import { settingsDb, type Db, type Tx } from '@/db';
import { setting } from '@/db/schema';
import {
  resolveSettings,
  SETTINGS,
  type SettingKey,
  type Settings,
  type SettingValue,
} from './registry';

/** Reads the rules from a given connection. For commands and tests. */
export async function loadSettings(db: Db | Tx): Promise<Settings> {
  const rows = await db.select({ key: setting.key, value: setting.value }).from(setting);
  return resolveSettings(Object.fromEntries(rows.map((row) => [row.key, row.value])));
}

/**
 * The rules in force, read once per request on their own connection, so a read never waits on a
 * transaction the same request has open.
 */
export const getSettings = cache(async (): Promise<Settings> => loadSettings(settingsDb()));

/** Saves one rule. The caller has already checked the person may change settings. */
export async function saveSetting<K extends SettingKey>(
  tx: Db | Tx,
  key: K,
  value: SettingValue<K>,
  staffId: string | null,
): Promise<void> {
  const checked: unknown = SETTINGS[key].schema.parse(value);
  await tx
    .insert(setting)
    .values({ key, value: checked, updatedBy: staffId })
    .onConflictDoUpdate({
      target: setting.key,
      set: { value: checked, updatedBy: staffId, updatedAt: new Date() },
    });
}
