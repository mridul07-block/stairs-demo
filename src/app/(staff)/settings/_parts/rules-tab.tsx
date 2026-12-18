import Link from 'next/link';
import { appDb } from '@/db';
import { dateLabel, istDay } from '@/lib/ist';
import { hrefWith, one } from '@/lib/params';
import { can } from '@/modules/access';
import { rulesList } from '@/modules/settings';
import { Sheet } from '@/ui/sheet';
import { RuleForm } from './rule-form';
import type { TabProps } from './tab-props';

/** Every rule the app follows, in groups, each with its value now and a way to change it. */
export async function RulesTab({ user, params, path }: TabProps) {
  const groups = await rulesList(appDb(), user);
  const canEdit = can(user.role, 'settings.edit');
  const today = istDay(new Date());
  const openKey = one(params.rule);
  const open = canEdit
    ? groups.flatMap((group) => group.rules).find((rule) => rule.key === openKey)
    : undefined;
  const changed = groups.flatMap((group) => group.rules).filter((rule) => !rule.isStart).length;
  const close = hrefWith(path, params, { rule: null });
  return (
    <>
      <p className="note set-intro">
        {changed === 0
          ? 'Every rule is still at its starting value.'
          : changed === 1
            ? '1 rule has been changed from its starting value.'
            : `${String(changed)} rules have been changed from their starting values.`}{' '}
        A change takes effect straight away, for everyone.
      </p>
      {groups.map((group) => (
        <section className="panel" key={group.name}>
          <div className="panel-head">
            <h2>{group.name}</h2>
          </div>
          <ul className="set-list">
            {group.rules.map((rule) => (
              <li key={rule.key} className={rule.kind === 'text' ? 'long' : undefined}>
                <span className="set-name">{rule.label}</span>
                <strong className="set-value">{rule.words}</strong>
                <span className="set-state">
                  {rule.isStart ? null : (
                    <>
                      <span className="tag c-new">Changed</span>
                      {rule.kind === 'text' ? null : (
                        <span className="set-was">It started as {rule.startWords}</span>
                      )}
                    </>
                  )}
                </span>
                {canEdit ? (
                  <Link
                    className="btn small quiet"
                    href={hrefWith(path, params, { rule: rule.key })}
                    scroll={false}
                    aria-label={`Change: ${rule.label}`}
                  >
                    Change
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {open ? (
        <Sheet title="Change a rule" closeHref={close}>
          <RuleForm
            // A fresh form for each rule, and after each save.
            key={`${open.key} ${String(open.typed)}`}
            rule={{
              key: open.key,
              label: open.label,
              kind: open.kind,
              typed: open.typed,
              range: open.range,
              options: open.options,
              maxLength: open.maxLength,
              isStart: open.isStart,
              startWords: open.startWords,
            }}
            changed={
              open.changedAt
                ? `Last changed on ${dateLabel(istDay(open.changedAt), today)}${open.changedBy ? ` by ${open.changedBy}` : ''}.`
                : null
            }
            done={close}
          />
        </Sheet>
      ) : null}
    </>
  );
}
