-- Tells you on Home when Bulsa's emails stop. No entries change. Works with the app version before it, and running it
-- twice changes nothing.

-- How the last daily check went, for everyone. Starts as fine, so nothing is shown before the first one.
create table if not exists private.email_check (
  one boolean primary key default true check (one),
  ok_on date default public.manila_today(),
  problem text check (problem in ('password', 'mail'))
);
insert into private.email_check default values on conflict do nothing;

-- Emails to one person that couldn't be sent. The row goes once one is sent.
create table if not exists private.email_failures (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('reminder', 'backup')),
  day date not null,
  primary key (user_id, kind)
);
alter table private.email_check enable row level security;
alter table private.email_failures enable row level security;
revoke all on private.email_check, private.email_failures from public, anon, authenticated;

-- The daily check says if it could sign in to Gmail. Null: it could.
-- security definer: it runs without anyone signed in. The key stands in for that.
create or replace function public.note_email_check(p_key text, p_problem text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_reminder_key(p_key);
  update private.email_check set problem = p_problem, ok_on = case when p_problem is null then public.manila_today() else ok_on end where one;
end $$;

create or replace function public.note_email(p_key text, p_user_id uuid, p_kind text, p_sent boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_reminder_key(p_key);
  if p_sent then
    delete from private.email_failures where user_id = p_user_id and kind = p_kind;
  else
    insert into private.email_failures (user_id, kind, day) values (p_user_id, p_kind, public.manila_today())
      on conflict (user_id, kind) do update set day = excluded.day;
  end if;
end $$;

-- What Home shows. security definer: it reads the two private tables, and only the caller's own rows in them.
create or replace function public.email_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('reminders', s.email_reminders, 'backup', s.email_backup, 'ok_on', c.ok_on, 'problem', c.problem,
    'reminder_failed', (select f.day from private.email_failures f where f.user_id = s.user_id and f.kind = 'reminder'),
    'backup_failed', (select f.day from private.email_failures f where f.user_id = s.user_id and f.kind = 'backup'))
    from public.settings s cross join private.email_check c
   where s.user_id = (select auth.uid())
$$;

revoke execute on function public.note_email_check(text, text) from public, authenticated;
revoke execute on function public.note_email(text, uuid, text, boolean) from public, authenticated;
revoke execute on function public.email_status() from public, anon;
grant execute on function public.note_email_check(text, text) to anon;
grant execute on function public.note_email(text, uuid, text, boolean) to anon;
grant execute on function public.email_status() to authenticated;

notify pgrst, 'reload schema';
