'use server';

import { appDb } from '@/db';
import type { Result } from '@/lib/result';
import { attempt } from '@/modules/access';
import { changeSetting, resetSetting, type ChangedRule } from './service';

function saved(rule: ChangedRule): string {
  return rule.kind === 'text'
    ? `Saved. "${rule.label}" has new wording.`
    : `Saved. "${rule.label}" is now ${rule.words}.`;
}

/** Changes one rule. `typed` is what was typed or picked: rupees for money, true or false. */
export async function changeSettingAction(key: string, typed: string | boolean): Promise<Result> {
  return attempt(async (actor) => saved(await changeSetting(appDb(), actor, { key, typed })));
}

/** Puts one rule back to its starting value. */
export async function resetSettingAction(key: string): Promise<Result> {
  return attempt(async (actor) => {
    const rule = await resetSetting(appDb(), actor, key);
    return rule.kind === 'text'
      ? `"${rule.label}" is back to its starting wording.`
      : `"${rule.label}" is back to its starting value, ${rule.words}.`;
  });
}
