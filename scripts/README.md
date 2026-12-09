# DESO water-point import

This folder contains the one-off import tooling for the DESO map's shared
Supabase database. The app itself still reads
`src/data/sergipeData.json`; switching the frontend to Supabase is a separate
change.

## Files

| Path | Purpose |
| --- | --- |
| `data/source/captacoes-rev2.csv` | Copy of `Captacoes-rev2.csv` (266 rows, 38 columns). |
| `data/source/unidades-tratamento-rev2.csv` | Copy of `Unidades de Tratamento-rev2.csv` (150 rows, 40 columns). |
| `supabase/migrations/20261204000000_init_water_points.sql` | Schema, municipality seed, RLS, grants and trigger. Idempotent. |
| `supabase/migrations/20261204000001_fix_status_encoding.sql` | Encoding-safety follow-up: ASCII-only status constraint/default and mojibake normalization. Idempotent. |
| `scripts/import_csv.py` | Validates the CSVs, enriches municipality/coordinates, and writes the seed files. Standard library only. |
| `supabase/seed/water_points.json` | Full DB rows as JSON. |
| `supabase/seed/water_points.csv` | Flat CSV for dashboard/import tools. `custom_fields` and `source_data` are JSON-encoded strings. |
| `supabase/seed/water_points.sql` | Idempotent `INSERT ... ON CONFLICT (id) DO UPDATE` seed, 100 rows per statement. |
| `supabase/seed/import-report.json` | Counts, inferred values, fallbacks, duplicates, warnings and exclusions. |
| `src/data/sergipeData.rev2.json` | Review-only app dataset built from the DB rows. It is **not** imported by the app and does not overwrite `sergipeData.json`. |

## Prerequisites

- Python 3.10+ (tested with Python 3.14). No third-party packages.
- A Supabase project.
- The service-role key for `--push` (server-side only).

## 1. Create the Supabase project

1. Create a project at <https://supabase.com/dashboard>.
2. Copy the project URL and the anon key into `.env.local`:
   ```dotenv
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon-key>
   ```
3. Copy the service-role key into `.env.local` as
   `SUPABASE_SERVICE_ROLE_KEY=<service-role-key>`.
   Never put this key in `VITE_*` variables and never commit `.env.local`.
   `.gitignore` already ignores `.env*` except `.env.example`.
4. Optional: put the direct Postgres connection string in
   `SUPABASE_DB_URL` if you want to use `psql` or a migration CLI.

## 2. Apply the schema

Open the Supabase SQL editor and run, in order:

```text
supabase/migrations/20261204000000_init_water_points.sql
supabase/migrations/20261204000001_fix_status_encoding.sql
```

Or, with the Supabase CLI linked to the project:

```bash
supabase db push
```

Both migrations are idempotent (`create table if not exists`,
`drop policy if exists`, `create or replace function`, etc.). The first one
creates:

- `public.municipalities` and seeds the 75 app municipalities.
- `public.water_points` with the 28 data columns used by the import.
- `public.editors`.
- `public.is_editor()`.
- RLS policies, grants, indexes, table/column comments and the
  `set_water_point_updated_at` trigger.

The second migration is an encoding-safety follow-up. It rewrites the status
check constraint and default with ASCII-only `U&'...'` escapes and normalizes
any status values that were stored as mojibake. Run it even if the first
migration looked correct; it is a no-op in that case. This matters because the
SQL editor in some Windows setups decodes UTF-8 text as Latin-1, which turns
`Em Operação` into `Em OperaÃ§Ã£o`.

## 3. Generate the seed files

The default mode is a dry run: it only reads the CSVs and writes files.

```bash
python scripts/import_csv.py
# same as
python scripts/import_csv.py --dry-run
```

The generated rows contain the 28 import columns. The database-managed
`created_at`, `updated_at` and `updated_by` columns are omitted on insert; the
table defaults and the `set_water_point_updated_at` trigger fill them.

Outputs:

- `supabase/seed/water_points.json`
- `supabase/seed/water_points.csv`
- `supabase/seed/water_points.sql`
- `supabase/seed/import-report.json`
- `src/data/sergipeData.rev2.json`

The script fails loudly if a CSV header is wrong, a row has too few or too many
columns, or an `id`/`nome_uop` is empty. It does not modify the CSVs in
`Downloads/`.

## 4. Import into Supabase

### Option A: SQL seed

Run both migrations first, then run `supabase/seed/water_points.sql` in the SQL
editor. The seed is idempotent and uses `ON CONFLICT (id) DO UPDATE`, so
re-running it updates the data and keeps `created_at` and `updated_by`.

