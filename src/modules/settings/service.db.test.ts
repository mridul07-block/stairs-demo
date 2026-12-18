import { and, desc, eq, gt, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import { auditEvent, setting, staff } from '@/db/schema';
import { lastAuditId, localTestDb, removeTestAudit } from '@/db/testing';
import { UserError } from '@/lib/result';
import { AccessDeniedError } from '@/modules/access';
import { testActor, testUser } from '@/modules/access/testing';
import { SETTING_KEYS, SETTINGS, type SettingKey } from './registry';
import { changeSetting, resetSetting, rulesList } from './service';
import { loadSettings } from './store';

/**
 * Changing a rule, against the database on this PC. Every rule the test touches is put back
 * exactly as it was found, and the lines it adds to the record of changes are removed.
 */
const local = localTestDb();

/** Rules that nothing else on this PC is likely to be reading while the test runs. */
const TOUCHED: SettingKey[] = [
  'marketing.dearer_pct',
  'fee.late_cancel_senior_paise',
  'bot.handoff_line',
  'messages.from_hour',
  'messages.until_hour',
];

describe.skipIf(!local)('rules, against the database', () => {
  const db = local?.db as Db;
  let ownerId = '';
  let auditFloor = 0;
  let found: (typeof setting.$inferSelect)[] = [];

  const lines = (key: SettingKey) =>
    db
      .select({ action: auditEvent.action, detail: auditEvent.detail, by: auditEvent.actorStaffId })
      .from(auditEvent)
      .where(
        and(
          gt(auditEvent.id, auditFloor),
          eq(auditEvent.entity, 'setting'),
          eq(auditEvent.entityId, key),
        ),
      )
      .orderBy(desc(auditEvent.id));

  beforeAll(async () => {
    const [owner] = await db.select({ id: staff.id }).from(staff).where(eq(staff.role, 'owner'));
    if (!owner) throw new Error('Fill the database first: pnpm demo:reset');
    ownerId = owner.id;
    auditFloor = await lastAuditId(db);
    found = await db.select().from(setting).where(inArray(setting.key, TOUCHED));
  });

  afterAll(async () => {
    await db.delete(setting).where(inArray(setting.key, TOUCHED));
    if (found.length > 0) await db.insert(setting).values(found);
    await removeTestAudit(db, auditFloor, 'setting', TOUCHED);
    await local?.close();
  });

  it('a changed rule is what the app reads, and the change is on record', async () => {
    const owner = testActor('owner', [], ownerId);
    const before = (await loadSettings(db))['marketing.dearer_pct'];
    const to = before === 175 ? 180 : 175;
    const changed = await changeSetting(db, owner, {
      key: 'marketing.dearer_pct',
      typed: String(to),
    });
    expect(changed.words).toBe(`${String(to)} percent`);
    expect((await loadSettings(db))['marketing.dearer_pct']).toBe(to);
    const [stored] = await db.select().from(setting).where(eq(setting.key, 'marketing.dearer_pct'));
    expect(stored?.value).toBe(to);
    expect(stored?.updatedBy).toBe(ownerId);
    const [line] = await lines('marketing.dearer_pct');
    expect(line).toEqual({ action: 'setting.change', detail: { from: before, to }, by: ownerId });
  });

  it('money is typed in rupees and kept in paise', async () => {
    const owner = testActor('owner', [], ownerId);
    const changed = await changeSetting(db, owner, {
      key: 'fee.late_cancel_senior_paise',
      typed: '1,350.50',
    });
    expect(changed.words).toBe('₹1,350.50');
    expect((await loadSettings(db))['fee.late_cancel_senior_paise']).toBe(135_050);
    const [line] = await lines('fee.late_cancel_senior_paise');
    expect(line?.detail).toMatchObject({ to: 135_050 });
  });

  it('text is trimmed and saved, and the list shows it as changed', async () => {
    const owner = testActor('owner', [], ownerId);
    await changeSetting(db, owner, { key: 'bot.handoff_line', typed: '  A person will reply.  ' });
    expect((await loadSettings(db))['bot.handoff_line']).toBe('A person will reply.');
    const groups = await rulesList(db, testUser('owner', [], ownerId));
    const rules = groups.flatMap((group) => group.rules);
    expect(rules.map((rule) => rule.key)).toEqual(SETTING_KEYS);
    const rule = rules.find((item) => item.key === 'bot.handoff_line');
    expect(rule?.words).toBe('A person will reply.');
    expect(rule?.isStart).toBe(false);
    expect(rule?.startWords).toBe(SETTINGS['bot.handoff_line'].default);
    expect(rule?.changedBy).not.toBeNull();
    expect(groups.map((group) => group.name)).toContain('WhatsApp assistant');
  });

  it('"back to the starting value" restores it and is on record too', async () => {
    const owner = testActor('owner', [], ownerId);
    await changeSetting(db, owner, { key: 'bot.handoff_line', typed: 'Another line.' });
    const back = await resetSetting(db, owner, 'bot.handoff_line');
    expect(back.words).toBe(SETTINGS['bot.handoff_line'].default);
    expect((await loadSettings(db))['bot.handoff_line']).toBe(SETTINGS['bot.handoff_line'].default);
    const [line] = await lines('bot.handoff_line');
    expect(line?.action).toBe('setting.reset');
    const rules = (await rulesList(db, testUser('owner'))).flatMap((group) => group.rules);
    expect(rules.find((rule) => rule.key === 'bot.handoff_line')?.isStart).toBe(true);
  });

  it('a value the rule does not allow is refused in plain words, and nothing is saved', async () => {
    const owner = testActor('owner', [], ownerId);
    const before = await loadSettings(db);
    const count = (await lines('marketing.dearer_pct')).length;
    for (const typed of ['90', '501', '150.5', 'lots', '']) {
      await expect(
        changeSetting(db, owner, { key: 'marketing.dearer_pct', typed }),
      ).rejects.toThrow('A whole number from 110 to 500 percent.');
    }
    await expect(
      changeSetting(db, owner, { key: 'fee.late_cancel_senior_paise', typed: '200000' }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(changeSetting(db, owner, { key: 'not.a.rule', typed: '1' })).rejects.toThrow(
      'That rule could not be found.',
    );
    expect(await loadSettings(db)).toEqual(before);
    expect(await lines('marketing.dearer_pct')).toHaveLength(count);
  });

  it('the quiet hours cannot be turned inside out', async () => {
    const owner = testActor('owner', [], ownerId);
    const before = await loadSettings(db);
    await expect(
      changeSetting(db, owner, {
        key: 'messages.from_hour',
        typed: String(before['messages.until_hour']),
      }),
    ).rejects.toThrow(/must be earlier than/);
    await expect(
      changeSetting(db, owner, {
        key: 'messages.until_hour',
        typed: String(Math.max(1, before['messages.from_hour'])),
      }),
    ).rejects.toThrow(/must be earlier than/);
    expect(await loadSettings(db)).toEqual(before);
  });

  it('only the owner may read or change the rules', async () => {
    const before = await loadSettings(db);
    for (const role of ['branch_manager', 'front_desk', 'physio', 'coach', 'marketing'] as const) {
      const actor = testActor(role, [], ownerId);
      await expect(
        changeSetting(db, actor, { key: 'marketing.dearer_pct', typed: '200' }),
      ).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(resetSetting(db, actor, 'marketing.dearer_pct')).rejects.toBeInstanceOf(
        AccessDeniedError,
      );
      await expect(rulesList(db, testUser(role))).rejects.toBeInstanceOf(AccessDeniedError);
    }
    await expect(
      changeSetting(
        db,
        { kind: 'client', clientId: ownerId },
        {
          key: 'marketing.dearer_pct',
          typed: '200',
        },
      ),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    expect(await loadSettings(db)).toEqual(before);
  });
});
