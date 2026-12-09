-- Support app-level editing on top of the imported dataset.
-- 1) Municipality notes are shared and publicly readable (75 small rows).
-- 2) Editor-added points use source_table = 'manual'.

alter table public.municipalities
  add column if not exists notes text not null default '';

alter table public.municipalities enable row level security;

drop policy if exists "municipalities_public_read" on public.municipalities;
create policy "municipalities_public_read"
  on public.municipalities for select
  using (true);

drop policy if exists "municipalities_editor_update" on public.municipalities;
create policy "municipalities_editor_update"
  on public.municipalities for update
  to authenticated
  using (public.is_editor())
  with check (public.is_editor());

grant select on public.municipalities to anon, authenticated;
grant update on public.municipalities to authenticated;

alter table public.water_points
  drop constraint if exists water_points_source_table_check;

alter table public.water_points
  add constraint water_points_source_table_check
  check (source_table in ('captacoes', 'unidades_tratamento', 'manual'));

-- Preserve CSV provenance unless the flow or capacity actually changes.
create or replace function public.set_water_point_flow_provenance()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.flow_rate_m3h is distinct from old.flow_rate_m3h
     or new.design_capacity_m3h is distinct from old.design_capacity_m3h then
    new.flow_source = 'manual';
    new.flow_updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists set_water_point_flow_provenance on public.water_points;
create trigger set_water_point_flow_provenance
  before update on public.water_points
  for each row
  execute function public.set_water_point_flow_provenance();

-- Ask PostgREST to pick up the new column, policies and constraint.
notify pgrst, 'reload schema';
