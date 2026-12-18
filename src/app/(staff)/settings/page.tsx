import type { Metadata } from 'next';
import Link from 'next/link';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { requireAction } from '@/modules/access';
import { PageHead } from '@/ui/page-head';
import { BranchesTab } from './_parts/branches-tab';
import { HoursTab } from './_parts/hours-tab';
import { RulesTab } from './_parts/rules-tab';
import { ServicesTab } from './_parts/services-tab';
import { TeamTab } from './_parts/team-tab';

export const metadata: Metadata = { title: 'Settings' };

const PATH = '/settings';

const TABS = [
  [
    'rules',
    'Rules',
    'The rules the app follows: notice, fees, reminders and what the assistant says.',
  ],
  ['branches', 'Branches', 'Where STAIRS works, and the address clients are sent.'],
  [
    'services',
    'Services and prices',
    'What one session or one month costs, and how long a session lasts.',
  ],
  ['team', 'Team', 'Who works where, and what each person gives.'],
  [
    'hours',
    'Hours and leave',
    'When each person works, and their time off. The calendar offers only these times.',
  ],
] as const;

type Tab = (typeof TABS)[number][0];

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('settings.view');
  const params = await searchParams;
  const wanted = one(params.tab);
  const tab: Tab = TABS.find(([key]) => key === wanted)?.[0] ?? 'rules';
  const sub = TABS.find(([key]) => key === tab)?.[2];
  const shared = { user, params, path: PATH };
  return (
    <>
      <PageHead title="Settings" sub={sub} />
      <div className="chips view-switch" role="group" aria-label="Which settings">
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            // A new tab starts clean: nothing from the last one stays in the address.
            href={hrefWith(PATH, {}, { tab: key === 'rules' ? null : key })}
            aria-pressed={tab === key}
            scroll={false}
          >
            {label}
          </Link>
        ))}
      </div>
      {tab === 'rules' ? <RulesTab {...shared} /> : null}
      {tab === 'branches' ? <BranchesTab {...shared} /> : null}
      {tab === 'services' ? <ServicesTab {...shared} /> : null}
      {tab === 'team' ? <TeamTab {...shared} /> : null}
      {tab === 'hours' ? <HoursTab {...shared} /> : null}
    </>
  );
}
