/**
 * Creates the five branches and the six demo logins, one per role. Safe to run again: it adds
 * what is missing and leaves existing passwords alone unless `--new-passwords` is given.
 * `--one-password` gives all six the same password, easy to type when showing the demo.
 *
 *   pnpm demo:users --target local
 *   pnpm demo:users --target local --new-passwords --one-password
 *
 * Passwords are written to .secrets/demo-logins.md, which git ignores. Nothing is printed.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { createDb } from '@/db/client';
import { branch, staff, staffBranch } from '@/db/schema';
import { serverEnv } from '@/lib/env';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { ROLE_LABEL, type Role } from '@/modules/access/roles';
import { readTarget } from './lib/target';

/**
 * Their five real branches, in the order their website lists them, with the addresses the site
 * gives. The map pins are near each address, not surveyed: check them before any real use.
 */
const BRANCHES = [
  {
    slug: 'koramangala',
    name: 'Koramangala',
    address: 'No. 577, 4th floor, 8th Block, 80 Feet Road, Koramangala',
    latitude: 12.9416,
    longitude: 77.62,
  },
  {
    slug: 'indiranagar',
    name: 'Indiranagar',
    address: 'MSK Plaza, 100 Feet Road, Indiranagar',
    latitude: 12.9719,
    longitude: 77.6412,
  },
  {
    slug: 'ulsoor',
    name: 'Ulsoor',
    address: 'Salma Business House, Kensington Road, Ulsoor',
    latitude: 12.9779,
    longitude: 77.62,
  },
  {
    slug: 'new-bel-road',
    name: 'New BEL Road',
    address: '80 Feet Road, RMV 2nd Stage, New BEL Road',
    latitude: 13.0306,
    longitude: 77.57,
  },
  {
    slug: 'whitefield',
    name: 'Whitefield',
    address: 'Sree Bywaweshwara Arcade, Siddapura, Whitefield',
    latitude: 12.9569,
    longitude: 77.7306,
  },
] as const;

/** Invented people. No real STAIRS staff member appears in the demo. */
const LOGINS: { email: string; fullName: string; role: Role; title: string; branches: string[] }[] =
  [
    {
      email: 'owner@stairs.test',
      fullName: 'Rhea Kapoor',
      role: 'owner',
      title: 'Owner',
      branches: [],
    },
    {
      email: 'manager@stairs.test',
      fullName: 'Farhan Sheikh',
      role: 'branch_manager',
      title: 'Branch manager',
      branches: ['koramangala'],
    },
    {
      email: 'frontdesk@stairs.test',
      fullName: 'Lakshmi Pillai',
      role: 'front_desk',
      title: 'Front desk',
      branches: ['koramangala'],
    },
    {
      email: 'physio@stairs.test',
      fullName: 'Kavya Narayan',
      role: 'physio',
      title: 'Physiotherapist',
      branches: ['koramangala'],
    },
    {
      email: 'coach@stairs.test',
      fullName: 'Dev Kulkarni',
      role: 'coach',
      title: 'Strength coach',
      branches: ['koramangala'],
    },
    {
      email: 'marketing@stairs.test',
      fullName: 'Tara Bose',
      role: 'marketing',
      title: 'Marketing',
      branches: [],
    },
  ];

/** Two words and four random digits: easy to type in front of a client, not easy to guess. */
function easyPassword(): string {
  const words = [
    'Physio',
    'Stretch',
    'Recovery',
    'Mobility',
    'Balance',
    'Stride',
    'Posture',
    'Core',
  ];
  const pick = () => words[randomInt(words.length)] ?? 'Physio';
  return `${pick()}-${pick()}-${String(randomInt(1000, 10000))}`;
}

async function main() {
  const env = serverEnv();
  const target = readTarget(process.argv.slice(2), env.DATABASE_URL);
  const newPasswords = process.argv.includes('--new-passwords');
  // DEMO_PASSWORD lets this computer's copy take the same password as the online one.
  const shared = process.argv.includes('--one-password')
    ? (process.env.DEMO_PASSWORD ?? easyPassword())
    : null;
  const makePassword = () => shared ?? randomBytes(9).toString('base64url');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  const { db, close } = createDb(env.DATABASE_URL, { max: 1 });
  const admin = supabaseAdmin();

  try {
    for (const [sortOrder, item] of BRANCHES.entries()) {
      await db
        .insert(branch)
        .values({ ...item, sortOrder })
        .onConflictDoUpdate({
          target: branch.slug,
          set: {
            name: item.name,
            address: item.address,
            latitude: item.latitude,
            longitude: item.longitude,
            sortOrder,
          },
        });
    }
    const branchId = new Map((await db.select().from(branch)).map((row) => [row.slug, row.id]));

    const { data: listed, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 });
    if (listError) throw listError;
    const existing = new Map(listed.users.map((user) => [user.email, user.id]));

    const lines: string[] = [];
    for (const login of LOGINS) {
      let authUserId = existing.get(login.email);
      let password: string | null = null;
      if (!authUserId) {
        password = makePassword();
        const { data, error } = await admin.auth.admin.createUser({
          email: login.email,
          password,
          email_confirm: true,
        });
        if (error) throw error;
        authUserId = data.user.id;
      } else if (newPasswords) {
        password = makePassword();
        const { error } = await admin.auth.admin.updateUserById(authUserId, { password });
        if (error) throw error;
      }

      const person = {
        fullName: login.fullName,
        role: login.role,
        title: login.title,
        authUserId,
        active: true,
      };
      const [row] = await db
        .insert(staff)
        .values({ ...person, email: login.email })
        .onConflictDoUpdate({ target: staff.email, set: { ...person, updatedAt: new Date() } })
        .returning({ id: staff.id });
      if (!row) throw new Error(`Could not save ${login.email}.`);
      await db.delete(staffBranch).where(eq(staffBranch.staffId, row.id));
      for (const slug of login.branches) {
        const id = branchId.get(slug);
        if (!id) throw new Error(`No branch called ${slug}.`);
        await db.insert(staffBranch).values({ staffId: row.id, branchId: id });
      }
      lines.push(
        `| ${ROLE_LABEL[login.role]} | ${login.fullName} | ${login.email} | ${password ?? '(unchanged, see the earlier file or run with --new-passwords)'} |`,
      );
    }

    const changed = lines.some((line) => !line.includes('(unchanged'));
    if (changed) {
      mkdirSync('.secrets', { recursive: true });
      const file = `.secrets/demo-logins${target === 'hosted' ? '-hosted' : ''}.md`;
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- one of two fixed names chosen above, never from input
      writeFileSync(
        file,
        [
          `# Demo logins (${target})`,
          '',
          'Sample people for the demo. Do not commit this file.',
          '',
          ...(shared ? [`**One password for all six:** \`${shared}\``, ''] : []),
          '| Role | Name | Email | Password |',
          '|---|---|---|---|',
          ...lines,
          '',
        ].join('\n'),
      );
      console.log(`Branches and logins are ready. Passwords are in ${file}.`);
    } else {
      console.log('Branches and logins are ready. No password was changed.');
    }
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
