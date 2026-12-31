-- Run after shim.sql + migrations. Exits non-zero on the first failed check.
\set ON_ERROR_STOP on
insert into auth.users values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222'), ('55555555-5555-5555-5555-555555555555');

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);

insert into wallets (name, type, balance_centavos) values ('GCash','ewallet',500000), ('GoTyme','bank',100000);
insert into lenders (name, kind) values ('BillEase','bnpl'), ('GCash GCredit','credit_line');

-- 1000.00 over 3 monthly installments starting Jan 31: 333.33, 333.33, 333.34; Feb clamps to 28.
select create_utang((select id from lenders where name='BillEase'), 'Earbuds', 90000, 100000, 3, 'monthly', '2026-12-01', '2027-01-31') as utang_id \gset
do $$ begin
  assert (select array_agg(amount_centavos order by seq) from installments) = array[33333,33333,33334]::bigint[], 'split';
  assert (select array_agg(due_date order by seq) from installments) = array['2027-01-31','2027-02-28','2027-03-31']::date[], 'monthly dates';
end $$;

-- 15d schedule
select create_utang((select id from lenders where name='BillEase'), 'Shoes', 200000, 210000, 2, '15d', '2026-12-01', '2026-12-15') is not null;
do $$ begin
  assert (select array_agg(due_date order by seq) from installments i join utangs u on u.id=i.utang_id where u.title='Shoes') = array['2026-12-15','2026-12-30']::date[], '15d dates';
end $$;

-- Pay all of Earbuds from GCash -> paid_off, balance drops 1000.00
select pay_installment(id, (select id from wallets where name='GCash')) from installments where utang_id = :'utang_id' order by seq;
do $$ begin
  assert (select status from utangs where title='Earbuds') = 'paid_off', 'paid off';
  assert (select balance_centavos from wallets where name='GCash') = 400000, 'gcash after pay';
  assert (select count(*) from transactions where type='payment') = 3, 'payment rows';
end $$;

-- Undo one -> active again, balance restored
select unpay_installment(id) from installments where utang_id = :'utang_id' and seq = 3;
do $$ begin
  assert (select status from utangs where title='Earbuds') = 'active', 'active after undo';
  assert (select balance_centavos from wallets where name='GCash') = 433334, 'gcash after undo';
end $$;

-- Allowance on 15 & 30: from Dec 15 -> Dec 30 -> Jan 15; Feb 30 clamps to Feb 28
insert into allowances (wallet_id, amount_centavos, schedule_days, next_date)
values ((select id from wallets where name='GoTyme'), 250000, '{15,30}', '2026-12-15');
select receive_allowance((select id from allowances)) = '2026-12-30';
select receive_allowance((select id from allowances)) = '2027-01-15';
do $$ begin
  assert (select balance_centavos from wallets where name='GoTyme') = 600000, 'allowance credited';
  assert public.next_schedule_date('2027-02-15', '{15,30}') = '2027-02-28', 'feb clamp';
end $$;

-- Auto allowance: explicit amount is credited and remembered
select receive_allowance((select id from allowances), 180000) = '2027-01-30';
do $$ begin
  assert (select balance_centavos from wallets where name='GoTyme') = 780000, 'auto amount credited';
  assert (select amount_centavos from allowances) = 180000, 'auto amount stored';
end $$;
update wallets set balance_centavos = 600000 where name='GoTyme';

-- Profile settings + lender limit
insert into settings (user_id, monthly_salary_centavos, utang_cap_percent, savings_percent, display_name)
values ('11111111-1111-1111-1111-111111111111', 2000000, 30, 10, 'Ahyan');
update lenders set credit_limit_centavos = 1000000 where name = 'BillEase';
do $$ begin
  assert (select monthly_salary_centavos from settings) = 2000000, 'salary saved';
end $$;

-- Pay change: planned for a later month, paydays before it keep the old amount, each payday gets one amount only.
begin;
do $$
declare me uuid := '11111111-1111-1111-1111-111111111111'; v_from date := (date_trunc('month', manila_today()) + interval '2 months')::date;
  v_w uuid := (select id from wallets where name='GCash'); v_bal bigint; fixed uuid; auto uuid; bad text;
begin
  delete from allowances;
  update settings set monthly_salary_centavos = 1600000;
  insert into allowances (wallet_id, amount_centavos, schedule_days, next_date) values (v_w, 800000, '{31}', v_from - 1) returning id into fixed;
  insert into allowances (wallet_id, amount_centavos, schedule_days, next_date, auto_amount) values (v_w, 300000, '{15}', v_from + 14, true) returning id into auto;
  foreach bad in array array['set_pay_change(0, %L)', 'set_pay_change(null, %L)'] loop
    begin execute format('select ' || bad, v_from); raise exception 'should not reach';
    exception when others then assert sqlerrm = 'the new salary must be more than 0', sqlerrm; end;
  end loop;
  begin perform set_pay_change(1300000, date_trunc('month', manila_today())::date); raise exception 'should not reach';
  exception when others then assert sqlerrm = 'pick a month after this one', sqlerrm; end;
  begin perform set_pay_change(1300000, v_from + 1); raise exception 'should not reach';
  exception when others then assert sqlerrm = 'pick a month after this one', sqlerrm; end;

  perform set_pay_change(1000000, v_from);
  perform set_pay_change(1300000, v_from);
  assert (select (monthly_salary_centavos, next_salary_centavos, next_salary_from) from settings where user_id = me) = (1600000::bigint, 1300000::bigint, v_from), 'planned';
  assert (select (amount_centavos, next_amount_centavos) from allowances where id = fixed) = (800000::bigint, 650000::bigint), 'same share, from the current amount';
  assert (select next_amount_centavos from allowances where id = auto) is null, 'auto follows the salary';

  select balance_centavos into v_bal from wallets where id = v_w;
  perform receive_allowance(fixed, v_from - 1, null);
  assert (select balance_centavos from wallets where id = v_w) = v_bal + 800000, 'last payday before it';
  perform receive_allowance(fixed, (select next_date from allowances where id = fixed), null);
  perform receive_allowance(fixed, (select next_date from allowances where id = fixed), null);
  assert (select balance_centavos from wallets where id = v_w) = v_bal + 800000 + 650000 * 2, 'then the new amount, not cut again';

  perform set_pay_change(null, null);
  assert (select next_salary_centavos from settings where user_id = me) is null and (select next_amount_centavos from allowances where id = fixed) is null, 'removed';

  -- One that has started is the pay now.
  update settings set next_salary_centavos = 1300000, next_salary_from = date_trunc('month', manila_today());
  update allowances set amount_centavos = 800000, next_amount_centavos = 650000, next_amount_from = date_trunc('month', manila_today()) where id = fixed;
  begin perform set_pay_change(null, null); raise exception 'should not reach';
  exception when others then assert sqlerrm like 'this pay change already started%', sqlerrm; end;
  perform set_pay_change(2600000, v_from);
  assert (select monthly_salary_centavos from settings where user_id = me) = 1300000, 'the started one is the base';
  assert (select (amount_centavos, next_amount_centavos) from allowances where id = fixed) = (650000::bigint, 1300000::bigint), 'allowance too';
  update allowances set next_date = date_trunc('month', manila_today())::date - 1, next_amount_from = date_trunc('month', manila_today()) where id = fixed;
  begin perform set_pay_change(1300000, v_from); raise exception 'should not reach';
  exception when others then assert sqlerrm = 'receive or skip your late allowance first', sqlerrm; end;
