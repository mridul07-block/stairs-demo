import Link from 'next/link';
import { hrefWith, type SearchParams } from '@/lib/params';
import {
  ago,
  COLUMN_CAP_MORE,
  SOURCE_LABEL,
  STAGE_LABEL,
  STAGE_MEANS,
  type Board,
  type LeadCard,
  type LeadStage,
  type MarketingCard,
} from '@/modules/leads';
import { whole } from '@/ui/charts';
import { Face } from '@/ui/face';

/** A card as either board gives it: marketing's cards carry the first four facts only. */
type Card = MarketingCard & Partial<Pick<LeadCard, 'wants' | 'firstMessageAt' | 'waiting'>>;

/**
 * The six columns. Wide screens show them side by side. A phone shows one, picked with the chips
 * above it. `open` is false for marketing: their cards have nothing more behind them.
 */
export function LeadBoard({
  board,
  path,
  params,
  shown,
  more,
  open,
  now,
}: {
  board: Board<Card>;
  path: string;
  params: SearchParams;
  /** The column a phone shows. */
  shown: LeadStage;
  /** The column that shows more than the first few cards. */
  more: LeadStage | null;
  open: boolean;
  now: Date;
}) {
  return (
    <>
      <nav className="chips lead-stages" aria-label="Stage">
        {board.columns.map((column) => (
          <Link
            key={column.stage}
            href={hrefWith(path, params, { stage: column.stage === 'new' ? null : column.stage })}
            aria-pressed={column.stage === shown}
            scroll={false}
            replace
          >
            {STAGE_LABEL[column.stage]} <span className="count">{whole(column.count)}</span>
          </Link>
        ))}
      </nav>
      <div className="board six">
        {board.columns.map((column) => {
          const hidden = column.count - column.cards.length;
          const expanded = more === column.stage;
          return (
            <section
              key={column.stage}
              className={column.stage === shown ? 'on' : undefined}
              aria-label={`${STAGE_LABEL[column.stage]}: ${STAGE_MEANS[column.stage]}`}
            >
              <h2>
                {STAGE_LABEL[column.stage]} <span className="count">{whole(column.count)}</span>
              </h2>
              <p className="means">{STAGE_MEANS[column.stage]}</p>
              {column.cards.length === 0 ? (
                <p className="note">Nobody here in this period.</p>
              ) : null}
              {column.cards.map((card) => {
                const inside = (
                  <>
                    <span className="lead-top">
                      <Face name={card.name} />
                      <strong>{card.name}</strong>
                    </span>
                    {card.wants ? <span>{card.wants}</span> : null}
                    {card.waiting ? (
                      <span className="tag c-ending">Waiting for a reply</span>
                    ) : null}
                    {card.adName ? <span className="lead-ad">Ad: {card.adName}</span> : null}
                    <span className="lead-foot">
                      <span>{SOURCE_LABEL[card.source]}</span>
                      {card.firstMessageAt ? <span>{ago(card.firstMessageAt, now)}</span> : null}
                    </span>
                  </>
                );
                return open ? (
                  <Link
                    key={card.id}
                    className="lead"
                    href={hrefWith(path, params, { lead: card.id, ask: null })}
                    scroll={false}
                  >
                    {inside}
                  </Link>
                ) : (
                  <div key={card.id} className="lead still">
                    {inside}
                  </div>
                );
              })}
              {hidden > 0 && !expanded ? (
                <Link
                  className="link more"
                  href={hrefWith(path, params, { more: column.stage, stage: column.stage })}
                  scroll={false}
                >
                  and {whole(hidden)} more
                </Link>
              ) : null}
              {expanded ? (
                <p className="note">
                  {hidden > 0
                    ? `Showing the newest ${whole(COLUMN_CAP_MORE)} of ${whole(column.count)}. `
                    : null}
                  <Link
                    className="link"
                    href={hrefWith(path, params, { more: null })}
                    scroll={false}
                  >
                    Show fewer
                  </Link>
                </p>
              ) : null}
            </section>
          );
        })}
      </div>
    </>
  );
}
