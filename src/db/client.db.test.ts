import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { clientOptions, oneAtATime } from './client';

const url = process.env.DATABASE_URL;
const local = url && ['127.0.0.1', 'localhost'].includes(new URL(url).hostname) ? url : null;

/** Which of the test's questions this is, from the letter it selects. */
const letter = (query: string): string => /as ([abc])\b/.exec(query)?.[1] ?? '?';

describe.skipIf(!local)('questions on one connection', () => {
  const written: string[] = [];
  const raw = postgres(local ?? '', {
    ...clientOptions(local ?? 'postgresql://127.0.0.1/x', { max: 1 }),
    // The library calls this as it writes a question to the connection.
    debug: (_connection, query) => written.push(letter(query)),
  });
  afterAll(() => raw.end());

  /** Asks three questions at the same moment; says which were written before any answer came. */
  async function askThree(client: typeof raw): Promise<{ atOnce: string[]; answers: unknown[] }> {
    await client.unsafe('select 0');
    written.length = 0;
    const asked = [
      client.unsafe('select 1 as a').execute(),
      client.unsafe('select $1::int as b', [2]).execute(),
      client.unsafe('select 3 as c').execute(),
    ];
    // The library starts a question one small step later. These steps let it, and are over
    // before anything can arrive from the database.
    for (let step = 0; step < 10; step += 1) await Promise.resolve();
    const atOnce = [...written];
    const answers = (await Promise.all(asked)).map((rows) => rows[0]);
    return { atOnce, answers };
  }

  it('are sent one at a time, each after the answer to the one before', async () => {
    const { atOnce, answers } = await askThree(oneAtATime(raw));
    expect(atOnce).toEqual(['a']);
    expect(written).toEqual(['a', 'b', 'c']);
    expect(answers).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
  });

  it('would be written behind one another without that, which the shared pooler cannot take', async () => {
    // If this ever fails the library no longer queues questions on the wire, and `oneAtATime`
    // can go.
    const { atOnce } = await askThree(raw);
    expect(atOnce).toEqual(['a', 'b']);
  });

  it('still run inside a transaction, alone and together', async () => {
    const client = oneAtATime(raw);
    const [alone, together] = await Promise.all([
      client.unsafe('select $1::int as n', [7]),
      client.begin(async (tx) => {
        const rows = await Promise.all([tx`select 1 as n`, tx`select ${2}::int as n`]);
        return rows.map((found) => found[0]?.n as number);
      }),
    ]);
    expect(alone[0]).toEqual({ n: 7 });
    expect(together).toEqual([1, 2]);
  });
});
