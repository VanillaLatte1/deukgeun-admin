-- Run only against a NEW isolated local database named operation_period_edit_test.
-- psql -X -v ON_ERROR_STOP=1 -d operation_period_edit_test -f tests/operation-period-edit.sql
\set ON_ERROR_STOP on
do $$ begin
  if current_database() <> 'operation_period_edit_test' or inet_server_addr() <> inet '127.0.0.1' then
    raise exception 'Use the isolated local operation_period_edit_test database only';
  end if;
end $$;
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.members (id uuid primary key default gen_random_uuid());
create table public.workout_sessions (id uuid primary key default gen_random_uuid(), member_id uuid, workout_date date);
create table public.weekly_exceptions (id uuid primary key default gen_random_uuid(), member_id uuid, week_start date);
grant select on public.workout_sessions, public.weekly_exceptions to service_role;
\ir ../sql/20261202_member_participations_schema.sql
\ir ../sql/20261202_operation_periods.sql
alter table public.operation_periods drop constraint operation_periods_check2;
alter table public.operation_periods add constraint operation_periods_check2 check (proof_starts_at >= starts_at and proof_starts_at <= proof_ends_at);
\ir ../sql/20261203_edit_operation_periods.sql

begin;
insert into public.operation_periods (year,half,label,starts_at,ends_at,workout_proof_ends_at,proof_starts_at,proof_ends_at,final_deadline) values
  (2026,'2','Test H2','2026-07-20','2026-12-12','2026-12-12','2026-12-13','2026-12-19','2026-12-19'),
  (2027,'1','Other period','2027-01-03','2027-06-26','2027-06-26','2027-06-27','2027-07-03','2027-07-03');
insert into public.members (id) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,5) n;
insert into public.member_participations (member_id,year,half,status,starts_at,ends_at,target_sessions,target_minutes,penalty_amount,overall_goal_achieved) values
  ('00000000-0000-4000-8000-000000000001',2026,'2','confirmed','2026-07-20','2026-12-12',3,60,100000,false),
  ('00000000-0000-4000-8000-000000000002',2026,'2','confirmed','2026-10-20','2026-12-12',2,30,200000,null),
  ('00000000-0000-4000-8000-000000000003',2026,'2','confirmed','2026-07-20','2026-11-15',1,60,100000,true),
  ('00000000-0000-4000-8000-000000000004',2026,'2','pending',null,null,null,null,null,null),
  ('00000000-0000-4000-8000-000000000005',2027,'1','confirmed','2027-01-03','2027-06-26',3,60,100000,null);
update public.member_participations set goal_proof_achieved=true,goal_proof_date='2026-12-14'
  where member_id='00000000-0000-4000-8000-000000000001';
insert into public.workout_sessions(member_id,workout_date) values
  ('00000000-0000-4000-8000-000000000001','2026-08-01'),
  ('00000000-0000-4000-8000-000000000002','2026-11-01');
insert into public.weekly_exceptions(member_id,week_start) values
  ('00000000-0000-4000-8000-000000000001','2026-07-19');

create function pg_temp.expect_period_error(command text, expected text) returns void language plpgsql as $$
declare periods jsonb; participations jsonb;
begin
  select jsonb_agg(to_jsonb(o) order by year,half) into periods from public.operation_periods o;
  select jsonb_agg(to_jsonb(p) order by id) into participations from public.member_participations p;
  begin
    execute command;
    raise exception 'Expected conflict was not rejected';
  exception when others then
    if sqlerrm <> expected and sqlstate <> expected then raise; end if;
  end;
  if periods is distinct from (select jsonb_agg(to_jsonb(o) order by year,half) from public.operation_periods o)
    or participations is distinct from (select jsonb_agg(to_jsonb(p) order by id) from public.member_participations p) then
    raise exception 'A failed edit partially changed the schedule or participants';
  end if;
end $$;

