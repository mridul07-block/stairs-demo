/**
 * Commands that write to a database must be told which one: `--target local` or
 * `--target hosted`. The address in DATABASE_URL has to agree, so a command meant for this PC
 * can never run against the online demo by accident, or the other way round.
 */
export type Target = 'local' | 'hosted';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function readTarget(argv: readonly string[], databaseUrl: string | undefined): Target {
  const at = argv.indexOf('--target');
  const target = at >= 0 ? argv[at + 1] : undefined;
  if (target !== 'local' && target !== 'hosted') {
    throw new Error('Say which database: add --target local or --target hosted.');
  }
  if (!databaseUrl) throw new Error('DATABASE_URL is not set.');
  const isLocal = LOCAL_HOSTS.has(new URL(databaseUrl).hostname);
  if (target === 'local' && !isLocal) {
    throw new Error('--target local was given, but DATABASE_URL points at a hosted database.');
  }
  if (target === 'hosted' && isLocal) {
    throw new Error('--target hosted was given, but DATABASE_URL points at this PC.');
  }
  return target;
}
