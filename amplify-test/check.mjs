// Usage: TEST_URL=https://... TEST_KEY=... node check.mjs
const { TEST_URL: base, TEST_KEY: key } = process.env;
if (!base || !key) throw new Error('Set TEST_URL and TEST_KEY');
const headers = { 'x-test-key': key };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const timed = async (run) => {
  const from = performance.now();
  const value = await run();
  return [value, Math.round(performance.now() - from)];
};
const call = (path, options = {}) => fetch(base + path, { ...options, headers: { ...headers, ...options.headers } });

const [refusedStatus] = await timed(async () => (await fetch(`${base}/api/health`)).status);
console.log('1. Refuses a call without the key:', refusedStatus === 401 ? 'PASS' : `FAIL (${refusedStatus})`);

const [health, first] = await timed(async () => (await call('/api/health')).json());
console.log('2. First call:', `${first} ms`, health);
const times = [];
for (let n = 0; n < 8; n += 1) times.push((await timed(async () => (await call('/api/health')).text()))[1]);
console.log('   Next 8 calls (ms):', times.join(', '));

const id = `t${Date.now()}`;
const [, answer] = await timed(async () =>
  (await call('/api/hook', { method: 'POST', body: JSON.stringify({ id }), headers: { 'content-type': 'application/json' } })).json(),
);
console.log('3. Webhook answered in', `${answer} ms`, answer < 3000 ? 'PASS' : 'FAIL (waited for the background work)');
await wait(12000); // silent on purpose, so nothing keeps the server awake
const background = await (await call(`/api/hook?id=${id}`)).json();
const tookMs = background.result?.tookMs;
console.log(
  '   Background work:',
  tookMs === undefined
    ? 'NOT SEEN on this copy: look for BACKGROUND_DONE and its tookMs in the logs'
    : tookMs < 8000 ? `PASS (${tookMs} ms)` : `FAIL (paused, ${tookMs} ms)`,
);

const response = await call('/api/stream');
const started = performance.now();
const arrivals = [];
for await (const _ of response.body) arrivals.push(Math.round(performance.now() - started));
console.log('4. Streaming:', arrivals.length >= 4 && arrivals.at(-1) - arrivals[0] > 2500 ? 'PASS' : 'FAIL', arrivals);

const [slow, slowMs] = await timed(async () => (await call('/api/slow?seconds=45')).status);
console.log('5. A 45 second request:', slow === 200 ? 'PASS' : `FAIL (${slow})`, `${slowMs} ms`);