The seed contains accented names, addresses and custom fields, so the SQL
editor must preserve UTF-8. If your editor shows `Em OperaÃ§Ã£o` instead of
`Em Operação`, use Option B instead. The REST path sends UTF-8 JSON and avoids
the editor encoding entirely.

### Option B: REST push

```bash
python scripts/import_csv.py --push
```

`--push` reads `SUPABASE_URL` (or `VITE_SUPABASE_URL`) and
`SUPABASE_SERVICE_ROLE_KEY` from the environment or `.env.local`. It:

1. Upserts the 75 municipalities. This also repairs municipality names if the
   first migration was applied through a Latin-1-decoding SQL editor.
2. Upserts water points in batches of 100 through
   `POST /rest/v1/water_points?on_conflict=id` with
   `Prefer: resolution=merge-duplicates`.
3. Never prints the keys.

Option B is the safer path when the SQL editor has encoding problems, because
the HTTP request body is explicit UTF-8 JSON.

To delete only the rows from the two source tables before inserting:

```bash
python scripts/import_csv.py --push --replace
```

`--replace` is rejected without `--push`. It deletes
`source_table = 'captacoes'` and `source_table = 'unidades_tratamento'`; rows
from other sources are untouched. The delete and the insert are separate REST
requests, so `--replace` is not atomic: if the insert fails after the delete,
fix the error and run the import again.

The script does not run `--push` unless you ask for it. If the credentials are
missing it exits before sending any request.

## 5. Add editors

Editors are authenticated Supabase users whose e-mail is in
`public.editors`. Create the user in **Authentication > Users** first, then:

```sql
insert into public.editors (email)
values ('nome@deso.se.gov.br')
on conflict (email) do update set active = true;
```

To revoke access without deleting the row:

```sql
update public.editors set active = false where email = 'nome@deso.se.gov.br';
```

Manage this table with the service role or the SQL editor. There is no
client-side insert/update policy on `editors`.

## 6. RLS model

- `water_points`
  - `select`: public (`anon` and `authenticated`).
  - `insert` / `update` / `delete`: only `authenticated` sessions for which
    `public.is_editor()` is true.
- `municipalities`
  - `select`: public (`anon` and `authenticated`); no RLS, the data is a
    read-only reference table for the map.
- `editors`
  - `select`: an authenticated user can read only the row matching their JWT
    e-mail.
  - No client write policy; use the service role.
- `public.is_editor()` is `security definer` and `stable`. It checks
  `lower(editors.email) = lower(auth.jwt() ->> 'email')` and `active = true`.
  Execute is revoked from `public` and granted to `authenticated`.
- The `set_water_point_updated_at` trigger sets `updated_at = now()` and
  `updated_by = auth.uid()` on every update.

The service-role key bypasses RLS. Keep it out of the browser and out of git.

## 7. What the importer does

### IDs and codes

- ETA/UD rows matched by `officialId` keep the app point's existing `id` and
  `code`, so localStorage edits keyed by the old id survive.
- Unmatched UT rows use `id = 'ut:<source_id>'`.
- Captações use `id = 'cap:<source_id>'`.
- Generated code:
  `SE-<last4 of municipality id or SM>-<POÇ|CAP|ETA|UD>-<source_id>`.
- `official_id` is the UT id for `unidades_tratamento`; it is null for
  captações.

### Municipality resolution

1. Match the CSV `municipio` against the 75 app municipality names, normalizing
   accents, case and extra spaces.
2. For UTs with no municipality, use the matching app point's
   `municipalityId` by `officialId`.
3. Otherwise, if coordinates exist, use point-in-polygon against the app
   municipality polygons.
4. If none of the above works, leave `municipality_id` null. Nothing is guessed.

`Itapicuru` is not one of the 75 app municipalities, so captação 2021 is left
with a null municipality.

### Coordinates

- Comma or dot decimals are accepted; empty values become null.
- UTs with no coordinates fall back to the matching app point's
  `lon`/`lat`/`estex`/`nortey`. These fallbacks are recorded in
  `import-report.json`.
- Captações do not use an app fallback.
- No coordinates are invented.

### Field mapping

