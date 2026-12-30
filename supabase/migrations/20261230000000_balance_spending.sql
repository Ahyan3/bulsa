-- Log the difference as spending when a wallet's balance is corrected down. No entries change. Works with the app
-- version before it, and running it twice changes nothing.
-- p_was is the balance that was on screen. If it moved since, the difference the person saw is wrong, so nothing is saved.
create or replace function public.spend_down_to(p_request_id uuid, p_wallet_id uuid, p_was bigint, p_balance bigint,
  p_category text, p_note text) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_now bigint;
begin
  if not public.start_request(p_request_id) then return public.request_result(p_request_id); end if;
  select balance_centavos into v_now from public.wallets where id = p_wallet_id for update;
  if not found then raise exception 'wallet not found'; end if;
  if v_now is distinct from p_was then raise exception 'this balance changed after you opened it. Check it, then update it again'; end if;
  if p_balance is null or p_balance >= v_now then raise exception 'the new balance must be lower to log spending'; end if;
  return public.finish_request(p_request_id, public.record_cash(p_wallet_id, 'expense', v_now - p_balance, p_category, p_note, null));
end $$;
revoke execute on function public.spend_down_to(uuid, uuid, bigint, bigint, text, text) from public, anon;
grant execute on function public.spend_down_to(uuid, uuid, bigint, bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
