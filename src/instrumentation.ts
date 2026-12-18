/**
 * Runs once when the server starts. The only thing started here is the demo's day player, and
 * only on a server that stays up (this PC). On Vercel there is no such server: the same work is
 * done by the timed job, every time /api/jobs/tick is called.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.DEMO_PLAY_DAY !== 'true' || process.env.VERCEL) return;
  const { startDayPlayer } = await import('./instrumentation-node');
  startDayPlayer();
}