| DB column | Captações | UTs |
| --- | --- | --- |
| `name` | `nome_uop` | `nome_uop` |
| `type` | `subclasse_uop_cod` containing SUB/SUP | `subclasse_uop_cod` ETA/UTS |
| `status` | `Ativo` → `Em Operação` | `ativo` → `Em Operação` |
| `longitude` / `latitude` | CSV, parsed | CSV, or app-point fallback |
| `estex` / `nortey` | CSV, parsed | CSV, or app-point fallback |
| `regional` | `gerencia_op`, uppercase | `regional_op_cod`, uppercase |
| `flow_rate_m3h` | `qmedia_operacao_m3h` | `q_media_operacao` |
| `design_capacity_m3h` | null | `capacidade_projetada_m3h` |
| `granted_flow_m3h` | `q_outorgada_m3h` | null |
| `granted_volume_m3year` | `vol_outorgado_m3ano` | null |
| `population_served` | null | null |
| `water_source` | `manancial`, else `aquifero`, else app default | `recebe_agua_de`, else app default |
| `treatment_process` | app default by type | human-readable `tipo_de_tratamento`, else app default by type |
| `address` | `endereco`, else `localidade, municipality, SE` | same |
| `notes` | `obs` or null | `obs` or null |
| `operator` | `DESO / Sistema Estadual` | `DESO / Sistema Estadual` |
| `custom_fields` | non-empty extra source fields | non-empty extra source fields |
| `source_data` | full original CSV row | full original CSV row |
| `flow_source` | `csv_rev2` | `csv_rev2` |

Treatment-process mapping: `UD`/`uD` → Desinfecção; `FDA` → Filtração Direta
Ascendente; `TCC` → Tratamento Convencional Completo; `DF` → Desinfecção e
Fluoretação; `FF` → Filtração e Fluoretação; `FD` → Filtração Direta. Blank
values use the app default for the point type.

`custom_fields` is a JSON array of `{id, label, value}`. Numeric values are
formatted with a comma decimal separator and units where appropriate (for
example `3,6 m³/h`, `50 mm`). Empty source fields are skipped.

## 8. Current data-quality notes

The 262 generic captações in `src/data/sergipeData.json` are not imported. The
266 CSV captações replace them; their new ids are `cap:<source_id>`. The 149
ETA/UD rows that match the app by `officialId` keep the app id and code.

The dry run is expected to report:

- 416 rows: 266 captações (206 subterrâneas + 60 superficiais) and 150 UTs
  (65 ETA + 85 UD).
- 149 UT `officialId` matches; 1 extra UD (source id 177) with no app match.
- 9 captações with a flow value; 2 UTs with a flow value; 14 UTs with a design
  capacity.
- 18 captações with a blank municipality and 4 UTs with a blank municipality in
  the CSVs.
- 1 captação in Itapicuru, which is not in the app; its municipality is null.
- 5 captações with coordinates but outside every municipality polygon. Their
  municipality is null and the report lists the nearest municipality and
  distance for manual review.
- 3 UTs with no CSV coordinates. Two fall back to the app point (173, 167); one
  (177) remains without coordinates and municipality.
- 19 app municipalities with no CSV points.
- 1 duplicate UT name (`ETA Canindé do São Francisco` twice) and several
  duplicate coordinate groups.
- `dt_desativacao` is filled for captação 243 and UT 44 while their status is
  still `Ativo`/`ativo`; status is kept as the source says.

Rows with null coordinates or a null municipality stay in `water_points` and in
the seed files, but are excluded from `sergipeData.rev2.json` because the app
cannot draw or link them. The report lists every excluded point. The review
dataset is expected to contain **396 points** (416 minus 19 captações and 1 UT
that cannot be drawn/linked).

## 9. Regenerating after a CSV or app change

1. Replace the files in `data/source/` (keep the ASCII names).
2. Run `python scripts/import_csv.py`.
3. Review `supabase/seed/import-report.json` and
   `src/data/sergipeData.rev2.json`.
4. Re-run the migrations only if the schema changed.
5. Re-run `supabase/seed/water_points.sql` or
   `python scripts/import_csv.py --push` to update the data.

If a change to `src/data/sergipeData.json` makes a previously unmatched UT
match an app point, its id changes from `ut:<source_id>` to the app id. The
unique `(source_table, source_id)` constraint will then reject the seed. Use
`python scripts/import_csv.py --push --replace` for that case, or delete the
old `ut:<source_id>` row before re-running the SQL seed.

## 10. Validation commands

```bash
python -m py_compile scripts/import_csv.py
python scripts/import_csv.py --dry-run
```

Inspect `supabase/seed/import-report.json` for counts and warnings. The app
build is not required for this import.

After importing, verify the encoding and counts in the SQL editor:

```sql
select status, count(*) from public.water_points group by status;
-- expected: Em Operação | 416

select name from public.municipalities where id = '2800308';
-- expected: Aracaju

select source_table, count(*) from public.water_points group by source_table;
-- expected: captacoes | 266, unidades_tratamento | 150
```

If the status comes back as `Em OperaÃ§Ã£o`, run
`20261204000001_fix_status_encoding.sql` and then
`python scripts/import_csv.py --push`.
