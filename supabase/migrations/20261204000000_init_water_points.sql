-- Migration: initialize the shared DESO water-point schema
-- Created: 2026-12-04
-- Idempotent: safe to run more than once.
--
-- Tables:
--   public.municipalities  - the 75 Sergipe municipalities used by the app
--   public.water_points    - captações and treatment units (ETA/UD)
--   public.editors         - allow-list of authenticated editors
--
-- RLS:
--   water_points: public read, editor-only writes
--   editors:      authenticated users can read only their own row

-- ---------------------------------------------------------------------------
-- Municipalities
-- ---------------------------------------------------------------------------

create table if not exists public.municipalities (
  id text primary key,
  name text not null unique,
  slug text unique,
  created_at timestamptz not null default now()
);

comment on table public.municipalities is
  'Sergipe municipalities used by the DESO map. IDs are the IBGE municipality codes from src/data/sergipeData.json.';
comment on column public.municipalities.id is
  'IBGE municipality code (for example 2800308 for Aracaju).';
comment on column public.municipalities.name is
  'Municipality name exactly as shown in the app dataset.';
comment on column public.municipalities.slug is
  'URL-friendly ASCII slug generated from the name.';
comment on column public.municipalities.created_at is
  'Row creation timestamp.';

insert into public.municipalities (id, name, slug) values
  ('2800100', 'Amparo do São Francisco', 'amparo-do-sao-francisco'),
  ('2800209', 'Aquidabã', 'aquidaba'),
  ('2800308', 'Aracaju', 'aracaju'),
  ('2800407', 'Arauá', 'araua'),
  ('2800506', 'Areia Branca', 'areia-branca'),
  ('2800605', 'Barra dos Coqueiros', 'barra-dos-coqueiros'),
  ('2800670', 'Boquim', 'boquim'),
  ('2800704', 'Brejo Grande', 'brejo-grande'),
  ('2801009', 'Campo do Brito', 'campo-do-brito'),
  ('2801108', 'Canhoba', 'canhoba'),
  ('2801207', 'Canindé de São Francisco', 'caninde-de-sao-francisco'),
  ('2801306', 'Capela', 'capela'),
  ('2801405', 'Carira', 'carira'),
  ('2801504', 'Carmópolis', 'carmopolis'),
  ('2801603', 'Cedro de São João', 'cedro-de-sao-joao'),
  ('2801702', 'Cristinápolis', 'cristinapolis'),
  ('2801900', 'Cumbe', 'cumbe'),
  ('2802007', 'Divina Pastora', 'divina-pastora'),
  ('2802106', 'Estância', 'estancia'),
  ('2802205', 'Feira Nova', 'feira-nova'),
  ('2802304', 'Frei Paulo', 'frei-paulo'),
  ('2802403', 'Gararu', 'gararu'),
  ('2802502', 'General Maynard', 'general-maynard'),
  ('2802601', 'Graccho Cardoso', 'graccho-cardoso'),
  ('2802700', 'Ilha das Flores', 'ilha-das-flores'),
  ('2802809', 'Indiaroba', 'indiaroba'),
  ('2802908', 'Itabaiana', 'itabaiana'),
  ('2803005', 'Itabaianinha', 'itabaianinha'),
  ('2803104', 'Itabi', 'itabi'),
  ('2803203', 'Itaporanga d''Ajuda', 'itaporanga-d-ajuda'),
  ('2803302', 'Japaratuba', 'japaratuba'),
  ('2803401', 'Japoatã', 'japoata'),
  ('2803500', 'Lagarto', 'lagarto'),
  ('2803609', 'Laranjeiras', 'laranjeiras'),
  ('2803708', 'Macambira', 'macambira'),
  ('2803807', 'Malhada dos Bois', 'malhada-dos-bois'),
  ('2803906', 'Malhador', 'malhador'),
  ('2804003', 'Maruim', 'maruim'),
  ('2804102', 'Moita Bonita', 'moita-bonita'),
  ('2804201', 'Monte Alegre de Sergipe', 'monte-alegre-de-sergipe'),
  ('2804300', 'Muribeca', 'muribeca'),
  ('2804409', 'Neópolis', 'neopolis'),
  ('2804458', 'Nossa Senhora Aparecida', 'nossa-senhora-aparecida'),
  ('2804508', 'Nossa Senhora da Glória', 'nossa-senhora-da-gloria'),
  ('2804607', 'Nossa Senhora das Dores', 'nossa-senhora-das-dores'),
  ('2804706', 'Nossa Senhora de Lourdes', 'nossa-senhora-de-lourdes'),
  ('2804805', 'Nossa Senhora do Socorro', 'nossa-senhora-do-socorro'),
  ('2804904', 'Pacatuba', 'pacatuba'),
  ('2805000', 'Pedra Mole', 'pedra-mole'),
  ('2805109', 'Pedrinhas', 'pedrinhas'),
  ('2805208', 'Pinhão', 'pinhao'),
  ('2805307', 'Pirambu', 'pirambu'),
  ('2805604', 'Porto da Folha', 'porto-da-folha'),
  ('2805406', 'Poço Redondo', 'poco-redondo'),
  ('2805505', 'Poço Verde', 'poco-verde'),
  ('2805703', 'Propriá', 'propria'),
  ('2805901', 'Riachuelo', 'riachuelo'),
  ('2805802', 'Riachão do Dantas', 'riachao-do-dantas'),
  ('2806008', 'Ribeirópolis', 'ribeiropolis'),
  ('2806107', 'Rosário do Catete', 'rosario-do-catete'),
  ('2806206', 'Salgado', 'salgado'),
  ('2806305', 'Santa Luzia do Itanhy', 'santa-luzia-do-itanhy'),
  ('2806503', 'Santa Rosa de Lima', 'santa-rosa-de-lima'),
  ('2806404', 'Santana do São Francisco', 'santana-do-sao-francisco'),
  ('2806602', 'Santo Amaro das Brotas', 'santo-amaro-das-brotas'),
  ('2807105', 'Simão Dias', 'simao-dias'),
  ('2807204', 'Siriri', 'siriri'),
  ('2806701', 'São Cristóvão', 'sao-cristovao'),
  ('2806800', 'São Domingos', 'sao-domingos'),
  ('2806909', 'São Francisco', 'sao-francisco'),
  ('2807006', 'São Miguel do Aleixo', 'sao-miguel-do-aleixo'),
  ('2807303', 'Telha', 'telha'),
  ('2807402', 'Tobias Barreto', 'tobias-barreto'),
  ('2807501', 'Tomar do Geru', 'tomar-do-geru'),
  ('2807600', 'Umbaúba', 'umbauba')
