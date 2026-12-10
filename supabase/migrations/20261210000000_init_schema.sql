-- Bulsa core schema. Money = bigint centavos. Dates = date (Asia/Manila).
create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  savings_buffer_centavos bigint not null default 0 check (savings_buffer_centavos >= 0),
  updated_at timestamptz not null default now()
);

create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  type text not null check (type in ('ewallet','bank','cash')),
  balance_centavos bigint not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.lenders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  kind text not null check (kind in ('bnpl','cash_loan','credit_line')),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.utangs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lender_id uuid not null references public.lenders(id) on delete restrict,
  title text not null check (length(title) between 1 and 100),
  principal_centavos bigint not null check (principal_centavos >= 0),
  total_payable_centavos bigint not null check (total_payable_centavos > 0),
  installment_count int not null check (installment_count between 1 and 120),
  frequency text not null check (frequency in ('15d','30d','monthly')),
  start_date date not null,
  first_due_date date not null,
  status text not null default 'active' check (status in ('active','paid_off')),
  created_at timestamptz not null default now()
);

create table public.installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  utang_id uuid not null references public.utangs(id) on delete cascade,
  seq int not null,
  due_date date not null,
  amount_centavos bigint not null check (amount_centavos >= 0),
  paid_at timestamptz,
  paid_from_wallet_id uuid references public.wallets(id) on delete set null,
  status text not null default 'upcoming' check (status in ('upcoming','paid')),
  unique (utang_id, seq)
);

create table public.allowances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  wallet_id uuid not null references public.wallets(id) on delete cascade,
  name text not null default 'Allowance',
  amount_centavos bigint not null check (amount_centavos > 0),
  schedule_days smallint[] not null check (array_length(schedule_days,1) between 1 and 31),
  next_date date not null,
  created_at timestamptz not null default now()
);

create table public.credit_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lender_id uuid not null references public.lenders(id) on delete restrict,
  name text not null check (length(name) between 1 and 60),
  limit_centavos bigint not null default 0 check (limit_centavos >= 0),
  balance_centavos bigint not null default 0 check (balance_centavos >= 0),
  min_due_centavos bigint not null default 0 check (min_due_centavos >= 0),
  due_day smallint not null check (due_day between 1 and 31),
  next_due_date date not null,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  wallet_id uuid references public.wallets(id) on delete set null,
  type text not null check (type in ('income','expense','payment','transfer')),
  amount_centavos bigint not null check (amount_centavos >= 0),
  category text,
  installment_id uuid references public.installments(id) on delete set null,
  credit_line_id uuid references public.credit_lines(id) on delete set null,
  to_wallet_id uuid references public.wallets(id) on delete set null,
  occurred_on date not null default (now() at time zone 'Asia/Manila')::date,
  note text,
  created_at timestamptz not null default now()
);

create index on public.wallets (user_id);
create index on public.lenders (user_id);
create index on public.utangs (user_id);
create index on public.utangs (lender_id);
create index on public.installments (user_id, status, due_date);
create index on public.installments (utang_id);
create index on public.installments (paid_from_wallet_id);
create index on public.allowances (user_id);
create index on public.allowances (wallet_id);
create index on public.transactions (user_id, occurred_on);
create index on public.transactions (wallet_id);
create index on public.transactions (installment_id);
create index on public.transactions (credit_line_id);
create index on public.transactions (to_wallet_id);
create index on public.credit_lines (user_id);
create index on public.credit_lines (lender_id);