do $$ declare before_fields jsonb; after_fields jsonb; begin
  select jsonb_agg(to_jsonb(p)-'starts_at'-'ends_at'-'updated_at' order by id) into before_fields from public.member_participations p;
  update public.operation_periods set starts_at='2026-07-19',ends_at='2026-12-15',workout_proof_ends_at='2026-12-15' where year=2026 and half='2';
  if not exists(select 1 from public.member_participations where member_id='00000000-0000-4000-8000-000000000001' and starts_at='2026-07-19' and ends_at='2026-12-15')
    or not exists(select 1 from public.member_participations where member_id='00000000-0000-4000-8000-000000000002' and starts_at='2026-10-20' and ends_at='2026-12-15')
    or not exists(select 1 from public.member_participations where member_id='00000000-0000-4000-8000-000000000003' and starts_at='2026-07-19' and ends_at='2026-11-15')
    or not exists(select 1 from public.member_participations where member_id='00000000-0000-4000-8000-000000000004' and starts_at is null and ends_at is null)
    or not exists(select 1 from public.member_participations where member_id='00000000-0000-4000-8000-000000000005' and starts_at='2027-01-03' and ends_at='2027-06-26') then
    raise exception 'Boundary, midway, early end, unknown date or other period was not preserved';
  end if;
  select jsonb_agg(to_jsonb(p)-'starts_at'-'ends_at'-'updated_at' order by id) into after_fields from public.member_participations p;
  if before_fields is distinct from after_fields then raise exception 'Unrelated participation fields changed'; end if;
  update public.operation_periods set starts_at='2026-07-20',ends_at='2026-12-12',workout_proof_ends_at='2026-12-12' where year=2026 and half='2';
end $$;

select pg_temp.expect_period_error($q$update public.operation_periods set starts_at='2026-11-01' where year=2026 and half='2'$q$,'OP_PERIOD_PARTICIPATION_CONFLICT');
select pg_temp.expect_period_error($q$update public.operation_periods set ends_at='2026-11-01',workout_proof_ends_at='2026-11-01' where year=2026 and half='2'$q$,'OP_PERIOD_PARTICIPATION_CONFLICT');
select pg_temp.expect_period_error($q$update public.operation_periods set proof_starts_at='2026-12-15' where year=2026 and half='2'$q$,'OP_PERIOD_PROOF_CONFLICT');
select pg_temp.expect_period_error($q$update public.operation_periods set starts_at='2026-08-02' where year=2026 and half='2'$q$,'OP_PERIOD_WORKOUT_CONFLICT');
select pg_temp.expect_period_error($q$update public.operation_periods set starts_at='2026-07-27' where year=2026 and half='2'$q$,'OP_PERIOD_EXCEPTION_CONFLICT');
select pg_temp.expect_period_error($q$update public.operation_periods set ends_at='2027-01-04',workout_proof_ends_at='2027-01-04',final_deadline='2027-01-04' where year=2026 and half='2'$q$,'23P01');

do $$ declare participants jsonb; revision timestamptz; changed integer; begin
  select jsonb_agg(to_jsonb(p) order by id) into participants from public.member_participations p;
  select updated_at into revision from public.operation_periods where year=2026 and half='2';
  update public.operation_periods set label='Renamed',proof_ends_at='2026-12-20',final_deadline='2026-12-20' where year=2026 and half='2';
  if participants is distinct from (select jsonb_agg(to_jsonb(p) order by id) from public.member_participations p) then
    raise exception 'Certification/name-only update touched participant dates or revisions';
  end if;
  update public.operation_periods set label='Stale write' where year=2026 and half='2' and updated_at=revision;
  get diagnostics changed=row_count;
  if changed <> 0 then raise exception 'Stale revision was accepted'; end if;
end $$;

create function pg_temp.fail_participation_update() returns trigger language plpgsql as $$ begin raise exception 'Injected participant write failure'; end $$;
create trigger test_failure before update on public.member_participations for each row execute function pg_temp.fail_participation_update();
select pg_temp.expect_period_error($q$update public.operation_periods set starts_at='2026-07-21' where year=2026 and half='2'$q$,'Injected participant write failure');
drop trigger test_failure on public.member_participations;

set local role service_role;
update public.operation_periods set starts_at='2026-07-21' where year=2026 and half='2';
reset role;
do $$ begin
  if (select count(*) from public.member_participations where year=2026 and half='2' and starts_at='2026-07-21')<>2 then raise exception 'Service-role atomic edit failed'; end if;
end $$;
select 'PASS: atomic dates, midterm/early/null preservation, evidence/workout/exception conflicts, stale revision, rollback and service-role access' as result;
rollback;