on conflict (id) do update
  set name = excluded.name,
      slug = excluded.slug;

-- ---------------------------------------------------------------------------
-- Water points
-- ---------------------------------------------------------------------------

create table if not exists public.water_points (
  id text primary key,
  source_table text not null
    check (source_table in ('captacoes', 'unidades_tratamento')),
  source_id text not null,
  official_id text,
  municipality_id text
    references public.municipalities(id) on delete set null,
  name text not null,
  code text not null,
  type text not null
    check (type in (
      'ETA',
      'UD',
      'CAPTACAO_SUPERFICIAL',
      'CAPTACAO_SUBTERRANEA'
    )),
  status text not null default 'Em Operação'
    check (status in (
      'Em Operação',
      'Em Manutenção',
      'Em Ampliação',
      'Desativada'
    )),
  longitude double precision,
  latitude double precision,
  estex double precision,
  nortey double precision,
  regional text,
  operator text not null default 'DESO / Sistema Estadual',
  flow_rate_m3h numeric(12, 3),
  design_capacity_m3h numeric(12, 3),
  granted_flow_m3h numeric(12, 3),
  granted_volume_m3year numeric(14, 3),
  population_served integer,
  water_source text,
  treatment_process text,
  address text,
  notes text,
  custom_fields jsonb not null default '[]'::jsonb,
  source_data jsonb not null default '{}'::jsonb,
  flow_source text,
  flow_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint water_points_source_unique unique (source_table, source_id)
);

comment on table public.water_points is
  'Water points shown on the DESO map: captações and treatment units (ETA/UD).';
comment on column public.water_points.id is
  'Stable app id. Existing ETA/UD points keep the app id so localStorage edits survive; new rows use cap:<source_id> or ut:<source_id>.';
comment on column public.water_points.source_table is
  'Source CSV/table: captacoes or unidades_tratamento.';
comment on column public.water_points.source_id is
  'Original id from the source CSV/table.';
comment on column public.water_points.official_id is
  'Official UT id for unidades_tratamento rows; null for captações.';
comment on column public.water_points.municipality_id is
  'IBGE municipality code. Null when the source has no usable municipality.';
comment on column public.water_points.name is
  'Point name (nome_uop in the source CSV).';
comment on column public.water_points.code is
  'Display code. Existing ETA/UD codes are preserved; generated codes use SE-<municipality last4 or SM>-<type>-<source_id>.';
comment on column public.water_points.type is
  'Point type: ETA, UD, CAPTACAO_SUPERFICIAL or CAPTACAO_SUBTERRANEA.';
comment on column public.water_points.status is
  'Operational status normalized to the app values.';
comment on column public.water_points.longitude is
  'Longitude in WGS84 decimal degrees.';
comment on column public.water_points.latitude is
  'Latitude in WGS84 decimal degrees.';
comment on column public.water_points.estex is
  'Easting (UTM 24S / SIRGAS 2000), when present in the source.';
comment on column public.water_points.nortey is
  'Northing (UTM 24S / SIRGAS 2000), when present in the source.';