end $$;
rollback;

-- Spending limits: whole centavos above zero, by category
do $$ declare bad jsonb;
begin
  assert (select category_limits from settings) = '{}', 'no limits at first';
  update settings set category_limits = '{"Food": 300000, "Load & internet": 50000}';
  foreach bad in array array['{"Food": 0}', '{"Food": -5}', '{"Food": 1.5}', '{"Food": "300"}', '{"Food": null}', '{"Food": [5]}', '{"Food": 1e12}', '[5]', 'null']::jsonb[] loop
    begin
      update settings set category_limits = bad;
      raise exception 'should not reach %', bad;
    exception when check_violation then null;
    end;
  end loop;
  assert (select category_limits->'Food' from settings) = '300000', 'limit kept';
end $$;

-- Expense, income, transfer, then delete reverses them
select record_cash((select id from wallets where name='GCash'), 'expense', 12550, 'food', 'jollibee') as exp_id \gset
select transfer_between((select id from wallets where name='GoTyme'), (select id from wallets where name='GCash'), 100000) as tr_id \gset
do $$ begin
  assert (select balance_centavos from wallets where name='GCash') = 433334 - 12550 + 100000, 'gcash after exp+transfer';
  assert (select balance_centavos from wallets where name='GoTyme') = 500000, 'gotyme after transfer';
end $$;
select delete_transaction(:'exp_id');
select delete_transaction(:'tr_id');
do $$ begin
  assert (select balance_centavos from wallets where name='GCash') = 433334, 'gcash restored';
  assert (select balance_centavos from wallets where name='GoTyme') = 600000, 'gotyme restored';
end $$;

-- Credit line: pay min due -> next due moves a month; partial keeps date
insert into credit_lines (lender_id, name, limit_centavos, balance_centavos, min_due_centavos, due_day, next_due_date)
values ((select id from lenders where name='GCash GCredit'), 'GCredit', 1000000, 300000, 50000, 31, '2026-12-31');
select pay_credit_line((select id from credit_lines), (select id from wallets where name='GCash'), 20000);
do $$ begin
  assert (select next_due_date from credit_lines) = '2026-12-31', 'partial keeps date';
end $$;
select pay_credit_line((select id from credit_lines), (select id from wallets where name='GCash'), 30000);
do $$ begin
  assert (select (balance_centavos, min_due_centavos, next_due_date) from credit_lines) = (250000::bigint, 0::bigint, '2027-01-31'::date), 'min covered';
end $$;

-- Late fees: part of what the due asks for, on a plan and on a lender's monthly bills. Rolled back after.
begin;
do $$
declare v_plan uuid; v_due uuid; v_paid uuid; v_gcash uuid := (select id from wallets where name='GCash'); v_bal bigint; v_total bigint;
  v_lender uuid; v_bills uuid; v_bill uuid; v_purchase uuid;
begin
  select id, total_payable_centavos into v_plan, v_total from utangs where title = 'Shoes';
  select id into v_due from installments where utang_id = v_plan and seq = 1;
  assert set_late_fee(v_due, 5000) = 110000, 'fee added';
  assert set_late_fee(v_due, 5000) = 110000, 'saving twice adds once';
  assert set_late_fee(v_due, 7500) = 112500, 'fee changed';
  assert (select total_payable_centavos from utangs where id = v_plan) = v_total + 7500, 'plan total';
  select balance_centavos into v_bal from wallets where id = v_gcash;
  perform pay_installment(v_due, v_gcash);
  assert (select balance_centavos from wallets where id = v_gcash) = v_bal - 112500, 'fee is paid too';
  begin
    perform set_late_fee(v_due, 0);
    raise exception 'should not reach';
  exception when others then assert sqlerrm like 'already paid%', sqlerrm;
  end;
  perform unpay_installment(v_due);
  assert (select balance_centavos from wallets where id = v_gcash) = v_bal, 'undo gives the fee back';
  assert set_late_fee(v_due, 0) = 105000, 'fee removed';
  assert (select total_payable_centavos from utangs where id = v_plan) = v_total, 'plan total back';
  begin
    perform set_late_fee(v_due, -1);
    raise exception 'should not reach';
  exception when others then assert sqlerrm like 'late fee can%', sqlerrm;
  end;

  insert into lenders (name, kind) values ('Late Lender', 'bnpl') returning id into v_lender;
  v_bills := add_paylater_purchase(v_lender, 'Fan', 60000, 60000, 2, '2026-11-01', '2026-12-05', false);
  select id into v_bill from installments where utang_id = v_bills and due_date = '2026-12-05';
  assert set_late_fee(v_bill, 4000) = 34000, 'monthly bill';
  assert (select total_payable_centavos from utangs where id = v_bills) = 64000, 'lender total';
  perform save_monthly_bills(v_bills, jsonb_build_array(jsonb_build_object('id', v_bill, 'was', 34000, 'amount', 3000, 'due_date', '2026-12-05')));
  assert (select late_fee_centavos from installments where id = v_bill) = 3000, 'fee never more than the bill';
  perform save_monthly_bills(v_bills, jsonb_build_array(jsonb_build_object('id', v_bill, 'was', 3000, 'amount', 34000, 'due_date', '2026-12-05')));
  perform set_late_fee(v_bill, 4000);
  select id into v_purchase from paylater_purchases where utang_id = v_bills;
  perform remove_paylater_purchase(v_purchase);
  assert (select array_agg((amount_centavos, late_fee_centavos)::text) from installments where utang_id = v_bills) = array['(5000,4000)'], 'the fee stays owed';

  -- Somebody else can't touch it.
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
  begin
    perform set_late_fee(v_due, 100);
    raise exception 'should not reach';
  exception when others then assert sqlerrm = 'installment not found', sqlerrm;
  end;
end $$;
rollback;

-- Bills. First payment made outside Bulsa: no wallet changes, the next due moves a month.
insert into bills (name, amount_centavos, due_day, next_due_date, payments_total)
values ('ADV160', 800000, 19, '2026-12-19', 36), ('Rent', 100000, 31, '2027-01-31', 2);
select pay_bill((select id from bills where name='ADV160'), '2026-12-19', 800000, null, '2026-12-19');
do $$ begin
  assert (select (next_due_date, payments_made) from bills where name='ADV160') = ('2027-01-19'::date, 1), 'bill moves on';
  assert (select balance_centavos from wallets where name='GCash') = 383334, 'no wallet touched';
  assert (select count(*) from transactions where bill_id is not null and wallet_id is null and occurred_on = '2026-12-19') = 1, 'bill payment logged';
