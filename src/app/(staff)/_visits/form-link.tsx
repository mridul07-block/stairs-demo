'use client';

import { useState, useTransition } from 'react';
import type { SharedLink } from '@/modules/links';
import { intakeLinkAction } from '@/modules/links/actions';
import { Problem } from '@/ui/act';
import { Icon } from '@/ui/icon';

/**
 * The front desk's way to get the short form filled in: a QR code for the client's own phone, or
 * the form opened on the desk's tablet. Each press makes a fresh private link.
 */
export function FormLink({ clientId }: { clientId: string }) {
  const [pending, startTransition] = useTransition();
  const [link, setLink] = useState<SharedLink | null>(null);
  const [problem, setProblem] = useState('');

  const make = (then: (link: SharedLink) => void) => {
    setProblem('');
    startTransition(async () => {
      const result = await intakeLinkAction(clientId);
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      if (result.data) then(result.data);
    });
  };

  return (
    <div className="plan-link">
      <div className="actions">
        <button
          type="button"
          className="btn small"
          disabled={pending}
          onClick={() => {
            make(setLink);
          }}
        >
          <Icon name="link" />
          Show QR
        </button>
        <button
          type="button"
          className="btn small"
          disabled={pending}
          onClick={() => {
            make((made) => {
              // A new link ends the one behind any QR code still on screen.
              setLink(null);
              window.open(made.path, '_blank', 'noopener');
            });
          }}
        >
          Open form on tablet
        </button>
      </div>
      <Problem text={problem} />
      {link ? (
        <div className="plan-link-made" role="status">
          <p>Ask the client to scan this with their phone camera.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- an SVG made on our server, shown from memory; nothing for the image optimiser to do */}
          <img
            className="qr"
            alt="QR code that opens the short form"
            src={`data:image/svg+xml;utf8,${encodeURIComponent(link.qrSvg)}`}
          />
          <p className="note">The code works for this client only, until the form is sent.</p>
        </div>
      ) : null}
    </div>
  );
}
