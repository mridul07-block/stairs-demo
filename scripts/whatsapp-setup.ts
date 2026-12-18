/**
 * Sets up the WhatsApp side at Meta: the key the forms are encrypted with, the two forms, and
 * the approved messages (templates). It needs the WHATSAPP_ values in .env.local first; see
 * docs/runbooks/whatsapp.md. Run one step at a time:
 *
 *   pnpm whatsapp:setup key                     makes the form key and gives Meta its public half
 *   pnpm whatsapp:setup flows --url https://…   uploads the two forms, pointing at that site
 *   pnpm whatsapp:setup templates --target local|hosted   registers the timed messages
 *   pnpm whatsapp:setup check                   shows what Meta has
 *
 * Nothing secret is printed. The private key is written to .secrets/, which git ignores.
 */
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDb } from '@/db/client';
import { messageTemplate } from '@/db/schema';
import { serverEnv } from '@/lib/env';
import { GRAPH_VERSION } from '@/modules/messaging/transport';
import { TEMPLATE_KEYS, TEMPLATE_LANGUAGE, TEMPLATES } from '@/modules/messaging/templates';
import { readTarget } from './lib/target';

const KEY_FILE = '.secrets/whatsapp-flow-private.pem';
const FLOWS = [
  { kind: 'booking', name: 'STAIRS book a visit', env: 'WHATSAPP_BOOKING_FLOW_ID' },
  { kind: 'change', name: 'STAIRS change or cancel', env: 'WHATSAPP_CHANGE_FLOW_ID' },
] as const;

function need(
  name: 'WHATSAPP_ACCESS_TOKEN' | 'WHATSAPP_PHONE_NUMBER_ID' | 'WHATSAPP_BUSINESS_ACCOUNT_ID',
) {
  const value = serverEnv()[name];
  if (!value) throw new Error(`${name} is not set in .env.local.`);
  return value;
}

async function graph(path: string, init?: { method?: string; body?: BodyInit; json?: unknown }) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${need('WHATSAPP_ACCESS_TOKEN')}`,
  };
  let body = init?.body;
  if (init?.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.json);
  }
  const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`, {
    method: init?.method ?? 'GET',
    headers,
    body,
  });
  const answer = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    const error = answer.error as { message?: string } | undefined;
    throw new Error(
      `Meta refused (${String(response.status)}): ${error?.message ?? 'no reason given'}`,
    );
  }
  return answer;
}

async function key(): Promise<void> {
  mkdirSync('.secrets', { recursive: true });
  if (existsSync(KEY_FILE)) {
    console.log(`${KEY_FILE} is already there. Delete it first if you really want a new key.`);
  } else {
    const pair = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    writeFileSync(KEY_FILE, pair.privateKey, { mode: 0o600 });
    writeFileSync('.secrets/whatsapp-flow-public.pem', pair.publicKey);
    console.log(`Made a new key. The private half is in ${KEY_FILE}.`);
  }
  const body = new FormData();
  body.set('business_public_key', readFileSync('.secrets/whatsapp-flow-public.pem', 'utf8'));
  await graph(`${need('WHATSAPP_PHONE_NUMBER_ID')}/whatsapp_business_encryption`, {
    method: 'POST',
    body,
  });
  console.log('Meta has the public half now.');
  console.log(
    `Next: put the contents of ${KEY_FILE} into WHATSAPP_FLOW_PRIVATE_KEY (in .env.local and on the host), with each line break written as \\n.`,
  );
}