end $$;
-- The same tap twice doesn't pay the next month
do $$ begin
  perform pay_bill((select id from bills where name='ADV160'), '2026-12-19', 800000);
  raise exception 'should not reach';
exception when others then
  assert sqlerrm = 'that one is already paid', 'double pay: ' || sqlerrm;
end $$;
-- Day 31 clamps to Feb 28 and goes back to 31; a finished bill takes no more
select pay_bill((select id from bills where name='Rent'), '2027-01-31', 100000, (select id from wallets where name='GCash'));
do $$ begin
  assert (select next_due_date from bills where name='Rent') = '2027-02-28', 'feb clamp';
  assert (select balance_centavos from wallets where name='GCash') = 283334, 'bill paid from gcash';
  assert public.next_bill_date('2027-02-28', 31::smallint, 1) = '2027-03-31', 'back to 31';
  assert public.next_bill_date('2026-12-19', 19::smallint, 35) = '2029-11-19', 'last adv payment';
end $$;
select pay_bill((select id from bills where name='Rent'), '2027-02-28', 100000);
do $$ begin
  perform pay_bill((select id from bills where name='Rent'), '2027-03-31', 100000);
  raise exception 'should not reach';
exception when others then
  assert sqlerrm = 'that one is already paid', 'finished: ' || sqlerrm;
end $$;
-- Undo: latest first, then the wallet gets its money back
do $$ begin
  perform undo_bill_payment((select id from transactions where note='Rent' and bill_due_date='2027-01-31'));
  raise exception 'should not reach';
exception when others then
  assert sqlerrm = 'undo the latest payment first', 'undo order: ' || sqlerrm;
end $$;
select undo_bill_payment((select id from transactions where note='Rent' and bill_due_date='2027-02-28'));
select undo_bill_payment((select id from transactions where note='Rent' and bill_due_date='2027-01-31'));
do $$ begin
  assert (select (next_due_date, payments_made) from bills where name='Rent') = ('2027-01-31'::date, 0), 'bill undone';
  assert (select balance_centavos from wallets where name='GCash') = 383334, 'gcash back';
end $$;

-- Load: 15 days from the day it is bought, however early, at that day's price. Rolled back after.
begin;
do $$
declare v_load uuid; v_day date := public.manila_today(); v_gcash uuid := (select id from wallets where name='GCash'); v_bal bigint;
  v_req uuid := gen_random_uuid();
begin
  select balance_centavos into v_bal from wallets where id = v_gcash;
  insert into bills (name, amount_centavos, interval_days, due_day, next_due_date) values ('Load', 9900, 15, 1, v_day + 6) returning id into v_load;
  perform pay_bill(v_req, v_load, v_day + 6, 10200, v_gcash, null);
  assert (select (next_due_date, payments_made, amount_centavos) from bills where id = v_load) = (v_day + 15, 1, 9900::bigint), 'bought early';
  assert (select balance_centavos from wallets where id = v_gcash) = v_bal - 10200, 'real price paid';
  perform pay_bill(v_req, v_load, v_day + 6, 10200, v_gcash, null);
  assert (select payments_made from bills where id = v_load) = 1, 'a retry pays once';
  -- Used up the same day. The due date stays, so only the request id tells it from a retry.
  perform pay_bill(gen_random_uuid(), v_load, v_day + 15, 9900, v_gcash, v_day);
  assert (select (next_due_date, payments_made) from bills where id = v_load) = (v_day + 15, 2), 'bought twice in a day';
  -- One forgotten earlier is logged without pulling the date back.
  perform pay_bill(gen_random_uuid(), v_load, v_day + 15, 9900, null, v_day - 10);
  assert (select next_due_date from bills where id = v_load) = v_day + 15, 'older one logged late';
  begin
    perform pay_bill(gen_random_uuid(), v_load, v_day + 15, 9900, null, v_day + 1);
    raise exception 'should not reach';
  exception when others then assert sqlerrm like 'the date paid can%', sqlerrm;
  end;
  delete from bills where id = v_load;

  -- Bought 3 days ago, logged today; undo puts the old date and the money back.
  select balance_centavos into v_bal from wallets where id = v_gcash;
  insert into bills (name, amount_centavos, interval_days, due_day, next_due_date) values ('Load', 9900, 15, 1, v_day - 5) returning id into v_load;
  perform pay_bill(gen_random_uuid(), v_load, v_day - 5, 9900, v_gcash, v_day - 3);
  assert (select next_due_date from bills where id = v_load) = v_day + 12, 'counts from the day bought';
  perform undo_bill_payment((select id from transactions where bill_id = v_load));
  assert (select (next_due_date, payments_made) from bills where id = v_load) = (v_day - 5, 0), 'load undone';
  assert (select balance_centavos from wallets where id = v_gcash) = v_bal, 'load money back';

  -- A bill by the month keeps its fixed date when paid early.
  perform pay_bill(gen_random_uuid(), id, next_due_date, 800000, null, v_day) from bills where name = 'ADV160';
  assert (select next_due_date from bills where name = 'ADV160') = '2027-02-19', 'monthly date stays';
end $$;
rollback;

-- Pay-later bills. Two purchases share the monthly bills; the spending has no wallet.
insert into lenders (name, kind) values ('SPayLater','bnpl');
select add_paylater_purchase((select id from lenders where name='SPayLater'), 'Case', 68276, 68276, 3, '2026-12-23', '2027-01-15', false) as later_id \gset
select add_paylater_purchase((select id from lenders where name='SPayLater'), 'Shoes', 20000, 20100, 2, '2026-12-23', '2027-02-15', true, 'Shopping', 'Shoes') = :'later_id' as same_utang;
create temp view later_bills as select i.* from installments i join utangs u on u.id = i.utang_id where u.monthly_bills;
do $$ begin
  assert (select array_agg(amount_centavos order by due_date) from later_bills) = array[22758, 22758+10050, 22760+10050]::bigint[], 'purchases add up';
  assert (select (total_payable_centavos, installment_count) from utangs where monthly_bills) = (88376::bigint, 3), 'totals follow';
  assert (select count(*) from transactions where purchase_id is not null and wallet_id is null and amount_centavos = 20000) = 1, 'spending logged once';
  assert (select balance_centavos from wallets where name='GCash') = 383334, 'no wallet touched by purchase';
end $$;
-- Correct a bill to match the app; an old page is refused; dates stay in their month
select save_monthly_bills(:'later_id', (select jsonb_agg(jsonb_build_object('id', id, 'was', amount_centavos, 'amount', 22800, 'due_date', '2027-01-16')) from later_bills where due_date = '2027-01-15'));
do $$ begin
  assert (select amount_centavos from later_bills where due_date = '2027-01-16') = 22800, 'bill edited';
  assert (select total_payable_centavos from utangs where monthly_bills) = 88418, 'total after edit';
