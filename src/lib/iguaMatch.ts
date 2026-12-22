import type { WaterPoint } from '../types/map';
import {
  deviceCommStatus,
  type IguaCommStatus,
  type IguaDevice,
} from './igua';

export type IguaDeviceType = 'ETA' | 'UD';

/** Maximum distance between a water point and an Iguá meter to consider a link. */
export const IGUA_MATCH_RADIUS_M = 1500;

/**
 * Maximum distance for an opposite-type meter (see `typeDivergent`). The Iguá
 * base and the map base sometimes classify the same station differently, but
 * only nearby meters (≤100 m) are treated as that same station.
 */
export const IGUA_DIVERGENT_TYPE_MAX_M = 100;

/**
 * Infer the station type from the meter reference, using whole words only:
 * - "ID 90 - ETA Curralinho" -> ETA
 * - "ID 50 - UD Espinheiro" -> UD
 * - "ID 5 - Poxim (R7 para R10) - Medidor de inserção" -> null
 */
export function inferDeviceType(ref: string | null | undefined): IguaDeviceType | null {
  if (!ref) return null;
  if (/\bETA\b/i.test(ref)) return 'ETA';
  if (/\bUD\b/i.test(ref)) return 'UD';
  return null;
}

/** Great-circle distance in meters. */
export function haversineMeters(
  latA: number,
  lonA: number,
  latB: number,
  lonB: number
): number {
  const earthRadiusM = 6371000;
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(latB - latA);
  const dLon = toRad(lonB - lonA);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(latA)) * Math.cos(toRad(latB)) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusM * Math.asin(Math.sqrt(a));
}

export interface IguaLinkedDevice {
  device: IguaDevice;
  /** Distance from the water point to the meter, in meters. */
  distanceM: number;
  status: IguaCommStatus;
  /** Type inferred from the meter ref (null when the ref has no ETA/UD token). */
  deviceType: IguaDeviceType | null;
  /**
   * True when the meter ref type (ETA/UD) is the opposite of the point type
   * (the Iguá base and the map base classify this station differently).
   */
  typeDivergent: boolean;
}

export interface IguaMunicipalityStats {
  /** Unique linked meters in the municipality. */
  devices: number;
  ok: number;
  warn: number;
  off: number;
  flowSumM3h: number;
  worstStatus: IguaCommStatus;
}

interface CandidateDevice {
  device: IguaDevice;
  type: IguaDeviceType | null;
  lat: number;
  lon: number;
  status: IguaCommStatus;
}

/**
 * Link ETA/UD water points to Iguá meters by proximity:
 * 1. same-type meters (type inferred from the ref) within 1500 m;
 * 2. opposite-type meters within 100 m, flagged as `typeDivergent` — accepted
 *    even when the point already has same-type meters;
 * 3. meters without an ETA/UD token in the ref (null) within 1500 m match any
 *    ETA/UD point.
 * Opposite-type meters farther than 100 m are ignored. Captação points are
 * ignored on purpose.
 */
export function buildDevicesByPoint(
  points: WaterPoint[],
  devices: IguaDevice[],
  nowMs: number = Date.now()
): Map<string, IguaLinkedDevice[]> {
  const candidates: CandidateDevice[] = [];
  for (const device of devices) {
    if (
      device.latitude === null ||
      device.longitude === null ||
      !Number.isFinite(device.latitude) ||
      !Number.isFinite(device.longitude)
    ) {
      continue;
    }
    candidates.push({
      device,
      type: inferDeviceType(device.ref),
      lat: device.latitude,
      lon: device.longitude,
      status: deviceCommStatus(device.last_com_at, nowMs),
    });
  }

  const result = new Map<string, IguaLinkedDevice[]>();
  if (candidates.length === 0) return result;

  for (const point of points) {
    if (point.type !== 'ETA' && point.type !== 'UD') continue;
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) continue;

    const matches: IguaLinkedDevice[] = [];

    for (const candidate of candidates) {
      const distanceM = haversineMeters(
        point.lat,
        point.lon,
        candidate.lat,
        candidate.lon
      );
      if (distanceM > IGUA_MATCH_RADIUS_M) continue;

      const isOppositeType =
        candidate.type !== null && candidate.type !== point.type;
      if (isOppositeType && distanceM > IGUA_DIVERGENT_TYPE_MAX_M) continue;

      matches.push({
        device: candidate.device,
        distanceM,
        status: candidate.status,
        deviceType: candidate.type,
        typeDivergent: isOppositeType,
      });
    }

    if (matches.length === 0) continue;

    matches.sort((a, b) => {
      if (a.distanceM !== b.distanceM) return a.distanceM - b.distanceM;
      return a.device.device_id.localeCompare(b.device.device_id);
    });
    result.set(point.id, matches);
  }

  return result;
}

/**
 * Aggregate unique linked meters per municipality. A meter that appears next to
 * two points of the same municipality is counted (and summed) only once.
 */
export function buildMunicipalityStats(
  points: WaterPoint[],
  devicesByPoint: Map<string, IguaLinkedDevice[]>
): Map<string, IguaMunicipalityStats> {
  const result = new Map<string, IguaMunicipalityStats>();
  const seenDeviceIds = new Map<string, Set<string>>();

  for (const point of points) {
    const links = devicesByPoint.get(point.id);
    if (!links || links.length === 0) continue;

    let stats = result.get(point.municipalityId);
    if (!stats) {
      stats = { devices: 0, ok: 0, warn: 0, off: 0, flowSumM3h: 0, worstStatus: 'ok' };
      result.set(point.municipalityId, stats);
      seenDeviceIds.set(point.municipalityId, new Set());
    }
    const seen = seenDeviceIds.get(point.municipalityId)!;

    for (const link of links) {
      const deviceId = link.device.device_id;
      if (seen.has(deviceId)) continue;
      seen.add(deviceId);

      stats.devices += 1;
      stats[link.status] += 1;

      const flow = link.device.flow_rate_m3h;
      if (flow !== null && Number.isFinite(flow)) {
        stats.flowSumM3h += flow;
      }
    }
  }

  for (const stats of result.values()) {
    stats.worstStatus =
      stats.off > 0 ? 'off' : stats.warn > 0 ? 'warn' : 'ok';
  }

  return result;
}

/** Sum of the instantaneous flow of all meters linked to one point. */
export function sumLinkedFlowM3h(
  links: IguaLinkedDevice[] | undefined
): number | null {
  if (!links || links.length === 0) return null;

  let sum = 0;
  let hasReading = false;
  for (const link of links) {
    const flow = link.device.flow_rate_m3h;
    if (flow !== null && Number.isFinite(flow)) {
      sum += flow;
      hasReading = true;
    }
  }
  return hasReading ? sum : null;
}
