'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Keeps a screen of visits fresh without anyone pressing anything. Every few seconds, while the
 * tab is in view, it asks the server for the branch's change number; when that has moved on from
 * the one this page was drawn with, the page is fetched again.
 */
export function LiveRefresh({ branchId, version }: { branchId: string; version: number }) {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch(`/api/live?branch=${branchId}`, { cache: 'no-store' });
        if (!response.ok) return;
        const body = (await response.json()) as { version?: number };
        if (!stopped && typeof body.version === 'number' && body.version !== version) {
          router.refresh();
        }
      } catch {
        // Offline for a moment: the next round tries again.
      }
    };
    const timer = setInterval(() => void check(), 4000);
    const onShow = () => void check();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [branchId, version, router]);
  return null;
}