comment on column public.water_points.regional is
  'DESO regional: CENTRO-OESTE, SUL, NORTE or METROPOLITANA.';
comment on column public.water_points.operator is
  'Operating company.';
comment on column public.water_points.flow_rate_m3h is
  'Current operating flow in m³/h. Sparse in the rev2 CSVs.';
comment on column public.water_points.design_capacity_m3h is
  'Projected design capacity in m³/h (UTs only in the rev2 CSV).';
comment on column public.water_points.granted_flow_m3h is
  'Granted flow in m³/h. Empty in the rev2 CSVs.';
comment on column public.water_points.granted_volume_m3year is
  'Granted volume in m³/year. Empty in the rev2 CSVs.';
comment on column public.water_points.population_served is
  'Population served, when known. Not present in the rev2 CSVs.';
comment on column public.water_points.water_source is
  'Water source: manancial/aquífero for captações, recebe_agua_de for UTs, or the app default.';
comment on column public.water_points.treatment_process is
  'Human-readable treatment process.';
comment on column public.water_points.address is
  'Address or "localidade, municipality, SE" fallback.';
comment on column public.water_points.notes is
  'Source observations (obs).';
comment on column public.water_points.custom_fields is
  'Extra source fields rendered by the app as [{id,label,value}].';
comment on column public.water_points.source_data is
  'Full original source CSV row, kept for audit and future syncs.';
comment on column public.water_points.flow_source is
  'Provenance of the flow/capacity fields (csv_rev2 for this import).';
comment on column public.water_points.flow_updated_at is
  'Timestamp of the last flow/capacity import.';
comment on column public.water_points.created_at is
  'Row creation timestamp.';
comment on column public.water_points.updated_at is
  'Last update timestamp, maintained by the set_water_point_updated_at trigger.';
comment on column public.water_points.updated_by is
  'Authenticated user that performed the last update, when available.';

create index if not exists water_points_municipality_id_idx
  on public.water_points (municipality_id);
create index if not exists water_points_type_idx
  on public.water_points (type);
create index if not exists water_points_source_table_idx
  on public.water_points (source_table);
create index if not exists water_points_official_id_idx
  on public.water_points (official_id);
create index if not exists water_points_name_lower_idx
  on public.water_points (lower(name));
create index if not exists water_points_coordinates_idx
  on public.water_points (latitude, longitude)
  where latitude is not null and longitude is not null;

-- ---------------------------------------------------------------------------
-- Editors
-- ---------------------------------------------------------------------------

create table if not exists public.editors (
  email text primary key,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table public.editors is
  'Allow-list of authenticated users allowed to insert/update/delete water points. Manage this table with the service role.';
comment on column public.editors.email is
  'Editor e-mail. Matching is case-insensitive against the JWT email claim.';
comment on column public.editors.active is
  'Inactive editors keep their row but lose write access.';
comment on column public.editors.created_at is
  'Row creation timestamp.';

create or replace function public.is_editor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.editors e
    where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and e.active
  );
$$;

comment on function public.is_editor() is
  'Returns true when the JWT e-mail belongs to an active editor. SECURITY DEFINER so RLS on editors does not block the check.';

revoke all on function public.is_editor() from public;
grant execute on function public.is_editor() to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.water_points enable row level security;
alter table public.editors enable row level security;

drop policy if exists "Water points are publicly readable" on public.water_points;
create policy "Water points are publicly readable"
  on public.water_points
  for select
  using (true);

drop policy if exists "Editors can insert water points" on public.water_points;
create policy "Editors can insert water points"
  on public.water_points
  for insert
  to authenticated
  with check (public.is_editor());

drop policy if exists "Editors can update water points" on public.water_points;
create policy "Editors can update water points"
  on public.water_points
  for update
  to authenticated
  using (public.is_editor())
  with check (public.is_editor());

drop policy if exists "Editors can delete water points" on public.water_points;
create policy "Editors can delete water points"
  on public.water_points
  for delete
  to authenticated
  using (public.is_editor());

drop policy if exists "Editors can read their own row" on public.editors;
create policy "Editors can read their own row"
  on public.editors
  for select
  to authenticated
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select on public.municipalities to anon, authenticated;
grant select on public.water_points to anon, authenticated;
grant insert, update, delete on public.water_points to authenticated;
grant select on public.editors to authenticated;

-- ---------------------------------------------------------------------------
-- updated_at / updated_by trigger
-- ---------------------------------------------------------------------------

create or replace function public.set_water_point_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  new.updated_by = auth.uid();
  return new;
end;
$$;

comment on function public.set_water_point_updated_at() is
  'Maintains water_points.updated_at and records the authenticated editor in updated_by.';

drop trigger if exists set_water_point_updated_at on public.water_points;
create trigger set_water_point_updated_at
  before update on public.water_points
  for each row
  execute function public.set_water_point_updated_at();
