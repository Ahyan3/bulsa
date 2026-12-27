-- A late fee on a due. installments.amount_centavos stays the whole amount to pay, so every total and payment already
-- counts the fee; late_fee_centavos is how much of it is the fee. No amounts change. Works with the app version before
-- it, and running it twice changes nothing.
alter table public.installments add column if not exists late_fee_centavos bigint not null default 0;

-- Editing a bill or taking a purchase out can leave less than the fee. Then what is left is the fee.
create or replace function public.cap_late_fee() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.late_fee_centavos := least(new.late_fee_centavos, new.amount_centavos);
  return new;
end $$;
drop trigger if exists cap_late_fee on public.installments;
create trigger cap_late_fee before insert or update on public.installments
  for each row execute function public.cap_late_fee();

alter table public.installments drop constraint if exists installments_late_fee_check;
alter table public.installments add constraint installments_late_fee_check
  check (late_fee_centavos >= 0 and late_fee_centavos <= amount_centavos);

-- Set the late fee of an unpaid due. It replaces the fee that is there, so saving it twice doesn't add it twice.
-- 0 removes it. Returns what the due is now.
create or replace function public.set_late_fee(p_installment_id uuid, p_fee bigint) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  i public.installments%rowtype;
  v_monthly boolean;
  v_amount bigint;
begin
  if p_fee is null or p_fee < 0 then raise exception 'late fee can''t be less than 0'; end if;
  select * into i from public.installments where id = p_installment_id for update;
  if not found then raise exception 'installment not found'; end if;
  if i.status = 'paid' then raise exception 'already paid. Undo the payment first'; end if;
  v_amount := i.amount_centavos - i.late_fee_centavos + p_fee;
  if v_amount <= 0 then raise exception 'nothing would be left to pay. Remove this bill with Edit bills instead'; end if;
  update public.installments set amount_centavos = v_amount, late_fee_centavos = p_fee where id = i.id;
  update public.utangs set total_payable_centavos = total_payable_centavos + p_fee - i.late_fee_centavos
   where id = i.utang_id returning monthly_bills into v_monthly;
  if v_monthly then perform public.sync_monthly_bills(i.utang_id); end if;
  return v_amount;
end $$;

revoke execute on function public.cap_late_fee() from public, anon, authenticated;
revoke execute on function public.set_late_fee(uuid, bigint) from public, anon;
grant execute on function public.set_late_fee(uuid, bigint) to authenticated;

notify pgrst, 'reload schema';
