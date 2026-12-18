'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import type { Result } from '@/lib/result';
import { Icon } from './icon';
import { useToast } from './toast';

/**
 * Runs a server action and deals with the answer the same way everywhere: a line at the bottom
 * of the screen when it worked, the reason beside the control when it did not, and a fresh page.
 */
export function useAct(done?: string) {
  const router = useRouter();
  const say = useToast();
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState('');
  const run = (action: () => Promise<Result<unknown>>, after?: () => void) => {
    setProblem('');
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      if (result.message) say(result.message);
      after?.();
      if (done) router.replace(done, { scroll: false });
      router.refresh();
    });
  };
  return { run, pending, problem };
}

/** The reason something did not work, shown next to the control that was pressed. */
export function Problem({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="field-error" role="alert">
      <Icon name="warn" />
      <span>{text}</span>
    </p>
  );
}

/**
 * A button that does one thing on the server. `action` is a server action with its details
 * already filled in. `done` is where to go afterwards (usually the page without its side panel).
 */
export function ActButton({
  action,
  done,
  className = 'btn',
  label,
  children,
}: {
  action: () => Promise<Result<unknown>>;
  done?: string;
  className?: string;
  /** For screen readers when the words on the button need the name added. */
  label?: string;
  children: ReactNode;
}) {
  const { run, pending, problem } = useAct(done);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        disabled={pending}
        onClick={() => {
          run(action);
        }}
      >
        {children}
      </button>
      <Problem text={problem} />
    </>
  );
}
