import { appDb } from '@/db';
import { playDay } from '@/modules/jobs';

const EVERY_MS = 60_000;

/**
 * Demo only (see `playDay`): once a minute, moves today's visits along to where the clock says
 * they should be. One run at a time; a failed run is tried again a minute later.
 */
export function startDayPlayer(): void {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await playDay(appDb());
    } catch (error) {
      console.error('Demo day player:', error instanceof Error ? error.message : error);
    } finally {
      busy = false;
    }
  };
  setInterval(() => void run(), EVERY_MS).unref();
  void run();
}
