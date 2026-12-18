-- "Last changed" is kept by the database, so no code path can forget it. Every later table with
-- an updated_at column adds the same trigger in its own migration.
create function set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end
$$;
--> statement-breakpoint
create trigger branch_set_updated_at before update on "branch" for each row execute function set_updated_at();
--> statement-breakpoint
create trigger staff_set_updated_at before update on "staff" for each row execute function set_updated_at();