async function flows(argv: readonly string[]): Promise<void> {
  const at = argv.indexOf('--url');
  const site = at >= 0 ? argv[at + 1] : serverEnv().APP_URL;
  if (!site?.startsWith('https://')) {
    throw new Error('Say where the site is: --url https://your-site (Meta only calls https).');
  }
  const env = serverEnv();
  for (const flow of FLOWS) {
    const endpoint = `${site.replace(/\/$/, '')}/api/flows/${flow.kind}`;
    let id = env[flow.env];
    if (id) {
      await graph(id, { method: 'POST', json: { endpoint_uri: endpoint } });
    } else {
      const made = await graph(`${need('WHATSAPP_BUSINESS_ACCOUNT_ID')}/flows`, {
        method: 'POST',
        json: { name: flow.name, categories: ['APPOINTMENT_BOOKING'], endpoint_uri: endpoint },
      });
      id = String(made.id);
      console.log(`Made the "${flow.name}" form. Set ${flow.env}=${id}`);
    }
    const body = new FormData();
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- one of two fixed file names in this repository
    const file = readFileSync(join('whatsapp', 'flows', `${flow.kind}.json`));
    body.set('file', new Blob([file], { type: 'application/json' }), 'flow.json');
    body.set('name', 'flow.json');
    body.set('asset_type', 'FLOW_JSON');
    const uploaded = await graph(`${id}/assets`, { method: 'POST', body });
    const problems = Array.isArray(uploaded.validation_errors) ? uploaded.validation_errors : [];
    console.log(
      problems.length === 0
        ? `Uploaded ${flow.kind}.json. It calls ${endpoint}`
        : `Uploaded ${flow.kind}.json, but Meta found ${String(problems.length)} problem(s):\n${JSON.stringify(problems, null, 2)}`,
    );
  }
  console.log('The forms are drafts. Keep WHATSAPP_FLOWS_DRAFT=true until they are published.');
}

async function templates(argv: readonly string[]): Promise<void> {
  const env = serverEnv();
  readTarget(argv, env.DATABASE_URL);
  const waba = need('WHATSAPP_BUSINESS_ACCOUNT_ID');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  const { db, close } = createDb(env.DATABASE_URL, { max: 1 });
  try {
    const listed = await graph(`${waba}/message_templates?fields=name,status&limit=200`);
    const have = new Map(
      (Array.isArray(listed.data) ? (listed.data as { name: string; status: string }[]) : []).map(
        (item) => [item.name, item.status],
      ),
    );
    for (const key of TEMPLATE_KEYS) {
      const template = TEMPLATES[key];
      let status = have.get(template.metaName);
      if (!status) {
        const made = await graph(`${waba}/message_templates`, {
          method: 'POST',
          json: {
            name: template.metaName,
            language: TEMPLATE_LANGUAGE,
            category: template.category,
            components: [
              { type: 'BODY', text: template.body, example: { body_text: [template.example] } },
            ],
          },
        });
        status = typeof made.status === 'string' ? made.status : 'PENDING';
      }
      await db
        .insert(messageTemplate)
        .values({
          key,
          metaName: template.metaName,
          language: TEMPLATE_LANGUAGE,
          body: template.body,
          status,
        })
        .onConflictDoUpdate({
          target: messageTemplate.key,
          set: { metaName: template.metaName, body: template.body, status, updatedAt: new Date() },
        });
      console.log(`${template.metaName}: ${status}`);
    }
  } finally {
    await close();
  }
}

async function check(): Promise<void> {
  const env = serverEnv();
  const number = await graph(
    `${need('WHATSAPP_PHONE_NUMBER_ID')}?fields=display_phone_number,verified_name,quality_rating`,
  );
  console.log(`Number: ${String(number.display_phone_number)} (${String(number.verified_name)})`);
  for (const flow of FLOWS) {
    const id = env[flow.env];
    if (!id) {
      console.log(`${flow.kind} form: not made yet`);
      continue;
    }
    const found = await graph(`${id}?fields=name,status,validation_errors`);
    const problems = Array.isArray(found.validation_errors) ? found.validation_errors.length : 0;
    console.log(`${flow.kind} form: ${String(found.status)}, ${String(problems)} problem(s)`);
  }
  const listed = await graph(
    `${need('WHATSAPP_BUSINESS_ACCOUNT_ID')}/message_templates?fields=name,status&limit=200`,
  );
  const have = Array.isArray(listed.data)
    ? (listed.data as { name: string; status: string }[])
    : [];
  for (const key of TEMPLATE_KEYS) {
    const name = TEMPLATES[key].metaName;
    console.log(`${name}: ${have.find((item) => item.name === name)?.status ?? 'not registered'}`);
  }
}

const [step, ...rest] = process.argv.slice(2);
const steps: Record<string, () => Promise<void>> = {
  key,
  flows: () => flows(rest),
  templates: () => templates(rest),
  check,
};
const run = step ? steps[step] : undefined;
if (!run) {
  console.error('Say which step: key, flows, templates or check.');
  process.exit(1);
}
run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'It failed.');
  process.exit(1);
});
