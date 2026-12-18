import 'server-only';
import { and, asc, eq, gte, lt, lte, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { ad, adDay, campaign, clientPackage, lead } from '@/db/schema';
import { assertCan, type CurrentUser } from '@/modules/access';
import {
  periodRange,
  SOURCES,
  type AdFigures,
  type FunnelFigures,
  type Period,
  type PeriodRange,
  type SourceFigures,
  type StepCounts,
} from './rules';

/*
 * Reads for the Marketing screen: what the ads cost and what they sold.
 *
 * NO HEALTH DATA HERE. The Marketing role opens this screen, so nothing in this file may select
 * `client.need`, form answers (intake), session notes or pain scores, and it must not join the
 * tables that hold them. It reads only: campaign, ad, ad_day, lead (which holds no health
 * answers) and the price and sale time of client_package. It returns counts and sums, never a
 * person's name or phone number.
 *
 * How each figure is defined (queries.db.test.ts checks every one against plain SQL):
 * - The period is whole days in India ending today. A person belongs to it when their first
 *   message arrived inside it; an ad's spend belongs to it when the ad day falls inside it.
 * - A lead carries the furthest stage it reached, and a lead marked lost no longer says how far
 *   it got. So each step counts the leads standing at that stage or a later one:
 *   chats = every lead; good fit = qualified, booked, came_in or bought; booked = booked,
 *   came_in or bought; came in = came_in or bought; paid = bought.
 * - Package value = the price of every package sold to the lead's client at or after their first
 *   message.
 * - The funnel and the ads table count leads whose source is `meta_ad`; an ad's row is the ones
 *   linked to that ad, so the ads rows add up to the funnel.
 */

export interface MarketingReport {
  period: PeriodRange;
  /** Everyone who came from an ad, with the spend of every ad. */
  funnel: FunnelFigures;
  /** One row per ad that spent money or brought a chat in the period, by name. */
  ads: AdFigures[];
  /** Every source, in the order of `SOURCES`, with zeros where nothing came. */
  sources: SourceFigures[];
}

const NO_STEPS: StepCounts = { chats: 0, qualified: 0, booked: 0, cameIn: 0, paid: 0 };

/** The Marketing screen's figures for the last `days` days, all branches together. */
export async function marketingReport(
  db: Db | Tx,
  user: CurrentUser,
  input: { days: Period },
  now = new Date(),
): Promise<MarketingReport> {
  assertCan(user, 'marketing.view');
  const period = periodRange(input.days, now);

  // What each ad spent in the period. Ads with no ad days in it come back with 0.
  const adRows = await db
    .select({
      id: ad.id,
      name: ad.name,
      campaign: campaign.name,
      spendPaise: sql<number>`coalesce(sum(${adDay.spendPaise}), 0)`.mapWith(Number),
    })
    .from(ad)
    .innerJoin(campaign, eq(campaign.id, ad.campaignId))
    .leftJoin(
      adDay,
      and(
        eq(adDay.adId, ad.id),
        gte(adDay.dateStart, period.from),
        lte(adDay.dateStart, period.to),
      ),
    )
    .groupBy(ad.id, ad.name, campaign.name)
    .orderBy(asc(ad.name));

  // How far the period's leads got and what they bought, counted in the database: one row per
  // source and ad, never one per lead.
  const leadRows = await db
    .select({
      source: lead.source,
      adId: lead.adId,
      chats: sql<number>`count(*)::int`,
      qualified: sql<number>`count(*) filter (where ${lead.stage} in ('qualified', 'booked', 'came_in', 'bought'))::int`,
      booked: sql<number>`count(*) filter (where ${lead.stage} in ('booked', 'came_in', 'bought'))::int`,
      cameIn: sql<number>`count(*) filter (where ${lead.stage} in ('came_in', 'bought'))::int`,
      paid: sql<number>`count(*) filter (where ${lead.stage} = 'bought')::int`,
      // Table names are written out here: inside a one-table select Drizzle drops the table from
      // a column's name, and "client_id" alone would mean the package's own column on both sides.
      valuePaise: sql<number>`coalesce(sum((
        select sum(cp.price_paise) from ${clientPackage} cp
         where cp.client_id = lead.client_id
           and cp.sold_at >= lead.first_message_at)), 0)`.mapWith(Number),
    })
    .from(lead)
    .where(and(gte(lead.firstMessageAt, period.start), lt(lead.firstMessageAt, period.end)))
    .groupBy(lead.source, lead.adId);

  const sources: SourceFigures[] = SOURCES.map((source) => {
    const mine = leadRows.filter((row) => row.source === source);
    return {
      source,
      leads: mine.reduce((sum, row) => sum + row.chats, 0),
      paid: mine.reduce((sum, row) => sum + row.paid, 0),
      valuePaise: mine.reduce((sum, row) => sum + row.valuePaise, 0),
    };
  });

  const fromAds = leadRows.filter((row) => row.source === 'meta_ad');
  const ads: AdFigures[] = adRows.map((row) => {
    const mine = fromAds.find((item) => item.adId === row.id);
    return {
      id: row.id,
      name: row.name,
      campaign: row.campaign,
      spendPaise: row.spendPaise,
      chats: mine?.chats ?? 0,
      qualified: mine?.qualified ?? 0,
      booked: mine?.booked ?? 0,
      cameIn: mine?.cameIn ?? 0,
      paid: mine?.paid ?? 0,
      valuePaise: mine?.valuePaise ?? 0,
    };
  });
  // Chats that came from an ad whose record is gone still belong in the funnel.
  const unknown = fromAds.find((row) => row.adId === null);
  if (unknown) {
    ads.push({
      id: null,
      name: 'Ad not recorded',
      campaign: null,
      spendPaise: 0,
      chats: unknown.chats,
      qualified: unknown.qualified,
      booked: unknown.booked,
      cameIn: unknown.cameIn,
      paid: unknown.paid,
      valuePaise: unknown.valuePaise,
    });
  }
  const shown = ads.filter((item) => item.spendPaise > 0 || item.chats > 0);

  const funnel: FunnelFigures = shown.reduce<FunnelFigures>(
    (sum, item) => ({
      spendPaise: sum.spendPaise + item.spendPaise,
      valuePaise: sum.valuePaise + item.valuePaise,
      chats: sum.chats + item.chats,
      qualified: sum.qualified + item.qualified,
      booked: sum.booked + item.booked,
      cameIn: sum.cameIn + item.cameIn,
      paid: sum.paid + item.paid,
    }),
    { ...NO_STEPS, spendPaise: 0, valuePaise: 0 },
  );

  return { period, funnel, ads: shown, sources };
}
