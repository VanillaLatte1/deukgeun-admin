-- Removes only the retired member participation/proof memo columns.
-- Apply after consumers stop submitting these fields. Does not remove workout_sessions.notes.
-- Backup rows and column definitions before applying. Recovery: add the nullable text
-- columns in a new forward migration, then restore their values by primary key from
-- the restricted before-image. Do not rerun the historical schema/import SQL.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.member_participations
  drop column if exists evidence_note,
  drop column if exists goal_proof_note;
alter table public.members
  drop column if exists june_goal_proof_note;

notify pgrst, 'reload schema';
commit;
