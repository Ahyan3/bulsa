-- What each pay is for: {"utang": 31, "food": 31, "bills": {"<bill id>": 15}}. The numbers are pay days of the month.
-- What isn't in it is covered by the last pay before it is due. No entries change. Works with the app version before
-- it, and running it twice changes nothing.
alter table public.settings add column if not exists pay_jobs jsonb not null default '{}';

alter table public.settings drop constraint if exists settings_pay_jobs_check;
alter table public.settings add constraint settings_pay_jobs_check check (
  jsonb_typeof(pay_jobs) = 'object' and length(pay_jobs::text) <= 20000
  -- Whole days, 1 to 31.
  and not jsonb_path_exists(pay_jobs, '$.** ? (@.type() == "number" && (@ < 1 || @ > 31 || @.floor() != @))')
);

notify pgrst, 'reload schema';
