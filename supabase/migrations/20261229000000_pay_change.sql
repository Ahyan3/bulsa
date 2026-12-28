-- A pay change that starts on a month you pick, like deductions that begin in February. No entries change. Works with
-- the app version before it, and running it twice changes nothing.
-- Both null = no change planned. From that month on, the salary is next_salary_centavos.
alter table public.settings add column if not exists next_salary_centavos bigint;
alter table public.settings add column if not exists next_salary_from date;
alter table public.settings drop constraint if exists settings_next_salary_check;
alter table public.settings add constraint settings_next_salary_check
  check ((next_salary_centavos is null) = (next_salary_from is null) and next_salary_centavos > 0 and extract(day from next_salary_from) = 1);

-- What a fixed allowance pays from that month on. Paydays before it still pay amount_centavos.
alter table public.allowances add column if not exists next_amount_centavos bigint;
alter table public.allowances add column if not exists next_amount_from date;
alter table public.allowances drop constraint if exists allowances_next_amount_check;
alter table public.allowances add constraint allowances_next_amount_check
  check ((next_amount_centavos is null) = (next_amount_from is null) and next_amount_centavos > 0);

-- Plan a pay change, replace the planned one, or remove it (both null). Fixed allowances change by the same share as
-- the salary. Auto ones follow the salary by themselves.
create or replace function public.set_pay_change(p_salary bigint, p_from date) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  s public.settings%rowtype;
  v_started boolean;
begin
  select * into s from public.settings where user_id = auth.uid() for update;
  if not found or s.monthly_salary_centavos <= 0 then raise exception 'save your monthly salary first'; end if;
  v_started := coalesce(s.next_salary_from <= public.manila_today(), false);

  if p_salary is null and p_from is null then
    if v_started then raise exception 'this pay change already started. Edit your salary instead'; end if;
    update public.settings set next_salary_centavos = null, next_salary_from = null where user_id = auth.uid();
    update public.allowances set next_amount_centavos = null, next_amount_from = null
     where user_id = auth.uid() and next_amount_from > public.manila_today();
    return;
  end if;

  if p_salary is null or p_salary <= 0 then raise exception 'the new salary must be more than 0'; end if;
  if p_from is null or extract(day from p_from) <> 1 or p_from <= public.manila_today() then raise exception 'pick a month after this one'; end if;

  -- The last change is what is paid now, so the new one is worked out from it.
  if v_started then
    s.monthly_salary_centavos := s.next_salary_centavos;
  end if;
  if exists (select 1 from public.allowances where user_id = auth.uid() and next_amount_from <= public.manila_today() and next_date < next_amount_from) then
    raise exception 'receive or skip your late allowance first';
  end if;
  update public.allowances set amount_centavos = next_amount_centavos, next_amount_centavos = null, next_amount_from = null
   where user_id = auth.uid() and next_amount_from <= public.manila_today();

  update public.settings set monthly_salary_centavos = s.monthly_salary_centavos, next_salary_centavos = p_salary, next_salary_from = p_from
   where user_id = auth.uid();
  update public.allowances
     set next_amount_centavos = greatest(round(amount_centavos::numeric * p_salary / s.monthly_salary_centavos), 1), next_amount_from = p_from
   where user_id = auth.uid() and not auto_amount;
  update public.allowances set next_amount_centavos = null, next_amount_from = null
   where user_id = auth.uid() and auto_amount;
end $$;
revoke execute on function public.set_pay_change(bigint, date) from public, anon;
grant execute on function public.set_pay_change(bigint, date) to authenticated;

-- Same as before, but a payday on or after the change gets the new amount.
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
  v_amt := coalesce(p_amount, case when v_a.next_date >= v_a.next_amount_from then v_a.next_amount_centavos end, v_a.amount_centavos);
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

notify pgrst, 'reload schema';