end $$;
do $$ begin
  perform save_monthly_bills((select id from utangs where monthly_bills), (select jsonb_agg(jsonb_build_object('id', id, 'was', 22758, 'amount', 1, 'due_date', due_date)) from later_bills where due_date = '2027-01-16'));
  raise exception 'should not reach';
exception when others then
  assert sqlerrm like 'these bills changed%', 'stale edit: ' || sqlerrm;
end $$;
do $$ begin
  perform save_monthly_bills((select id from utangs where monthly_bills), (select jsonb_agg(jsonb_build_object('id', id, 'was', amount_centavos, 'amount', 1, 'due_date', '2027-06-16')) from later_bills where due_date = '2027-01-16'));
  raise exception 'should not reach';
exception when others then
  assert sqlerrm = 'keep the due date in the same month', 'moved month: ' || sqlerrm;
end $$;
do $$ begin
  perform save_monthly_bills((select id from utangs where monthly_bills), (select jsonb_agg(jsonb_build_object('id', id, 'was', amount_centavos, 'amount', 0, 'due_date', due_date)) from later_bills));
  raise exception 'should not reach';
exception when others then
  assert sqlerrm like 'that would remove every bill%', 'remove all: ' || sqlerrm;
end $$;
-- One payment settles the whole month
select pay_installment((select id from later_bills where due_date = '2027-01-16'), (select id from wallets where name='GCash'));
do $$ begin
  assert (select balance_centavos from wallets where name='GCash') = 383334 - 22800, 'bill paid once';
end $$;
do $$ begin
  perform remove_paylater_purchase((select id from paylater_purchases where title = 'Case'));
  raise exception 'should not reach';
exception when others then
  assert sqlerrm like 'part of this is already paid%', 'remove paid: ' || sqlerrm;
end $$;
-- A purchase in a month that is already paid starts a new bill for it
select add_paylater_purchase((select id from lenders where name='SPayLater'), 'Late add', 5000, 5000, 1, '2027-01-02', '2027-01-16') = :'later_id';
do $$ begin
  assert (select array_agg(amount_centavos order by status, amount_centavos) from later_bills where due_date = '2027-01-16') = array[22800, 5000]::bigint[], 'paid bill untouched';
end $$;
-- With both January bills unpaid again, removing takes the share off once
select unpay_installment((select id from later_bills where amount_centavos = 22800));
select remove_paylater_purchase((select id from paylater_purchases where title = 'Late add'));
select remove_paylater_purchase((select id from paylater_purchases where title = 'Shoes'));
do $$ begin
  assert (select array_agg(amount_centavos order by due_date) from later_bills) = array[22800, 22758, 22760]::bigint[], 'shares taken out';
  assert (select count(*) from transactions where purchase_id is not null) = 0, 'spending gone too';
  assert (select balance_centavos from wallets where name='GCash') = 383334, 'gcash back after bill undo';
end $$;

-- Loans on monthly bills. The cash lands in the wallet; the earlier due day wins in a shared month.
insert into lenders (name, kind) values ('GLoan','cash_loan');
select add_loan((select id from lenders where name='GLoan'), 'Loan', 700000, 1014300, 9, '2026-12-10', '2027-01-10', null) as loan_id \gset
select add_loan((select id from lenders where name='GLoan'), 'Top up', 100000, 110000, 2, '2026-12-23', '2027-02-05', (select id from wallets where name='GCash')) = :'loan_id' as same_utang;
do $$ begin
  assert (select array_agg((to_char(i.due_date,'MM-DD'), i.amount_centavos)::text order by i.due_date) from installments i join utangs u on u.id=i.utang_id where u.title='GLoan' and i.due_date < '2027-05-01')
    = array['(01-10,112700)','(02-05,167700)','(03-05,167700)','(04-10,112700)'], 'loans share bills';
  assert (select balance_centavos from wallets where name='GCash') = 383334 + 100000, 'cash received';
  assert (select count(*) from transactions where type='income' and category='Loan' and note='GLoan' and purchase_id is not null) = 1, 'loan income logged';
end $$;
select remove_paylater_purchase((select id from paylater_purchases where title = 'Top up'));
do $$ begin
  assert (select total_payable_centavos from utangs where title='GLoan') = 1014300, 'loan taken out';
  assert (select balance_centavos from wallets where name='GCash') = 383334, 'cash taken back';
  assert (select count(*) from transactions where category='Loan') = 0, 'loan income gone';
end $$;

-- Safer saves. The same request id saves once, and a failed save can be tried again with it.
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
insert into wallets (name, type, balance_centavos) values ('W1','ewallet',1000000), ('W2','bank',0);
insert into lenders (name, kind) values ('Line','credit_line'), ('SPayLater','bnpl'), ('Short','cash_loan');
create temp view w as select id, name, balance_centavos b from wallets;
do $$
declare
  r uuid[] := array(select gen_random_uuid() from generate_series(1, 7));
  w1 uuid := (select id from w where name='W1');
  w2 uuid := (select id from w where name='W2');
  line uuid := (select id from lenders where name='Line');
  spl uuid := (select id from lenders where name='SPayLater');
  short uuid := (select id from lenders where name='Short');
  a uuid; first uuid;
begin
  first := record_cash(r[1], w1, 'expense', 100, 'Food', null, null);
  assert record_cash(r[1], w1, 'expense', 100, 'Food', null, null) = first, 'retry returns the first one';
  perform transfer_between(r[2], w1, w2, 1000, null);
  perform transfer_between(r[2], w1, w2, 1000, null);
  assert (select b from w where name='W1') = 998900 and (select b from w where name='W2') = 1000, 'saved once';
  first := create_utang(r[3], short, 'S', 1000, 1000, 1, '15d', '2026-12-01', '2026-12-15');
  assert create_utang(r[3], short, 'S', 1000, 1000, 1, '15d', '2026-12-01', '2026-12-15') = first, 'utang once';
  first := add_loan(r[4], short, 'L', 5000, 6000, 1, '2026-12-01', '2027-01-15', w1);
  assert add_loan(r[4], short, 'L', 5000, 6000, 1, '2026-12-01', '2027-01-15', w1) = first, 'loan once';
  assert (select b from w where name='W1') = 1003900, 'loan cash once';
  perform add_paylater_purchase(r[5], spl, 'P', 300, 300, 1, '2026-12-01', '2027-01-15', true, 'Shopping', null);
  perform add_paylater_purchase(r[5], spl, 'P', 300, 300, 1, '2026-12-01', '2027-01-15', true, 'Shopping', null);
  assert (select count(*) from paylater_purchases) = 2 and (select sum(amount_centavos) from installments) = 7300, 'purchase once';
  begin
    perform record_cash(r[6], w1, 'expense', 0, null, null, null);
    raise exception 'should not reach';
  exception when others then assert sqlerrm = 'amount must be more than 0', sqlerrm;
  end;
  assert record_cash(r[6], w1, 'income', 100, null, null, null) is not null, 'id is free after a failure';

  -- Allowance: only the payout that was on screen
  insert into allowances (wallet_id, amount_centavos, schedule_days, next_date) values (w2, 500, '{15,31}', '2027-01-31') returning id into a;
  assert receive_allowance(a, '2027-01-31', null) = '2027-02-15', 'received';
  begin
    perform receive_allowance(a, '2027-01-31', null);
    raise exception 'should not reach';
  exception when others then assert sqlerrm like 'this payout was already%', sqlerrm;
  end;
  assert (select b from w where name='W2') = 1500, 'allowance once';

  -- Credit line: extra payments leave the date alone, and undo goes back step by step
  insert into credit_lines (lender_id, name, balance_centavos, min_due_centavos, due_day, next_due_date) values (line, 'Line', 10000, 2000, 31, '2027-01-31');
  perform pay_credit_line(r[7], (select id from credit_lines), w1, 2000);
  perform pay_credit_line(r[7], (select id from credit_lines), w1, 2000);
  assert (select (balance_centavos, min_due_centavos, next_due_date) from credit_lines) = (8000::bigint, 0::bigint, '2027-02-28'::date), 'minimum paid once';
