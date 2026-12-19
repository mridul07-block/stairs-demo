/* Charts for the staff app. Plain SVG and HTML; every chart can also be read as a table. */

/** The colour of each service on a chart, and the two neutral colours beside them. */
export const HUE = {
  phy: '#2E6B57',
  mas: '#C9963C',
  str: '#3B4A56',
  run: '#4F7FA6',
  ink: '#15201B',
  grey: '#D5DDD7',
} as const;

/** The same colours by the kind of service, as the database names the kinds. */
export const KIND_HUE: Record<string, string> = {
  physio: HUE.phy,
  massage: HUE.mas,
  strength: HUE.str,
  running: HUE.run,
  nutrition: HUE.ink,
};

export { ChartPanel, type ChartPanelProps, type ChartTable } from './chart-panel';
export { Columns, type ColumnItem, type ColumnLimit, type ColumnsProps } from './columns';
export {
  DayStrip,
  ServiceKey,
  type DayStripProps,
  type Service,
  type StripRow,
  type StripVisit,
} from './day-strip';
export { Fullness, type FullnessProps, type FullnessRow } from './fullness';
export { Funnel, type FunnelProps, type FunnelStage } from './funnel';
export { Heat, type HeatProps } from './heat';
export { Meter, type MeterProps } from './meter';
export { Pairs, type PairRow, type PairSide, type PairsProps } from './pairs';
export { Ring, type RingPart, type RingProps } from './ring';
export { Spark } from './spark';
export { Steps, type StepDay, type StepsProps } from './steps';
export { Track, type TrackLane, type TrackProps, type TrackState, type TrackVisit } from './track';
export { hideTip, showTip, Tip, type TipText } from './tip';
export { axisRupees, clock, hourLabel, lakh, lakhShort, rupees, whole } from './format';
export * from './geometry';
