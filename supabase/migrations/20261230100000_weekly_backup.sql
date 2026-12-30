-- A weekly backup by email, off until someone turns it on in Profile, and bills that count as spending, like load.
-- No entries change. Works with the app version before it, and running it twice changes nothing.
alter table public.settings
  add column if not exists email_backup boolean not null default false,
  add column if not exists backup_sent_on date;

-- Everyone whose backup is due: turned on, and none sent in the last 7 days. Someone with nothing saved is left out.
-- security definer: the daily check runs without anyone signed in. The key stands in for that.
create or replace function public.due_backups(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_reminder_key(p_key);
  return (
    select coalesce(jsonb_agg(jsonb_build_object('user_id', s.user_id, 'email', a.email, 'before', s.backup_sent_on)), '[]')
      from public.settings s
      join auth.users a on a.id = s.user_id
     where s.email_backup and a.email_confirmed_at is not null and a.email <> ''
       and (s.backup_sent_on is null or s.backup_sent_on <= public.manila_today() - 7)
       and (exists (select 1 from public.wallets w where w.user_id = s.user_id)
         or exists (select 1 from public.lenders l where l.user_id = s.user_id)
         or exists (select 1 from public.bills b where b.user_id = s.user_id))
  );
end $$;

-- Takes this week's backup for one person, just before it is sent: everything they have. Null when another run took it.
create or replace function public.take_backup(p_key text, p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  -- The same list as import_data.
  v_tables constant text[] := array['settings', 'wallets', 'lenders', 'utangs', 'installments', 'paylater_purchases',
    'credit_lines', 'bills', 'allowances', 'transactions'];
  t text;
  v_rows jsonb;
  v_all jsonb := '{}';
begin
  perform private.check_reminder_key(p_key);
  update public.settings set backup_sent_on = public.manila_today()
   where user_id = p_user_id and email_backup and (backup_sent_on is null or backup_sent_on <= public.manila_today() - 7);
  if not found then return null; end if;
  foreach t in array v_tables loop
    execute format('select coalesce(jsonb_agg(to_jsonb(q)), ''[]'') from public.%I q where q.user_id = $1', t) into v_rows using p_user_id;
    v_all := v_all || jsonb_build_object(t, v_rows);
  end loop;
  return v_all;
end $$;

-- It couldn't be sent, so it is due again.
create or replace function public.return_backup(p_key text, p_user_id uuid, p_before date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_reminder_key(p_key);
  update public.settings set backup_sent_on = p_before where user_id = p_user_id and backup_sent_on = public.manila_today();
end $$;

revoke execute on function public.due_backups(text) from public, authenticated;
revoke execute on function public.take_backup(text, uuid) from public, authenticated;
revoke execute on function public.return_backup(text, uuid, date) from public, authenticated;
grant execute on function public.due_backups(text) to anon;
grant execute on function public.take_backup(text, uuid) to anon;
grant execute on function public.return_backup(text, uuid, date) to anon;

-- The spending category a bill's payments count under. Null: just a bill. Each payment keeps its own copy, so deleting
-- the bill doesn't change past months.
alter table public.bills add column if not exists spend_as text check (char_length(spend_as) between 1 and 40);
alter table public.transactions add column if not exists spend_as text check (char_length(spend_as) between 1 and 40);

create or replace function public.bill_payment_category() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.spend_as := (select b.spend_as from public.bills b where b.id = new.bill_id);
  return new;
end $$;
create or replace trigger bill_payment_category before insert on public.transactions
  for each row when (new.bill_id is not null) execute function public.bill_payment_category();

create or replace function public.bill_category_changed() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.transactions set spend_as = new.spend_as where bill_id = new.id;
  return null;
end $$;
create or replace trigger bill_category_changed after update of spend_as on public.bills
  for each row when (old.spend_as is distinct from new.spend_as) execute function public.bill_category_changed();

revoke execute on function public.bill_payment_category() from public, anon, authenticated;
revoke execute on function public.bill_category_changed() from public, anon, authenticated;

notify pgrst, 'reload schema';
