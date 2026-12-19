'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { Result } from '@/lib/result';
import {
  phoneAsClientAction,
  phoneAsOwnerAction,
  phoneNewAction,
  sendNowAction,
} from '@/modules/messaging/actions';
import { runScheduleAction } from '@/modules/jobs/actions';
import { ActButton, Problem } from '@/ui/act';

export interface Suggested {
  clientId: string;
  name: string;
  note: string;
}

/** Choose whose phone this is: a stranger, someone from an ad, a client, or the owner. */
export function People({
  ads,
  clients,
  showOwner,
}: {
  ads: { code: string | null; name: string }[];
  clients: Suggested[];
  showOwner: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState('');
  const open = (action: () => Promise<Result<{ as: string; say?: string }>>) => {
    setProblem('');
    startTransition(async () => {
      const result = await action();
      if (!result.ok || !result.data) {
        setProblem(result.ok ? 'That did not work. Please try again.' : result.message);
        return;
      }
      const query = new URLSearchParams({ as: result.data.as });
      if (result.data.say) query.set('say', result.data.say);
      router.push(`/whatsapp?${query.toString()}`);
    });
  };
  return (
    <div className="wp-people">
      <h3>Someone new</h3>
      <div className="wp-picks">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            open(() => phoneNewAction());
          }}
        >
          <strong>A new person</strong>
          <small>Found STAIRS on their own and writes for the first time</small>
        </button>
        {ads.map((item) => (
          <button
            key={item.code}
            type="button"
            disabled={pending}
            onClick={() => {
              open(() => phoneNewAction(item.code ?? undefined));
            }}
          >
            <strong>Tapped the ad “{item.name}”</strong>
            <small>Sample ad. The lead is marked as simulated.</small>
          </button>
        ))}
      </div>
      {clients.length > 0 ? (
        <>
          <h3>A client</h3>
          <div className="wp-picks">
            {clients.map((item) => (
              <button
                key={item.clientId}
                type="button"
                disabled={pending}
                onClick={() => {
                  open(() => phoneAsClientAction(item.clientId));
                }}
              >
                <strong>{item.name}</strong>
                <small>{item.note}</small>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {showOwner ? (
        <>
          <h3>The owner</h3>
          <div className="wp-picks">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                open(() => phoneAsOwnerAction());
              }}
            >
              <strong>The owner’s phone</strong>
              <small>Where the evening summary arrives</small>
            </button>
          </div>
        </>
      ) : null}
      <Problem text={problem} />
    </div>
  );
}

const CLIENT_SENDS = [
  ['visit_reminder', 'Visit reminder'],
  ['sessions_low', 'Few sessions left'],
  ['package_ending', 'Package ends soon'],
  ['missed_you', 'We miss you'],
] as const;

/** Send a timed message to this phone now, without waiting for its hour. */
export function SendNow({
  as,
  isOwner,
  isClient,
  mayRunSchedule,
  only,
}: {
  as: string;
  isOwner: boolean;
  isClient: boolean;
  /** Show only these messages (the demo showcase picks the ones that fit its scene). */
  only?: readonly string[];
  /** Only the owner may run every branch's timed messages by hand. */
  mayRunSchedule: boolean;
}) {
  if (!isOwner && !isClient) {
    return (
      <p className="note">
        Timed messages go to clients. This person is not one yet: book a first visit on the phone
        and these appear.
      </p>
    );
  }
  return (
    <div className="actions wp-sends">
      {isOwner ? (
        <ActButton className="btn quiet" action={sendNowAction.bind(null, as, 'day_summary')}>
          Evening summary
        </ActButton>
      ) : (
        CLIENT_SENDS.filter(([key]) => !only || only.includes(key)).map(([key, label]) => (
          <ActButton key={key} className="btn quiet" action={sendNowAction.bind(null, as, key)}>
            {label}
          </ActButton>
        ))
      )}
      {mayRunSchedule ? (
        <ActButton className="btn quiet" action={runScheduleAction}>
          Run the schedule now
        </ActButton>
      ) : null}
    </div>
  );
}
