-- Loans the way the app saved them before every lender got monthly bills.
insert into auth.users values ('44444444-4444-4444-4444-444444444444');
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
insert into lenders (id, name, kind) values
  ('44444444-0000-0000-0000-000000000001', 'BillEase', 'bnpl'), ('44444444-0000-0000-0000-000000000002', 'JuanHand', 'cash_loan');
insert into wallets (name, type, balance_centavos) values ('LoanCash', 'cash', 300000);
-- One with its first payment made, a second loan due earlier in the same months, and one paid every 15 days
select create_utang('44444444-0000-0000-0000-000000000001', 'Loan', 500000, 570990, 3, 'monthly', '2026-11-19', '2026-12-15') as first_loan \gset
select pay_installment((select id from installments where utang_id = :'first_loan' and seq = 1), (select id from wallets where name = 'LoanCash'));
select create_utang('44444444-0000-0000-0000-000000000001', 'Phone', 10000, 12000, 3, 'monthly', '2026-12-20', '2027-01-08') is not null;
select create_utang('44444444-0000-0000-0000-000000000002', 'Quick cash', 100000, 120000, 2, '15d', '2026-12-20', '2027-01-04') is not null;
select set_config('request.jwt.claim.sub', '', false);
