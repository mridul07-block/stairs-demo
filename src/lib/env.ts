import { z } from 'zod';

/**
 * Server environment variables, checked in one place. Secrets live only in the environment;
 * `.env.example` lists every name. Read on each call so tests can stub `process.env`.
 */
const serverEnvSchema = z.object({
  /** Set by Vercel: "production", "preview" or "development". Absent on this PC. */
  VERCEL_ENV: z.enum(['development', 'preview', 'production']).optional(),
  /** Set by Vercel: the function region, for example "bom1". */
  VERCEL_REGION: z.string().min(1).optional(),
  /** Set by Vercel: the git commit of the deployment. */
  VERCEL_GIT_COMMIT_SHA: z.string().min(1).optional(),
  /** Postgres for the app at run time. Hosted: the Supabase transaction pooler, port 6543. */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  /** Supabase API, called only from the server. */
  SUPABASE_URL: z.url({ protocol: /^https?$/ }).optional(),
  /** The anon key; the server uses it for sign-in on behalf of staff. */
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  /** The service role key, for creating demo logins by command. Never sent to the browser. */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  /** Sent by the database's every-minute tick to /api/jobs/tick; at least 32 characters. */
  JOBS_SECRET: z.string().min(32).optional(),
  /** Signs client links (/p/...) and the owner's "View as" cookie; at least 32 characters. */
  LINK_SECRET: z.string().min(32).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function serverEnv(): ServerEnv {
  return serverEnvSchema.parse(process.env);
}
