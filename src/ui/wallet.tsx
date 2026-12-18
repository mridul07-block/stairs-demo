import { dateLabel } from '@/lib/ist';
import type { WalletPackage } from '@/modules/packages';
import { TONE_OF } from '@/modules/scheduling';

/**
 * What a client has left: one row per service in each package they can still use, as a count and
 * as dots, with the day it must be used by. The count is always written; the dots only repeat it.
 */
export function Wallet({ packages, today }: { packages: WalletPackage[]; today?: string }) {
  if (packages.length === 0) return <p className="note">No package yet.</p>;
  return (
    <>
      {packages.map((item) => (
        <div key={item.id} className="wallet-pack">
          <p className="wallet-name">{item.name}</p>
          <ul className="wallet">
            {item.lines.map((line) => (
              <li key={line.serviceId}>
                <span>{line.name}</span>
                <b>
                  {line.left} of {line.total} left
                </b>
                {line.total <= 14 ? (
                  <span className={`pips ${TONE_OF[line.kind] ?? 'phy'}`} aria-hidden="true">
                    {Array.from({ length: line.total }, (_, index) => (
                      <i key={index} className={index < line.left ? 'on' : ''} />
                    ))}
                  </span>
                ) : (
                  <span className={`bar ${TONE_OF[line.kind] ?? 'phy'}`} aria-hidden="true">
                    <i style={{ width: `${(line.left / Math.max(1, line.total)) * 100}%` }} />
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="note">Use before {dateLabel(item.expiresOn, today)}</p>
        </div>
      ))}
    </>
  );
}
