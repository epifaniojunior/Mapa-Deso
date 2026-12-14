#!/usr/bin/env python3
"""Import DESO water-point CSVs into the Supabase schema.

The script is intentionally dependency-free (Python standard library only).
It reads the two rev2 CSVs copied to data/source/, validates them, enriches
municipality/coordinate data from src/data/sergipeData.json, and writes:

  - supabase/seed/water_points.json
  - supabase/seed/water_points.csv
  - supabase/seed/water_points.sql
  - supabase/seed/import-report.json
  - src/data/sergipeData.rev2.json  (review-only app dataset)

With --push it also upserts the generated rows through the Supabase REST API.
Nothing is pushed unless --push is given explicitly.

Usage:
  python scripts/import_csv.py                  # dry run: generate outputs
  python scripts/import_csv.py --dry-run        # same as above
  python scripts/import_csv.py --push           # generate + upsert
  python scripts/import_csv.py --push --replace # delete the two source tables first
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[1]
APP_DATA_PATH = ROOT / "src" / "data" / "sergipeData.json"
REV2_JSON_PATH = ROOT / "src" / "data" / "sergipeData.rev2.json"
CAP_CSV_PATH = ROOT / "data" / "source" / "captacoes-rev2.csv"
UT_CSV_PATH = ROOT / "data" / "source" / "unidades-tratamento-rev2.csv"
SEED_DIR = ROOT / "supabase" / "seed"

CAP_COLUMNS = [
    "id",
    "nome_uop",
    "classe_uop_cod",
    "subclasse_uop_cod",
    "subclasse_uop_nome",
    "unidade_org",
    "saa_nome",
    "subsaa_nome",
    "aop",
    "municipio",
    "localidade",
    "endereco",
    "obs",
    "status",
    "gerencia_op",
    "latitude",
    "longitude",
    "estex",
    "nortey",
    "dt_instalacao",
    "dt_desativacao",
    "manancial",
    "aquifero",
    "estrutura_tomada_dagua",
    "dn_succao",
    "dn_recalque",
    "qmedia_operacao_m3h",
    "outorga",
    "doc_outorga",
    "q_outorgada_m3h",
    "vol_outorgado_m3ano",
    "referencias",
    "tipo_fonte",
    "grau_posicional",
    "dt_atualizacao",
    "usuario_atualizacao",
    "dt_criacao",
    "usuario_criacao",
]

UT_COLUMNS = [
    "id",
    "nome_uop",
    "classe_uop_cod",
    "subclasse_uop_cod",
    "subclasse_uop_nome",
    "unidade_org",
    "saa_nome",
    "saa_cod",
    "subsaa_nome",
    "aop",
    "municipio",
    "localidade",
    "endereco",
    "obs",
    "status",
    "regional_op_cod",
    "latitude",
    "longitude",
    "estex",
    "nortey",
    "dt_instalacao",
    "tag_uop",
    "dt_desativacao",
    "recebe_agua_de",
    "capacidade_projetada_m3h",
    "pre_tratamento",
    "q_media_operacao",
    "referencias",
    "dt_atualizacao",
    "usuario_atualizacao",
    "dt_criacao",
    "usuario_criacao",
    "tipo_de_tratamento",
    "tipo_eta_compacta",
    "oxidante_utilizado",
    "alcalinizante",
    "coagulante",
    "auxiliar_de_floculacao",
    "desinfectante",
    "fluoretante",
]

DB_COLUMNS = [
    "id",
    "source_table",
    "source_id",
    "official_id",
    "municipality_id",
    "name",
    "code",
    "type",
    "status",
    "longitude",
    "latitude",
    "estex",
    "nortey",
    "regional",
    "operator",
    "flow_rate_m3h",
    "design_capacity_m3h",
    "granted_flow_m3h",
    "granted_volume_m3year",
    "population_served",
    "water_source",
    "treatment_process",
    "address",
    "notes",
    "custom_fields",
    "source_data",
    "flow_source",
    "flow_updated_at",
]

JSONB_COLUMNS = {"custom_fields", "source_data"}

TYPE_ORDER = {
    "ETA": 0,
    "UD": 1,
    "CAPTACAO_SUPERFICIAL": 2,
    "CAPTACAO_SUBTERRANEA": 3,
}

# Mirrors src/types/map.ts POINT_TYPE_CONFIG defaults so this importer does not
# need to parse TypeScript. Keep in sync if the app defaults change.
DEFAULT_PROCESS = {
    "ETA": "Ciclo Completo (Coagulação, Floculação, Decantação, Filtração e Desinfecção)",
    "UD": "Desinfecção por Cloração / Tratamento Simplificado",
    "CAPTACAO_SUPERFICIAL": "Captação e Elevatória de Água Bruta (ECP)",
    "CAPTACAO_SUBTERRANEA": "Bombeamento Submerso / Extração Subterrânea",
}

DEFAULT_SOURCE = {
    "ETA": "Manancial Superficial / Adutora",
    "UD": "Captação Local / Poço / Adutora",
    "CAPTACAO_SUPERFICIAL": "Manancial Superficial (Rio / Barragem)",
    "CAPTACAO_SUBTERRANEA": "Aquífero Subterrâneo",
}

TREATMENT_LABELS = {
    "UD": "Desinfecção",
    "FDA": "Filtração Direta Ascendente",
    "TCC": "Tratamento Convencional Completo",
    "DF": "Desinfecção e Fluoretação",
    "FF": "Filtração e Fluoretação",
    "FD": "Filtração Direta",
}

STATUS_MAP = {
    "ativo": "Em Operação",
    "ativa": "Em Operação",
    "em operacao": "Em Operação",
    "em operação": "Em Operação",
    "operando": "Em Operação",
    "em manutencao": "Em Manutenção",
    "em manutenção": "Em Manutenção",
    "manutencao": "Em Manutenção",
    "manutenção": "Em Manutenção",
    "em ampliacao": "Em Ampliação",
    "em ampliação": "Em Ampliação",
    "ampliacao": "Em Ampliação",
    "ampliação": "Em Ampliação",
    "desativado": "Desativada",
    "desativada": "Desativada",
    "inativo": "Desativada",
    "inativa": "Desativada",
    "paralisado": "Desativada",
    "paralisada": "Desativada",
}

SOURCE_TABLE_LABELS = {
    "captacoes": "Captações",
    "unidades_tratamento": "Unidades de Tratamento",
}

CODE_TYPE_SEGMENT = {
    "CAPTACAO_SUBTERRANEA": "POÇ",
    "CAPTACAO_SUPERFICIAL": "CAP",
    "ETA": "ETA",
    "UD": "UD",
}


# ---------------------------------------------------------------------------
# Generic helpers
# ---------------------------------------------------------------------------


def clean(value: Any) -> str:
    if value is None:
        return ""
    return str(value).replace("\u00a0", " ").strip()


def normalize_key(value: Any) -> str:
    text = unicodedata.normalize("NFKD", clean(value))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower()
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def parse_decimal(value: Any) -> float | None:
    """Parse CSV numbers that may use a comma or a dot as decimal separator."""
    text = clean(value)
    if not text:
        return None
    text = text.replace("\u00a0", "").replace(" ", "")
    if "," in text and "." in text:
        # Both separators: assume dot is a thousands separator.
        text = text.replace(".", "").replace(",", ".")
    elif "," in text:
        text = text.replace(",", ".")
    try:
        number = float(text)
    except ValueError:
        return None
    if not math.isfinite(number):
        return None
    return number


def format_number_pt(value: float | None) -> str:
    if value is None:
        return ""
    text = f"{value:.6f}".rstrip("0").rstrip(".")
    if text in ("", "-0"):
        text = "0"
    return text.replace(".", ",")


def utc_now_iso() -> str:
    return (
        datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def slugify(value: str) -> str:
    text = unicodedata.normalize("NFKD", clean(value))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text


def read_csv(path: Path, expected_columns: list[str]) -> list[dict[str, str]]:
    """Read a UTF-8 CSV, validating the header and every row width."""
    if not path.exists():
        raise FileNotFoundError(f"CSV not found: {path}")

    rows: list[dict[str, str]] = []
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise ValueError(f"{path}: missing header")
        header = [clean(name) for name in reader.fieldnames]
        if header != expected_columns:
            missing = [col for col in expected_columns if col not in header]
            extra = [col for col in header if col not in expected_columns]
            raise ValueError(
                f"{path}: unexpected columns. missing={missing} extra={extra}"
            )

        for row in reader:
            if None in row:
                raise ValueError(
                    f"{path}:{reader.line_num}: row has more values than the header"
                )
            if any(row.get(col) is None for col in expected_columns):
                raise ValueError(
                    f"{path}:{reader.line_num}: row has fewer values than the header"
                )
            if not clean(row.get("id")):
                raise ValueError(f"{path}:{reader.line_num}: empty id")
            if not clean(row.get("nome_uop")):
                raise ValueError(f"{path}:{reader.line_num}: empty nome_uop")
            rows.append({col: clean(row.get(col)) for col in expected_columns})

    return rows


# ---------------------------------------------------------------------------
# Geometry helpers (point-in-polygon against the app municipality polygons)
# ---------------------------------------------------------------------------


def point_in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    count = len(ring)
    if count < 3:
        return False
    j = count - 1
    for i in range(count):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if ((yi > y) != (yj > y)) and (
            x < (xj - xi) * (y - yi) / (yj - yi) + xi
        ):
            inside = not inside
        j = i
    return inside


def point_in_polygons(x: float, y: float, polygons: list[Any]) -> bool:
    for polygon in polygons:
        if not polygon:
            continue
        outer = polygon[0]
        if not point_in_ring(x, y, outer):
            continue
        if any(point_in_ring(x, y, hole) for hole in polygon[1:]):
            continue
        return True
    return False


def segment_distance(
    px: float, py: float, ax: float, ay: float, bx: float, by: float
) -> float:
    dx = bx - ax
    dy = by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def nearest_municipality(
    lon: float, lat: float, municipalities: list[dict[str, Any]]
) -> tuple[float | None, dict[str, Any] | None]:
    best_distance: float | None = None
    best_municipality: dict[str, Any] | None = None
    for municipality in municipalities:
        distance: float | None = None
        for polygon in municipality["polygons"]:
            for ring in polygon:
                for index in range(len(ring)):
                    ax, ay = ring[index - 1]
                    bx, by = ring[index]
                    candidate = segment_distance(lon, lat, ax, ay, bx, by)
                    if distance is None or candidate < distance:
                        distance = candidate
        if distance is not None and (
            best_distance is None or distance < best_distance
        ):
            best_distance = distance
            best_municipality = municipality
    return best_distance, best_municipality


# ---------------------------------------------------------------------------
# App dataset context
# ---------------------------------------------------------------------------


class AppContext:
    def __init__(self, data: dict[str, Any]):
        self.data = data
        self.municipalities: list[dict[str, Any]] = data["municipalities"]
        self.municipality_by_id = {
            municipality["id"]: municipality for municipality in self.municipalities
        }
        self.municipality_by_norm = {
            normalize_key(municipality["name"]): municipality
            for municipality in self.municipalities
        }
        self.app_ut_by_official_id = {
            str(point.get("officialId")): point
            for point in data["points"]
            if point.get("type") in ("ETA", "UD") and point.get("officialId")
        }

    def municipality_name(self, municipality_id: str | None) -> str:
        if not municipality_id:
            return ""
        municipality = self.municipality_by_id.get(municipality_id)
        return municipality["name"] if municipality else ""

    def find_municipality_by_point(
        self, lon: float, lat: float
    ) -> list[dict[str, Any]]:
        matches = []
        for municipality in self.municipalities:
            if point_in_polygons(lon, lat, municipality["polygons"]):
                matches.append(municipality)
        return matches


# ---------------------------------------------------------------------------
# Report
# ---------------------------------------------------------------------------


class ImportReport:
    def __init__(self) -> None:
        self.warnings: list[str] = []
        self.blank_municipality_source: list[dict[str, Any]] = []
        self.unmapped_municipality_source: list[dict[str, Any]] = []
        self.missing_coordinates_source: list[dict[str, Any]] = []
        self.inferred_municipality: list[dict[str, Any]] = []
        self.pip_failures: list[dict[str, Any]] = []
        self.coordinate_fallbacks: list[dict[str, Any]] = []
        self.excluded_from_app: list[dict[str, Any]] = []

    def warn(self, message: str) -> None:
        self.warnings.append(message)


# ---------------------------------------------------------------------------
# Row builders
# ---------------------------------------------------------------------------


def map_status(raw_status: str, source_table: str, source_id: str, report: ImportReport) -> str:
    key = normalize_key(raw_status)
    if not key:
        report.warn(
            f"{source_table}:{source_id}: empty status; defaulted to 'Em Operação'."
        )
        return "Em Operação"
    if key in STATUS_MAP:
        return STATUS_MAP[key]
    report.warn(
        f"{source_table}:{source_id}: unrecognized status '{raw_status}'; "
        "defaulted to 'Em Operação'."
    )
    return "Em Operação"


def captacao_type(row: dict[str, str]) -> str:
    subclass = clean(row.get("subclasse_uop_cod")).upper()
    if "SUB" in subclass:
        return "CAPTACAO_SUBTERRANEA"
    if "SUP" in subclass:
        return "CAPTACAO_SUPERFICIAL"
    raise ValueError(
        f"captacoes:{row.get('id')}: cannot derive type from subclasse_uop_cod="
        f"{row.get('subclasse_uop_cod')!r}"
    )


def ut_type(row: dict[str, str]) -> str:
    subclass = clean(row.get("subclasse_uop_cod")).upper()
    if subclass == "ETA":
        return "ETA"
    if subclass in ("UTS", "UD"):
        return "UD"
    raise ValueError(
        f"unidades_tratamento:{row.get('id')}: cannot derive type from "
        f"subclasse_uop_cod={row.get('subclasse_uop_cod')!r}"
    )


def build_address(
    endereco: str, localidade: str, municipality_label: str
) -> str:
    endereco = clean(endereco)
    if endereco:
        return endereco
    parts = [part for part in (clean(localidade), clean(municipality_label)) if part]
    if not parts:
        return ""
    return ", ".join(parts) + ", SE"


def treatment_process_for_ut(row: dict[str, str], point_type: str, report: ImportReport) -> str:
    code = clean(row.get("tipo_de_tratamento")).upper()
    if not code:
        return DEFAULT_PROCESS[point_type]
    if code in TREATMENT_LABELS:
        return TREATMENT_LABELS[code]
    report.warn(
        f"unidades_tratamento:{row.get('id')}: unknown tipo_de_tratamento "
        f"'{row.get('tipo_de_tratamento')}'; using the {point_type} default."
    )
    return DEFAULT_PROCESS[point_type]


def custom_fields_for(
    row: dict[str, str],
    kind: str,
    used_localidade_in_address: bool,
    report: ImportReport,
) -> list[dict[str, str]]:
    fields: list[dict[str, str]] = []

    def add(column: str, label: str, value: Any) -> None:
        text = clean(value)
        if text:
            fields.append({"id": column, "label": label, "value": text})

    def add_numeric(column: str, label: str, unit: str = "") -> None:
        raw = clean(row.get(column))
        if not raw:
            return
        value = parse_decimal(raw)
        if value is None:
            report.warn(
                f"{kind}:{row.get('id')}: could not parse numeric value "
                f"{column}={raw!r}; kept the raw value in custom_fields."
            )
            add(column, label, raw)
            return
        text = format_number_pt(value)
        if unit:
            text = f"{text} {unit}"
        add(column, label, text)

    add("unidade_org", "Unidade Organizacional", row.get("unidade_org"))
    add("saa_nome", "SAA", row.get("saa_nome"))
    add("saa_cod", "Código SAA", row.get("saa_cod"))
    add("subsaa_nome", "SubSAA", row.get("subsaa_nome"))
    add("aop", "AOP", row.get("aop"))
    if not used_localidade_in_address:
        add("localidade", "Localidade", row.get("localidade"))

    add("classe_uop_cod", "Classe da UOP", row.get("classe_uop_cod"))
    add("subclasse_uop_cod", "Subclasse da UOP", row.get("subclasse_uop_cod"))
    subclass_name = clean(row.get("subclasse_uop_nome"))
    if subclass_name and normalize_key(subclass_name) != normalize_key(
        row.get("subclasse_uop_cod")
    ):
        add("subclasse_uop_nome", "Subclasse da UOP (descrição)", subclass_name)

    add("dt_instalacao", "Data de Instalação", row.get("dt_instalacao"))
    add("dt_desativacao", "Data de Desativação", row.get("dt_desativacao"))
    add("manancial", "Manancial", row.get("manancial"))
    add("aquifero", "Aquífero", row.get("aquifero"))
    add(
        "estrutura_tomada_dagua",
        "Estrutura de Tomada d'Água",
        row.get("estrutura_tomada_dagua"),
    )
    add_numeric("dn_succao", "DN Sucção", "mm")
    add_numeric("dn_recalque", "DN Recalque", "mm")
    add("outorga", "Outorga", row.get("outorga"))
    add("doc_outorga", "Documento de Outorga", row.get("doc_outorga"))
    add_numeric("q_outorgada_m3h", "Vazão Outorgada", "m³/h")
    add_numeric("vol_outorgado_m3ano", "Volume Outorgado", "m³/ano")
    add("referencias", "Referências", row.get("referencias"))
    add("tag_uop", "Tag UOP", row.get("tag_uop"))
    add("pre_tratamento", "Pré-tratamento", row.get("pre_tratamento"))
    add_numeric("capacidade_projetada_m3h", "Capacidade Projetada", "m³/h")

    treatment_code = clean(row.get("tipo_de_tratamento"))
    if treatment_code:
        label = TREATMENT_LABELS.get(treatment_code.upper())
        value = f"{treatment_code} - {label}" if label else treatment_code
        add("tipo_de_tratamento", "Tipo de Tratamento", value)

    add("tipo_eta_compacta", "Tipo de ETA Compacta", row.get("tipo_eta_compacta"))
    add("oxidante_utilizado", "Oxidante Utilizado", row.get("oxidante_utilizado"))
    add("alcalinizante", "Alcalinizante", row.get("alcalinizante"))
    add("coagulante", "Coagulante", row.get("coagulante"))
    add(
        "auxiliar_de_floculacao",
        "Auxiliar de Floculação",
        row.get("auxiliar_de_floculacao"),
    )
    add("desinfectante", "Desinfectante", row.get("desinfectante"))
    add("fluoretante", "Fluoretante", row.get("fluoretante"))

    add("dt_atualizacao", "Atualização", row.get("dt_atualizacao"))
    add("usuario_atualizacao", "Usuário de Atualização", row.get("usuario_atualizacao"))
    add("dt_criacao", "Criação", row.get("dt_criacao"))
    add("usuario_criacao", "Usuário de Criação", row.get("usuario_criacao"))

    return fields


def generated_code(municipality_id: str | None, point_type: str, source_id: str) -> str:
    suffix = municipality_id[-4:] if municipality_id else "SM"
    return f"SE-{suffix}-{CODE_TYPE_SEGMENT[point_type]}-{source_id}"


def parse_coordinate_pair(
    row: dict[str, str],
    source_table: str,
    source_id: str,
    report: ImportReport,
) -> tuple[float | None, float | None]:
    lon_raw = clean(row.get("longitude"))
    lat_raw = clean(row.get("latitude"))
    lon = parse_decimal(lon_raw) if lon_raw else None
    lat = parse_decimal(lat_raw) if lat_raw else None

    if lon_raw and lon is None:
        report.warn(
            f"{source_table}:{source_id}: invalid longitude {lon_raw!r}; set to null."
        )
    if lat_raw and lat is None:
        report.warn(
            f"{source_table}:{source_id}: invalid latitude {lat_raw!r}; set to null."
        )
    if lon is not None and not (-180 <= lon <= 180):
        report.warn(
            f"{source_table}:{source_id}: longitude {lon} outside [-180, 180]; "
            "set to null."
        )
        lon = None
    if lat is not None and not (-90 <= lat <= 90):
        report.warn(
            f"{source_table}:{source_id}: latitude {lat} outside [-90, 90]; "
            "set to null."
        )
        lat = None
    if (lon is None) != (lat is None):
        report.warn(
            f"{source_table}:{source_id}: only one coordinate is usable; "
            "both set to null."
        )
        lon = None
        lat = None
    return lon, lat


def build_captacao_row(
    row: dict[str, str], app: AppContext, report: ImportReport
) -> dict[str, Any]:
    source_id = clean(row["id"])
    name = clean(row["nome_uop"])
    point_type = captacao_type(row)
    status = map_status(row.get("status", ""), "captacoes", source_id, report)

    lon, lat = parse_coordinate_pair(row, "captacoes", source_id, report)
    if lon is None or lat is None:
        report.missing_coordinates_source.append(
            {
                "source_table": "captacoes",
                "source_id": source_id,
                "name": name,
                "official_id": None,
                "has_app_match": False,
                "reason": "CSV row has no usable coordinates",
                "resolved_by_fallback": False,
            }
        )
    estex = parse_decimal(row.get("estex"))
    nortey = parse_decimal(row.get("nortey"))
    if clean(row.get("estex")) and estex is None:
        report.warn(f"captacoes:{source_id}: invalid estex; set to null.")
    if clean(row.get("nortey")) and nortey is None:
        report.warn(f"captacoes:{source_id}: invalid nortey; set to null.")
    flow_rate = parse_decimal(row.get("qmedia_operacao_m3h"))
    if clean(row.get("qmedia_operacao_m3h")) and flow_rate is None:
        report.warn(
            f"captacoes:{source_id}: invalid qmedia_operacao_m3h; set to null."
        )
    granted_flow = parse_decimal(row.get("q_outorgada_m3h"))
    if clean(row.get("q_outorgada_m3h")) and granted_flow is None:
        report.warn(
            f"captacoes:{source_id}: invalid q_outorgada_m3h; set to null."
        )
    granted_volume = parse_decimal(row.get("vol_outorgado_m3ano"))
    if clean(row.get("vol_outorgado_m3ano")) and granted_volume is None:
        report.warn(
            f"captacoes:{source_id}: invalid vol_outorgado_m3ano; set to null."
        )

    csv_municipality = clean(row.get("municipio"))
    municipality_id: str | None = None
    municipality_method = ""
    if csv_municipality:
        municipality = app.municipality_by_norm.get(normalize_key(csv_municipality))
        if municipality:
            municipality_id = municipality["id"]
            municipality_method = "csv_name"
        else:
            report.unmapped_municipality_source.append(
                {
                    "source_table": "captacoes",
                    "source_id": source_id,
                    "name": name,
                    "municipio": csv_municipality,
                    "reason": "municipality name is not in src/data/sergipeData.json",
                }
            )
    else:
        report.blank_municipality_source.append(
            {
                "source_table": "captacoes",
                "source_id": source_id,
                "name": name,
                "has_coordinates": lon is not None and lat is not None,
            }
        )

    if municipality_id is None and lon is not None and lat is not None:
        matches = app.find_municipality_by_point(lon, lat)
        if len(matches) == 1:
            municipality_id = matches[0]["id"]
            municipality_method = "point_in_polygon"
            report.inferred_municipality.append(
                {
                    "source_table": "captacoes",
                    "source_id": source_id,
                    "name": name,
                    "municipality_id": municipality_id,
                    "municipality_name": matches[0]["name"],
                    "method": "point_in_polygon",
                }
            )
        elif len(matches) > 1:
            report.warn(
                f"captacoes:{source_id}: coordinates fall inside multiple "
                f"municipalities ({', '.join(m['name'] for m in matches)}); "
                "municipality left null."
            )
            report.pip_failures.append(
                {
                    "source_table": "captacoes",
                    "source_id": source_id,
                    "name": name,
                    "longitude": lon,
                    "latitude": lat,
                    "reason": "point is inside multiple municipality polygons",
                    "candidates": [m["id"] for m in matches],
                }
            )
        else:
            distance, nearest = nearest_municipality(lon, lat, app.municipalities)
            report.pip_failures.append(
                {
                    "source_table": "captacoes",
                    "source_id": source_id,
                    "name": name,
                    "longitude": lon,
                    "latitude": lat,
                    "reason": "point is outside every municipality polygon",
                    "nearest_municipality_id": nearest["id"] if nearest else None,
                    "nearest_municipality_name": nearest["name"] if nearest else None,
                    "nearest_distance_degrees": (
                        round(distance, 6) if distance is not None else None
                    ),
                    "nearest_distance_km_approx": (
                        round(distance * 111.32, 2) if distance is not None else None
                    ),
                }
            )

    municipality_label = app.municipality_name(municipality_id) or csv_municipality
    endereco = clean(row.get("endereco"))
    localidade = clean(row.get("localidade"))
    address = build_address(endereco, localidade, municipality_label)
    used_localidade = bool(not endereco and localidade)

    water_source = (
        clean(row.get("manancial"))
        or clean(row.get("aquifero"))
        or DEFAULT_SOURCE[point_type]
    )

    return {
        "id": f"cap:{source_id}",
        "source_table": "captacoes",
        "source_id": source_id,
        "official_id": None,
        "municipality_id": municipality_id,
        "name": name,
        "code": generated_code(municipality_id, point_type, source_id),
        "type": point_type,
        "status": status,
        "longitude": lon,
        "latitude": lat,
        "estex": estex,
        "nortey": nortey,
        "regional": clean(row.get("gerencia_op")).upper() or None,
        "operator": "DESO / Sistema Estadual",
        "flow_rate_m3h": flow_rate,
        "design_capacity_m3h": None,
        "granted_flow_m3h": granted_flow,
        "granted_volume_m3year": granted_volume,
        "population_served": None,
        "water_source": water_source,
        "treatment_process": DEFAULT_PROCESS[point_type],
        "address": address,
        "notes": clean(row.get("obs")) or None,
        "custom_fields": custom_fields_for(
            row, "captacoes", used_localidade, report
        ),
        "source_data": dict(row),
        "flow_source": "csv_rev2",
        "flow_updated_at": FLOW_UPDATED_AT,
    }


def build_ut_row(
    row: dict[str, str], app: AppContext, report: ImportReport
) -> dict[str, Any]:
    source_id = clean(row["id"])
    name = clean(row["nome_uop"])
    point_type = ut_type(row)
    status = map_status(
        row.get("status", ""), "unidades_tratamento", source_id, report
    )
    app_point = app.app_ut_by_official_id.get(source_id)

    lon, lat = parse_coordinate_pair(
        row, "unidades_tratamento", source_id, report
    )
    estex = parse_decimal(row.get("estex"))
    nortey = parse_decimal(row.get("nortey"))
    if clean(row.get("estex")) and estex is None:
        report.warn(
            f"unidades_tratamento:{source_id}: invalid estex; set to null."
        )
    if clean(row.get("nortey")) and nortey is None:
        report.warn(
            f"unidades_tratamento:{source_id}: invalid nortey; set to null."
        )
    flow_rate = parse_decimal(row.get("q_media_operacao"))
    if clean(row.get("q_media_operacao")) and flow_rate is None:
        report.warn(
            f"unidades_tratamento:{source_id}: invalid q_media_operacao; "
            "set to null."
        )
    design_capacity = parse_decimal(row.get("capacidade_projetada_m3h"))
    if clean(row.get("capacidade_projetada_m3h")) and design_capacity is None:
        report.warn(
            f"unidades_tratamento:{source_id}: invalid capacidade_projetada_m3h; "
            "set to null."
        )

    if lon is None or lat is None:
        source_entry = {
            "source_table": "unidades_tratamento",
            "source_id": source_id,
            "name": name,
            "official_id": source_id,
            "has_app_match": bool(app_point),
            "reason": "CSV row has no usable coordinates",
            "resolved_by_fallback": False,
            "app_point_id": app_point["id"] if app_point else None,
        }
        if app_point and app_point.get("lon") is not None and app_point.get("lat") is not None:
            lon = float(app_point["lon"])
            lat = float(app_point["lat"])
            if app_point.get("estex") is not None:
                estex = float(app_point["estex"])
            if app_point.get("nortey") is not None:
                nortey = float(app_point["nortey"])
            source_entry["resolved_by_fallback"] = True
            report.coordinate_fallbacks.append(
                {
                    "source_table": "unidades_tratamento",
                    "source_id": source_id,
                    "name": name,
                    "official_id": source_id,
                    "app_point_id": app_point["id"],
                    "fallback": "longitude/latitude/estex/nortey from the app point",
                    "note": (
                        "The app point coordinates are the app's existing values; "
                        "they may be approximate. The CSV row had no coordinates."
                    ),
                }
            )
        report.missing_coordinates_source.append(source_entry)

    csv_municipality = clean(row.get("municipio"))
    municipality_id: str | None = None
    if csv_municipality:
        municipality = app.municipality_by_norm.get(normalize_key(csv_municipality))
        if municipality:
            municipality_id = municipality["id"]
        else:
            report.unmapped_municipality_source.append(
                {
                    "source_table": "unidades_tratamento",
                    "source_id": source_id,
                    "name": name,
                    "municipio": csv_municipality,
                    "reason": "municipality name is not in src/data/sergipeData.json",
                }
            )
    else:
        report.blank_municipality_source.append(
            {
                "source_table": "unidades_tratamento",
                "source_id": source_id,
                "name": name,
                "has_coordinates": lon is not None and lat is not None,
            }
        )

    if municipality_id is None and app_point and app_point.get("municipalityId"):
        municipality_id = app_point["municipalityId"]
        report.inferred_municipality.append(
            {
                "source_table": "unidades_tratamento",
                "source_id": source_id,
                "name": name,
                "municipality_id": municipality_id,
                "municipality_name": app.municipality_name(municipality_id),
                "method": "app_point_official_id",
            }
        )
    elif municipality_id is None and lon is not None and lat is not None:
        matches = app.find_municipality_by_point(lon, lat)
        if len(matches) == 1:
            municipality_id = matches[0]["id"]
            report.inferred_municipality.append(
                {
                    "source_table": "unidades_tratamento",
                    "source_id": source_id,
                    "name": name,
                    "municipality_id": municipality_id,
                    "municipality_name": matches[0]["name"],
                    "method": "point_in_polygon",
                }
            )
        elif len(matches) > 1:
            report.warn(
                f"unidades_tratamento:{source_id}: coordinates fall inside multiple "
                f"municipalities ({', '.join(m['name'] for m in matches)}); "
                "municipality left null."
            )
        else:
            distance, nearest = nearest_municipality(lon, lat, app.municipalities)
            report.pip_failures.append(
                {
                    "source_table": "unidades_tratamento",
                    "source_id": source_id,
                    "name": name,
                    "longitude": lon,
                    "latitude": lat,
                    "reason": "point is outside every municipality polygon",
                    "nearest_municipality_id": nearest["id"] if nearest else None,
                    "nearest_municipality_name": nearest["name"] if nearest else None,
                    "nearest_distance_degrees": (
                        round(distance, 6) if distance is not None else None
                    ),
                    "nearest_distance_km_approx": (
                        round(distance * 111.32, 2) if distance is not None else None
                    ),
                }
            )

    municipality_label = app.municipality_name(municipality_id) or csv_municipality
    endereco = clean(row.get("endereco"))
    localidade = clean(row.get("localidade"))
    address = build_address(endereco, localidade, municipality_label)
    used_localidade = bool(not endereco and localidade)

    raw_recebe = clean(row.get("recebe_agua_de"))
    # recebe_agua_de is often a numeric unit id, not a human-readable source.
    water_source = (
        raw_recebe
        if raw_recebe
        and not raw_recebe.replace(".", "", 1).replace(",", "", 1).isdigit()
        else DEFAULT_SOURCE[point_type]
    )

    if app_point:
        point_id = app_point["id"]
        code = clean(app_point.get("code")) or generated_code(
            municipality_id, point_type, source_id
        )
    else:
        point_id = f"ut:{source_id}"
        code = generated_code(municipality_id, point_type, source_id)

    return {
        "id": point_id,
        "source_table": "unidades_tratamento",
        "source_id": source_id,
        "official_id": source_id,
        "municipality_id": municipality_id,
        "name": name,
        "code": code,
        "type": point_type,
        "status": status,
        "longitude": lon,
        "latitude": lat,
        "estex": estex,
        "nortey": nortey,
        "regional": clean(row.get("regional_op_cod")).upper() or None,
        "operator": "DESO / Sistema Estadual",
        "flow_rate_m3h": flow_rate,
        "design_capacity_m3h": design_capacity,
        "granted_flow_m3h": None,
        "granted_volume_m3year": None,
        "population_served": None,
        "water_source": water_source,
        "treatment_process": treatment_process_for_ut(
            row, point_type, report
        ),
        "address": address,
        "notes": clean(row.get("obs")) or None,
        "custom_fields": custom_fields_for(
            row, "unidades_tratamento", used_localidade, report
        ),
        "source_data": dict(row),
        "flow_source": "csv_rev2",
        "flow_updated_at": FLOW_UPDATED_AT,
    }


# ---------------------------------------------------------------------------
# App dataset conversion
# ---------------------------------------------------------------------------


def db_row_to_water_point(row: dict[str, Any]) -> dict[str, Any]:
    point: dict[str, Any] = {
        "id": row["id"],
        "municipalityId": row["municipality_id"],
        "type": row["type"],
        "name": row["name"],
        "code": row["code"],
        "lon": row["longitude"],
        "lat": row["latitude"],
        "status": row["status"],
        "flowRate": (
            f"{format_number_pt(row['flow_rate_m3h'])} m³/h"
            if row["flow_rate_m3h"] is not None
            else ""
        ),
        "populationServed": "",
        "waterSource": row["water_source"] or "",
        "treatmentProcess": row["treatment_process"] or "",
        "operator": row["operator"],
        "address": row["address"] or "",
        "notes": row["notes"] or "",
        "customFields": row["custom_fields"],
    }
    if row["official_id"] is not None:
        point["officialId"] = row["official_id"]
    if row["regional"] is not None:
        point["regional"] = row["regional"]
    if row["estex"] is not None:
        point["estex"] = row["estex"]
    if row["nortey"] is not None:
        point["nortey"] = row["nortey"]
    return point


# ---------------------------------------------------------------------------
# Output writers
# ---------------------------------------------------------------------------


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def write_seed_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(
            handle, fieldnames=DB_COLUMNS, lineterminator="\n"
        )
        writer.writeheader()
        for row in rows:
            flat: dict[str, Any] = {}
            for column in DB_COLUMNS:
                value = row[column]
                if column in JSONB_COLUMNS:
                    flat[column] = json.dumps(
                        value, ensure_ascii=False, separators=(",", ":")
                    )
                elif value is None:
                    flat[column] = ""
                else:
                    flat[column] = value
            writer.writerow(flat)


def sql_string(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def sql_literal(value: Any, column: str) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
    if column in JSONB_COLUMNS:
        return sql_string(
            json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        ) + "::jsonb"
    return sql_string(str(value))


def write_seed_sql(path: Path, rows: list[dict[str, Any]], generated_at: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    columns_sql = ", ".join(DB_COLUMNS)
    update_columns = [column for column in DB_COLUMNS if column != "id"]
    update_sql = ",\n    ".join(
        [f"{column} = excluded.{column}" for column in update_columns]
        + ["updated_at = now()"]
    )

    lines: list[str] = [
        "-- Generated by scripts/import_csv.py",
        f"-- Generated at: {generated_at}",
        "-- Sources: data/source/captacoes-rev2.csv, "
        "data/source/unidades-tratamento-rev2.csv",
        "-- Requires migrations: supabase/migrations/20261204000000_init_water_points.sql",
        "--   and supabase/migrations/20261204000001_fix_status_encoding.sql",
        "-- Idempotent: INSERT ... ON CONFLICT (id) DO UPDATE.",
        "",
        "begin;",
        "",
    ]

    batch_size = 100
    for start in range(0, len(rows), batch_size):
        batch = rows[start : start + batch_size]
        lines.append(
            f"insert into public.water_points ({columns_sql}) values"
        )
        for index, row in enumerate(batch):
            values = ", ".join(
                sql_literal(row[column], column) for column in DB_COLUMNS
            )
            suffix = "," if index < len(batch) - 1 else ""
            lines.append(f"  ({values}){suffix}")
        lines.append("on conflict (id) do update set")
        lines.append(f"    {update_sql};")
        lines.append("")

    lines.append("commit;")
    lines.append("")
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write("\n".join(lines))


# ---------------------------------------------------------------------------
# Validation / report construction
# ---------------------------------------------------------------------------


def duplicate_groups(
    rows: Iterable[dict[str, Any]], key_function
) -> list[dict[str, Any]]:
    groups: dict[Any, list[dict[str, Any]]] = {}
    for row in rows:
        key = key_function(row)
        if key in (None, "", ()):
            continue
        groups.setdefault(key, []).append(row)
    result = []
    for key, members in groups.items():
        if len(members) > 1:
            result.append(
                {
                    "key": key if not isinstance(key, tuple) else list(key),
                    "count": len(members),
                    "ids": [member["id"] for member in members],
                    "names": [member["name"] for member in members],
                }
            )
    return result


def build_report(
    rows: list[dict[str, Any]],
    caps: list[dict[str, str]],
    uts: list[dict[str, str]],
    app: AppContext,
    report: ImportReport,
    generated_at: str,
    rev2_points_count: int,
) -> dict[str, Any]:
    by_source_table = Counter(row["source_table"] for row in rows)
    by_type = Counter(row["type"] for row in rows)
    by_status = Counter(row["status"] for row in rows)

    official_id_matches = sum(
        1
        for row in rows
        if row["source_table"] == "unidades_tratamento"
        and row["official_id"] in app.app_ut_by_official_id
    )
    ut_without_app_match = [
        {
            "source_id": row["source_id"],
            "name": row["name"],
            "type": row["type"],
            "id": row["id"],
            "code": row["code"],
        }
        for row in rows
        if row["source_table"] == "unidades_tratamento"
        and row["official_id"] not in app.app_ut_by_official_id
    ]

    covered_municipalities = {
        row["municipality_id"] for row in rows if row["municipality_id"]
    }
    municipalities_without_points = [
        {"id": municipality["id"], "name": municipality["name"]}
        for municipality in app.municipalities
        if municipality["id"] not in covered_municipalities
    ]

    missing_municipality_db = [
        {
            "source_table": row["source_table"],
            "source_id": row["source_id"],
            "name": row["name"],
            "has_coordinates": row["longitude"] is not None
            and row["latitude"] is not None,
            "reason": (
                "CSV municipality is blank and could not be inferred"
                if not clean(
                    next(
                        (
                            source_row.get("municipio", "")
                            for source_row in (caps if row["source_table"] == "captacoes" else uts)
                            if clean(source_row.get("id")) == row["source_id"]
                        ),
                        "",
                    )
                )
                else "CSV municipality name is not in the app dataset"
            ),
        }
        for row in rows
        if not row["municipality_id"]
    ]

    missing_coordinates_db = [
        {
            "source_table": row["source_table"],
            "source_id": row["source_id"],
            "name": row["name"],
            "municipality_id": row["municipality_id"],
            "reason": "no coordinates in the CSV and no usable fallback",
        }
        for row in rows
        if row["longitude"] is None or row["latitude"] is None
    ]

    excluded_from_app = [
        {
            "source_table": row["source_table"],
            "source_id": row["source_id"],
            "name": row["name"],
            "id": row["id"],
            "reasons": [
                reason
                for reason in (
                    "missing_coordinates"
                    if row["longitude"] is None or row["latitude"] is None
                    else "",
                    "missing_municipality"
                    if not row["municipality_id"]
                    else "",
                )
                if reason
            ],
        }
        for row in rows
        if row["longitude"] is None
        or row["latitude"] is None
        or not row["municipality_id"]
    ]

    duplicate_names = duplicate_groups(
        rows, lambda row: (row["source_table"], normalize_key(row["name"]))
    )
    duplicate_coordinates = duplicate_groups(
        (row for row in rows if row["longitude"] is not None and row["latitude"] is not None),
        lambda row: (
            row["source_table"],
            round(row["longitude"], 6),
            round(row["latitude"], 6),
        ),
    )
    duplicate_codes = duplicate_groups(rows, lambda row: row["code"])
    duplicate_ids = duplicate_groups(rows, lambda row: row["id"])

    warnings = list(report.warnings)

    if municipalities_without_points:
        warnings.append(
            f"{len(municipalities_without_points)} app municipalities have no CSV "
            "water points: "
            + ", ".join(item["name"] for item in municipalities_without_points)
            + "."
        )
    if report.pip_failures:
        warnings.append(
            f"{len(report.pip_failures)} point(s) have coordinates but fall outside "
            "every municipality polygon; their municipality_id was left null "
            "instead of guessed."
        )
    if ut_without_app_match:
        warnings.append(
            "Unmatched UT row(s): "
            + ", ".join(item["source_id"] for item in ut_without_app_match)
            + " (kept with a generated id/code)."
        )
    if any(row["source_id"] == "177" for row in rows if row["source_table"] == "unidades_tratamento"):
        warnings.append(
            "UT 177 (UD Poço 02 - 17 de Março) has no municipality, no coordinates "
            "and no matching app point; it needs manual geocoding before it can "
            "appear on the map."
        )
    if any(
        row["source_table"] == "captacoes" and row["source_id"] == "2021"
        for row in rows
    ):
        warnings.append(
            "Captação 2021 is in Itapicuru, which is not one of the 75 app "
            "municipalities; municipality_id was left null."
        )
    active_with_deactivation_date = []
    for row in rows:
        source_rows = caps if row["source_table"] == "captacoes" else uts
        source_row = next(
            (item for item in source_rows if clean(item.get("id")) == row["source_id"]),
            None,
        )
        if (
            source_row
            and clean(source_row.get("dt_desativacao"))
            and row["status"] == "Em Operação"
        ):
            active_with_deactivation_date.append(
                f"{row['source_table']}:{row['source_id']} ({row['name']})"
            )
    if active_with_deactivation_date:
        warnings.append(
            "Rows with dt_desativacao but status Ativo/ativo: "
            + ", ".join(active_with_deactivation_date)
            + ". Status was kept as the source says 'Ativo'."
        )
    if duplicate_names:
        warnings.append(
            f"{len(duplicate_names)} duplicate name group(s) found; names are not "
            "unique in the source CSVs."
        )
    if duplicate_coordinates:
        warnings.append(
            f"{len(duplicate_coordinates)} duplicate coordinate group(s) found; "
            "these may be legitimately co-located units or source coordinate reuse."
        )
    if not duplicate_codes and not duplicate_ids:
        warnings.append("No duplicate generated ids or codes were found.")
    if report.unmapped_municipality_source:
        warnings.append(
            "Unmapped CSV municipality name(s): "
            + ", ".join(
                sorted(
                    {
                        item["municipio"]
                        for item in report.unmapped_municipality_source
                    }
                )
            )
            + "."
        )
    blank_caps_classe = [
        row["id"]
        for row in caps
        if not clean(row.get("classe_uop_cod"))
    ]
    if blank_caps_classe:
        warnings.append(
            "Captações with blank classe_uop_cod (type still derived from "
            "subclasse_uop_cod): "
            + ", ".join(blank_caps_classe)
            + "."
        )
    blank_ut_treatment = sum(
        1 for row in uts if not clean(row.get("tipo_de_tratamento"))
    )
    if blank_ut_treatment:
        warnings.append(
            f"{blank_ut_treatment} UT rows have a blank tipo_de_tratamento; "
            "the app default for the point type was used."
        )
    if all(not clean(row.get("aquifero")) for row in caps):
        warnings.append(
            "The captações CSV has no aquifero values; the app default "
            "'Aquífero Subterrâneo' is used for subterranean intakes without a "
            "manancial value."
        )
    if all(not clean(row.get("q_outorgada_m3h")) for row in caps):
        warnings.append(
            "The captações CSV has no q_outorgada_m3h or vol_outorgado_m3ano "
            "values; the granted-flow/volume columns are null."
        )

    return {
        "generated_at": generated_at,
        "source_files": {
            "captacoes": "data/source/captacoes-rev2.csv",
            "unidades_tratamento": "data/source/unidades-tratamento-rev2.csv",
            "app_dataset": "src/data/sergipeData.json",
        },
        "counts": {
            "total": len(rows),
            "by_source_table": dict(by_source_table),
            "by_type": dict(by_type),
            "by_status": dict(by_status),
            "official_id_matches": official_id_matches,
            "ut_without_app_match": len(ut_without_app_match),
            "captacoes_flow_nonempty": sum(
                1
                for row in rows
                if row["source_table"] == "captacoes"
                and row["flow_rate_m3h"] is not None
            ),
            "ut_flow_nonempty": sum(
                1
                for row in rows
                if row["source_table"] == "unidades_tratamento"
                and row["flow_rate_m3h"] is not None
            ),
            "ut_capacity_nonempty": sum(
                1
                for row in rows
                if row["source_table"] == "unidades_tratamento"
                and row["design_capacity_m3h"] is not None
            ),
            "captacoes_granted_flow_nonempty": sum(
                1
                for row in rows
                if row["source_table"] == "captacoes"
                and row["granted_flow_m3h"] is not None
            ),
            "captacoes_granted_volume_nonempty": sum(
                1
                for row in rows
                if row["source_table"] == "captacoes"
                and row["granted_volume_m3year"] is not None
            ),
            "blank_municipality_source": len(report.blank_municipality_source),
            "unmapped_municipality_source": len(
                report.unmapped_municipality_source
            ),
            "missing_municipality_db": len(missing_municipality_db),
            "missing_coordinates_source": len(
                report.missing_coordinates_source
            ),
            "missing_coordinates_db": len(missing_coordinates_db),
            "municipality_inferred": len(report.inferred_municipality),
            "coordinate_fallbacks": len(report.coordinate_fallbacks),
            "rev2_points": rev2_points_count,
            "rev2_excluded": len(excluded_from_app),
            "app_municipalities_without_points": len(
                municipalities_without_points
            ),
        },
        "municipalities": {
            "app_total": len(app.municipalities),
            "with_points": len(covered_municipalities),
            "without_points": len(municipalities_without_points),
            "without_points_list": municipalities_without_points,
        },
        "missing_municipality_source": report.blank_municipality_source,
        "unmapped_municipality_source": report.unmapped_municipality_source,
        "missing_coordinates_source": report.missing_coordinates_source,
        "inferred_municipality": report.inferred_municipality,
        "pip_failures": report.pip_failures,
        "coordinate_fallbacks": report.coordinate_fallbacks,
        "missing_municipality_db": missing_municipality_db,
        "missing_coordinates_db": missing_coordinates_db,
        "excluded_from_app": excluded_from_app,
        "ut_without_app_match": ut_without_app_match,
        "duplicates": {
            "names": duplicate_names,
            "coordinates": duplicate_coordinates,
            "codes": duplicate_codes,
            "ids": duplicate_ids,
        },
        "warnings": warnings,
    }


# ---------------------------------------------------------------------------
# Push (Supabase REST)
# ---------------------------------------------------------------------------


def load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and value and key not in os.environ:
            os.environ[key] = value


def load_environment() -> None:
    load_env_file(ROOT / ".env.local")
    load_env_file(ROOT / ".env")


def postgrest_request(
    base_url: str,
    service_key: str,
    method: str,
    path: str,
    payload: Any | None = None,
    prefer: str | None = None,
) -> None:
    url = base_url.rstrip("/") + path
    data = None
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    request = urllib.request.Request(
        url, data=data, method=method, headers=headers
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            response.read()
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(
            f"Supabase HTTP {error.code} on {method} {path}: {body[:2000]}"
        ) from error


def push_table(
    base_url: str,
    service_key: str,
    table: str,
    rows: list[dict[str, Any]],
    conflict_column: str,
    batch_size: int = 100,
) -> None:
    for start in range(0, len(rows), batch_size):
        batch = rows[start : start + batch_size]
        query = urllib.parse.urlencode({"on_conflict": conflict_column})
        postgrest_request(
            base_url,
            service_key,
            "POST",
            f"/rest/v1/{table}?{query}",
            payload=batch,
            prefer="resolution=merge-duplicates,return=minimal",
        )
        print(
            f"  {table}: upserted {min(start + batch_size, len(rows))}/{len(rows)}"
        )


def push_to_supabase(rows: list[dict[str, Any]], replace: bool) -> None:
    load_environment()
    base_url = os.environ.get("SUPABASE_URL") or os.environ.get(
        "VITE_SUPABASE_URL"
    )
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not base_url or not service_key:
        raise SystemExit(
            "Missing SUPABASE_URL (or VITE_SUPABASE_URL) and/or "
            "SUPABASE_SERVICE_ROLE_KEY. Set them in the environment or "
            ".env.local. No request was sent."
        )

    app = json.loads(APP_DATA_PATH.read_text(encoding="utf-8"))
    municipalities = []
    for municipality in app["municipalities"]:
        municipalities.append(
            {
                "id": municipality["id"],
                "name": municipality["name"],
                "slug": slugify(municipality["name"]),
            }
        )

    print("Pushing municipalities...")
    push_table(
        base_url, service_key, "municipalities", municipalities, "id"
    )

    if replace:
        print("Deleting existing rows for the two source tables...")
        for source_table in ("captacoes", "unidades_tratamento"):
            query = urllib.parse.urlencode({"source_table": f"eq.{source_table}"})
            postgrest_request(
                base_url,
                service_key,
                "DELETE",
                f"/rest/v1/water_points?{query}",
                prefer="return=minimal",
            )
            print(f"  deleted source_table={source_table}")

    print("Pushing water points...")
    push_table(base_url, service_key, "water_points", rows, "id")
    print("Push complete.")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


FLOW_UPDATED_AT = utc_now_iso()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Import the DESO rev2 CSVs into the water-points schema."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="generate the seed files without pushing (default)",
    )
    parser.add_argument(
        "--push",
        action="store_true",
        help="upsert the generated rows through the Supabase REST API",
    )
    parser.add_argument(
        "--replace",
        action="store_true",
        help="with --push, delete existing captacoes/unidades_tratamento rows first",
    )
    args = parser.parse_args()

    if args.dry_run and args.push:
        parser.error("--dry-run and --push are mutually exclusive")
    if args.replace and not args.push:
        parser.error("--replace requires --push")

    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    generated_at = utc_now_iso()

    app_data = json.loads(APP_DATA_PATH.read_text(encoding="utf-8"))
    app = AppContext(app_data)

    caps = read_csv(CAP_CSV_PATH, CAP_COLUMNS)
    uts = read_csv(UT_CSV_PATH, UT_COLUMNS)

    report = ImportReport()
    rows: list[dict[str, Any]] = []
    rows.extend(build_captacao_row(row, app, report) for row in caps)
    rows.extend(build_ut_row(row, app, report) for row in uts)

    # The app dataset only contains points that can be drawn and linked to a
    # municipality. Null-coordinate and null-municipality rows stay in the DB.
    app_points = [
        db_row_to_water_point(row)
        for row in rows
        if row["longitude"] is not None
        and row["latitude"] is not None
        and row["municipality_id"]
    ]
    app_points.sort(
        key=lambda point: (
            point["municipalityId"],
            TYPE_ORDER[point["type"]],
            normalize_key(point["name"]),
            point["id"],
        )
    )

    rev2_dataset = {
        "version": app_data.get("version", ""),
        "projection": app_data.get("projection", ""),
        "municipalities": app_data["municipalities"],
        "points": app_points,
    }

    SEED_DIR.mkdir(parents=True, exist_ok=True)
    write_json(SEED_DIR / "water_points.json", rows)
    write_seed_csv(SEED_DIR / "water_points.csv", rows)
    write_seed_sql(SEED_DIR / "water_points.sql", rows, generated_at)
    write_json(REV2_JSON_PATH, rev2_dataset)

    report_payload = build_report(
        rows, caps, uts, app, report, generated_at, len(app_points)
    )
    write_json(SEED_DIR / "import-report.json", report_payload)

    print(f"Generated {len(rows)} water points:")
    print(f"  captacoes: {sum(1 for r in rows if r['source_table'] == 'captacoes')}")
    print(
        "  unidades_tratamento: "
        f"{sum(1 for r in rows if r['source_table'] == 'unidades_tratamento')}"
    )
    print(f"  app review points: {len(app_points)}")
    print(f"  outputs: {SEED_DIR}")
    print(f"  review dataset: {REV2_JSON_PATH}")
    print(f"  warnings: {len(report_payload['warnings'])}")

    if args.push:
        push_to_supabase(rows, replace=args.replace)


if __name__ == "__main__":
    main()
