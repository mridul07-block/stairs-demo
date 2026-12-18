import { z } from 'zod';
import { paiseFromTyped, rupees } from '@/lib/money';
import { SETTINGS, type SettingKey } from './registry';

/**
 * How each rule is shown and typed, worked out from its own entry in the registry: its check says
 * what is allowed, its unit says what kind of thing it is. Nothing here touches the database.
 */

export type SettingKind = 'number' | 'choice' | 'yesno' | 'money' | 'hour' | 'text';

export interface SettingShape {
  kind: SettingKind;
  /** The smallest and largest allowed: a count, an hour, or paise for money. */
  min?: number;
  max?: number;
  /** The only values allowed, for a rule with a short list. */
  options?: number[];
  /** The longest text allowed. */
  maxLength?: number;
}

export function settingShape(key: SettingKey): SettingShape {
  const { schema, unit } = SETTINGS[key];
  if (schema instanceof z.ZodBoolean) return { kind: 'yesno' };
  if (schema instanceof z.ZodString) return { kind: 'text', maxLength: schema.maxLength ?? 600 };
  if (schema instanceof z.ZodUnion) {
    return { kind: 'choice', options: schema.options.map((option) => option.value) };
  }
  const range = { min: schema.minValue ?? 0, max: schema.maxValue ?? 0 };
  if (unit === 'rupees') return { kind: 'money', ...range };
  if (unit.startsWith('hour of the day')) return { kind: 'hour', ...range };
  return { kind: 'number', ...range };
}

/** "8 am", "8 pm", "12 noon". 24 is the end of the day. */
export function hourWords(hour: number): string {
  if (hour === 0) return '12 midnight';
  if (hour === 24) return '12 midnight, the end of the day';
  if (hour === 12) return '12 noon';
  return `${String(((hour + 11) % 12) + 1)} ${hour < 12 ? 'am' : 'pm'}`;
}

/** "24 hours", "1 day", "80 percent". */
function counted(value: number, unit: string): string {
  const one = value === 1 && unit.endsWith('s') ? unit.slice(0, -1) : unit;
  return `${String(value)} ${one}`;
}

/** A value in plain words: "24 hours", "Yes", "₹600", "8 pm", or the text itself. */
export function valueWords(key: SettingKey, value: unknown): string {
  const { kind } = settingShape(key);
  if (kind === 'yesno') return value === true ? 'Yes' : 'No';
  if (kind === 'text') return typeof value === 'string' ? value : '';
  if (typeof value !== 'number') return '';
  if (kind === 'money') return rupees(value);
  if (kind === 'hour') return hourWords(value);
  return counted(value, SETTINGS[key].unit);
}

/** What may be typed, in plain words. Shown under the box and when a value is refused. */
export function rangeWords(key: SettingKey): string {
  const shape = settingShape(key);
  const { unit } = SETTINGS[key];
  const { min = 0, max = 0 } = shape;
  switch (shape.kind) {
    case 'yesno':
      return 'Yes or no.';
    case 'text':
      return `Up to ${String(shape.maxLength ?? 600)} letters. It cannot be left empty.`;
    case 'choice': {
      const options = (shape.options ?? []).map(String);
      const last = options.pop() ?? '';
      return `${options.join(', ')} or ${last} ${unit}.`;
    }
    case 'money':
      return `Whole rupees or rupees and paise, from ${rupees(min)} to ${rupees(max)}.`;
    case 'hour':
      return `From ${hourWords(min)} to ${hourWords(max)}.`;
    case 'number':
      return `A whole number from ${String(min)} to ${String(max)} ${unit}.`;
  }
}

/**
 * What a person typed or picked, as the value to store. Money is typed in rupees and kept in
 * paise. Anything that cannot be read comes back as it is, so the rule's own check refuses it.
 */
export function typedToValue(key: SettingKey, typed: unknown): unknown {
  const { kind } = settingShape(key);
  if (kind === 'yesno' || kind === 'text' || typeof typed !== 'string') return typed;
  if (kind === 'money') return paiseFromTyped(typed);
  const clean = typed.trim();
  return /^\d{1,9}$/.test(clean) ? Number(clean) : clean;
}

/** The stored value as it goes into the form: rupees for money, the number or text otherwise. */
export function valueToTyped(key: SettingKey, value: unknown): string | boolean {
  const { kind } = settingShape(key);
  if (kind === 'yesno') return value === true;
  if (kind === 'money') return typeof value === 'number' ? String(value / 100) : '';
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
