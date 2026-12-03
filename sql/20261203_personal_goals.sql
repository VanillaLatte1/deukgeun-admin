-- Target: the configured deukgeun-admin Supabase public schema.
-- Additive only. No existing goals, participation dates, results or records are changed.
-- Recovery: revert application reads/writes first; leave this unused column in place.
-- Data import/restore is separate and must use a verified before-image.
begin;
set local lock_timeout = '5s';

create or replace function public.valid_personal_goals(goals jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  item jsonb;
  ids text[] := '{}';
  cap numeric;
  a numeric;
  b numeric;
begin
  if goals is null or jsonb_typeof(goals) <> 'array' then return false; end if;
  if jsonb_array_length(goals) > 20 then return false; end if;
  for item in select value from jsonb_array_elements(goals) loop
    if jsonb_typeof(item) <> 'object' or jsonb_typeof(item->'id') is distinct from 'string'
      or (item->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or lower(item->>'id') = any(ids) then return false; end if;
    ids := array_append(ids, lower(item->>'id'));
    if item->>'type' = 'measurement' then
      if item->>'metric' is null or item->>'metric' not in ('weight','skeletal_muscle','body_fat_percentage','body_fat_mass')
        or jsonb_typeof(item->'baseline') is distinct from 'number' or jsonb_typeof(item->'target') is distinct from 'number' then return false; end if;
      cap := case when item->>'metric' = 'body_fat_percentage' then 100 else 1000 end;
      a := (item->>'baseline')::numeric; b := (item->>'target')::numeric;
      if a < 0 or a > cap or b < 0 or b > cap or round(a, 2) <> a or round(b, 2) <> b then return false; end if;
    elsif item->>'type' = 'practice' then
      if jsonb_typeof(item->'weekly_sessions') is distinct from 'number' or jsonb_typeof(item->'minutes_per_session') is distinct from 'number' then return false; end if;
      a := (item->>'weekly_sessions')::numeric; b := (item->>'minutes_per_session')::numeric;
      if a < 1 or a > 5 or a <> trunc(a) or b < 1 or b > 1440 or b <> trunc(b) then return false; end if;
    else return false;
    end if;
  end loop;
  return true;
end;
$$;

alter table public.member_participations
  add column if not exists personal_goals jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.member_participations'::regclass and conname = 'member_participations_personal_goals_check') then
    alter table public.member_participations add constraint member_participations_personal_goals_check check (public.valid_personal_goals(personal_goals));
  end if;
end $$;
comment on column public.member_participations.personal_goals is 'Ordered personal measurement/practice goals for this semester; final judgement remains overall_goal_achieved.';
notify pgrst, 'reload schema';
commit;
