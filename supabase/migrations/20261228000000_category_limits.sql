-- A monthly spending limit per category: {"Food": 300000}, in centavos. No entries change. Works with the app
-- version before it, and running it twice changes nothing.
alter table public.settings add column if not exists category_limits jsonb not null default '{}';

alter table public.settings drop constraint if exists settings_category_limits_check;
alter table public.settings add constraint settings_category_limits_check check (
  jsonb_typeof(category_limits) = 'object'
  -- Whole centavos above zero, up to ₱1 billion.
  and not jsonb_path_exists(category_limits, 'strict $.* ? (@.type() != "number" || @ <= 0 || @ > 100000000000 || @.floor() != @)', '{}', true)
);

notify pgrst, 'reload schema';
