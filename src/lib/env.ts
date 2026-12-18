import { z } from 'zod';

/**
 * An optional WhatsApp value. `.env.example` lists these names with nothing after them, so an
 * empty value counts as not set.
 */
const optionalText = (schema: z.ZodString = z.string().min(1)) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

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
  /** The site's public address, for links we send in messages, e.g. https://demo.example. */
  APP_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.url({ protocol: /^https?$/ }).optional(),
  ),
  /** WhatsApp: Meta's ID of the number we send from. Without it nothing is sent to Meta. */
  WHATSAPP_PHONE_NUMBER_ID: optionalText(),
  /** WhatsApp: Meta's ID of the business account, which owns the templates and forms. */
  WHATSAPP_BUSINESS_ACCOUNT_ID: optionalText(),
  /** WhatsApp: the access token for sending. Never logged, never sent to the browser. */
  WHATSAPP_ACCESS_TOKEN: optionalText(),
  /** WhatsApp: the Meta app's secret, which signs every webhook and form request to us. */
  WHATSAPP_APP_SECRET: optionalText(),
  /** WhatsApp: the word we give Meta, which it repeats when it first checks our webhook address. */
  WHATSAPP_VERIFY_TOKEN: optionalText(),
  /** WhatsApp: PEM private key for form requests. The reader must turn literal `\n` into newlines. */
  WHATSAPP_FLOW_PRIVATE_KEY: optionalText(),
  /** WhatsApp: Meta's ID of the booking form. */
  WHATSAPP_BOOKING_FLOW_ID: optionalText(),
  /** WhatsApp: Meta's ID of the form that moves or cancels a booking. */
  WHATSAPP_CHANGE_FLOW_ID: optionalText(),
  /** "true" while the forms are still drafts at Meta (before a business is verified). */
  WHATSAPP_FLOWS_DRAFT: optionalText(z.string().regex(/^(true|false)$/)),
  /** Demo only. "true" plays the front desk's part: as the clock passes a visit it is checked in,
   * started and finished, so the sample day never fills with "Late". Off in a real clinic. */
  DEMO_PLAY_DAY: optionalText(z.string().regex(/^(true|false)$/)),
  /** Optional. With it, the WhatsApp assistant asks an AI model about messages its own word rules
   * cannot place. Without it, the assistant works on the word rules alone. */
  ANTHROPIC_API_KEY: optionalText(),
  /** Optional, the same job with Google's Gemini, which has a free tier. Wins if both are set. */
  GEMINI_API_KEY: optionalText(),
  /** WhatsApp: our public number for wa.me links; digits only, country code first, no plus. */
  WHATSAPP_PUBLIC_NUMBER: optionalText(z.string().regex(/^[1-9]\d{6,14}$/)),
  /** The owner's own WhatsApp number, digits only with the country code, for the evening summary. */
  WHATSAPP_OWNER_NUMBER: optionalText(z.string().regex(/^[1-9]\d{6,14}$/)),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function serverEnv(): ServerEnv {
  return serverEnvSchema.parse(process.env);
}
