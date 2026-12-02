-- PREPARED ONLY. Apply only to an explicitly approved Supabase project after backup.
-- Additive DDL: no updates/deletes/renames on existing tables or Storage.
-- Recovery: revert application first; retain this table and export its data.
-- If there have been no new writes, an approved separate recovery migration may
-- DROP TABLE public.member_participations; DROP FUNCTION public.touch_member_participation();
begin;

create table public.member_participations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete restrict,
  year integer not null check (year between 2026 and 2100),
  half text not null check (half in ('1', '2')),
  status text not null default 'pending' check (status in ('pending', 'confirmed')),
  starts_at date,
  ends_at date,
  target_sessions integer check (target_sessions between 1 and 5),
  target_minutes integer check (target_minutes between 1 and 1440),
  overall_goal_achieved boolean,
  penalty_amount integer check (penalty_amount >= 0),
  goal_proof_achieved boolean,
  goal_proof_date date,
  goal_proof_note text,
  partial_week_policy text not null default 'pending' check (partial_week_policy in ('pending', 'full')),
  evidence_note text,
  migration_tag text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint member_participations_member_period_key unique (member_id, year, half),
  constraint member_participations_dates_order check (starts_at <= ends_at),
  constraint member_participations_confirmed_dates check (status <> 'confirmed' or (starts_at is not null and ends_at is not null)),
  constraint member_participations_start_period check (
    starts_at is null or (extract(year from starts_at) = year and
      ((half = '1' and extract(month from starts_at) between 1 and 6) or (half = '2' and extract(month from starts_at) between 7 and 12)))
  ),
  constraint member_participations_end_period check (
    ends_at is null or (extract(year from ends_at) = year and
      ((half = '1' and extract(month from ends_at) between 1 and 6) or (half = '2' and extract(month from ends_at) between 7 and 12)))
  ),
  constraint member_participations_proof_date check (
    goal_proof_achieved is distinct from true or
    (goal_proof_date is not null and extract(year from goal_proof_date) = year and
      extract(month from goal_proof_date) = case half when '1' then 6 else 12 end)
  )
);
create index member_participations_period_idx on public.member_participations(year, half);
alter table public.member_participations enable row level security;
revoke all on public.member_participations from anon, authenticated;
grant select, insert, update, delete on public.member_participations to service_role;
-- No browser policies: only authenticated application server actions use service_role.
create function public.touch_member_participation() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end;
$$;
create trigger member_participations_updated_at before update on public.member_participations
for each row execute function public.touch_member_participation();
commit;
