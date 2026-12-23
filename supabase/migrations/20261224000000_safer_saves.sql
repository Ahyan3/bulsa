-- Safer saves: a repeated tap or a retry after a dropped connection can't save twice, credit line payments can be
-- undone, and Bulsa's access rules are written down instead of relying on Supabase's defaults.
-- Works with the app version before it, changes no entries, and running it twice changes nothing.

-- One row per save the app asked for. The app sends the same id when it tries again.
create table if not exists public.saved_requests (
  id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  result_id uuid,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.saved_requests enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'saved_requests') then
    create policy "own rows select" on public.saved_requests for select to authenticated using ((select auth.uid()) = user_id);
    create policy "own rows insert" on public.saved_requests for insert to authenticated with check ((select auth.uid()) = user_id);
    create policy "own rows update" on public.saved_requests for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
    create policy "own rows delete" on public.saved_requests for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end $$;

-- True the first time an id is seen. A second save with the same id waits for the first one, then gets false.
-- If the save fails, the id is rolled back with it, so it can be tried again.
create or replace function public.start_request(p_request_id uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_request_id is null then raise exception 'request id is missing'; end if;
  insert into public.saved_requests (id) values (p_request_id) on conflict do nothing;
  return found;
end $$;

create or replace function public.finish_request(p_request_id uuid, p_result uuid) returns uuid
language sql security invoker set search_path = '' as $$
  update public.saved_requests set result_id = p_result where id = p_request_id returning result_id
$$;

create or replace function public.request_result(p_request_id uuid) returns uuid
language sql stable security invoker set search_path = '' as $$
  select result_id from public.saved_requests where id = p_request_id
$$;

-- The same functions as before, with a request id. They have no optional parameters, so calls without one
-- still reach the originals.
create or replace function public.record_cash(p_request_id uuid, p_wallet_id uuid, p_type text, p_amount bigint,
  p_category text, p_note text, p_on date) returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.start_request(p_request_id) then return public.request_result(p_request_id); end if;
  return public.finish_request(p_request_id, public.record_cash(p_wallet_id, p_type, p_amount, p_category, p_note, p_on));
end $$;

create or replace function public.transfer_between(p_request_id uuid, p_from uuid, p_to uuid, p_amount bigint, p_note text) returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.start_request(p_request_id) then return public.request_result(p_request_id); end if;
  return public.finish_request(p_request_id, public.transfer_between(p_from, p_to, p_amount, p_note));
end $$;

create or replace function public.create_utang(p_request_id uuid, p_lender_id uuid, p_title text, p_principal bigint, p_total bigint,
  p_count int, p_frequency text, p_start_date date, p_first_due date) returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.start_request(p_request_id) then return public.request_result(p_request_id); end if;
  return public.finish_request(p_request_id,
    public.create_utang(p_lender_id, p_title, p_principal, p_total, p_count, p_frequency, p_start_date, p_first_due));
end $$;

create or replace function public.add_paylater_purchase(p_request_id uuid, p_lender_id uuid, p_title text, p_amount bigint, p_total bigint,
  p_months int, p_bought_on date, p_first_due date, p_log boolean, p_category text, p_note text) returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.start_request(p_request_id) then return public.request_result(p_request_id); end if;
  return public.finish_request(p_request_id,
    public.add_paylater_purchase(p_lender_id, p_title, p_amount, p_total, p_months, p_bought_on, p_first_due, p_log, p_category, p_note));
end $$;

create or replace function public.add_loan(p_request_id uuid, p_lender_id uuid, p_title text, p_amount bigint, p_total bigint,
  p_months int, p_borrowed_on date, p_first_due date, p_wallet_id uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.start_request(p_request_id) then return public.request_result(p_request_id); end if;
  return public.finish_request(p_request_id,
    public.add_loan(p_lender_id, p_title, p_amount, p_total, p_months, p_borrowed_on, p_first_due, p_wallet_id));
end $$;

create or replace function public.pay_credit_line(p_request_id uuid, p_credit_line_id uuid, p_wallet_id uuid, p_amount bigint) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if public.start_request(p_request_id) then
    perform public.pay_credit_line(p_credit_line_id, p_wallet_id, p_amount);
  end if;
end $$;

-- p_next_date is the payout date the person saw, so a repeated tap can't receive the one after it too.
create or replace function public.receive_allowance(p_allowance_id uuid, p_next_date date, p_amount bigint) returns date
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.allowances where id = p_allowance_id and next_date = p_next_date for update;
  if not found then raise exception 'this payout was already received or skipped. Refresh the page'; end if;
  return public.receive_allowance(p_allowance_id, p_amount);
end $$;

-- Credit line payments ------------------------------------------------
-- The minimum due and due date before a payment, so undoing it can put them back.
alter table public.transactions
  add column if not exists credit_min_centavos bigint,
  add column if not exists credit_due_date date;

-- The due date moves only when a payment covers a minimum. It used to move a month on every extra payment too.
-- Paying the whole balance leaves no minimum behind.
create or replace function public.pay_credit_line(p_credit_line_id uuid, p_wallet_id uuid, p_amount bigint)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  c public.credit_lines%rowtype;
  v_min bigint;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'amount must be more than 0'; end if;
  select * into c from public.credit_lines where id = p_credit_line_id for update;
  if not found then raise exception 'credit line not found'; end if;
  if p_amount > c.balance_centavos then raise exception 'amount is more than the balance owed'; end if;
  update public.wallets set balance_centavos = balance_centavos - p_amount where id = p_wallet_id;
  if not found then raise exception 'wallet not found'; end if;
  v_min := least(greatest(c.min_due_centavos - p_amount, 0), c.balance_centavos - p_amount);
  update public.credit_lines
     set balance_centavos = c.balance_centavos - p_amount,
         min_due_centavos = v_min,
         next_due_date = case when c.min_due_centavos > 0 and v_min = 0
           then public.next_schedule_date(c.next_due_date, array[c.due_day]) else c.next_due_date end
   where id = p_credit_line_id;
  insert into public.transactions (wallet_id, type, amount_centavos, category, credit_line_id, occurred_on, credit_min_centavos, credit_due_date)
  values (p_wallet_id, 'payment', p_amount, 'credit_line', p_credit_line_id, public.manila_today(), c.min_due_centavos, c.next_due_date);
end $$;

-- Delete an entry and reverse its effect on balances. A credit line payment goes back on the credit line. Payments of
-- something that was deleted since can go too: there is no other place left to undo them.
create or replace function public.delete_transaction(p_id uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  t public.transactions%rowtype;
  c public.credit_lines%rowtype;
  v_latest uuid;
  v_min bigint;
  v_same boolean;
begin
  select * into t from public.transactions where id = p_id for update;
  if not found then raise exception 'transaction not found'; end if;
  if t.type = 'payment' then
    if t.installment_id is not null or t.bill_id is not null then
      raise exception 'undo this payment from its Utang or Bills page instead';
    end if;
    if t.credit_line_id is not null then
      select * into c from public.credit_lines where id = t.credit_line_id for update;
      select id into v_latest from public.transactions
       where credit_line_id = t.credit_line_id and type = 'payment' order by created_at desc, id limit 1;
      if v_latest is distinct from t.id then raise exception 'undo the latest payment first'; end if;
      -- The minimum and date go back only if they are still what the payment left. A newer statement stays.
      v_min := least(greatest(t.credit_min_centavos - t.amount_centavos, 0), c.balance_centavos);
      v_same := c.min_due_centavos = v_min and c.next_due_date = case when t.credit_min_centavos > 0 and v_min = 0
        then public.next_schedule_date(t.credit_due_date, array[c.due_day]) else t.credit_due_date end;
      update public.credit_lines
         set balance_centavos = c.balance_centavos + t.amount_centavos,
             min_due_centavos = case when v_same then t.credit_min_centavos else c.min_due_centavos end,
             next_due_date = case when v_same then t.credit_due_date else c.next_due_date end
       where id = c.id;
    end if;
    update public.wallets set balance_centavos = balance_centavos + t.amount_centavos where id = t.wallet_id;
  elsif t.type = 'income' then
    update public.wallets set balance_centavos = balance_centavos - t.amount_centavos where id = t.wallet_id;
  elsif t.type = 'expense' then
    update public.wallets set balance_centavos = balance_centavos + t.amount_centavos where id = t.wallet_id;
  elsif t.type = 'transfer' then
    update public.wallets set balance_centavos = balance_centavos + t.amount_centavos where id = t.wallet_id;
    update public.wallets set balance_centavos = balance_centavos - t.amount_centavos where id = t.to_wallet_id;
  end if;
  delete from public.transactions where id = p_id;
end $$;

-- Access. Someone who isn't signed in gets nothing at all; row level security stays the rule for everyone else.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in (
    'start_request','finish_request','request_result','record_cash','transfer_between','create_utang','add_paylater_purchase',
    'add_loan','pay_credit_line','receive_allowance','delete_transaction','manila_today','next_schedule_date','next_bill_date')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
