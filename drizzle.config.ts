import { defineConfig } from 'drizzle-kit';

// Migrations go to supabase/migrations with timestamp names, so the Supabase CLI applies them
// (`supabase start`, `supabase db reset`, `supabase db push`). Generating needs no database.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './supabase/migrations',
  migrations: { prefix: 'supabase' },
  strict: true,
  verbose: true,
});
