-- Target: deukgeun-admin / WorkOutProject, after the two-period migration.
-- This migration changes functions/triggers only; it does not change existing data.
-- A later schedule UPDATE validates conflicts and synchronizes boundary-following
-- participation dates atomically. Midway, early-ending and unknown dates are retained.
-- Back up the prior guard definition and both tables before applying.
-- Recovery: restore guard_operation_period_update from the before-image and remove
-- operation_periods_sync_participations. Do not undo later user data edits blindly.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$ begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.operation_periods'::regclass
    and tgname = 'operation_periods_update' and tgenabled = 'O'
    and tgfoid = 'public.guard_operation_period_update()'::regprocedure) then
    raise exception 'Unexpected operation-period guard';
  end if;
end $$;

create or replace function public.guard_operation_period_update() returns trigger
language plpgsql set search_path = public as $$
declare
  participation public.member_participations%rowtype;
  next_start date;
  next_end date;
  old_from date;
  old_to date;
  new_from date;
  new_to date;
begin
  if (new.year, new.half) is distinct from (old.year, old.half) then
    raise exception 'Operation period identity cannot change';
  end if;
  if (new.starts_at, new.ends_at, new.workout_proof_ends_at, new.proof_starts_at, new.proof_ends_at)
    is distinct from (old.starts_at, old.ends_at, old.workout_proof_ends_at, old.proof_starts_at, old.proof_ends_at) then
    for participation in select * from public.member_participations
      where year = old.year and half = old.half order by id for update
    loop
      next_start := case when participation.starts_at = old.starts_at then new.starts_at else participation.starts_at end;
      next_end := case when participation.ends_at = old.ends_at then new.ends_at else participation.ends_at end;
      if next_start < new.starts_at or next_start > new.ends_at
        or next_end < new.starts_at or next_end > new.ends_at or next_start > next_end then
        raise exception 'OP_PERIOD_PARTICIPATION_CONFLICT';
      end if;
      if participation.goal_proof_date is not null
        and participation.goal_proof_date not between new.proof_starts_at and new.proof_ends_at then
        raise exception 'OP_PERIOD_PROOF_CONFLICT';
      end if;
      old_from := greatest(old.starts_at, participation.starts_at);
      old_to := least(old.workout_proof_ends_at, participation.ends_at);
      new_from := greatest(new.starts_at, next_start);
      new_to := least(new.workout_proof_ends_at, next_end);
      if exists (select 1 from public.workout_sessions
        where member_id = participation.member_id and workout_date between old_from and old_to
          and workout_date not between new_from and new_to) then
        raise exception 'OP_PERIOD_WORKOUT_CONFLICT';
      end if;
      if exists (select 1 from public.weekly_exceptions
        where member_id = participation.member_id and week_start <= old_to and week_start + 6 >= old_from
          and (week_start > new_to or week_start + 6 < new_from)) then
        raise exception 'OP_PERIOD_EXCEPTION_CONFLICT';
      end if;
    end loop;
  end if;
  new.updated_at = clock_timestamp();
  return new;
end;
$$;

create or replace function public.sync_operation_period_participations() returns trigger
language plpgsql set search_path = public as $$
begin
  -- AFTER UPDATE: the participation validator must see the new period bounds.
  -- Any validation or write failure rolls the schedule and all participants back.
  if (new.starts_at, new.ends_at) is distinct from (old.starts_at, old.ends_at) then
    update public.member_participations
    set starts_at = case when starts_at = old.starts_at then new.starts_at else starts_at end,
        ends_at = case when ends_at = old.ends_at then new.ends_at else ends_at end
    where year = new.year and half = new.half
      and ((starts_at = old.starts_at and old.starts_at <> new.starts_at)
        or (ends_at = old.ends_at and old.ends_at <> new.ends_at));
  end if;
  return new;
end;
$$;

revoke all on function public.sync_operation_period_participations() from public, anon, authenticated;
drop trigger if exists operation_periods_sync_participations on public.operation_periods;
create trigger operation_periods_sync_participations after update on public.operation_periods
for each row execute function public.sync_operation_period_participations();
commit;