end $$;
select pay_credit_line((select id from credit_lines), (select id from w where name='W1'), 500);
do $$ begin
  assert (select (balance_centavos, next_due_date) from credit_lines) = (7500::bigint, '2027-02-28'::date), 'extra payment keeps the date';
  begin
    perform delete_transaction((select id from transactions where credit_line_id is not null and amount_centavos = 2000));
    raise exception 'should not reach';
  exception when others then assert sqlerrm = 'undo the latest payment first', sqlerrm;
  end;
end $$;
select delete_transaction((select id from transactions where credit_line_id is not null and amount_centavos = 500));
select delete_transaction((select id from transactions where credit_line_id is not null));
do $$ begin
  assert (select (balance_centavos, min_due_centavos, next_due_date) from credit_lines) = (10000::bigint, 2000::bigint, '2027-01-31'::date), 'credit line back';
  assert (select b from w where name='W1') = 1004000, 'wallet back';
end $$;
-- A minimum typed higher than the balance doesn't outlive the balance
update credit_lines set min_due_centavos = 20000;
select pay_credit_line((select id from credit_lines), (select id from w where name='W1'), 10000);
do $$ begin
  assert (select (balance_centavos, min_due_centavos) from credit_lines) = (0::bigint, 0::bigint), 'nothing owed, nothing due';
end $$;
-- A new statement entered after a payment stays when that payment is undone
update credit_lines set balance_centavos = 3000, min_due_centavos = 700, next_due_date = '2027-03-31';
select delete_transaction((select id from transactions where credit_line_id is not null));
do $$ begin
  assert (select (balance_centavos, min_due_centavos, next_due_date) from credit_lines) = (13000::bigint, 700::bigint, '2027-03-31'::date), 'newer statement stays';
end $$;
-- Payments: undone on their own page while it exists, deletable once it is gone
insert into bills (name, amount_centavos, due_day, next_due_date) values ('Gym', 900, 1, '2027-01-01');
select pay_bill((select id from bills), '2027-01-01', 900, (select id from w where name='W1'));
do $$ begin
  perform delete_transaction((select id from transactions where category = 'bill'));
  raise exception 'should not reach';
exception when others then assert sqlerrm like 'undo this payment from its%', sqlerrm;
end $$;
delete from bills;
select delete_transaction((select id from transactions where category = 'bill'));
do $$ begin
  assert (select b from w where name='W1') = 1004000, 'orphan payment refunded';
end $$;

-- RLS: user 2 sees nothing and cannot touch user 1 rows
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  assert (select count(*) from wallets) = 0, 'rls wallets';
  assert (select count(*) from installments) = 0, 'rls installments';
  assert (select count(*) from transactions) = 0, 'rls transactions';
  assert (select count(*) from settings) = 0, 'rls settings';
  assert (select count(*) from bills) = 0, 'rls bills';
  assert (select count(*) from paylater_purchases) = 0, 'rls purchases';
  assert (select count(*) from saved_requests) = 0, 'rls requests';
end $$;
do $$ begin
  perform pay_installment((select id from installments limit 1), (select id from wallets limit 1));
  raise exception 'should not reach';
exception when others then
  assert sqlerrm = 'installment not found', 'rls rpc: ' || sqlerrm;
end $$;
update wallets set balance_centavos = 0;  -- affects 0 rows under RLS

-- anon cannot call functions
reset role;
set role anon;
do $$ begin
  perform record_cash(gen_random_uuid(), 'expense', 1);
  raise exception 'anon should be denied';
exception when insufficient_privilege then null;
end $$;
reset role;
do $$ begin
  assert (select balance_centavos from wallets where name='GCash') = 433334 - 50000, 'user1 untouched by user2';
end $$;

-- Carried over from paylater_before.sql: same money, one utang per pay-later lender.
do $$
declare v uuid;
begin
  select id into strict v from utangs where user_id = '33333333-3333-3333-3333-333333333333' and lender_id = '33333333-0000-0000-0000-000000000001';
  assert (select (title, monthly_bills, status, total_payable_centavos, installment_count) from utangs where id = v) = ('SPayLater'::text, true, 'active'::text, 98260::bigint, 4), 'merged utang';
  assert (select array_agg((to_char(due_date, 'YYYY-MM-DD'), amount_centavos, status)::text order by due_date, status) from installments where utang_id = v)
    = array['(2027-01-10,10000,paid)','(2027-01-15,22753,upcoming)','(2027-02-15,42753,upcoming)','(2027-03-15,22754,upcoming)'], 'merged bills';
  assert (select count(*) from transactions t join paylater_purchases p on p.id = t.purchase_id where t.type = 'expense' and p.utang_id = v and p.total_centavos = 30000 and p.months = 2) = 1, 'purchase kept';
  assert (select count(*) from transactions t join installments i on i.id = t.installment_id where t.type = 'payment' and i.utang_id = v) = 1, 'payment kept';
  assert (select count(*) from utangs where user_id = '33333333-3333-3333-3333-333333333333' and title = 'TikTokLoan' and monthly_bills) = 1, 'loan lender carried over later';
end $$;

