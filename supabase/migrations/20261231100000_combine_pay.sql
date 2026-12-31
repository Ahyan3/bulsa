-- One pay entered as separate schedules becomes one schedule with both pay days. Money already received stays in
-- Activity. Works with the app version before it, and running it twice changes nothing.

-- p_dates are the next dates that were on screen. If one was received, skipped or edited since, nothing is changed.
create or replace function public.combine_allowances(p_ids uuid[], p_dates date[], p_days smallint[], p_name text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_ids uuid[];
  v_kinds int;
begin
  perform 1 from public.allowances where id = any(p_ids) order by id for update;
  -- The one that comes first is kept, with its amount and planned pay change.
  select array_agg(a.id order by a.next_date, a.created_at, a.id),
         count(distinct (a.wallet_id, a.auto_amount, case when a.auto_amount then 0 else coalesce(a.next_amount_centavos, a.amount_centavos) end))
    into v_ids, v_kinds
    from unnest(p_ids, p_dates) as p(id, next_date) join public.allowances a on a.id = p.id and a.next_date = p.next_date;
  if coalesce(cardinality(v_ids), 0) < 2 or cardinality(v_ids) <> cardinality(p_ids)
     or (select count(distinct id) from unnest(p_ids) as id) <> cardinality(p_ids) then
    raise exception 'these schedules changed after you opened them. Refresh the page';
  end if;
  if v_kinds > 1 then raise exception 'these schedules have different amounts or wallets'; end if;
  if cardinality(p_days) is distinct from 2 or not (p_days <@ array(select generate_series(1, 31)::smallint)) or p_days[1] >= p_days[2] then
    raise exception 'pick two different pay days';
  end if;
  delete from public.allowances where id = any(v_ids[2:]);
  update public.allowances set schedule_days = p_days, name = p_name where id = v_ids[1];
end $$;
revoke execute on function public.combine_allowances(uuid[], date[], smallint[], text) from public, anon;
grant execute on function public.combine_allowances(uuid[], date[], smallint[], text) to authenticated;

notify pgrst, 'reload schema';
