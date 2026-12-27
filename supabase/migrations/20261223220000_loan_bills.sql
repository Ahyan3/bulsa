-- One bill a month for every lender, not only pay-later ones. paylater_purchases also holds loans now:
-- amount_centavos is what was received, total_centavos what is paid back.
-- Works with the app version before it, and running it twice changes nothing.

-- Borrow from a lender: adds to its monthly bills like a purchase. With a wallet, the cash lands there.
create or replace function public.add_loan(
  p_lender_id uuid, p_title text, p_amount bigint, p_total bigint, p_months int,
  p_borrowed_on date, p_first_due date, p_wallet_id uuid default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_utang uuid;
  v_loan uuid;
begin
  v_utang := public.add_paylater_purchase(p_lender_id, p_title, p_amount, p_total, p_months, p_borrowed_on, p_first_due, false);
  -- Two loans due on different days share the month's bill. The earlier day wins, so no reminder comes late.
  update public.installments i set due_date = s.due_date
    from public.paylater_shares(p_total, p_months, p_first_due) s
   where i.utang_id = v_utang and i.status <> 'paid' and s.due_date < i.due_date
     and date_trunc('month', i.due_date::timestamp) = date_trunc('month', s.due_date::timestamp);
  if p_wallet_id is not null then
    select id into v_loan from public.paylater_purchases where utang_id = v_utang order by created_at desc limit 1;
    update public.wallets set balance_centavos = balance_centavos + p_amount where id = p_wallet_id;
    if not found then raise exception 'wallet not found'; end if;
    insert into public.transactions (wallet_id, type, amount_centavos, category, note, occurred_on, purchase_id)
    select p_wallet_id, 'income', p_amount, 'Loan', name, p_borrowed_on, v_loan from public.lenders where id = p_lender_id;
  end if;
  return v_utang;
end $$;

-- Take a purchase or loan back out: its share leaves each unpaid bill. Its spending is deleted, and cash a loan
-- put in a wallet comes out again.
-- Corrections made to a bill by hand stay.
create or replace function public.remove_paylater_purchase(p_purchase_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  p public.paylater_purchases%rowtype;
  s record;
  b record;
  v_left bigint;
begin
  select * into p from public.paylater_purchases where id = p_purchase_id;
  if not found then raise exception 'purchase not found'; end if;
  perform 1 from public.utangs where id = p.utang_id for update;
  if exists (
    select 1 from public.installments i
      join public.paylater_shares(p.total_centavos, p.months, p.first_due_date) x
        on date_trunc('month', x.due_date::timestamp) = date_trunc('month', i.due_date::timestamp)
     where i.utang_id = p.utang_id and i.status = 'paid' and i.paid_at >= p.created_at
  ) then
    raise exception 'part of this is already paid. Undo that payment on its Utang page first';
  end if;
  for s in select * from public.paylater_shares(p.total_centavos, p.months, p.first_due_date) loop
    v_left := s.amount;
    -- Undoing a payment can leave two unpaid bills in one month. The share is taken off once, not from each.
    for b in
      select id, amount_centavos from public.installments
       where utang_id = p.utang_id and status <> 'paid'
         and date_trunc('month', due_date::timestamp) = date_trunc('month', s.due_date::timestamp)
       order by seq desc for update
    loop
      update public.installments set amount_centavos = b.amount_centavos - least(b.amount_centavos, v_left) where id = b.id;
      v_left := v_left - least(b.amount_centavos, v_left);
    end loop;
  end loop;
  delete from public.installments where utang_id = p.utang_id and status <> 'paid' and amount_centavos = 0;
  for b in select id, wallet_id, amount_centavos from public.transactions where purchase_id = p.id and type = 'income' for update loop
    update public.wallets set balance_centavos = balance_centavos - b.amount_centavos where id = b.wallet_id;
  end loop;
  delete from public.transactions where purchase_id = p.id and type in ('expense', 'income');
  delete from public.paylater_purchases where id = p.id;
  perform public.sync_monthly_bills(p.utang_id);
end $$;

revoke execute on function public.add_loan(uuid,text,bigint,bigint,int,date,date,uuid) from public, anon;
grant execute on function public.add_loan(uuid,text,bigint,bigint,int,date,date,uuid) to authenticated;

-- Carry over: each lender's monthly utangs become its bills, and each one is kept as a loan in the list.
-- Unpaid ones due in the same month are added together. Paid ones and their payments stay as they are.
-- Plans paid every 15 or 30 days don't fit one bill a month, so they stay separate.
do $$
declare
  l record;
  u record;
  i record;
  v_keep uuid;
  v_bill uuid;
  v_seq int;
begin
  for l in
    select id, name from public.lenders n
     where exists (select 1 from public.utangs x where x.lender_id = n.id and x.frequency = 'monthly' and not x.monthly_bills)
  loop
    select id into v_keep from public.utangs
     where lender_id = l.id and frequency = 'monthly'
     order by monthly_bills desc, (status = 'active') desc, created_at, id limit 1;

    for u in select * from public.utangs where lender_id = l.id and frequency = 'monthly' and not monthly_bills loop
      if u.principal_centavos > 0 and u.total_payable_centavos >= u.principal_centavos then
        insert into public.paylater_purchases (user_id, utang_id, title, amount_centavos, total_centavos, months, bought_on, first_due_date, created_at)
        values (u.user_id, v_keep, u.title, u.principal_centavos, u.total_payable_centavos, u.installment_count, u.start_date, u.first_due_date, u.created_at);
      end if;
    end loop;

    for i in
      select n.* from public.installments n join public.utangs x on x.id = n.utang_id
       where x.lender_id = l.id and x.frequency = 'monthly' and x.id <> v_keep order by n.due_date, n.id
    loop
      v_bill := null;
      if i.status <> 'paid' then
        select id into v_bill from public.installments
         where utang_id = v_keep and status <> 'paid'
           and date_trunc('month', due_date::timestamp) = date_trunc('month', i.due_date::timestamp) limit 1;
      end if;
      if v_bill is not null then
        update public.installments
           set amount_centavos = amount_centavos + i.amount_centavos, due_date = least(due_date, i.due_date)
         where id = v_bill;
        delete from public.installments where id = i.id;
      else
        select coalesce(max(seq), 0) + 1 into v_seq from public.installments where utang_id = v_keep;
        update public.installments set utang_id = v_keep, seq = v_seq where id = i.id;
      end if;
    end loop;

    delete from public.utangs where lender_id = l.id and frequency = 'monthly' and id <> v_keep;
    update public.utangs set monthly_bills = true, title = l.name where id = v_keep;
    perform public.sync_monthly_bills(v_keep);
  end loop;
end $$;