-- Carried over from loans_before.sql
do $$
declare v uuid;
begin
  select id into strict v from utangs where lender_id = '44444444-0000-0000-0000-000000000001';
  assert (select (title, monthly_bills, status, total_payable_centavos, installment_count) from utangs where id = v) = ('BillEase'::text, true, 'active'::text, 582990::bigint, 4), 'loans merged';
  assert (select array_agg((to_char(due_date, 'YYYY-MM-DD'), amount_centavos, status)::text order by due_date) from installments where utang_id = v)
    = array['(2026-12-15,190330,paid)','(2027-01-08,194330,upcoming)','(2027-02-08,194330,upcoming)','(2027-03-08,4000,upcoming)'], 'loan bills';
  assert (select array_agg((title, amount_centavos, total_centavos, months)::text order by title) from paylater_purchases where utang_id = v)
    = array['(Loan,500000,570990,3)','(Phone,10000,12000,3)'], 'loans kept in the list';
  assert (select count(*) from transactions t join installments i on i.id = t.installment_id where t.type = 'payment' and i.utang_id = v) = 1, 'loan payment kept';
  assert (select balance_centavos from wallets where name = 'LoanCash') = 300000 - 190330, 'loan wallet untouched';
  assert (select (monthly_bills, title, frequency) from utangs where lender_id = '44444444-0000-0000-0000-000000000002') = (false, 'Quick cash'::text, '15d'::text), '15-day plan left alone';
end $$;
-- Import: everything out and back in, for the person with the most kinds of entries.
create function pg_temp.dump(p_user uuid) returns jsonb language plpgsql as $$
declare t text; r jsonb; o jsonb := '{}';
begin
  foreach t in array array['settings','wallets','lenders','utangs','installments','paylater_purchases','credit_lines','bills','allowances','transactions'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(q) order by to_jsonb(q)::text), ''[]'') from public.%I q where user_id = $1', t) into r using p_user;
    o := o || jsonb_build_object(t, r);
  end loop;
  return o;
end $$;
create temp table copy as select pg_temp.dump('11111111-1111-1111-1111-111111111111') j, pg_temp.dump('55555555-5555-5555-5555-555555555555') other;
grant select on copy to authenticated;
do $$ begin
  assert (select jsonb_array_length(j->'transactions') > 5 and jsonb_array_length(j->'installments') > 5 and jsonb_array_length(j->'bills') > 0 from copy), 'something to import';
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
update wallets set balance_centavos = 1;
insert into wallets (name, type) values ('Added later', 'cash');
do $$
declare v_id uuid := gen_random_uuid(); bad jsonb;
begin
  perform import_data(v_id, (select j from copy));
  assert not exists (select 1 from wallets where name = 'Added later'), 'replaced, not merged';
  insert into wallets (name, type) values ('After import', 'cash');
  perform import_data(v_id, (select j from copy));
  assert exists (select 1 from wallets where name = 'After import'), 'a retry does not run twice';
  delete from wallets where name = 'After import';
  -- A bad file changes nothing, and neither do ones with a missing table or an unknown column.
  foreach bad in array array[
    (select jsonb_set(j, '{transactions,0,amount_centavos}', '-5') from copy),
    (select j - 'bills' from copy),
    (select jsonb_set(j, '{wallets,0,colour}', '"red"') from copy),
    (select j || '{"goals": []}' from copy)
  ] loop
    begin
      perform import_data(gen_random_uuid(), bad);
      raise exception 'should not reach';
    exception when others then assert sqlerrm <> 'should not reach', 'bad file refused';
    end;
  end loop;
  -- An older backup without a newer column gets that column's default.
  perform import_data(gen_random_uuid(), (select jsonb_set(j, '{wallets}', (select jsonb_agg(w - 'archived') from jsonb_array_elements(j->'wallets') w)) from copy));
  assert not exists (select 1 from wallets where archived is distinct from false), 'default for a missing column';
  perform import_data(gen_random_uuid(), (select j from copy));
end $$;
reset role;
do $$ begin
  assert pg_temp.dump('11111111-1111-1111-1111-111111111111') = (select j from copy), 'every row came back the same';
  assert pg_temp.dump('55555555-5555-5555-5555-555555555555') = (select other from copy), 'nobody else was touched';
end $$;

-- Every table: row level security on, an owner, four rules, and nothing for people who aren't signed in.
do $$
declare t record;
begin
  for t in select c.oid, c.relname, c.relrowsecurity from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    assert t.relrowsecurity, t.relname || ': row level security is off';
    assert (select count(*) from pg_policies where schemaname = 'public' and tablename = t.relname) = 4, t.relname || ': needs four policies';
    assert exists (select 1 from pg_attribute where attrelid = t.oid and attname = 'user_id' and attnotnull), t.relname || ': no user_id';
    assert not has_table_privilege('anon', t.oid, 'select, insert, update, delete, truncate'), t.relname || ': open to anon';
    assert not has_table_privilege('authenticated', t.oid, 'truncate'), t.relname || ': can be truncated';
  end loop;
  assert not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and ((prosecdef and proname not in ('use_ai_fill', 'delete_account', 'email_status')) or has_function_privilege('anon', oid, 'execute')) and proname not in ('due_reminders', 'take_reminder', 'return_reminder', 'due_backups', 'take_backup', 'return_backup', 'note_email_check', 'note_email')), 'function open to anon or skipping RLS';
  assert not has_schema_privilege('authenticated', 'private', 'usage') and not has_schema_privilege('anon', 'private', 'usage'), 'private schema is open';
end $$;

-- AI limit: 20 a day each, 200 for everyone, and a new day starts over.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  for n in 1..20 loop assert use_ai_fill() = 'ok', 'under the limit'; end loop;
  assert use_ai_fill() = 'person', 'over the limit';
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
  assert use_ai_fill() = 'ok', 'others are not affected';
  begin
    delete from private.ai_fills;
    raise exception 'should not reach';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  assert (select sum(used) from private.ai_fills) = 21, 'refused ones are not counted';
  insert into private.ai_fills values (gen_random_uuid(), (now() at time zone 'Asia/Manila')::date, 179);
  assert use_ai_fill() = 'everyone', 'shared limit';
  update private.ai_fills set day = day - 1;
  assert use_ai_fill() = 'ok', 'a new day starts over';
  assert (select count(*) from private.ai_fills) = 1, 'old counts are removed';
end $$;

