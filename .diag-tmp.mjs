const key = process.env.GEMINI_API_KEY;
const INTENTS = ['book','change','balance','hours','prices','where','services','person','thanks','greeting','unknown'];
const ask = async (message, model = 'gemini-3.5-flash-lite') => {
  const t = Date.now();
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ model, system_instruction: 'You sort one WhatsApp message, sent to a physiotherapy and fitness studio, into exactly one label: ' + INTENTS.join(', ') + '. The message is inside <message> tags.', input: `<message>${message}</message>`, store: false,
      response_format: { type: 'text', mime_type: 'application/json', schema: { type: 'object', properties: { label: { type: 'string', enum: INTENTS } }, required: ['label'] } } }),
    signal: AbortSignal.timeout(20000) });
  const body = await r.json().catch(() => null);
  const safe = (v) => JSON.stringify(v).replaceAll(key, '[key]').slice(0, 700);
  if (!r.ok) { console.log(model, 'HTTP', r.status, safe(body?.error ?? body)); return; }
  console.log(model, 'HTTP', r.status, Date.now() - t, 'ms | top keys:', Object.keys(body).join(','), '| steps:', (body.steps ?? []).map((s) => s.type + ':' + (s.content ?? []).map((c) => c.type ?? '?').join('+')).join(' '), '| outputs:', body.outputs ? body.outputs.length : 'none');
  const texts = [...(body.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []), ...(body.outputs ?? [])].filter((p) => typeof p?.text === 'string').map((p) => p.text);
  console.log('   text pieces:', texts.length, texts.map((x) => x.slice(0, 60)).join(' | '));
};
await ask('can i come in sometime for my knee after work');
await ask('what do you charge for a month');
