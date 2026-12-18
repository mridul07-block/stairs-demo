import 'server-only';
import { eq } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { setting, staff } from '@/db/schema';
import { UserError } from '@/lib/result';
import {
  actorStaffId,
  assertActor,
  assertCan,
  type Actor,
  type CurrentUser,
} from '@/modules/access';
import { audit } from '@/modules/audit';
import {
  hourWords,
  rangeWords,
  settingShape,
  typedToValue,
  valueToTyped,
  valueWords,
  type SettingKind,
} from './describe';
import { resolveSettings, SETTING_KEYS, SETTINGS, type SettingKey } from './registry';
import { loadSettings, saveSetting } from './store';

/** The Rules screen: every rule as the owner reads it, and the one way a rule is changed. */

export interface RuleRow {
  key: SettingKey;
  label: string;
  kind: SettingKind;
  /** The value in force, in plain words. */
  words: string;
  /** The same value as it goes into the form: rupees for money. */
  typed: string | boolean;
  /** True while it is still the value the app started with. */
  isStart: boolean;
  startWords: string;
  /** What may be typed, in plain words. */
  range: string;
  /** For a rule picked from a short list: each value and how it reads. */
  options: { value: string; label: string }[];
  maxLength: number | null;
  changedAt: Date | null;
  changedBy: string | null;
}

export interface RuleGroup {
  name: string;
  rules: RuleRow[];
}

function isKey(key: unknown): key is SettingKey {
  return typeof key === 'string' && (SETTING_KEYS as string[]).includes(key);
}

function optionsOf(key: SettingKey): { value: string; label: string }[] {
  const shape = settingShape(key);
  if (shape.kind === 'choice') {
    return (shape.options ?? []).map((value) => ({
      value: String(value),
      label: valueWords(key, value),
    }));
  }
  if (shape.kind === 'hour') {
    const hours: { value: string; label: string }[] = [];
    for (let hour = shape.min ?? 0; hour <= (shape.max ?? 23); hour += 1) {
      hours.push({ value: String(hour), label: hourWords(hour) });
    }
    return hours;
  }
  return [];
}

/** Every rule, grouped as the registry groups them, with the value in force. */
export async function rulesList(db: Db | Tx, user: CurrentUser): Promise<RuleGroup[]> {
  assertCan(user, 'settings.view');
  const rows = await db
    .select({
      key: setting.key,
      value: setting.value,
      updatedAt: setting.updatedAt,
      updatedBy: staff.fullName,
    })
    .from(setting)
    .leftJoin(staff, eq(staff.id, setting.updatedBy));
  const stored = new Map(rows.map((row) => [row.key, row]));
  const now = resolveSettings(Object.fromEntries(rows.map((row) => [row.key, row.value])));
  const groups: RuleGroup[] = [];
  for (const key of SETTING_KEYS) {
    const definition = SETTINGS[key];
    const value = now[key];
    const row = stored.get(key);
    const rule: RuleRow = {
      key,
      label: definition.label,
      kind: settingShape(key).kind,
      words: valueWords(key, value),
      typed: valueToTyped(key, value),
      isStart: value === definition.default,
      startWords: valueWords(key, definition.default),
      range: rangeWords(key),
      options: optionsOf(key),
      maxLength: settingShape(key).maxLength ?? null,
      changedAt: row?.updatedAt ?? null,
      changedBy: row?.updatedBy ?? null,
    };
    const group = groups.find((item) => item.name === definition.group);
    if (group) group.rules.push(rule);
    else groups.push({ name: definition.group, rules: [rule] });
  }
  return groups;
}

export interface ChangedRule {
  key: SettingKey;
  label: string;
  kind: SettingKind;
  /** The new value in plain words. */
  words: string;
}

async function store(
  db: Db,
  actor: Actor,
  key: SettingKey,
  candidate: unknown,
  action: 'setting.change' | 'setting.reset',
): Promise<ChangedRule> {
  const definition = SETTINGS[key];
  const parsed = definition.schema.safeParse(candidate);
  if (!parsed.success) {
    throw new UserError(`That value is not allowed here. ${rangeWords(key)}`);
  }
  const value = parsed.data;
  await db.transaction(async (tx) => {
    const before = await loadSettings(tx);
    const after = { ...before, [key]: value };
    // The two ends of the quiet hours are separate rules, so they are checked together here.
    if (after['messages.from_hour'] >= after['messages.until_hour']) {
      throw new UserError(
        `Messages would never be sent: "${SETTINGS['messages.from_hour'].label}" (${hourWords(after['messages.from_hour'])}) must be earlier than "${SETTINGS['messages.until_hour'].label}" (${hourWords(after['messages.until_hour'])}).`,
      );
    }
    await saveSetting(tx, key, value, actorStaffId(actor));
    await audit(tx, actor, action, 'setting', key, { from: before[key], to: value });
  });
  return {
    key,
    label: definition.label,
    kind: settingShape(key).kind,
    words: valueWords(key, value),
  };
}

/**
 * Changes one rule. `typed` is what the person typed or picked (rupees for money); it is checked
 * with the rule's own check from the registry, saved, and written to the record of changes.
 */
export async function changeSetting(
  db: Db,
  actor: Actor,
  input: { key: string; typed: unknown },
): Promise<ChangedRule> {
  assertActor(actor, 'settings.edit');
  if (!isKey(input.key)) throw new UserError('That rule could not be found.');
  return store(db, actor, input.key, typedToValue(input.key, input.typed), 'setting.change');
}

/** Puts one rule back to the value the app started with. */
export async function resetSetting(db: Db, actor: Actor, key: string): Promise<ChangedRule> {
  assertActor(actor, 'settings.edit');
  if (!isKey(key)) throw new UserError('That rule could not be found.');
  return store(db, actor, key, SETTINGS[key].default, 'setting.reset');
}