-- Email reminders: only for those who turned them on, once a day, and only with the key.
begin;
update auth.users set email = 'a@example.com', email_confirmed_at = now() where id = '11111111-1111-1111-1111-111111111111';
update auth.users set email = 'b@example.com', email_confirmed_at = now() where id = '55555555-5555-5555-5555-555555555555';
do $$
declare k text := (select key from private.reminder_key); me uuid := '11111111-1111-1111-1111-111111111111'; r jsonb; fn text; n int;
begin
  assert length(k) = 64 and (select count(*) from private.reminder_key) = 1, 'one key';
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  assert due_reminders(k) = '[]', 'off at first';
  foreach fn in array array['due_reminders(''x'')', 'due_reminders(null)', format('take_reminder(''x'', %L)', me), format('return_reminder(''x'', %L)', me)] loop
    begin
      execute 'select ' || fn;
      raise exception 'should not reach %', fn;
    exception when others then assert sqlerrm = 'wrong key', fn || ': ' || sqlerrm;
    end;
  end loop;
  reset role;
  update public.settings set email_reminders = true where user_id = me;
  update public.installments set due_date = manila_today() + 3 where id = (select id from public.installments where user_id = me and status <> 'paid' limit 1);
  select count(*) into n from public.installments where user_id = me and status <> 'paid' and due_date <= manila_today() + 3;
  select n + count(*) into n from public.credit_lines where user_id = me and not archived and min_due_centavos > 0 and next_due_date <= manila_today() + 3;
  set local role anon;
  r := due_reminders(k);
  assert jsonb_array_length(r) = 1 and r->0->>'email' = 'a@example.com' and (r->0->>'first')::boolean, 'only who turned it on';
  assert n > 0 and jsonb_array_length(r->0->'dues') = n, 'what is close';
  assert take_reminder(k, me) and not take_reminder(k, me), 'once a day';
  assert due_reminders(k) = '[]', 'not again today';
  perform return_reminder(k, me);
  assert (due_reminders(k)->0->>'first')::boolean, 'a failed one can be tried again';
  reset role;
  insert into private.reminders_sent (user_id, day) values (me, manila_today() - 1);
  set local role anon;
  assert not (due_reminders(k)->0->>'first')::boolean, 'had one before';
  assert take_reminder(k, me), 'a new day';
  perform return_reminder(k, me);
  reset role;
  assert (select day from private.reminders_sent) = manila_today() - 1, 'back to the day before';
  update auth.users set email_confirmed_at = null where id = me;
  assert due_reminders(k) = '[]', 'not to an address nobody confirmed';
end $$;
rollback;
set role authenticated;
do $$ begin
  perform due_reminders('x');
  raise exception 'should not reach';
exception when insufficient_privilege then null;
end $$;
reset role;

-- Whether emails still work: noted only with the key, and each person sees only their own.
begin;
update public.settings set email_reminders = true where user_id = '11111111-1111-1111-1111-111111111111';
do $$
declare k text := (select key from private.reminder_key); me uuid := '11111111-1111-1111-1111-111111111111'; fn text; r jsonb;
begin
  assert (select ok_on from private.email_check) = manila_today() and (select count(*) from private.email_check) = 1, 'fine at first';
  update private.email_check set ok_on = manila_today() - 4;
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  foreach fn in array array['note_email_check(''x'', null)', format('note_email(null, %L, ''backup'', false)', me)] loop
    begin
      execute 'select ' || fn;
      raise exception 'should not reach %', fn;
    exception when others then assert sqlerrm = 'wrong key', fn || ': ' || sqlerrm;
    end;
  end loop;
  begin
    perform email_status();
    raise exception 'should not reach';
  exception when insufficient_privilege then null;
  end;
  perform note_email_check(k, 'password');
  perform note_email(k, me, 'backup', false);
  perform note_email(k, me, 'backup', false);
  reset role;
  perform set_config('request.jwt.claim.sub', me::text, true);
  set local role authenticated;
  r := email_status();
  assert r = jsonb_build_object('reminders', true, 'backup', false, 'ok_on', manila_today() - 4, 'problem', 'password', 'reminder_failed', null, 'backup_failed', manila_today()), r::text;
  reset role;
  perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
  set local role authenticated;
  assert email_status()->>'backup_failed' is null, 'not someone else''s';
  begin
    perform note_email_check(k, null);
    raise exception 'should not reach';
  exception when insufficient_privilege then null;
  end;
  reset role;
  set local role anon;
  perform note_email_check(k, null);
  perform note_email(k, me, 'backup', true);
  reset role;
  perform set_config('request.jwt.claim.sub', me::text, true);
  set local role authenticated;
  r := email_status();
  assert (r->>'ok_on')::date = manila_today() and r->>'problem' is null and r->>'backup_failed' is null, 'works again';
  reset role;
end $$;
rollback;

-- Weekly backup: only for those who turned it on, every 7 days, only with the key, and it can be imported again.
begin;
update auth.users set email = 'a@example.com', email_confirmed_at = now() where id = '11111111-1111-1111-1111-111111111111';
do $$
declare k text := (select key from private.reminder_key); me uuid := '11111111-1111-1111-1111-111111111111'; j jsonb; fn text;
begin
  set local role anon;
  assert due_backups(k) = '[]' and take_backup(k, me) is null, 'off at first';
  foreach fn in array array['due_backups(''x'')', 'due_backups(null)', format('take_backup(''x'', %L)', me), format('return_backup(''x'', %L, null)', me)] loop
    begin
      execute 'select ' || fn;
      raise exception 'should not reach %', fn;
    exception when others then assert sqlerrm = 'wrong key', fn || ': ' || sqlerrm;
    end;
  end loop;
  reset role;
  update public.settings set email_backup = true where user_id = me;
  set local role anon;
  assert jsonb_array_length(due_backups(k)) = 1 and due_backups(k)->0->>'email' = 'a@example.com', 'only who turned it on';
  j := take_backup(k, me);
  assert jsonb_array_length(j->'transactions') > 5 and take_backup(k, me) is null and due_backups(k) = '[]', 'once a week';
  perform return_backup(k, me, null);
  assert jsonb_array_length(due_backups(k)) = 1, 'a failed one can be tried again';
  reset role;
  update public.settings set backup_sent_on = manila_today() - 6 where user_id = me;
  assert due_backups(k) = '[]', 'not after 6 days';
  update public.settings set backup_sent_on = manila_today() - 7 where user_id = me;
  j := take_backup(k, me);
  assert not exists (select 1 from jsonb_each(j) e, jsonb_array_elements(e.value) r where r->>'user_id' <> me::text), 'nobody else is in it';
  create temp table mailed on commit drop as select pg_temp.dump(me) d;
  perform set_config('request.jwt.claim.sub', me::text, true);
  grant select on mailed to authenticated;
  set local role authenticated;
  perform import_data(gen_random_uuid(), j);
  reset role;
  assert pg_temp.dump(me) = (select d from mailed), 'every row came back the same';
end $$;
rollback;

-- A bill with a category: its payments carry it, a change reaches past ones, and deleting the bill keeps them.
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
begin;
set local role authenticated;
do $$
declare b uuid := gen_random_uuid(); d date := manila_today();
begin
  insert into bills (id, name, amount_centavos, due_day, next_due_date) values (b, 'Load', 9900, 1, d);
  perform pay_bill(b, d, 9900);
  assert (select spend_as is null and category = 'bill' from transactions where bill_id = b), 'just a bill at first';
  update bills set spend_as = 'Load & internet' where id = b;
  assert (select spend_as from transactions where bill_id = b) = 'Load & internet', 'past payments follow';
  perform pay_bill(b, (select next_due_date from bills where id = b), 9900);
  assert (select count(*) from transactions where bill_id = b and spend_as = 'Load & internet') = 2, 'new ones too';
  delete from bills where id = b;
  assert (select count(*) from transactions where note = 'Load' and bill_id is null and spend_as = 'Load & internet') >= 2, 'kept after deleting the bill';
end $$;
rollback;

