import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { appDb } from '@/db';
import { dateLabel } from '@/lib/ist';
import { rupees } from '@/lib/money';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { requireAction } from '@/modules/access';
import {
  countOf,
  DEFAULT_PERIOD,
  funnelSteps,
  inHundred,
  judgeAds,
  marketingReport,
  periodOf,
  PERIODS,
  SOURCE_NAME,
  VERDICT_WORD,
  whatToDo,
  type JudgedAd,
} from '@/modules/marketing';
import { getSettings } from '@/modules/settings';
import { ChartPanel, Funnel, Pairs, whole, type ChartTable } from '@/ui/charts';
import { Hero } from '@/ui/hero';

export const metadata: Metadata = { title: 'Marketing' };

const PATH = '/marketing';

/** "₹8.90" sold for each ₹1 spent, from a return of 8.9 times. */
function soldPerRupee(times: number | null): string {
  if (times === null) return 'No spend';
  return times === 0 ? 'Nothing' : rupees(Math.round(times * 100));
}

function clientCost(item: JudgedAd): string {
  return item.clientCostPaise === null ? 'No clients' : rupees(item.clientCostPaise);
}

/** One line under an ad's name on the bars: the verdict in a word, then the figure behind it. */
function adLine(item: JudgedAd): string {
  const word = VERDICT_WORD[item.verdict];
  if (item.clientCostPaise === null) {
    return `${word}. ${countOf(item.chats, 'chat')}, nobody bought.`;
  }
  return `${word}. ${rupees(item.clientCostPaise)} to win one client.`;
}

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('marketing.view');
  const params = await searchParams;
  const days = periodOf(one(params.days));
  const [report, settings] = await Promise.all([
    marketingReport(appDb(), user, { days }),
    getSettings(),
  ]);
  const { funnel, period } = report;
  const steps = funnelSteps(funnel);
  const ads = judgeAds(report.ads, settings['marketing.dearer_pct'] / 100);
  const advice = whatToDo(ads, report.sources);
  const anyAds = funnel.spendPaise > 0 || funnel.chats > 0;
  const anyLeads = report.sources.some((row) => row.leads > 0);
  const paidStep = steps.find((step) => step.key === 'paid');

  const funnelTable: ChartTable = [
    ['Step', 'People', 'Of the step before', 'Ad spend for each'],
    ...steps.map((step, i) => [
      step.name,
      whole(step.people),
      i === 0 ? '' : `${inHundred(step.people, steps[i - 1]?.people ?? 0)}%`,
      step.eachPaise === null ? 'Nobody yet' : rupees(step.eachPaise),
    ]),
  ];

  return (
    <>
      <Hero
        eyebrow={`${dateLabel(period.from, period.to)} to ${dateLabel(period.to)}`}
        title={
          anyAds ? (
            <>
              Marketing: <em>{countOf(funnel.paid, 'paying client')}</em> from{' '}
              {rupees(funnel.spendPaise)} of ads.
            </>
          ) : (
            <>Marketing</>
          )
        }
        sub="What the ads cost and what they sold."
        stats={
          anyAds
            ? [
                { label: 'Spent on ads', value: rupees(funnel.spendPaise), dot: 'phy' },
                { label: 'Chats from ads', value: whole(funnel.chats), dot: 'str' },
                { label: 'Became paying clients', value: whole(funnel.paid), dot: 'run' },
                {
                  label: 'Cost of each new client',
                  value:
                    !paidStep || paidStep.eachPaise === null
                      ? 'Nobody yet'
                      : rupees(paidStep.eachPaise),
                  dot: 'mas',
                },
              ]
            : []
        }
      />
      <div className="chips" role="group" aria-label="Period">
        {PERIODS.map((choice) => (
          <Link
            key={choice}
            href={hrefWith(PATH, params, { days: choice === DEFAULT_PERIOD ? null : choice })}
            aria-pressed={choice === days}
            scroll={false}
          >
            Last {choice} days
          </Link>
        ))}
      </div>

      {anyAds ? (
        <p className="sum">
          <b>{rupees(funnel.spendPaise)}</b> spent on ads brought{' '}
          <b>{countOf(funnel.paid, 'paying client')}</b>
          {funnel.paid > 0 ? (
            <>
              {' '}
              and <b>{rupees(funnel.valuePaise)}</b> of packages. Each new client cost{' '}
              <b>{rupees(paidStep?.eachPaise ?? 0)}</b>.
            </>
          ) : (
            <> so far, from {countOf(funnel.chats, 'chat')}.</>
          )}
        </p>
      ) : null}

      <div className="stack">
        {anyAds ? (
          <>
            <ChartPanel
              title="Where do people drop out between first chat and paying?"
              note={`People who first wrote from an ad in the last ${days} days, and how far they have got`}
              table={funnelTable}
              className="mk-funnel"
            >
              <Funnel stages={steps.map((step) => ({ name: step.name, value: step.people }))} />
              <ul className="mk-each" style={{ '--n': steps.length } as CSSProperties}>
                {steps.map((step) => (
                  <li key={step.key}>
                    <b>{step.eachPaise === null ? 'Nobody yet' : rupees(step.eachPaise)}</b>
                    <span>for each {step.one}</span>
                  </li>
                ))}
              </ul>
              <p className="note">
                The cost at each step is the ad spend of {rupees(funnel.spendPaise)} divided by the
                people who reached it.
              </p>
            </ChartPanel>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Which ads pay for themselves?</h2>
                  <p>What each ad cost and what it sold, the cheapest client first</p>
                </div>
              </div>
              <Pairs
                rows={ads.map((item) => ({
                  name: item.name,
                  say: adLine(item),
                  a: item.spendPaise,
                  b: item.valuePaise,
                }))}
                a={{ name: 'Spent on the ad', word: 'spent' }}
                b={{ name: 'Packages sold', word: 'of packages sold', none: 'Nothing sold' }}
              />
              <div className="table-wrap mk-under">
                <table className="mk-table">
                  <caption className="sr">Each ad in figures</caption>
                  <thead>
                    <tr>
                      <th scope="col">Ad</th>
                      <th scope="col">In a word</th>
                      <th scope="col">Spent</th>
                      <th scope="col">Chats</th>
                      <th scope="col">Paying clients</th>
                      <th scope="col">Cost to win one client</th>
                      <th scope="col">Packages sold</th>
                      <th scope="col">Sold for each ₹1 spent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ads.map((item) => (
                      <tr key={item.id ?? item.name}>
                        <td>
                          <strong>{item.name}</strong>
                          {item.campaign ? <span>{item.campaign}</span> : null}
                        </td>
                        <td>
                          <span className={`tag mk-${item.verdict}`}>
                            {VERDICT_WORD[item.verdict]}
                          </span>
                        </td>
                        <td data-label="Spent">{rupees(item.spendPaise)}</td>
                        <td data-label="Chats">{whole(item.chats)}</td>
                        <td data-label="Paying clients">{whole(item.paid)}</td>
                        <td data-label="Cost to win one client">{clientCost(item)}</td>
                        <td data-label="Packages sold">{rupees(item.valuePaise)}</td>
                        <td data-label="Sold for each ₹1 spent">{soldPerRupee(item.timesBack)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : (
          <section className="panel">
            <p className="note">
              No ad spend and no chats from ads are recorded for these {days} days.
            </p>
          </section>
        )}

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Which sources bring people who pay?</h2>
              <p>Everyone who first got in touch in the last {days} days, all branches</p>
            </div>
          </div>
          {anyLeads ? (
            <div className="table-wrap">
              <table className="mk-table">
                <caption className="sr">All sources side by side</caption>
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col">Got in touch</th>
                    <th scope="col">Became paying clients</th>
                    <th scope="col">In every 100</th>
                    <th scope="col">Packages sold</th>
                  </tr>
                </thead>
                <tbody>
                  {report.sources.map((row) => {
                    const rate = inHundred(row.paid, row.leads);
                    return (
                      <tr key={row.source}>
                        <td>
                          <strong>{SOURCE_NAME[row.source]}</strong>
                          <span>
                            {row.source === 'meta_ad'
                              ? `${rupees(funnel.spendPaise)} of ad spend`
                              : 'No ad spend recorded'}
                          </span>
                        </td>
                        <td data-label="Got in touch">{whole(row.leads)}</td>
                        <td data-label="Became paying clients">{whole(row.paid)}</td>
                        <td data-label="In every 100">
                          {row.leads > 0 ? (
                            <>
                              {rate}
                              <span className="bar">
                                <i style={{ width: `${Math.min(rate, 100)}%` }} />
                              </span>
                            </>
                          ) : (
                            'Nobody yet'
                          )}
                        </td>
                        <td data-label="Packages sold">{rupees(row.valuePaise)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="note">Nobody got in touch in these {days} days.</p>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>What to do</h2>
              <p>
                {days === 7
                  ? 'Seven days is a short time to judge an ad: people who wrote this week may not have bought yet. Check 30 days before moving money.'
                  : 'Worked out from the figures above. Each one shows its sums.'}
              </p>
            </div>
          </div>
          {advice.length > 0 ? (
            <ul className="mk-todo">
              {advice.map((item) => (
                <li key={item.key} className="advice">
                  <p>
                    <strong>{item.say}</strong> {item.why}
                  </p>
                  <details>
                    <summary>Show the sums</summary>
                    <ul>
                      {item.working.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">
              Nothing stands out in these {days} days: the figures give no reason to move money or
              pause an ad.
            </p>
          )}
        </section>

        <p className="note mk-honest">
          <strong>Sample data.</strong> The ad spend on this screen is made up for the demo; with a
          real ad account it comes from Meta. Chats, bookings, visits and packages sold are counted
          from this system&apos;s own records. People are counted in the period they first wrote, so
          some of the newest may still book or buy.
        </p>
      </div>
    </>
  );
}
