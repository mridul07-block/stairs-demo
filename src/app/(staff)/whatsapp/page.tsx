import type { Metadata } from 'next';
import Link from 'next/link';
import { appDb } from '@/db';
import { serverEnv } from '@/lib/env';
import { clock, dateLabel, istDay, relativeDay } from '@/lib/ist';
import { one, type SearchParams } from '@/lib/params';
import { AccessDeniedError, can, requireAction } from '@/modules/access';
import { isPhoneId, phoneAds, phoneChat, phoneLateVisit } from '@/modules/messaging';
import { currentBranch } from '@/modules/org';
import { packageBoard } from '@/modules/packages';
import { PageHead } from '@/ui/page-head';
import { People, SendNow, type Suggested } from './_parts/people';
import { Phone } from './_parts/phone';

export const metadata: Metadata = { title: 'WhatsApp test phone' };

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/** A few clients worth trying on the phone: one with a visit coming, one ending, one gone quiet. */
async function suggested(branchId: string, today: string): Promise<Suggested[]> {
  const db = appDb();
  const user = await requireAction('leads.work');
  if (!can(user.role, 'packages.view')) return [];
  const picks: Suggested[] = [];
  const seen = new Set<string>();
  const add = (row: { clientId: string; clientName: string } | undefined, note: string) => {
    if (!row || seen.has(row.clientId)) return;
    seen.add(row.clientId);
    picks.push({ clientId: row.clientId, name: row.clientName, note });
  };
  const late = await phoneLateVisit(db, user, branchId);
  if (late) {
    const day = lowerFirst(relativeDay(istDay(late.startsAt), today));
    add(late, `Visit ${day} at ${clock(late.startsAt)}: changing it now shows the fee`);
  }
  const active = await packageBoard(db, user, { branchId, tab: 'active', today, limit: 60 });
  const coming = active.rows.find((row) => row.nextVisit !== null && row.left > 2);
  add(
    coming,
    coming?.nextVisit
      ? `${String(coming.left)} sessions left, next visit ${dateLabel(coming.nextVisit, today)}`
      : '',
  );
  const low = active.rows.find((row) => row.left > 0 && row.left <= 2 && row.left < row.total);
  add(low, low ? `Only ${String(low.left)} of ${String(low.total)} sessions left` : '');
  const ending = await packageBoard(db, user, { branchId, tab: 'ending', today, limit: 10 });
  const soon = ending.rows.find((row) => row.left > 0 && !seen.has(row.clientId));
  add(
    soon,
    soon ? `Package ends ${dateLabel(soon.expiresOn, today)}, ${String(soon.left)} left` : '',
  );
  const quiet = await packageBoard(db, user, { branchId, tab: 'quiet', today, limit: 10 });
  const gone = quiet.rows.find((row) => !seen.has(row.clientId));
  add(
    gone,
    gone?.lastVisit
      ? `Gone quiet: last came ${dateLabel(gone.lastVisit, today)}, ${String(gone.left)} left`
      : 'Gone quiet, with sessions left',
  );
  return picks;
}

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('leads.work');
  const params = await searchParams;
  const db = appDb();
  const today = istDay(new Date());
  const asked = one(params.as);
  // A phone this person may not hold (another branch's client, the owner's) is simply not opened.
  const chat =
    asked && isPhoneId(asked)
      ? await phoneChat(db, user, asked).catch((error: unknown) => {
          if (error instanceof AccessDeniedError) return null;
          throw error;
        })
      : null;
  const branch = await currentBranch(user);
  const ads = await phoneAds(db, user);
  const clients = branch ? await suggested(branch.id, today) : [];
  const connected = Boolean(serverEnv().WHATSAPP_PHONE_NUMBER_ID);

  return (
    <>
      <PageHead
        title="WhatsApp test phone"
        sub="Try the whole WhatsApp journey here. It runs the same steps as a real phone, and nothing is sent to anyone."
        side={
          <Link className="btn quiet" href="/leads">
            Open Leads
          </Link>
        }
      />
      <div className="wp-layout">
        <div className="wp-stage">
          {chat ? (
            <Phone
              key={chat.as}
              chat={chat}
              firstWords={chat.chatId ? '' : (one(params.say) ?? '')}
            />
          ) : (
            <div className="panel wp-none">
              <h2>Choose whose phone this is</h2>
              <p className="note">
                Pick a new person, someone who tapped an ad, or a client. Then write to STAIRS as
                they would.
              </p>
            </div>
          )}
        </div>
        <div className="wp-side">
          <section className="panel">
            <div className="panel-head">
              <h2>Whose phone is this?</h2>
            </div>
            <People ads={ads} clients={clients} showOwner={user.role === 'owner'} />
          </section>
          {chat ? (
            <section className="panel">
              <div className="panel-head">
                <h2>Send a timed message now</h2>
              </div>
              <p className="note">
                Reminders and nudges normally go out on their own at the right hour. Here you can
                send one straight away to see it.
              </p>
              <SendNow
                as={chat.as}
                isOwner={chat.isOwner}
                isClient={chat.clientId !== null}
                mayRunSchedule={can(user.role, 'settings.edit')}
              />
            </section>
          ) : null}
          {chat?.chatId ? (
            <section className="panel">
              <div className="panel-head">
                <h2>What the team sees</h2>
              </div>
              <p className="note">
                {chat.state === 'bot'
                  ? 'The assistant is answering this chat.'
                  : 'A team member is answering this chat. The assistant stays quiet.'}
              </p>
              <ul className="wp-links">
                {chat.leadId ? (
                  <li>
                    <Link className="link" href={`/leads?lead=${chat.leadId}`}>
                      Open this chat in Leads
                    </Link>
                  </li>
                ) : null}
                {chat.clientId ? (
                  <li>
                    <Link className="link" href={`/clients/${chat.clientId}`}>
                      Open their client page
                    </Link>
                  </li>
                ) : null}
                <li>
                  <Link className="link" href="/calendar">
                    Open the calendar
                  </Link>
                </li>
              </ul>
            </section>
          ) : null}
          <p className="note">
            {connected
              ? 'A real WhatsApp number is connected. Real phones get the same answers.'
              : 'No real WhatsApp number is connected yet. Until it is, this test phone is the way to try it.'}
          </p>
        </div>
      </div>
    </>
  );
}