-- A lower balance logged as spending.
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
begin;
set local role authenticated;
do $$
declare w uuid; r uuid := gen_random_uuid(); t uuid;
begin
  insert into wallets (name, type, balance_centavos) values ('Down', 'cash', 100000) returning id into w;
  t := spend_down_to(r, w, 100000, 74950, 'Food', '');
  assert (select balance_centavos from wallets where id = w) = 74950, 'balance is what was typed';
  assert (select (type, amount_centavos, category, note, occurred_on) = ('expense', 25050::bigint, 'Food', null::text, manila_today()) is not false from transactions where id = t), 'the difference is logged';
  assert spend_down_to(r, w, 100000, 74950, 'Food', '') = t and (select balance_centavos from wallets where id = w) = 74950, 'a retry saves nothing more';
  begin perform spend_down_to(gen_random_uuid(), w, 100000, 50000, 'Food', ''); raise exception 'should not reach';
  exception when others then assert sqlerrm like 'this balance changed%', sqlerrm; end;
  begin perform spend_down_to(gen_random_uuid(), w, 74950, 74950, 'Food', ''); raise exception 'should not reach';
  exception when others then assert sqlerrm like 'the new balance must be lower%', sqlerrm; end;
  perform delete_transaction(t);
  assert (select balance_centavos from wallets where id = w) = 100000, 'deleting it puts the money back';
  perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
  begin perform spend_down_to(gen_random_uuid(), w, 100000, 1, 'Food', ''); raise exception 'should not reach';
  exception when others then assert sqlerrm = 'wallet not found', sqlerrm; end;
end $$;
rollback;

-- One pay entered as three schedules becomes one that comes twice a month.
begin;
set local role authenticated;
do $$
declare
  w uuid; x uuid; a uuid; b uuid; c uuid; before bigint; logged bigint;
  d date[] := '{2026-12-31,2027-01-15,2027-01-31}';
begin
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
  delete from allowances;
  select id into w from wallets limit 1;
  select id into x from wallets where id <> w limit 1;
  insert into allowances (wallet_id, name, amount_centavos, schedule_days, next_date, next_amount_centavos, next_amount_from) values (w, 'Salary', 800000, '{15}', d[1], 730000, '2027-02-01') returning id into a;
  insert into allowances (wallet_id, name, amount_centavos, schedule_days, next_date, next_amount_centavos, next_amount_from) values (w, 'Salary', 800000, '{15}', d[2], 730000, '2027-02-01') returning id into b;
  insert into allowances (wallet_id, name, amount_centavos, schedule_days, next_date, next_amount_centavos, next_amount_from) values (w, 'Allowance', 800000, '{15}', d[3], 730000, '2027-02-01') returning id into c;

  -- Refused, and nothing changes: an old page, one schedule only, another wallet, bad days.
  begin perform combine_allowances(array[a, b, c], array[d[1], d[1], d[3]], '{15,31}', 'Salary'); raise exception 'should not reach';
  exception when others then assert sqlerrm like 'these schedules changed%', sqlerrm; end;
  begin perform combine_allowances(array[a], d[1:1], '{15,31}', 'Salary'); raise exception 'should not reach';
  exception when others then assert sqlerrm like 'these schedules changed%', sqlerrm; end;
  begin perform combine_allowances(array[a, a], array[d[1], d[1]], '{15,31}', 'Salary'); raise exception 'should not reach';
  exception when others then assert sqlerrm not like 'should%', sqlerrm; end;
  begin perform combine_allowances(array[a, b, c], d, '{15,32}', 'Salary'); raise exception 'should not reach';
  exception when others then assert sqlerrm like 'pick two%', sqlerrm; end;
  update allowances set wallet_id = x where id = c;
  begin perform combine_allowances(array[a, b, c], d, '{15,31}', 'Salary'); raise exception 'should not reach';
  exception when others then assert sqlerrm like 'these schedules have%', sqlerrm; end;
  update allowances set wallet_id = w where id = c;
  assert (select count(*) from allowances) = 3, 'nothing gone';

  -- Someone else can't combine them.
  perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
  begin perform combine_allowances(array[a, b, c], d, '{15,31}', 'Salary'); raise exception 'should not reach';
  exception when others then assert sqlerrm like 'these schedules changed%', sqlerrm; end;
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

  select count(*) into logged from transactions;
  perform combine_allowances(array[c, a, b], array[d[3], d[1], d[2]], '{15,31}', 'Salary');
  assert (select count(*) from allowances) = 1 and (select (id, name, schedule_days, next_date) from allowances) = (a, 'Salary'::text, '{15,31}'::smallint[], d[1]), 'one left, the first';
  assert (select count(*) from transactions) = logged, 'history stays';

  -- Every payday once, the end of February too, with the new pay from February.
  select balance_centavos into before from wallets where id = w;
  assert receive_allowance(a, '2026-12-31', null) = '2027-01-15' and receive_allowance(a, '2027-01-15', null) = '2027-01-31'
    and receive_allowance(a, '2027-01-31', null) = '2027-02-15' and receive_allowance(a, '2027-02-15', null) = '2027-02-28'
    and receive_allowance(a, '2027-02-28', null) = '2027-03-15', 'every payday once';
  assert (select balance_centavos from wallets where id = w) = before + 3 * 800000 + 2 * 730000, 'old pay, then the new one';
end $$;
rollback;

-- What each pay is for: only days 1 to 31.
begin;
do $$
declare j jsonb;
begin
  update settings set pay_jobs = '{"utang": 31, "food": 31, "bills": {"0a0cfdef-385d-48c7-bd7a-b9e72332505f": 15}}';
  foreach j in array array['[]', '{"utang": 32}', '{"food": 0}', '{"bills": {"x": 1.5}}', '{"bills": {"x": 40}}']::jsonb[] loop
    begin update settings set pay_jobs = j; raise exception 'should not reach';
    exception when check_violation then null; end;
  end loop;
end $$;
rollback;

-- Delete my account: every row of that person's goes, and nobody else's.
do $$ begin perform set_config('request.jwt.claim.sub', '', false); end $$;
set role authenticated;
do $$ begin
  perform delete_account();
  raise exception 'should not reach';
exception when others then assert sqlerrm = 'sign in first', 'needs a sign-in';
end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
select delete_account();
-- A retry after a dropped connection.
select delete_account();
reset role;
do $$
declare t text; n int;
begin
  for t in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' loop
    execute format('select count(*) from public.%I where user_id = $1', t) into n using '11111111-1111-1111-1111-111111111111'::uuid;
    assert n = 0, t || ': left behind';
  end loop;
  assert not exists (select 1 from auth.users where id = '11111111-1111-1111-1111-111111111111'), 'login is gone';
  assert exists (select 1 from auth.users where id = '55555555-5555-5555-5555-555555555555'), 'other logins stay';
  assert pg_temp.dump('55555555-5555-5555-5555-555555555555') = (select other from copy), 'nobody else lost anything';
end $$;
\echo ALL CHECKS PASSED
