-- Target: WorkOutProject / jbxradhtdsuuedjfqjdz.
-- Preserve confirmed H1 imported final-goal text without inventing measurements.
-- Adds a nullable field only. Existing values, revisions, validators and permissions stay unchanged.
-- Existing clients ignore this field and retain their supported personal_goals format.
-- Recovery: revert application reads and retain this column; row restoration is separately scoped.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.member_participations add column legacy_final_goal jsonb;
alter table public.member_participations add constraint member_participations_legacy_final_goal_check
check (legacy_final_goal is null or coalesce(
  jsonb_typeof(legacy_final_goal) = 'object'
  and legacy_final_goal ?& array['title','value','note']
  and jsonb_typeof(legacy_final_goal->'title') in ('string','null')
  and jsonb_typeof(legacy_final_goal->'value') in ('string','null')
  and jsonb_typeof(legacy_final_goal->'note') in ('string','null')
  and char_length(coalesce(legacy_final_goal->>'title','')) <= 200
  and char_length(coalesce(legacy_final_goal->>'value','')) <= 1000
  and char_length(coalesce(legacy_final_goal->>'note','')) <= 2000
  and concat_ws('',legacy_final_goal->>'title',legacy_final_goal->>'value',legacy_final_goal->>'note') ~ '[^[:space:]]'
, false));
comment on column public.member_participations.legacy_final_goal is 'Original imported final goal title/value/note for this participation; no inferred baseline or unit.';

notify pgrst, 'reload schema';
commit;
