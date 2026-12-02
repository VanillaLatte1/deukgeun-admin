-- PREPARED ONLY: not applied by creating this file.
-- Target: approved Supabase project containing member_participations.
-- Before applying: export member_participations; inspect existing constraints and
-- distinct (year, half) values. This migration does not update/delete member,
-- participation, workout, exception or Storage records.
-- Existing periods are inserted with their current calendar/proof/cutoff rules.
-- Recovery: revert application, retain/export operation_periods. Restoring old
-- calendar constraints requires first checking for new custom-period rows;
-- never delete new participations merely to roll back this migration.
begin;

create table public.operation_periods (
  year integer not null check (year between 2026 and 2100),
  half text not null check (half in ('1', '2')),
  label text not null check (length(btrim(label)) between 1 and 80),
  starts_at date not null,
  ends_at date not null,
  workout_proof_ends_at date not null,
  proof_starts_at date not null,
  proof_ends_at date not null,
  final_deadline date not null,
  updated_at timestamptz not null default now(),
  primary key (year, half),
  check (starts_at <= ends_at),
  check (workout_proof_ends_at between starts_at and ends_at),
  check (proof_starts_at >= starts_at and proof_ends_at <= ends_at and proof_starts_at <= proof_ends_at),
  check (final_deadline >= ends_at),
  -- Inclusive endpoints: even a single shared day is a conflict. GiST daterange
  -- has a built-in operator class; no extension or server setting is needed.
  exclude using gist (daterange(starts_at, ends_at, '[]') with &&)
);
alter table public.operation_periods enable row level security;
revoke all on public.operation_periods from anon, authenticated;
grant select, insert, update on public.operation_periods to service_role;

insert into public.operation_periods(year, half, label, starts_at, ends_at, workout_proof_ends_at, proof_starts_at, proof_ends_at, final_deadline)
select year, half, year::text || case half when '1' then '년 상반기' else '년 하반기' end,
  make_date(year, case half when '1' then 1 else 7 end, 1),
  make_date(year, case half when '1' then 6 else 12 end, case half when '1' then 30 else 31 end),
  case when year = 2026 and half = '1' then date '2026-06-27'
    else make_date(year, case half when '1' then 6 else 12 end, case half when '1' then 30 else 31 end) end,
  make_date(year, case half when '1' then 6 else 12 end, 1),
  make_date(year, case half when '1' then 6 else 12 end, case half when '1' then 30 else 31 end),
  make_date(year, case half when '1' then 6 else 12 end, case half when '1' then 30 else 31 end)
from (select distinct year, half from public.member_participations) periods;

alter table public.member_participations
  add constraint member_participations_operation_period_fk foreign key (year, half)
    references public.operation_periods(year, half) on delete restrict on update restrict,
  drop constraint member_participations_start_period,
  drop constraint member_participations_end_period,
  drop constraint member_participations_proof_date;

create function public.validate_participation_operation_period() returns trigger
language plpgsql set search_path = public as $$
declare period public.operation_periods%rowtype;
begin
  -- Synchronize enrollment with schedule edits, including concurrent requests.
  select * into period from public.operation_periods where year = new.year and half = new.half for share;
  if not found then raise exception 'Registered operation period required'; end if;
  if (new.starts_at is not null and new.starts_at not between period.starts_at and period.ends_at)
    or (new.ends_at is not null and new.ends_at not between period.starts_at and period.ends_at) then
    raise exception 'Participation dates are outside the operation period';
  end if;
  if new.goal_proof_achieved is true and
    (new.goal_proof_date is null or new.goal_proof_date not between period.proof_starts_at and period.proof_ends_at) then
    raise exception 'Proof date is outside the configured proof period';
  end if;
  return new;
end;
$$;
create trigger member_participations_operation_period before insert or update on public.member_participations
for each row execute function public.validate_participation_operation_period();

create function public.guard_operation_period_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.year, new.half) is distinct from (old.year, old.half) then
    raise exception 'Operation period identity cannot change';
  end if;
  if (new.starts_at, new.ends_at, new.workout_proof_ends_at, new.proof_starts_at, new.proof_ends_at, new.final_deadline)
    is distinct from (old.starts_at, old.ends_at, old.workout_proof_ends_at, old.proof_starts_at, old.proof_ends_at, old.final_deadline)
    and exists(select 1 from public.member_participations where year = old.year and half = old.half) then
    raise exception 'Dates cannot change after a participation is registered';
  end if;
  new.updated_at = clock_timestamp();
  return new;
end;
$$;
create trigger operation_periods_update before update on public.operation_periods
for each row execute function public.guard_operation_period_update();
commit;

-- Independent readback after an approved application:
-- select year, half, label, starts_at, ends_at, workout_proof_ends_at,
--   proof_starts_at, proof_ends_at, final_deadline from public.operation_periods order by starts_at;
-- select p.year,p.half,count(*) from public.member_participations p
--   left join public.operation_periods o using(year,half)
--   where o.year is null group by p.year,p.half; -- must return zero rows
