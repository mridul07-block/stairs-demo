import { randomUUID, timingSafeEqual } from 'node:crypto';

/** One id per running server copy, so a result can be matched to the copy that made it. */
export const instance = (globalThis.__instance ??= randomUUID().slice(0, 8));
/** Background work that finished, kept in this copy's memory only. */
export const finished = (globalThis.__finished ??= new Map());

/** Every route needs the test key, so a public test address cannot be used to burn compute. */
export function refused(request) {
  const expected = Buffer.from(process.env.TEST_KEY ?? '');
  const given = Buffer.from(request.headers.get('x-test-key') ?? '');
  const ok =
    expected.length > 0 && expected.length === given.length && timingSafeEqual(expected, given);
  return ok ? null : Response.json({ error: 'Unauthorised' }, { status: 401 });
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
