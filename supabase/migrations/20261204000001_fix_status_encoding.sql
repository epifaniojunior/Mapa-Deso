-- Encoding-safety follow-up for the initial migration.
--
-- If the Supabase SQL editor decoded the UTF-8 migration text as Latin-1,
-- the status check constraint was created with mojibake literals. This
-- migration:
--   1. drops the old constraint (so normalization is not blocked by it),
--   2. normalizes any mojibake status values already stored,
--   3. recreates the constraint with ASCII-only Unicode escapes,
--   4. fixes the column default.
--
-- Idempotent: safe to run more than once.

alter table public.water_points
  drop constraint if exists water_points_status_check;

-- Normalize statuses that were stored before the constraint was fixed.
-- The U& escapes are pure ASCII, so this file survives any client encoding.
update public.water_points
set status = U&'Em Opera\00E7\00E3o'
where status like 'Em Opera%'
  and status <> U&'Em Opera\00E7\00E3o';

update public.water_points
set status = U&'Em Manuten\00E7\00E3o'
where status like 'Em Manuten%'
  and status <> U&'Em Manuten\00E7\00E3o';

update public.water_points
set status = U&'Em Amplia\00E7\00E3o'
where status like 'Em Amplia%'
  and status <> U&'Em Amplia\00E7\00E3o';

alter table public.water_points
  add constraint water_points_status_check
  check (status in (
    U&'Em Opera\00E7\00E3o',
    U&'Em Manuten\00E7\00E3o',
    U&'Em Amplia\00E7\00E3o',
    'Desativada'
  ));

alter table public.water_points
  alter column status set default U&'Em Opera\00E7\00E3o';
