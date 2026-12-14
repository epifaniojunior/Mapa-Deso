import {
  OPERATIONAL_STATUSES,
  POINT_TYPE_CONFIG,
  POINT_TYPE_ORDER,
  type CustomField,
  type OperationalStatus,
  type PointType,
  type WaterPoint,
} from '../types/map';

export interface WaterPointRow {
  id: string;
  official_id: string | null;
  municipality_id: string | null;
  name: string;
  code: string;
  type: string;
  status: string;
  longitude: number | string | null;
  latitude: number | string | null;
  estex: number | string | null;
  nortey: number | string | null;
  regional: string | null;
  operator: string | null;
  flow_rate_m3h: number | string | null;
  design_capacity_m3h: number | string | null;
  population_served: number | string | null;
  water_source: string | null;
  treatment_process: string | null;
  address: string | null;
  notes: string | null;
  custom_fields: unknown;
}

export interface WaterPointUpdate {
  official_id: string | null;
  municipality_id: string | null;
  name: string;
  code: string;
  type: PointType;
  status: OperationalStatus;
  longitude: number | null;
  latitude: number | null;
  estex: number | null;
  nortey: number | null;
  regional: string | null;
  operator: string;
  flow_rate_m3h: number | null;
  design_capacity_m3h: number | null;
  population_served: number | null;
  water_source: string | null;
  treatment_process: string | null;
  address: string | null;
  notes: string | null;
  custom_fields: CustomField[];
}

export interface WaterPointInsert extends WaterPointUpdate {
  id: string;
  source_table: 'manual';
  source_id: string;
  flow_source: string;
  flow_updated_at: string;
}

const numberFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 2,
});

export function formatM3h(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return `${numberFormatter.format(value)} m³/h`;
}

export function parseM3h(value: string): number | null {
  const cleaned = value.trim().replace(/[^\d,.-]/g, '');
  if (!cleaned) return null;

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized = cleaned;

  if (lastComma >= 0 && lastDot >= 0) {
    normalized =
      lastComma > lastDot
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (lastComma >= 0) {
    normalized = cleaned.replace(',', '.');
  } else if (lastDot >= 0 && /^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    // "1.260" and "1.234.567" are pt-BR thousands, not decimals.
    normalized = cleaned.replace(/\./g, '');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseInteger(value: string): number | null {
  const digits = value.replace(/[^\d]/g, '');
  if (!digits) return null;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : null;
}

function asNumber(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeCustomFields(value: unknown): CustomField[] {
  if (!Array.isArray(value)) return [];
  const fields: CustomField[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if (
      typeof record.id === 'string' &&
      typeof record.label === 'string' &&
      typeof record.value === 'string' &&
      record.value.trim()
    ) {
      fields.push({ id: record.id, label: record.label, value: record.value });
    }
  }
  return fields;
}

function isPointType(value: string): value is PointType {
  return POINT_TYPE_ORDER.includes(value as PointType);
}

function isStatus(value: string): value is OperationalStatus {
  return OPERATIONAL_STATUSES.includes(value as OperationalStatus);
}

export function rowToWaterPoint(row: WaterPointRow): WaterPoint | null {
  const lon = asNumber(row.longitude);
  const lat = asNumber(row.latitude);
  if (!row.municipality_id || lon === null || lat === null) return null;
  if (!isPointType(row.type) || !isStatus(row.status)) return null;

  const cfg = POINT_TYPE_CONFIG[row.type];
  const customFields = normalizeCustomFields(row.custom_fields).filter((field) => {
    const label = field.label.trim().toLowerCase();
    return (
      field.id !== 'design_capacity_m3h' &&
      field.id !== 'capacidade_projetada_m3h' &&
      label !== 'capacidade projetada'
    );
  });
  const capacity = asNumber(row.design_capacity_m3h);
  if (capacity !== null) {
    customFields.push({
      id: 'design_capacity_m3h',
      label: 'Capacidade projetada',
      value: formatM3h(capacity),
    });
  }

  const population = asNumber(row.population_served);

  return {
    id: row.id,
    officialId: row.official_id ?? undefined,
    municipalityId: row.municipality_id,
    type: row.type,
    name: row.name,
    code: row.code,
    lon,
    lat,
    estex: asNumber(row.estex) ?? undefined,
    nortey: asNumber(row.nortey) ?? undefined,
    regional: row.regional ?? undefined,
    status: row.status,
    flowRate: formatM3h(asNumber(row.flow_rate_m3h)),
    populationServed: population === null ? '' : String(Math.trunc(population)),
    waterSource: row.water_source ?? cfg.defaultSource,
    treatmentProcess: row.treatment_process ?? cfg.defaultProcess,
    operator: row.operator ?? 'DESO / Sistema Estadual',
    address: row.address ?? '',
    notes: row.notes ?? '',
    customFields,
  };
}

function customFieldNumber(point: WaterPoint, id: string): number | null {
  const field = point.customFields.find((item) => item.id === id);
  return field ? parseM3h(field.value) : null;
}

function baseRow(point: WaterPoint): WaterPointUpdate {
  return {
    official_id: point.officialId?.trim() || null,
    municipality_id: point.municipalityId || null,
    name: point.name,
    code: point.code,
    type: point.type,
    status: point.status,
    longitude: Number.isFinite(point.lon) ? point.lon : null,
    latitude: Number.isFinite(point.lat) ? point.lat : null,
    estex:
      typeof point.estex === 'number' && Number.isFinite(point.estex)
        ? point.estex
        : null,
    nortey:
      typeof point.nortey === 'number' && Number.isFinite(point.nortey)
        ? point.nortey
        : null,
    regional: point.regional?.trim() || null,
    operator: point.operator || 'DESO / Sistema Estadual',
    flow_rate_m3h: parseM3h(point.flowRate),
    design_capacity_m3h: customFieldNumber(point, 'design_capacity_m3h'),
    population_served: parseInteger(point.populationServed),
    water_source: point.waterSource || null,
    treatment_process: point.treatmentProcess || null,
    address: point.address || null,
    notes: point.notes || null,
    custom_fields: point.customFields,
  };
}

export function waterPointToInsert(point: WaterPoint): WaterPointInsert {
  return {
    ...baseRow(point),
    id: point.id,
    source_table: 'manual',
    source_id: point.id,
    flow_source: 'manual',
    flow_updated_at: new Date().toISOString(),
  };
}

export function waterPointToUpdate(point: WaterPoint): WaterPointUpdate {
  return baseRow(point);
}
