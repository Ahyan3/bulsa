-- Bills every so many days, like 15-day load. They count from the day they were paid, so buying early moves the next due
-- date. Bills by the month keep their fixed dates. No entries change. Works with the app version before it, and running
-- it twice changes nothing.
-- interval_days null = by the month, using interval_months and due_day. With it set, those two are not used.
alter table public.bills add column if not exists interval_days smallint;
alter table public.bills drop constraint if exists bills_interval_days_check;
alter table public.bills add constraint bills_interval_days_check check (interval_days between 1 and 365);

-- Pay a bill's next due. p_due_date is the due date the person saw, so a repeated tap can't pay the one after.
-- A null wallet records the payment without changing any balance.
create or replace function public.pay_bill(p_bill_id uuid, p_due_date date, p_amount bigint,
  p_wallet_id uuid default null, p_paid_on date default null)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  b public.bills%rowtype;
  v_on date := coalesce(p_paid_on, public.manila_today());
  v_last date;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'amount must be more than 0'; end if;
  if v_on > public.manila_today() then raise exception 'the date paid can''t be in the future'; end if;
  select * into b from public.bills where id = p_bill_id for update;
  if not found then raise exception 'bill not found'; end if;
  if b.payments_made >= b.payments_total or b.next_due_date is distinct from p_due_date then
    raise exception 'that one is already paid';
  end if;
  if p_wallet_id is not null then
    update public.wallets set balance_centavos = balance_centavos - p_amount where id = p_wallet_id;
    if not found then raise exception 'wallet not found'; end if;
  end if;
  -- A forgotten one logged after a newer one doesn't pull the due date back.
  select max(occurred_on) into v_last from public.transactions where bill_id = b.id;
  insert into public.transactions (wallet_id, type, amount_centavos, category, bill_id, bill_due_date, occurred_on, note)
  values (p_wallet_id, 'payment', p_amount, 'bill', b.id, b.next_due_date, v_on, b.name);
  update public.bills
     set payments_made = payments_made + 1,
         next_due_date = case when b.interval_days is not null then greatest(v_on, v_last) + b.interval_days
           else public.next_bill_date(b.next_due_date, b.due_day, b.interval_months) end
   where id = b.id;
end $$;

-- The same with a request id. Paying a bill by the day can leave the due date where it was, so the date alone can't
-- tell a retry from a second payment.
create or replace function public.pay_bill(p_request_id uuid, p_bill_id uuid, p_due_date date, p_amount bigint,
  p_wallet_id uuid, p_paid_on date) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if public.start_request(p_request_id) then
    perform public.pay_bill(p_bill_id, p_due_date, p_amount, p_wallet_id, p_paid_on);
  end if;
end $$;

revoke execute on function public.pay_bill(uuid,uuid,date,bigint,uuid,date) from public, anon;
grant execute on function public.pay_bill(uuid,uuid,date,bigint,uuid,date) to authenticated;

-- Email reminders: the same as before, with interval_days.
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
          'interval_months', b.interval_months, 'interval_days', b.interval_days, 'due_day', b.due_day, 'next_due_date', b.next_due_date,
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

notify pgrst, 'reload schema';
