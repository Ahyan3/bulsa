-- SPayLater and TikTok PayLater: one bill per month, each the sum of everything bought.
-- One utang per lender holds the bills (its installments). A purchase adds its share to each month.
alter table public.utangs add column monthly_bills boolean not null default false;
create unique index utangs_one_monthly_per_lender on public.utangs (user_id, lender_id) where monthly_bills;

create table public.paylater_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  utang_id uuid not null references public.utangs(id) on delete cascade,
  title text not null check (length(title) between 1 and 100),
  amount_centavos bigint not null check (amount_centavos > 0),
  total_centavos bigint not null check (total_centavos >= amount_centavos),
  months int not null check (months between 1 and 120),
  bought_on date not null,
  first_due_date date not null,
  created_at timestamptz not null default now()
);
create index on public.paylater_purchases (user_id);
create index on public.paylater_purchases (utang_id);

alter table public.paylater_purchases enable row level security;
create policy "own rows select" on public.paylater_purchases for select to authenticated using ((select auth.uid()) = user_id);
create policy "own rows insert" on public.paylater_purchases for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own rows update" on public.paylater_purchases for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows delete" on public.paylater_purchases for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.paylater_purchases from anon;
grant select, insert, update, delete on public.paylater_purchases to authenticated;

-- The spending logged for a purchase. It has no wallet: money only moves when a bill is paid.
alter table public.transactions add column purchase_id uuid references public.paylater_purchases(id) on delete set null;
create index on public.transactions (purchase_id);

-- What a purchase adds to each month. The last month takes the extra centavos, like create_utang.
create or replace function public.paylater_shares(p_total bigint, p_months int, p_first_due date)
returns table (due_date date, amount bigint)
language sql immutable set search_path = '' as $$
  select (p_first_due + make_interval(months => i))::date,
         case when i = p_months - 1 then p_total - (p_total / p_months) * (p_months - 1) else p_total / p_months end
  from generate_series(0, p_months - 1) i
$$;

