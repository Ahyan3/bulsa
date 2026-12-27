-- Pay-later rows the way the app saved them before monthly bills: one utang per purchase.
insert into auth.users values ('33333333-3333-3333-3333-333333333333');
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
insert into lenders (id, name, kind) values
  ('33333333-0000-0000-0000-000000000001', 'SPayLater', 'bnpl'), ('33333333-0000-0000-0000-000000000002', 'TikTokLoan', 'cash_loan');
insert into wallets (name, type, balance_centavos) values ('Carry', 'cash', 50000);
select create_utang('33333333-0000-0000-0000-000000000001', 'Old bills', 68260, 68260, 3, 'monthly', '2026-12-15', '2027-01-15') is not null;
-- Bought with "Paid from": due on the 10th, ₱100 of January already paid, and spending tied to it
select create_utang('33333333-0000-0000-0000-000000000001', 'Shoes', 29000, 30000, 2, 'monthly', '2026-12-23', '2027-01-10') as shoes \gset
update installments set amount_centavos = case seq when 1 then 10000 else 20000 end where utang_id = :'shoes';
insert into transactions (type, amount_centavos, installment_id) select 'expense', 29000, id from installments where utang_id = :'shoes' and seq = 1;
select pay_installment((select id from installments where utang_id = :'shoes' and seq = 1), (select id from wallets where name = 'Carry'));
select create_utang('33333333-0000-0000-0000-000000000002', 'Loan', 140000, 140000, 1, 'monthly', '2026-12-23', '2027-01-18') is not null;
select set_config('request.jwt.claim.sub', '', false);
