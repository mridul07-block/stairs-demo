-- The browser never calls Supabase's data address: our server is the only reader and writer,
-- and it connects as the owner. Row-level security with no policies already returns nothing to
-- Supabase's API roles; this also takes away the rights those roles get by default, for anything
-- made so far and for everything a later migration makes. The service key loses its rights too:
-- it is used only to create sign-in users, which needs none of these tables.
revoke all on all tables in schema public from anon, authenticated, service_role;
--> statement-breakpoint
revoke all on all sequences in schema public from anon, authenticated, service_role;
--> statement-breakpoint
revoke all on all functions in schema public from anon, authenticated, service_role;
--> statement-breakpoint
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
--> statement-breakpoint
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
--> statement-breakpoint
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
--> statement-breakpoint
-- Functions are open to every role unless told otherwise, and only the form without a schema can
-- change that. From here on a function made by a migration can be run by its owner alone.
alter default privileges for role postgres revoke execute on functions from public;
