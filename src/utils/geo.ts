import { Municipality, WaterPoint } from '../types/map';

const COS_LAT = Math.cos((-10.55 * Math.PI) / 180);

export interface MapProjection {
  width: number;
  height: number;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  toSvg: (lon: number, lat: number) => [number, number];
  toLonLat: (x: number, y: number) => [number, number];
}

export function createProjectionFromBounds(
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number },
  viewportWidth = 1000,
  viewportHeight = 860,
  padding = 48
): MapProjection {
  const centerLat = (bounds.minLat + bounds.maxLat) / 2;
  const localCosLat = Number.isFinite(centerLat)
    ? Math.cos((centerLat * Math.PI) / 180)
    : COS_LAT;

  const spanX = Math.max((bounds.maxLon - bounds.minLon) * localCosLat, 0.005);
  const spanY = Math.max(bounds.maxLat - bounds.minLat, 0.005);

  const innerW = viewportWidth - padding * 2;
  const innerH = viewportHeight - padding * 2;
  const scale = Math.min(innerW / spanX, innerH / spanY);

  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = (viewportWidth - drawnW) / 2;
  const offsetY = (viewportHeight - drawnH) / 2;

  const toSvg = (lon: number, lat: number): [number, number] => {
    const x = offsetX + (lon - bounds.minLon) * localCosLat * scale;
    const y = offsetY + (bounds.maxLat - lat) * scale;
    return [x, y];
  };

  const toLonLat = (x: number, y: number): [number, number] => {
    const lon = bounds.minLon + (x - offsetX) / (localCosLat * scale);
    const lat = bounds.maxLat - (y - offsetY) / scale;
    return [Number(lon.toFixed(6)), Number(lat.toFixed(6))];
  };

  return {
    width: viewportWidth,
    height: viewportHeight,
    ...bounds,
    scale,
    offsetX,
    offsetY,
    toSvg,
    toLonLat,
  };
}

export function getStateBounds(municipalities: Municipality[]) {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const mun of municipalities) {
    for (const poly of mun.polygons) {
      for (const ring of poly) {
        for (const [lon, lat] of ring) {
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
    }
  }

  return { minLon, maxLon, minLat, maxLat };
}

export function getMunicipalityBounds(
  municipality: Municipality,
  points: WaterPoint[]
) {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const poly of municipality.polygons) {
    for (const ring of poly) {
      for (const [lon, lat] of ring) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
  }

  for (const pt of points) {
    if (pt.lon < minLon) minLon = pt.lon;
    if (pt.lon > maxLon) maxLon = pt.lon;
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
  }

  // Ensure sede is included
  const [slon, slat] = municipality.sede;
  if (slon < minLon) minLon = slon;
  if (slon > maxLon) maxLon = slon;
  if (slat < minLat) minLat = slat;
  if (slat > maxLat) maxLat = slat;

  return { minLon, maxLon, minLat, maxLat };
}

export function buildMunicipalityPathD(
  polygons: number[][][][],
  toSvg: (lon: number, lat: number) => [number, number]
): string {
  const parts: string[] = [];
  for (const poly of polygons) {
    for (const ring of poly) {
      if (ring.length === 0) continue;
      const coords = ring.map(([lon, lat]) => {
        const [x, y] = toSvg(lon, lat);
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      });
      parts.push(`M${coords.join('L')}Z`);
    }
  }
  return parts.join(' ');
}

export function formatCoord(val: number, axis: 'lat' | 'lon'): string {
  const abs = Math.abs(val).toFixed(6);
  const dir = axis === 'lat' ? (val < 0 ? 'S' : 'N') : val < 0 ? 'W' : 'E';
  return `${abs}° ${dir}`;
}
