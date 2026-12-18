'use client';

import { useRef, useState, useTransition } from 'react';
import type { SharedLink } from '@/modules/links';
import { planLinkAction } from '@/modules/care/actions';
import { Problem } from '@/ui/act';
import { Icon } from '@/ui/icon';

/**
 * "Send plan link": makes a fresh private link to the client's plan page and shows its address,
 * a copy button and a QR code. The address is shown once: only a hash of its secret is kept.
 */
export function PlanLink({ clientId }: { clientId: string }) {
  const [pending, startTransition] = useTransition();
  const [link, setLink] = useState<SharedLink | null>(null);
  const [made, setMade] = useState('');
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(false);
  const address = useRef<HTMLInputElement>(null);

  const make = () => {
    setProblem('');
    setCopied(false);
    startTransition(async () => {
      const result = await planLinkAction(clientId);
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      setLink(result.data ?? null);
      setMade(result.message ?? '');
    });
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      // No clipboard here: mark the address so it can be copied by hand.
      address.current?.select();
    }
  };

  return (
    <div className="plan-link">
      <button type="button" className="btn" disabled={pending} onClick={make}>
        <Icon name="send" />
        {link ? 'Make a new plan link' : 'Send plan link'}
      </button>
      <Problem text={problem} />
      {link ? (
        <div className="plan-link-made" role="status">
          <p>
            <strong>{made}</strong> Send this address to the client, or let them scan the code.
          </p>
          <input
            ref={address}
            readOnly
            value={link.url}
            aria-label="Address of the plan page"
            onFocus={(event) => {
              event.currentTarget.select();
            }}
          />
          <div className="actions">
            <button type="button" className="btn small" onClick={() => void copy()}>
              <Icon name="link" />
              {copied ? 'Copied' : 'Copy address'}
            </button>
            <a className="btn small" href={link.path} target="_blank" rel="noreferrer">
              Open the page
            </a>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- an SVG made on our server, shown from memory; nothing for the image optimiser to do */}
          <img
            className="qr"
            alt="QR code that opens the plan page"
            src={`data:image/svg+xml;utf8,${encodeURIComponent(link.qrSvg)}`}
          />
          <p className="note">
            Anyone with this address can open the page, so send it only to the client. It cannot be
            shown again after you leave this screen; make a new one if it is lost.
          </p>
        </div>
      ) : null}
    </div>
  );
}
