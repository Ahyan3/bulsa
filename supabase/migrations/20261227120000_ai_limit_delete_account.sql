-- A daily limit on Fill from screenshot, and Delete my account.
-- No entries change until someone deletes their own account. Works with the app version before it, and running it
-- twice changes nothing.

-- The app's API can't reach this schema, so nobody can reset their own count.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.ai_fills (
  -- No link to auth.users: deleting an account and signing up again must not free up the shared limit.
  -- Rows are removed the day after.
  user_id uuid not null,
  day date not null,
  used int not null default 0,
  primary key (user_id, day)
);
alter table private.ai_fills enable row level security;
revoke all on private.ai_fills from public, anon, authenticated;

-- Counts one screenshot. Answers 'ok', 'person' (20 today) or 'everyone' (200 today, all accounts together).
-- security definer: people may add to the count, but not see or change the table.
create or replace function public.use_ai_fill() returns text
language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Manila')::date;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  -- One at a time, so several sent together can't slip past the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('bulsa ai_fills'));
  delete from private.ai_fills where day < v_today;
  if (select used from private.ai_fills where user_id = auth.uid() and day = v_today) >= 20 then return 'person'; end if;
  if (select sum(used) from private.ai_fills where day = v_today) >= 200 then return 'everyone'; end if;
  insert into private.ai_fills as f (user_id, day, used) values (auth.uid(), v_today, 1)
    on conflict (user_id, day) do update set used = f.used + 1;
  return 'ok';
end $$;

-- Deletes the signed-in person's login and everything they have, or nothing if any part fails.
-- security definer: only this may touch auth.users, and only the caller's own row.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  -- Lenders can't go while these point at them.
  delete from public.utangs where user_id = auth.uid();
  delete from public.credit_lines where user_id = auth.uid();
  -- Every other table goes with the login.
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.use_ai_fill() from public, anon;
revoke execute on function public.delete_account() from public, anon;
grant execute on function public.use_ai_fill() to authenticated;
grant execute on function public.delete_account() to authenticated;

notify pgrst, 'reload schema';
