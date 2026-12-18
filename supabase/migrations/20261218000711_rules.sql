-- Rules the database itself enforces, so no code path can break them. Hand-written: drizzle-kit
-- does not track triggers, sequences or exclusion rules.

-- 1. "Last changed" is kept by the database. Every table with updated_at gets this trigger.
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
do $$
declare
  t text;
begin
  for t in
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'updated_at'
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end
$$;
--> statement-breakpoint

-- 2. No double booking: one person cannot have two live visits, or two holds, that overlap.
create extension if not exists btree_gist with schema extensions;
--> statement-breakpoint
alter table "appointment" add constraint "appointment_no_overlap"
  exclude using gist ("staff_id" with =, tstzrange("starts_at", "ends_at") with &&)
  where ("status" <> 'cancelled');
--> statement-breakpoint
alter table "slot_hold" add constraint "slot_hold_no_overlap"
  exclude using gist ("staff_id" with =, tstzrange("starts_at", "ends_at") with &&);
--> statement-breakpoint
-- A hold blocks its time until it is deleted, even after it expires: the index cannot read the
-- clock. The booking code ignores expired holds and deletes them as it goes.

-- One person's working hours on a weekday never overlap each other.
alter table "roster" add constraint "roster_no_overlap"
  exclude using gist ("staff_id" with =, "weekday" with =, int4range("start_min", "end_min") with &&);
--> statement-breakpoint

-- 3. Every change to a visit gets the next number, so an open calendar can ask "anything new
--    since number N?" with one small indexed read. Numbers are handed out one writer at a time
--    (the lock lasts until that writer commits), so a lower number can never appear after a
--    higher one has been seen. Booking code takes the package lock first, then writes the visit.
create sequence appointment_change_seq;
--> statement-breakpoint
create function stamp_appointment_change() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(727001);
  new.change_no = nextval('public.appointment_change_seq');
  return new;
end
$$;
--> statement-breakpoint
create trigger appointment_stamp_change before insert or update on "appointment"
  for each row execute function stamp_appointment_change();
--> statement-breakpoint

-- 4. Credit lines and audit lines are only ever added. A balance is always the sum of its lines.
create function refuse_change() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% lines are only ever added, never changed or removed', tg_table_name
    using errcode = 'restrict_violation';
end
$$;
--> statement-breakpoint
create trigger credit_entry_append_only before update or delete on "credit_entry"
  for each row execute function refuse_change();
--> statement-breakpoint
create trigger audit_event_append_only before update or delete on "audit_event"
  for each row execute function refuse_change();
--> statement-breakpoint
-- Emptying these two tables stays possible on purpose: the demo reset does it. Nothing in the
-- app does.

-- 5. A visit is cancelled, never deleted, so open calendars always hear about it.
create function refuse_delete() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% rows are never deleted', tg_table_name using errcode = 'restrict_violation';
end
$$;
--> statement-breakpoint
create trigger appointment_no_delete before delete on "appointment"
  for each row execute function refuse_delete();
