import type { Metadata } from 'next';
import Link from 'next/link';
import { appDb } from '@/db';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { can, requireAction } from '@/modules/access';
import {
  leadBoard,
  leadSources,
  marketingBoard,
  periodOf,
  PERIODS,
  replySpeed,
  stageOf,
  waitingLeads,
} from '@/modules/leads';
import { branchesFor, currentBranch } from '@/modules/org';
import { PageHead } from '@/ui/page-head';
import { LeadBoard } from './_parts/board';
import { LeadCharts } from './_parts/charts';
import { LeadSheet } from './_parts/lead-sheet';
import { WaitingList } from './_parts/waiting';

export const metadata: Metadata = { title: 'Leads' };

const ALL = 'all';

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('leads.view');
  const params = await searchParams;
  const path = '/leads';
  const branches = await branchesFor(user);
  // The top bar has a branch picker for everyone who works in branches (see the staff layout).
  // Marketing has none, so here they start on every branch and pick one from the chips.
  const hasPicker = can(user.role, 'calendar.view');
  const anyBranch = user.role === 'owner' || user.role === 'marketing';
  const asked = one(params.branch);
  // `home` is the branch chosen in the top bar; `branch` is the one shown, or null for all.
  const home = hasPicker ? await currentBranch(user) : null;
  if (hasPicker && !home) {
    return <PageHead title="Leads" sub="You are not linked to a branch yet. Ask the owner." />;
  }
  const branch = hasPicker
    ? asked === ALL && anyBranch
      ? null
      : home
    : (branches.find((item) => item.slug === asked) ?? null);
  const scope = { branchId: branch?.id ?? null };
  const days = periodOf(one(params.days));
  const more = stageOf(one(params.more));
  const shown = stageOf(one(params.stage)) ?? 'new';
  const works = can(user.role, 'leads.work');
  const openLead = works ? one(params.lead) : undefined;
  const now = new Date();
  const db = appDb();

  // Marketing gets its own, narrower board: name, source, ad and stage, and no chats.
  const board = works
    ? await leadBoard(db, user, scope, { days, more }, now)
    : await marketingBoard(db, user, scope, { days, more }, now);
  const waiting = works ? await waitingLeads(db, user, scope, { limit: 8 }, now) : null;
  const sources = board.total > 0 ? await leadSources(db, user, scope, { days }, now) : [];
  const speed = board.total > 0 ? await replySpeed(db, user, scope, { days }, now) : null;
  const period = `Last ${days} days`;
  const where = branch ? branch.name : 'All branches';

  const branchChips = !hasPicker
    ? [
        { key: ALL, name: 'All branches', value: null },
        ...branches.map((item) => ({ key: item.slug, name: item.name, value: item.slug })),
      ]
    : anyBranch && home
      ? [
          { key: home.slug, name: home.name, value: null },
          { key: ALL, name: 'All branches', value: ALL },
        ]
      : [];
  const branchOn = branch ? branch.slug : ALL;

  return (
    <>
      <PageHead
        title="Leads"
        sub={`People who asked about STAIRS. ${where}, ${period.toLowerCase()}.`}
        side={
          <>
            {works ? (
              <Link className="btn quiet" href="/whatsapp">
                WhatsApp test phone
              </Link>
            ) : null}
            <div className="chips lead-period" role="group" aria-label="Period">
              {PERIODS.map((item) => (
                <Link
                  key={item}
                  href={hrefWith(path, params, {
                    days: item === PERIODS[0] ? null : item,
                    more: null,
                  })}
                  aria-pressed={item === days}
                  scroll={false}
                >
                  {item} days
                </Link>
              ))}
            </div>
          </>
        }
      />
      {branchChips.length > 1 ? (
        <div className="chips" role="group" aria-label="Branch">
          {branchChips.map((chip) => (
            <Link
              key={chip.key}
              href={hrefWith(path, params, { branch: chip.value, more: null, lead: null })}
              aria-pressed={chip.key === branchOn}
              scroll={false}
            >
              {chip.name}
            </Link>
          ))}
        </div>
      ) : null}
      {waiting ? <WaitingList waiting={waiting} path={path} params={params} now={now} /> : null}
      {board.total === 0 || !speed ? (
        <section className="panel">
          <p className="note">
            No leads in the last {days} days{branch ? ` at ${branch.name}` : ''}.
            {days < Math.max(...PERIODS) ? ' Try a longer period.' : ''}
          </p>
        </section>
      ) : (
        <>
          <LeadCharts sources={sources} speed={speed} period={period} />
          <LeadBoard
            board={board}
            path={path}
            params={params}
            shown={shown}
            more={more}
            open={works}
            now={now}
          />
        </>
      )}
      {openLead ? (
        <LeadSheet id={openLead} user={user} path={path} params={params} now={now} />
      ) : null}
    </>
  );
}
