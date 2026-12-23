-- Run after shim.sql + migrations. Exits non-zero on the first failed check.
\set ON_ERROR_STOP on
insert into auth.users values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');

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

-- RLS: user 2 sees nothing and cannot touch user 1 rows
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  assert (select count(*) from wallets) = 0, 'rls wallets';
  assert (select count(*) from installments) = 0, 'rls installments';
  assert (select count(*) from transactions) = 0, 'rls transactions';
  assert (select count(*) from settings) = 0, 'rls settings';
  assert (select count(*) from bills) = 0, 'rls bills';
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
\echo ALL CHECKS PASSED
