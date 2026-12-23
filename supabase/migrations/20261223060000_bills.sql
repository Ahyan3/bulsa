-- Bills: things paid on repeat (subscriptions, rent, a motorcycle), kept apart from utang.
-- next_due_date is the next unpaid one. payments_total null = no end.
create table public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  amount_centavos bigint not null check (amount_centavos > 0),
  interval_months smallint not null default 1 check (interval_months between 1 and 12),
  due_day smallint not null check (due_day between 1 and 31),
  next_due_date date not null,
  payments_total int check (payments_total between 1 and 600),
  payments_made int not null default 0 check (payments_made >= 0),
  created_at timestamptz not null default now(),
  check (payments_total is null or payments_made <= payments_total)
);
create index on public.bills (user_id);

alter table public.bills enable row level security;
create policy "own rows select" on public.bills for select to authenticated using ((select auth.uid()) = user_id);
create policy "own rows insert" on public.bills for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own rows update" on public.bills for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows delete" on public.bills for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.bills from anon;
grant select, insert, update, delete on public.bills to authenticated;

-- A bill payment is a 'payment' transaction with bill_id set. No wallet = it was paid outside Bulsa.
-- bill_due_date is the due date it covered, so undo can put that date back.
alter table public.transactions
  add column bill_id uuid references public.bills(id) on delete set null,
  add column bill_due_date date;
create index on public.transactions (bill_id);

-- The due date p_months after d. Day 31 lands on the last day of short months, then goes back to 31.
create or replace function public.next_bill_date(d date, p_day smallint, p_months int) returns date
language sql immutable set search_path = '' as $$
  select m + (least(p_day, extract(day from (m + interval '1 month - 1 day'))::int) - 1)
  from (select (date_trunc('month', d::timestamp) + make_interval(months => p_months))::date as m) s
$$;

-- Pay a bill's next due. p_due_date is the due date the person saw, so a repeated tap can't pay the one after.
-- A null wallet records the payment without changing any balance.
create or replace function public.pay_bill(p_bill_id uuid, p_due_date date, p_amount bigint,
  p_wallet_id uuid default null, p_paid_on date default null)
returns void
language plpgsql security invoker set search_path = '' as $$
declare b public.bills%rowtype;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'amount must be more than 0'; end if;
  select * into b from public.bills where id = p_bill_id for update;
  if not found then raise exception 'bill not found'; end if;
  if b.payments_made >= b.payments_total or b.next_due_date is distinct from p_due_date then
    raise exception 'that one is already paid';
  end if;
  if p_wallet_id is not null then
    update public.wallets set balance_centavos = balance_centavos - p_amount where id = p_wallet_id;
    if not found then raise exception 'wallet not found'; end if;
  end if;
  insert into public.transactions (wallet_id, type, amount_centavos, category, bill_id, bill_due_date, occurred_on, note)
  values (p_wallet_id, 'payment', p_amount, 'bill', b.id, b.next_due_date, coalesce(p_paid_on, public.manila_today()), b.name);
  update public.bills
     set payments_made = payments_made + 1,
         next_due_date = public.next_bill_date(b.next_due_date, b.due_day, b.interval_months)
   where id = b.id;
end $$;

-- Undo a bill's latest payment: restores the balance and the due date.
create or replace function public.undo_bill_payment(p_transaction_id uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  t public.transactions%rowtype;
  v_latest uuid;
begin
  select * into t from public.transactions where id = p_transaction_id;
  if not found or t.bill_id is null then raise exception 'payment not found'; end if;
  perform 1 from public.bills where id = t.bill_id for update;
  select id into v_latest from public.transactions
   where bill_id = t.bill_id order by created_at desc, bill_due_date desc limit 1;
  if v_latest is distinct from t.id then raise exception 'undo the latest payment first'; end if;
  delete from public.transactions where id = t.id;
  if t.wallet_id is not null then
    update public.wallets set balance_centavos = balance_centavos + t.amount_centavos where id = t.wallet_id;
  end if;
  update public.bills set payments_made = greatest(payments_made - 1, 0), next_due_date = t.bill_due_date
   where id = t.bill_id;
end $$;

revoke execute on function public.pay_bill(uuid,date,bigint,uuid,date) from public, anon;
revoke execute on function public.undo_bill_payment(uuid) from public, anon;
grant execute on function public.pay_bill(uuid,date,bigint,uuid,date) to authenticated;
grant execute on function public.undo_bill_payment(uuid) to authenticated;
