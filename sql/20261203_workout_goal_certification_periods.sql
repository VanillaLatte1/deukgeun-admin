-- Target: WorkOutProject (jbxradhtdsuuedjfqjdz), public.operation_periods.
-- Requested 2026 H2: workout 07-20..12-12; personal-goal certification 12-13..12-19.
-- Back up operation_periods and member_participations before applying.
-- Only the H2 certification dates and derived legacy deadline change. No participant,
-- goal, workout, exception, Storage, authentication or permission data is modified.
-- Recovery: restore the H2 date before-image under the same locks and guard handling.
-- Restore the former proof_ends_at <= ends_at constraint only if ALL rows satisfy it.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
lock table public.operation_periods in access exclusive mode;
lock table public.member_participations in share row exclusive mode;

do $$ begin
  if not exists (select 1 from public.operation_periods where year = 2026 and half = '2'
    and starts_at = date '2026-07-20' and ends_at = date '2026-12-12'
    and workout_proof_ends_at = date '2026-12-12'
    and proof_starts_at = date '2026-12-01' and proof_ends_at = date '2026-12-12'
    and final_deadline = date '2026-12-12'
    and updated_at = timestamptz '2026-12-03T02:22:39.360657+00:00') then
    raise exception 'H2 schedule changed: inspect a fresh before-image before applying';
  end if;
  if not exists (select 1 from pg_constraint
    where conrelid = 'public.operation_periods'::regclass and conname = 'operation_periods_check2'
    and pg_get_constraintdef(oid) = 'CHECK (((proof_starts_at >= starts_at) AND (proof_ends_at <= ends_at) AND (proof_starts_at <= proof_ends_at)))') then
    raise exception 'Unexpected certification constraint';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.operation_periods'::regclass
    and tgname = 'operation_periods_update' and tgenabled = 'O'
    and tgfoid = 'public.guard_operation_period_update()'::regprocedure) then
    raise exception 'Unexpected schedule guard';
  end if;
  if exists (select 1 from public.member_participations where year = 2026 and half = '2'
    and goal_proof_date is not null and goal_proof_date not between date '2026-12-13' and date '2026-12-19') then
    raise exception 'Existing certification evidence requires review; do not rewrite it';
  end if;
end $$;

alter table public.operation_periods drop constraint operation_periods_check2;
alter table public.operation_periods add constraint operation_periods_check2
  check (proof_starts_at >= starts_at and proof_starts_at <= proof_ends_at);

-- One approved schedule correction. Keep the normal edit guard in force afterward.
alter table public.operation_periods disable trigger operation_periods_update;
update public.operation_periods
set proof_starts_at = '2026-12-13', proof_ends_at = '2026-12-19',
    final_deadline = '2026-12-19', updated_at = clock_timestamp()
where year = 2026 and half = '2';
alter table public.operation_periods enable trigger operation_periods_update;

do $$ begin
  if not exists (select 1 from public.operation_periods where year = 2026 and half = '2'
    and starts_at = '2026-07-20' and ends_at = '2026-12-12' and workout_proof_ends_at = '2026-12-12'
    and proof_starts_at = '2026-12-13' and proof_ends_at = '2026-12-19' and final_deadline = '2026-12-19')
    or not exists (select 1 from pg_trigger where tgrelid = 'public.operation_periods'::regclass
      and tgname = 'operation_periods_update' and tgenabled = 'O') then
    raise exception 'Schedule or guard verification failed';
  end if;
end $$;

select year, half, starts_at, ends_at, proof_starts_at, proof_ends_at
from public.operation_periods where year = 2026 and half = '2';
commit;