-- RLS: owner-only on every table
do $$
declare t text;
begin
  foreach t in array array['settings','wallets','lenders','utangs','installments','allowances','credit_lines','transactions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "own rows select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)$p$, t);
    execute format($p$create policy "own rows insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)$p$, t);
    execute format($p$create policy "own rows update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)$p$, t);
    execute format($p$create policy "own rows delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)$p$, t);
  end loop;
end $$;

-- Helpers ------------------------------------------------------------
create or replace function public.manila_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Manila')::date
$$;

-- Next date after d that matches one of the days of month (31 clamps to month end).
create or replace function public.next_schedule_date(d date, days smallint[]) returns date
language plpgsql immutable set search_path = '' as $$
declare
  m date := date_trunc('month', d)::date;
  best date;
  cand date;
  dd smallint;
  last_day int;
begin
  for i in 0..2 loop
    last_day := extract(day from (m + interval '1 month - 1 day'))::int;
    best := null;
    foreach dd in array days loop
      cand := m + (least(dd, last_day) - 1);
      if cand > d and (best is null or cand < best) then best := cand; end if;
    end loop;
    if best is not null then return best; end if;
    m := (m + interval '1 month')::date;
  end loop;
  return null;
end $$;

-- Create an utang and generate its installments. Runs as the caller, so RLS applies.
create or replace function public.create_utang(
  p_lender_id uuid, p_title text, p_principal bigint, p_total bigint,
  p_count int, p_frequency text, p_start_date date, p_first_due date
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_each bigint;
  v_due date;
begin
  if p_count < 1 or p_count > 120 then raise exception 'installment count must be 1-120'; end if;
  insert into public.utangs (lender_id, title, principal_centavos, total_payable_centavos,
    installment_count, frequency, start_date, first_due_date)
  values (p_lender_id, p_title, p_principal, p_total, p_count, p_frequency, p_start_date, p_first_due)
  returning id into v_id;

  v_each := p_total / p_count;
  for i in 0..p_count-1 loop
    v_due := case p_frequency
      when '15d' then p_first_due + (15 * i)
      when '30d' then p_first_due + (30 * i)
      else (p_first_due + make_interval(months => i))::date end;
    insert into public.installments (utang_id, seq, due_date, amount_centavos)
    values (v_id, i + 1, v_due,
      case when i = p_count - 1 then p_total - v_each * (p_count - 1) else v_each end);
  end loop;
  return v_id;
end $$;

-- Pay one installment from a wallet: marks it paid, logs a payment, lowers the balance.
create or replace function public.pay_installment(p_installment_id uuid, p_wallet_id uuid, p_paid_on date default null)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_inst public.installments%rowtype;
  v_on date := coalesce(p_paid_on, public.manila_today());
begin
  select * into v_inst from public.installments where id = p_installment_id for update;
  if not found then raise exception 'installment not found'; end if;
  if v_inst.status = 'paid' then raise exception 'already paid'; end if;
  perform 1 from public.wallets where id = p_wallet_id;
  if not found then raise exception 'wallet not found'; end if;

  update public.installments set status = 'paid', paid_at = now(), paid_from_wallet_id = p_wallet_id
   where id = p_installment_id;
  update public.wallets set balance_centavos = balance_centavos - v_inst.amount_centavos
   where id = p_wallet_id;
  insert into public.transactions (wallet_id, type, amount_centavos, category, installment_id, occurred_on)
  values (p_wallet_id, 'payment', v_inst.amount_centavos, 'utang', p_installment_id, v_on);

  update public.utangs u set status = 'paid_off'
   where u.id = v_inst.utang_id
     and not exists (select 1 from public.installments i where i.utang_id = u.id and i.status <> 'paid');
end $$;

-- Undo a payment: restores the balance and removes the payment row.
create or replace function public.unpay_installment(p_installment_id uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_inst public.installments%rowtype;
begin
  select * into v_inst from public.installments where id = p_installment_id for update;
  if not found then raise exception 'installment not found'; end if;
  if v_inst.status <> 'paid' then raise exception 'not paid'; end if;
  if v_inst.paid_from_wallet_id is not null then
    update public.wallets set balance_centavos = balance_centavos + v_inst.amount_centavos
     where id = v_inst.paid_from_wallet_id;
  end if;
  delete from public.transactions where installment_id = p_installment_id and type = 'payment';
  update public.installments set status = 'upcoming', paid_at = null, paid_from_wallet_id = null
   where id = p_installment_id;
  update public.utangs set status = 'active' where id = v_inst.utang_id;
end $$;

-- Mark an allowance received: adds to the wallet, logs income, moves next_date forward.
create or replace function public.receive_allowance(p_allowance_id uuid)
returns date
language plpgsql security invoker set search_path = '' as $$
declare
  v_a public.allowances%rowtype;
  v_next date;
begin
  select * into v_a from public.allowances where id = p_allowance_id for update;
  if not found then raise exception 'allowance not found'; end if;
  update public.wallets set balance_centavos = balance_centavos + v_a.amount_centavos where id = v_a.wallet_id;
  insert into public.transactions (wallet_id, type, amount_centavos, category, occurred_on, note)
  values (v_a.wallet_id, 'income', v_a.amount_centavos, 'allowance', public.manila_today(), v_a.name);
  v_next := public.next_schedule_date(v_a.next_date, v_a.schedule_days);
  update public.allowances set next_date = v_next where id = p_allowance_id;
  return v_next;
end $$;

-- Spending and income from a wallet (manual entry).
create or replace function public.record_cash(p_wallet_id uuid, p_type text, p_amount bigint,
  p_category text default null, p_note text default null, p_on date default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  if p_type not in ('income','expense') then raise exception 'type must be income or expense'; end if;
  if p_amount <= 0 then raise exception 'amount must be more than 0'; end if;
  update public.wallets
     set balance_centavos = balance_centavos + case when p_type = 'income' then p_amount else -p_amount end
   where id = p_wallet_id;
  if not found then raise exception 'wallet not found'; end if;
  insert into public.transactions (wallet_id, type, amount_centavos, category, note, occurred_on)
  values (p_wallet_id, p_type, p_amount, nullif(p_category,''), nullif(p_note,''), coalesce(p_on, public.manila_today()))
  returning id into v_id;
  return v_id;
end $$;

-- Move money between wallets. Not spending.
create or replace function public.transfer_between(p_from uuid, p_to uuid, p_amount bigint,
  p_note text default null, p_on date default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  if p_from = p_to then raise exception 'pick two different wallets'; end if;
  if p_amount <= 0 then raise exception 'amount must be more than 0'; end if;
  update public.wallets set balance_centavos = balance_centavos - p_amount where id = p_from;
  if not found then raise exception 'wallet not found'; end if;
  update public.wallets set balance_centavos = balance_centavos + p_amount where id = p_to;
  if not found then raise exception 'wallet not found'; end if;
  insert into public.transactions (wallet_id, to_wallet_id, type, amount_centavos, category, note, occurred_on)
  values (p_from, p_to, 'transfer', p_amount, 'transfer', nullif(p_note,''), coalesce(p_on, public.manila_today()))
  returning id into v_id;
  return v_id;
end $$;

-- Delete an income, expense or transfer and reverse its effect on balances.
create or replace function public.delete_transaction(p_id uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
declare t public.transactions%rowtype;
begin
  select * into t from public.transactions where id = p_id for update;
  if not found then raise exception 'transaction not found'; end if;
  if t.type = 'payment' then raise exception 'undo payments from the utang or credit line instead'; end if;
  if t.type = 'income' then
    update public.wallets set balance_centavos = balance_centavos - t.amount_centavos where id = t.wallet_id;
  elsif t.type = 'expense' then
    update public.wallets set balance_centavos = balance_centavos + t.amount_centavos where id = t.wallet_id;
  elsif t.type = 'transfer' then
    update public.wallets set balance_centavos = balance_centavos + t.amount_centavos where id = t.wallet_id;
    update public.wallets set balance_centavos = balance_centavos - t.amount_centavos where id = t.to_wallet_id;
  end if;
  delete from public.transactions where id = p_id;
end $$;

-- Pay a credit line from a wallet. Lowers balance and minimum due; when the minimum
-- is covered, the next due date moves to the same due day next month.
create or replace function public.pay_credit_line(p_credit_line_id uuid, p_wallet_id uuid, p_amount bigint)
returns void
language plpgsql security invoker set search_path = '' as $$
declare c public.credit_lines%rowtype;
begin
  if p_amount <= 0 then raise exception 'amount must be more than 0'; end if;
  select * into c from public.credit_lines where id = p_credit_line_id for update;
  if not found then raise exception 'credit line not found'; end if;
  if p_amount > c.balance_centavos then raise exception 'amount is more than the balance owed'; end if;
  update public.wallets set balance_centavos = balance_centavos - p_amount where id = p_wallet_id;
  if not found then raise exception 'wallet not found'; end if;
  update public.credit_lines
     set balance_centavos = balance_centavos - p_amount,
         min_due_centavos = greatest(min_due_centavos - p_amount, 0),
         next_due_date = case when min_due_centavos - p_amount <= 0
           then public.next_schedule_date(next_due_date, array[due_day]) else next_due_date end
   where id = p_credit_line_id;
  insert into public.transactions (wallet_id, type, amount_centavos, category, credit_line_id, occurred_on)
  values (p_wallet_id, 'payment', p_amount, 'credit_line', p_credit_line_id, public.manila_today());
end $$;

revoke execute on function public.create_utang(uuid,text,bigint,bigint,int,text,date,date) from public, anon;
revoke execute on function public.pay_installment(uuid,uuid,date) from public, anon;
revoke execute on function public.unpay_installment(uuid) from public, anon;
revoke execute on function public.receive_allowance(uuid) from public, anon;
grant execute on function public.create_utang(uuid,text,bigint,bigint,int,text,date,date) to authenticated;
grant execute on function public.pay_installment(uuid,uuid,date) to authenticated;
grant execute on function public.unpay_installment(uuid) to authenticated;
grant execute on function public.receive_allowance(uuid) to authenticated;
revoke execute on function public.record_cash(uuid,text,bigint,text,text,date) from public, anon;
revoke execute on function public.transfer_between(uuid,uuid,bigint,text,date) from public, anon;
revoke execute on function public.delete_transaction(uuid) from public, anon;
revoke execute on function public.pay_credit_line(uuid,uuid,bigint) from public, anon;
grant execute on function public.record_cash(uuid,text,bigint,text,text,date) to authenticated;
grant execute on function public.transfer_between(uuid,uuid,bigint,text,date) to authenticated;
grant execute on function public.delete_transaction(uuid) to authenticated;
grant execute on function public.pay_credit_line(uuid,uuid,bigint) to authenticated;
