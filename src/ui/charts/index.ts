/* Charts for the staff app. Plain SVG and HTML; every chart can also be read as a table. */

/** The colour of each service on a chart, and the two neutral colours beside them. */
export const HUE = {
  phy: '#2A6FDB',
  mas: '#B7791F',
  str: '#7B55C7',
  run: '#1D8A6B',
  ink: '#33475B',
  grey: '#B4BFCA',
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
export { Pairs, type PairRow, type PairSide, type PairsProps } from './pairs';
export { Ring, type RingPart, type RingProps } from './ring';
export { Steps, type StepDay, type StepsProps } from './steps';
export { hideTip, showTip, Tip, type TipText } from './tip';
export { axisRupees, clock, hourLabel, lakh, lakhShort, rupees, whole } from './format';
export * from './geometry';