-- Makes an utang's totals match its bills. With no bills left there is nothing to keep.
create or replace function public.sync_monthly_bills(p_utang_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare v_total bigint; v_count int; v_unpaid int; v_first date;
begin
  select sum(amount_centavos), count(*), count(*) filter (where status <> 'paid'), min(due_date)
    into v_total, v_count, v_unpaid, v_first
    from public.installments where utang_id = p_utang_id;
  if v_count = 0 then
    delete from public.utangs where id = p_utang_id;
    return;
  end if;
  update public.utangs
     set total_payable_centavos = v_total, principal_centavos = v_total, installment_count = least(v_count, 120),
         first_due_date = v_first, status = case when v_unpaid = 0 then 'paid_off' else 'active' end
   where id = p_utang_id;
end $$;

-- Buy something with a pay-later app: adds to the unpaid bill of each month, or starts that month's bill.
-- p_log also records the spending. All of it saves, or none.
create or replace function public.add_paylater_purchase(
  p_lender_id uuid, p_title text, p_amount bigint, p_total bigint, p_months int,
  p_bought_on date, p_first_due date, p_log boolean default true, p_category text default null, p_note text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_utang uuid;
  v_purchase uuid;
  v_bill uuid;
  v_seq int;
  s record;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'amount must be more than 0'; end if;
  if p_total < p_amount then raise exception 'total can''t be less than the amount'; end if;
  if p_months < 1 or p_months > 120 then raise exception 'months must be 1 to 120'; end if;
  if p_total < p_months then raise exception 'amount is too small to split'; end if;
  -- Locks the lender, so two purchases at once can't both start the same bill.
  perform 1 from public.lenders where id = p_lender_id for update;
  if not found then raise exception 'lender not found'; end if;

  select id into v_utang from public.utangs where lender_id = p_lender_id and monthly_bills;
  if v_utang is null then
    insert into public.utangs (lender_id, title, principal_centavos, total_payable_centavos, installment_count,
      frequency, start_date, first_due_date, monthly_bills)
    select id, name, p_total, p_total, p_months, 'monthly', p_bought_on, p_first_due, true
      from public.lenders where id = p_lender_id
    returning id into v_utang;
  end if;
  insert into public.paylater_purchases (utang_id, title, amount_centavos, total_centavos, months, bought_on, first_due_date)
  values (v_utang, p_title, p_amount, p_total, p_months, p_bought_on, p_first_due)
  returning id into v_purchase;

  for s in select * from public.paylater_shares(p_total, p_months, p_first_due) loop
    select id into v_bill from public.installments
     where utang_id = v_utang and status <> 'paid'
       and date_trunc('month', due_date::timestamp) = date_trunc('month', s.due_date::timestamp)
     for update;
    if found then
      update public.installments set amount_centavos = amount_centavos + s.amount where id = v_bill;
    else
      select coalesce(max(seq), 0) + 1 into v_seq from public.installments where utang_id = v_utang;
      insert into public.installments (utang_id, seq, due_date, amount_centavos) values (v_utang, v_seq, s.due_date, s.amount);
    end if;
  end loop;

  if p_log then
    insert into public.transactions (type, amount_centavos, category, note, occurred_on, purchase_id)
    values ('expense', p_amount, nullif(p_category, ''), nullif(p_note, ''), p_bought_on, v_purchase);
  end if;
  perform public.sync_monthly_bills(v_utang);
  return v_utang;
end $$;

-- Take a purchase back out: its share leaves each unpaid bill and its spending is deleted.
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
  delete from public.transactions where purchase_id = p.id and type = 'expense';
  delete from public.paylater_purchases where id = p.id;
  perform public.sync_monthly_bills(p.utang_id);
end $$;

-- Correct unpaid bills to match the lender's app. p_bills: [{"id", "was", "amount", "due_date"}].
-- "was" is the amount that was on screen, so an old page can't overwrite a newer purchase. Amount 0 removes the bill.
create or replace function public.save_monthly_bills(p_utang_id uuid, p_bills jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  b record;
  i public.installments%rowtype;
begin
  perform 1 from public.utangs where id = p_utang_id and monthly_bills for update;
  if not found then raise exception 'utang not found'; end if;
  for b in select * from jsonb_to_recordset(p_bills) as x(id uuid, was bigint, amount bigint, due_date date) loop
    select * into i from public.installments where id = b.id and utang_id = p_utang_id for update;
    if not found or i.status = 'paid' or i.amount_centavos is distinct from b.was then
      raise exception 'these bills changed since you opened them. Refresh the page and try again';
    end if;
    if b.amount is null or b.amount < 0 then raise exception 'amount can''t be less than 0'; end if;
    if date_trunc('month', b.due_date::timestamp) is distinct from date_trunc('month', i.due_date::timestamp) then
      raise exception 'keep the due date in the same month';
    end if;
    if b.amount = 0 then
      delete from public.installments where id = b.id;
    else
      update public.installments set amount_centavos = b.amount, due_date = b.due_date where id = b.id;
    end if;
  end loop;
  if not exists (select 1 from public.installments where utang_id = p_utang_id) then
    raise exception 'that would remove every bill. Delete this utang instead';
  end if;
  perform public.sync_monthly_bills(p_utang_id);
end $$;

revoke execute on function public.paylater_shares(bigint,int,date) from public, anon;
revoke execute on function public.sync_monthly_bills(uuid) from public, anon;
revoke execute on function public.add_paylater_purchase(uuid,text,bigint,bigint,int,date,date,boolean,text,text) from public, anon;
revoke execute on function public.remove_paylater_purchase(uuid) from public, anon;
revoke execute on function public.save_monthly_bills(uuid,jsonb) from public, anon;
grant execute on function public.paylater_shares(bigint,int,date) to authenticated;
grant execute on function public.sync_monthly_bills(uuid) to authenticated;
grant execute on function public.add_paylater_purchase(uuid,text,bigint,bigint,int,date,date,boolean,text,text) to authenticated;
grant execute on function public.remove_paylater_purchase(uuid) to authenticated;
grant execute on function public.save_monthly_bills(uuid,jsonb) to authenticated;

-- Carry over what is there: every monthly SPayLater / TikTok PayLater utang becomes that lender's bills.
-- Unpaid ones due in the same month are added together. Paid ones and their payments stay as they are.
do $$
declare
  l record;
  u record;
  i record;
  v_keep uuid;
  v_bill uuid;
  v_seq int;
  v_purchase uuid;
begin
  for l in
    select id, user_id, name from public.lenders
     where trim(regexp_replace(lower(name), '[^a-z0-9]+', ' ', 'g')) ~ '^s ?pay ?later\y|\yshopee\y.*\ypay ?later\y|\ytik ?tok\y.*\ypay ?later\y'
  loop
    select id into v_keep from public.utangs
     where lender_id = l.id and frequency = 'monthly' order by (status = 'active') desc, created_at, id limit 1;
    continue when v_keep is null;

    -- Purchases logged with "Paid from" keep their name and their spending.
    for u in select x.* from public.utangs x where x.lender_id = l.id and x.frequency = 'monthly' loop
      if u.principal_centavos > 0 and u.total_payable_centavos >= u.principal_centavos and exists (
        select 1 from public.transactions t join public.installments n on n.id = t.installment_id
         where n.utang_id = u.id and t.type = 'expense'
      ) then
        insert into public.paylater_purchases (user_id, utang_id, title, amount_centavos, total_centavos, months, bought_on, first_due_date, created_at)
        values (u.user_id, v_keep, u.title, u.principal_centavos, u.total_payable_centavos, u.installment_count, u.start_date, u.first_due_date, u.created_at)
        returning id into v_purchase;
        update public.transactions t set purchase_id = v_purchase, installment_id = null
          from public.installments n where n.id = t.installment_id and n.utang_id = u.id and t.type = 'expense';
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
        update public.installments set amount_centavos = amount_centavos + i.amount_centavos where id = v_bill;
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
