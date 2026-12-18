/**
 * Creates the five branches and the six demo logins, one per role. Safe to run again: it adds
 * what is missing and leaves existing passwords alone unless `--new-passwords` is given.
 *
 *   pnpm demo:users --target local
 *
 * Passwords are written to .secrets/demo-logins.md, which git ignores. Nothing is printed.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { createDb } from '@/db/client';
import { branch, staff, staffBranch } from '@/db/schema';
import { serverEnv } from '@/lib/env';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { ROLE_LABEL, type Role } from '@/modules/access/roles';
import { readTarget } from './lib/target';

/** Their five real branches, in the order their website lists them. */
const BRANCHES = [
  { slug: 'koramangala', name: 'Koramangala' },
  { slug: 'indiranagar', name: 'Indiranagar' },
  { slug: 'ulsoor', name: 'Ulsoor' },
  { slug: 'new-bel-road', name: 'New BEL Road' },
  { slug: 'whitefield', name: 'Whitefield' },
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

async function main() {
  const env = serverEnv();
  const target = readTarget(process.argv.slice(2), env.DATABASE_URL);
  const newPasswords = process.argv.includes('--new-passwords');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  const { db, close } = createDb(env.DATABASE_URL, { max: 1 });
  const admin = supabaseAdmin();

  try {
    for (const [sortOrder, item] of BRANCHES.entries()) {
      await db
        .insert(branch)
        .values({ ...item, sortOrder })
        .onConflictDoUpdate({ target: branch.slug, set: { name: item.name, sortOrder } });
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
        password = randomBytes(9).toString('base64url');
        const { data, error } = await admin.auth.admin.createUser({
          email: login.email,
          password,
          email_confirm: true,
        });
        if (error) throw error;
        authUserId = data.user.id;
      } else if (newPasswords) {
        password = randomBytes(9).toString('base64url');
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
