import {
  foldSources,
  percent,
  REPLY_BUCKETS,
  REPLY_LABEL,
  type ReplySpeed,
  type SourceCount,
} from '@/modules/leads';
import { ChartPanel, Columns, HUE, Ring, whole } from '@/ui/charts';

/** Biggest part first; "Other" and anything fifth is grey. Each part is also named in words. */
const PART_COLOURS = [HUE.phy, HUE.mas, HUE.str, HUE.run, HUE.grey];

/** Where leads come from, and how fast they get their first reply. */
export function LeadCharts({
  sources,
  speed,
  period,
}: {
  sources: SourceCount[];
  speed: ReplySpeed;
  /** For example "Last 14 days". */
  period: string;
}) {
  const parts = foldSources(sources).map((part, i) => ({
    ...part,
    color: part.name === 'Other' ? HUE.grey : (PART_COLOURS[i] ?? HUE.grey),
  }));
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const answered = REPLY_BUCKETS.reduce((sum, key) => sum + speed[key], 0);
  const share = (n: number) => `${n}%`;
  return (
    <div className="row even">
      <ChartPanel
        title="Where do leads come from?"
        note={period}
        table={[
          ['Source', 'Leads', 'Share'],
          ...parts.map((part) => [part.name, whole(part.value), share(percent(part.value, total))]),
        ]}
      >
        <Ring
          parts={parts}
          label="Leads by where they came from"
          total={{ value: whole(total), note: total === 1 ? 'lead' : 'leads' }}
        />
      </ChartPanel>
      <ChartPanel
        title="How fast do we reply?"
        note={
          answered === 0
            ? `${period}. No lead has had a reply yet.`
            : `${period}. From a person's first message to our first reply, as a share of the ${whole(answered)} leads answered.${
                speed.unanswered > 0 ? ` ${whole(speed.unanswered)} not answered yet.` : ''
              }`
        }
        table={[
          ['First reply', 'Leads', 'Share'],
          ...REPLY_BUCKETS.map((key) => [
            REPLY_LABEL[key],
            whole(speed[key]),
            share(percent(speed[key], answered)),
          ]),
          ['Not answered yet', whole(speed.unanswered), ''],
        ]}
      >
        <Columns
          max={100}
          format={share}
          items={REPLY_BUCKETS.map((key) => ({
            name: REPLY_LABEL[key],
            value: percent(speed[key], answered),
            tone: key === 'later' && speed[key] > 0 ? ('high' as const) : undefined,
            tip: {
              main: share(percent(speed[key], answered)),
              note: `${whole(speed[key])} of ${whole(answered)} leads`,
            },
          }))}
        />
      </ChartPanel>
    </div>
  );
}
