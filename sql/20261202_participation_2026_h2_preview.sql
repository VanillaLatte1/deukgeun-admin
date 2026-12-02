-- READ ONLY. Re-run on the approved target immediately before reviewing an import.
-- A recorded workout/exception is evidence of activity, not evidence of full-semester dates/goals.
with workouts as (
  select member_id, count(*) as workout_count, min(workout_date) as first_recorded_workout,
    max(workout_date) as last_recorded_workout
  from public.workout_sessions where workout_date between date '2026-07-01' and date '2026-12-31'
  group by member_id
), exceptions as (
  select member_id, count(*) as exception_count from public.weekly_exceptions
  where week_start between date '2026-06-28' and date '2026-12-31' group by member_id
)
select m.id as member_id, m.name,
  coalesce(w.workout_count, 0) as recorded_workouts, w.first_recorded_workout, w.last_recorded_workout,
  coalesce(e.exception_count, 0) as recorded_exceptions,
  case when m.activity_start_date between date '2026-07-01' and date '2026-12-31'
    then m.activity_start_date end as existing_explicit_start_date,
  case when w.member_id is not null or e.member_id is not null or
    m.activity_start_date between date '2026-07-01' and date '2026-12-31'
    then '미확정 참여 후보' else '참여 근거 미확인: 생성하지 않음' end as proposal,
  null::integer as proposed_target_sessions, null::integer as proposed_target_minutes,
  null::boolean as proposed_final_goal, null::integer as proposed_penalty_amount
from public.members m left join workouts w on w.member_id = m.id left join exceptions e on e.member_id = m.id
order by m.name, m.id;
