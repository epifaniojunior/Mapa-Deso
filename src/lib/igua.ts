import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { formatM3h } from './waterPoints';

/**
 * Read-only access to the Iguá monitoring Supabase project.
 *
 * This project is completely independent from the mapa-deso Supabase. When the
 * two env vars below are absent the whole feature stays hidden (no requests,
 * no errors) so the map keeps working with local/shared data only.
 */
const iguaUrl = (import.meta.env.VITE_IGUA_SUPABASE_URL as string | undefined)?.trim();
const iguaAnonKey = (import.meta.env.VITE_IGUA_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const isIguaConfigured = Boolean(iguaUrl && iguaAnonKey);

const iguaSupabase: SupabaseClient | null = isIguaConfigured
  ? createClient(iguaUrl!, iguaAnonKey!, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

const IGUA_DEVICE_COLUMNS = [
  'device_id',
  'device_name',
  'ref',
  'ref2',
  'point_name',
  'latitude',
  'longitude',
  'geo_status',
  'link_dashboard',
  'link_dashboard2',
  'last_com_at',
  'flow_rate_m3h',
  'pressure_mca',
  'total_consumption_m3',
  'source_time',
  'updated_at',
].join(',');

export interface IguaDevice {
  device_id: string;
  device_name: string | null;
  ref: string | null;
  ref2: string | null;
  point_name: string | null;
  latitude: number | null;
  longitude: number | null;
  geo_status: string | null;
  link_dashboard: string | null;
  link_dashboard2: string | null;
  /** ISO timestamptz of the last device communication. May be null. */
  last_com_at: string | null;
  /** Instantaneous flow in m³/h. This is the reliable source value. */
  flow_rate_m3h: number | null;
  pressure_mca: number | null;
  total_consumption_m3: number | null;
  source_time: string | null;
  updated_at: string | null;
}

interface IguaDeviceRow {
  device_id?: unknown;
  device_name?: unknown;
  ref?: unknown;
  ref2?: unknown;
  point_name?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  geo_status?: unknown;
  link_dashboard?: unknown;
  link_dashboard2?: unknown;
  last_com_at?: unknown;
  flow_rate_m3h?: unknown;
  pressure_mca?: unknown;
  total_consumption_m3?: unknown;
  source_time?: unknown;
  updated_at?: unknown;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function rowToIguaDevice(row: IguaDeviceRow): IguaDevice | null {
  const deviceId = toText(row.device_id);
  if (!deviceId) return null;

  return {
    device_id: deviceId,
    device_name: toText(row.device_name),
    ref: toText(row.ref),
    ref2: toText(row.ref2),
    point_name: toText(row.point_name),
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    geo_status: toText(row.geo_status),
    link_dashboard: toText(row.link_dashboard),
    link_dashboard2: toText(row.link_dashboard2),
    last_com_at: toText(row.last_com_at),
    flow_rate_m3h: toNumber(row.flow_rate_m3h),
    pressure_mca: toNumber(row.pressure_mca),
    total_consumption_m3: toNumber(row.total_consumption_m3),
    source_time: toText(row.source_time),
    updated_at: toText(row.updated_at),
  };
}

export async function fetchDevices(): Promise<IguaDevice[]> {
  if (!iguaSupabase) throw new Error('Monitoramento Iguá não configurado');

  const { data, error } = await iguaSupabase
    .from('devices')
    .select(IGUA_DEVICE_COLUMNS)
    .order('ref')
    .limit(1000);

  if (error) throw error;

  const devices: IguaDevice[] = [];
  for (const row of (data ?? []) as unknown as IguaDeviceRow[]) {
    const device = rowToIguaDevice(row);
    if (device) devices.push(device);
  }
  return devices;
}

export type IguaCommStatus = 'ok' | 'warn' | 'off';

export const IGUA_COMM_OK_MAX_MS = 6 * 60 * 60 * 1000;
export const IGUA_COMM_WARN_MAX_MS = 24 * 60 * 60 * 1000;

/**
 * Communication freshness: ≤6h = ok, 6–24h = warn, >24h or never = off.
 */
export function deviceCommStatus(
  lastComAt: string | null | undefined,
  nowMs: number = Date.now()
): IguaCommStatus {
  if (!lastComAt) return 'off';
  const timestamp = Date.parse(lastComAt);
  if (!Number.isFinite(timestamp)) return 'off';

  const ageMs = Math.max(0, nowMs - timestamp);
  if (ageMs <= IGUA_COMM_OK_MAX_MS) return 'ok';
  if (ageMs <= IGUA_COMM_WARN_MAX_MS) return 'warn';
  return 'off';
}

export const IGUA_STATUS_LABELS: Record<IguaCommStatus, string> = {
  ok: 'Operando',
  warn: 'Comunicação pendente',
  off: 'Sem comunicação',
};

export const IGUA_STATUS_STYLES: Record<
  IguaCommStatus,
  { dot: string; pill: string; text: string }
> = {
  ok: {
    dot: 'bg-emerald-500',
    pill: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    text: 'text-emerald-700',
  },
  warn: {
    dot: 'bg-amber-500',
    pill: 'border-amber-200 bg-amber-50 text-amber-800',
    text: 'text-amber-700',
  },
  off: {
    dot: 'bg-rose-500',
    pill: 'border-rose-200 bg-rose-50 text-rose-700',
    text: 'text-rose-700',
  },
};

/** Worst communication status wins: off > warn > ok. */
export function worstIguaStatus(statuses: Iterable<IguaCommStatus>): IguaCommStatus {
  let worst: IguaCommStatus = 'ok';
  for (const status of statuses) {
    if (status === 'off') return 'off';
    if (status === 'warn') worst = 'warn';
  }
  return worst;
}

const flowFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 2,
});

const absoluteDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

/** The Iguá metadata l/s field is unstable; always derive from m³/h. */
export function m3hToLps(m3h: number | null | undefined): number | null {
  if (m3h === null || m3h === undefined || !Number.isFinite(m3h)) return null;
  return m3h / 3.6;
}

export function formatLps(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return `${flowFormatter.format(value)} L/s`;
}

export function formatFlowPair(m3h: number | null | undefined): string {
  if (m3h === null || m3h === undefined || !Number.isFinite(m3h)) return '';
  return `${formatM3h(m3h)} · ${formatLps(m3h / 3.6)}`;
}

export function formatPressureMca(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return `${flowFormatter.format(value)} mca`;
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${flowFormatter.format(meters / 1000)} km`;
}

export function formatLastComAbsolute(lastComAt: string | null | undefined): string {
  if (!lastComAt) return 'Sem comunicação registrada';
  const timestamp = Date.parse(lastComAt);
  if (!Number.isFinite(timestamp)) return 'Sem comunicação registrada';
  return absoluteDateFormatter.format(new Date(timestamp));
}

/**
 * Compact pt-BR last-communication label: "há 12 min" for recent readings and
 * an absolute date/time once the gap is a day or more.
 */
export function formatLastCom(
  lastComAt: string | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!lastComAt) return 'Sem comunicação registrada';
  const timestamp = Date.parse(lastComAt);
  if (!Number.isFinite(timestamp)) return 'Sem comunicação registrada';

  const diffMin = Math.max(0, Math.floor((nowMs - timestamp) / 60000));
  if (diffMin < 1) return 'agora há pouco';
  if (diffMin < 60) return `há ${diffMin} min`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours} h`;

  return absoluteDateFormatter.format(new Date(timestamp));
}

export function iguaDeviceLabel(device: IguaDevice): string {
  return device.ref || device.device_name || `Medidor ${device.device_id}`;
}
