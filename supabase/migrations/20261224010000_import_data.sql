-- Import my data: replaces everything the signed-in person has with a backup from "Download my data".
-- It either works completely or changes nothing. This only adds the function: no entries change until someone
-- imports a file. Works with the app version before it, and running it twice changes nothing.
create or replace function public.import_data(p_request_id uuid, p_tables jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  -- What points at something comes after it.
  v_tables constant text[] := array['settings', 'wallets', 'lenders', 'utangs', 'installments', 'paylater_purchases',
    'credit_lines', 'bills', 'allowances', 'transactions'];
  t text;
  v_rows jsonb;
  v_cols text;
  v_count bigint;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  foreach t in array v_tables loop
    if jsonb_typeof(p_tables -> t) is distinct from 'array' then raise exception 'this backup is missing its %', replace(t, '_', ' '); end if;
  end loop;
  if exists (select 1 from jsonb_object_keys(p_tables) k where k <> all (v_tables)) then
    raise exception 'this backup is from a newer version of Bulsa';
  end if;
  if not public.start_request(p_request_id) then return; end if;

  for n in reverse array_length(v_tables, 1)..1 loop
    execute format('delete from public.%I where user_id = auth.uid()', v_tables[n]);
  end loop;

  foreach t in array v_tables loop
    v_rows := p_tables -> t;
    continue when jsonb_array_length(v_rows) = 0;
    -- Only the columns in the file: one added after the backup was made keeps its default.
    select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(v_rows -> 0) k where k <> 'user_id';
    if exists (
      select 1 from jsonb_object_keys(v_rows -> 0) k
      where not exists (select 1 from pg_catalog.pg_attribute a
        where a.attrelid = format('public.%I', t)::regclass and a.attname = k and a.attnum > 0 and not a.attisdropped)
    ) then raise exception 'this backup is from a newer version of Bulsa'; end if;
    -- Whoever is signed in owns the rows, whatever the file says.
    execute format('insert into public.%1$I (user_id, %2$s) select auth.uid(), %2$s from jsonb_populate_recordset(null::public.%1$I, $1)', t, v_cols)
      using v_rows;
    get diagnostics v_count = row_count;
    if v_count <> jsonb_array_length(v_rows) then raise exception 'some % could not be read', replace(t, '_', ' '); end if;
  end loop;
end $$;

revoke execute on function public.import_data(uuid, jsonb) from public, anon;
grant execute on function public.import_data(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
