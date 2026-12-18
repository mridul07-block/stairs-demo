/**
 * Sends the settings in `.env.hosted` to the online site (Vercel, production). No value is ever
 * printed: only the names.
 *
 *   pnpm hosted:env                       send every setting in .env.hosted
 *   pnpm hosted:env GEMINI_API_KEY        send only the named ones
 *   pnpm hosted:env --from-clipboard GEMINI_API_KEY
 *                                         first save what was just copied (for example with a
 *                                         "Copy" button on a key's page) as that setting, then
 *                                         send it. The clipboard is emptied afterwards.
 *
 * A changed setting reaches the site with the next deploy: push a commit, or run
 * `pnpm exec vercel deploy --prod`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FILE = '.env.hosted';

/** Settings that are not secret, so Vercel may show them again. Everything else is stored hidden. */
const PLAIN = new Set([
  'APP_URL',
  'DEMO_PLAY_DAY',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_BUSINESS_ACCOUNT_ID',
  'WHATSAPP_PUBLIC_NUMBER',
  'WHATSAPP_BOOKING_FLOW_ID',
  'WHATSAPP_CHANGE_FLOW_ID',
  'WHATSAPP_FLOWS_DRAFT',
]);

const NAME = /^[A-Z][A-Z0-9_]*$/;

/** The settings of an env file, in order. A value keeps everything after the first `=`. */
export function readSettings(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf('=');
    if (at <= 0 || line.trimStart().startsWith('#')) continue;
    const name = line.slice(0, at).trim();
    if (NAME.test(name)) found.set(name, line.slice(at + 1));
  }
  return found;
}

/** The file's text with one setting added or replaced; every other line is left as it was. */
export function withSetting(text: string, name: string, value: string): string {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((line) => line.startsWith(`${name}=`));
  if (at >= 0) lines[at] = `${name}=${value}`;
  else {
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    lines.push(`${name}=${value}`, '');
  }
  return lines.join('\n');
}

function clipboard(): string {
  const read = spawnSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard -Raw'], {
    encoding: 'utf8',
  });
  if (read.status !== 0) throw new Error('The clipboard could not be read (this needs Windows).');
  spawnSync('powershell', ['-NoProfile', '-Command', "Set-Clipboard ' '"]);
  return read.stdout.trim();
}

function send(name: string, value: string): boolean {
  // The value goes in on standard input, so it is in no command line and no log.
  // One command line for the shell (Vercel's command is a .cmd file on Windows). Every word in it
  // is fixed, apart from the name, which `main` has checked is only capitals, digits and "_".
  const kind = PLAIN.has(name) ? '--no-sensitive' : '--sensitive';
  const sent = spawnSync(`vercel env add ${name} --environment production --force --yes ${kind}`, {
    input: value,
    encoding: 'utf8',
    shell: true,
  });
  return sent.status === 0;
}

function main(argv: string[]): void {
  if (!existsSync(FILE)) throw new Error(`${FILE} is missing. See docs/runbooks/going-online.md.`);
  const fromClipboard = argv.includes('--from-clipboard');
  const names = argv.filter((word) => !word.startsWith('--'));
  for (const name of names) {
    if (!NAME.test(name)) throw new Error(`"${name}" is not a setting name.`);
  }

  if (fromClipboard) {
    const [name] = names;
    if (names.length !== 1 || !name) {
      throw new Error('Give one name, for example: --from-clipboard GEMINI_API_KEY');
    }
    const value = clipboard();
    if (value.length < 8 || /\s/.test(value)) {
      throw new Error('The clipboard does not hold one key. Press the Copy button again.');
    }
    writeFileSync(FILE, withSetting(readFileSync(FILE, 'utf8'), name, value));
    console.log(`Saved ${name} in ${FILE}.`);
  }

  const settings = readSettings(readFileSync(FILE, 'utf8'));
  const wanted = names.length > 0 ? names : [...settings.keys()];
  let failed = 0;
  for (const name of wanted) {
    const value = settings.get(name);
    if (value === undefined || value === '') {
      console.log(`${name}: not in ${FILE}, skipped`);
      continue;
    }
    const ok = send(name, value);
    if (!ok) failed += 1;
    console.log(`${name}: ${ok ? 'sent' : 'FAILED'}${PLAIN.has(name) ? '' : ' (hidden)'}`);
  }
  if (failed > 0) throw new Error(`${failed} setting(s) could not be sent. Is Vercel signed in?`);
  console.log('Done. The site uses changed settings from its next deploy.');
}

// Only when run as a command, not when a test imports the helpers above.
if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/hosted-env.ts')) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
