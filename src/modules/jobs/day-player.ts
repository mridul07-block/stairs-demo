import 'server-only';
import { appDb } from '@/db';
import { serverEnv } from '@/lib/env';
import { playDay } from './play-day';

const EVERY_MS = 60_000;
/** Kept on the process, not the module, so a reload of this file in development starts no second timer. */
const STARTED = Symbol.for('stairs.day-player');

/**
 * Demo only (see `playDay`). On a server that stays up (this PC), starts a once-a-minute timer
 * that moves today's visits along, the first time any page is asked for. Calling it again does
 * nothing. On Vercel no server stays up between requests, so nothing is started there: the timed
 * job does the same work each time /api/jobs/tick is called.
 *
 * It is started from a page and not from Next's start-up hook (`instrumentation.ts`) on purpose:
 * loading the app's modules from that hook made the development server reload every open screen
 * every few seconds.
 */
export function ensureDayPlayer(): void {
  const env = serverEnv();
  if (env.DEMO_PLAY_DAY !== 'true' || env.VERCEL_ENV) return;
  const process_ = globalThis as { [STARTED]?: true };
  if (process_[STARTED]) return;
  process_[STARTED] = true;

  let busy = false;
  const run = async () => {
    // One run at a time; a failed run is simply tried again a minute later.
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
