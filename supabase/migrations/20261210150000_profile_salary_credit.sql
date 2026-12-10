-- Round 2: profile + salary cap, lender credit limits, auto-adjusting allowance.
alter table public.settings
  add column if not exists display_name text check (display_name is null or length(display_name) <= 60),
  add column if not exists monthly_salary_centavos bigint not null default 0 check (monthly_salary_centavos >= 0),
  add column if not exists utang_cap_percent smallint not null default 30 check (utang_cap_percent between 0 and 100),
  add column if not exists savings_percent smallint not null default 10 check (savings_percent between 0 and 100);

-- Approved limit the lender app shows (GLoan offer, BillEase limit...). Null = not tracked.
alter table public.lenders
  add column if not exists credit_limit_centavos bigint check (credit_limit_centavos is null or credit_limit_centavos >= 0);

-- When true, the amount is recalculated from the salary cap each time it is received.
alter table public.allowances
  add column if not exists auto_amount boolean not null default false;

-- receive_allowance can now take the amount to credit (used by auto allowances).
drop function if exists public.receive_allowance(uuid);
create or replace function public.receive_allowance(p_allowance_id uuid, p_amount bigint default null)
returns date
language plpgsql security invoker set search_path = '' as $$
declare
  v_a public.allowances%rowtype;
  v_amt bigint;
  v_next date;
begin
  select * into v_a from public.allowances where id = p_allowance_id for update;
  if not found then raise exception 'allowance not found'; end if;
  v_amt := coalesce(p_amount, v_a.amount_centavos);
  if v_amt <= 0 then raise exception 'amount must be more than 0'; end if;
  update public.wallets set balance_centavos = balance_centavos + v_amt where id = v_a.wallet_id;
  insert into public.transactions (wallet_id, type, amount_centavos, category, occurred_on, note)
  values (v_a.wallet_id, 'income', v_amt, 'allowance', public.manila_today(), v_a.name);
  v_next := public.next_schedule_date(v_a.next_date, v_a.schedule_days);
  update public.allowances set next_date = v_next, amount_centavos = v_amt where id = p_allowance_id;
  return v_next;
end $$;
revoke execute on function public.receive_allowance(uuid, bigint) from public, anon;
grant execute on function public.receive_allowance(uuid, bigint) to authenticated;
