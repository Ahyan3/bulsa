-- Reminders by email, off until someone turns them on in Profile. No entries change. Works with the app version before
-- it, and running it twice changes nothing: the key at the end stays the same.
alter table public.settings add column if not exists email_reminders boolean not null default false;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- The key the daily check shows. Only Vercel has it, as CRON_SECRET.
create table if not exists private.reminder_key (
  one boolean primary key default true check (one),
  key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.reminder_key default values on conflict do nothing;

-- The last day each person was emailed, so nobody gets two in a day.
create table if not exists private.reminders_sent (
  user_id uuid primary key references auth.users(id) on delete cascade,
  day date not null,
  before date
);
alter table private.reminder_key enable row level security;
alter table private.reminders_sent enable row level security;
revoke all on private.reminder_key, private.reminders_sent from public, anon, authenticated;

create or replace function private.check_reminder_key(p_key text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_key is null or not exists (select 1 from private.reminder_key where sha256(key::bytea) = sha256(p_key::bytea)) then
    raise exception 'wrong key';
  end if;
end $$;

-- Everyone who turned reminders on and wasn't emailed today, with what they have to pay up to 3 days from now.
-- security definer: the daily check runs without anyone signed in. The key stands in for that.
create or replace function public.due_reminders(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_until date := public.manila_today() + 3;
begin
  perform private.check_reminder_key(p_key);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', s.user_id,
      'email', a.email,
      'first', r.day is null,
      'dues', (
        select coalesce(jsonb_agg(d), '[]') from (
          select i.due_date as date, i.amount_centavos as centavos,
                 case when u.monthly_bills or u.title = l.name then l.name else l.name || ' · ' || u.title end as name
            from public.installments i
            join public.utangs u on u.id = i.utang_id
            join public.lenders l on l.id = u.lender_id
           where i.user_id = s.user_id and i.status <> 'paid' and i.due_date <= v_until
          union all
          select c.next_due_date, c.min_due_centavos, c.name
            from public.credit_lines c
           where c.user_id = s.user_id and not c.archived and c.min_due_centavos > 0 and c.next_due_date <= v_until
        ) d
      ),
      -- A late bill can have missed more than one month, so the app counts those.
      'bills', (
        select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'amount_centavos', b.amount_centavos,
          'interval_months', b.interval_months, 'due_day', b.due_day, 'next_due_date', b.next_due_date,
          'payments_total', b.payments_total, 'payments_made', b.payments_made)), '[]')
          from public.bills b where b.user_id = s.user_id and b.next_due_date <= v_until
      )
    )), '[]')
      from public.settings s
      join auth.users a on a.id = s.user_id
      left join private.reminders_sent r on r.user_id = s.user_id
     where s.email_reminders and a.email_confirmed_at is not null and a.email <> ''
       and (r.day is null or r.day < public.manila_today())
  );
end $$;

-- Takes today's email for one person, just before it is sent. False when another run already took it.
create or replace function public.take_reminder(p_key text, p_user_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_reminder_key(p_key);
  insert into private.reminders_sent as r (user_id, day) values (p_user_id, public.manila_today())
    on conflict (user_id) do update set before = r.day, day = excluded.day where r.day < excluded.day;
  return found;
end $$;

-- It couldn't be sent, so today is free again.
create or replace function public.return_reminder(p_key text, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_reminder_key(p_key);
  delete from private.reminders_sent where user_id = p_user_id and day = public.manila_today() and before is null;
  update private.reminders_sent set day = before, before = null
   where user_id = p_user_id and day = public.manila_today() and before is not null;
end $$;

revoke execute on function private.check_reminder_key(text) from public, anon, authenticated;
revoke execute on function public.due_reminders(text) from public, authenticated;
revoke execute on function public.take_reminder(text, uuid) from public, authenticated;
revoke execute on function public.return_reminder(text, uuid) from public, authenticated;
grant execute on function public.due_reminders(text) to anon;
grant execute on function public.take_reminder(text, uuid) to anon;
grant execute on function public.return_reminder(text, uuid) to anon;

notify pgrst, 'reload schema';

-- Copy this into Vercel as CRON_SECRET. Don't share it.
select key as "CRON_SECRET" from private.reminder_key;
