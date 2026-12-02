-- PREPARED ONLY: default ROLLBACK is intentional. Change to COMMIT only in an approved execution copy.
-- Review preview SQL and back up the approved project before execution.
-- All candidates remain pending; no goal/result is copied from members or weekly_goals.
-- An already registered member/year/half is preserved. No common members are inserted.
begin;
with workouts as (
  select member_id, count(*) as workout_count from public.workout_sessions
  where workout_date between date '2026-07-01' and date '2026-12-31' group by member_id
), exceptions as (
  select member_id, count(*) as exception_count from public.weekly_exceptions
  where week_start between date '2026-06-28' and date '2026-12-31' group by member_id
)
insert into public.member_participations (
  member_id, year, half, status, starts_at, ends_at, target_sessions, target_minutes,
  overall_goal_achieved, penalty_amount, goal_proof_achieved, partial_week_policy, evidence_note, migration_tag
)
select m.id, 2026, '2', 'pending',
  case when m.activity_start_date between date '2026-07-01' and date '2026-12-31' then m.activity_start_date end,
  null, null, null, null, null, null, 'pending',
  format('2026 하반기 기록 근거: 인증 %s건, 주간 제외 %s건. 최초/최종 인증일을 참여 시작/종료일로 확정하지 않음. 반기 목표·정산 결과 확인 필요.', coalesce(w.workout_count, 0), coalesce(e.exception_count, 0)),
  '20261202-h2-candidates-v1'
from public.members m left join workouts w on w.member_id = m.id left join exceptions e on e.member_id = m.id
where w.member_id is not null or e.member_id is not null or
  m.activity_start_date between date '2026-07-01' and date '2026-12-31'
on conflict (member_id, year, half) do nothing
returning id, member_id, year, half, status, starts_at, ends_at, target_sessions, target_minutes;

-- Store returned IDs in a restricted operator artifact if COMMIT is approved.
-- Recovery plan in docs/participation-migration.md: never delete edited candidates blindly.
rollback;
