import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { WaterPoint } from '../types/map';
import { fetchDevices, isIguaConfigured, type IguaDevice } from '../lib/igua';
import {
  buildDevicesByPoint,
  buildMunicipalityStats,
  sumLinkedFlowM3h,
  type IguaLinkedDevice,
  type IguaMunicipalityStats,
} from '../lib/iguaMatch';

export interface IguaMonitorContextValue {
  /** False when the Iguá env vars are missing; every Iguá UI is hidden. */
  configured: boolean;
  loading: boolean;
  error: string | null;
  /** Water point id -> meters within 1500 m (nearest first). */
  devicesByPoint: Map<string, IguaLinkedDevice[]>;
  byMunicipality: Map<string, IguaMunicipalityStats>;
  linkedPointIds: Set<string>;
  getDevicesForPoint: (pointId: string) => IguaLinkedDevice[];
  getMunicipalityStats: (municipalityId: string) => IguaMunicipalityStats | undefined;
  getPointFlow: (pointId: string) => number | null;
}

const EMPTY_LINKED_DEVICES: IguaLinkedDevice[] = [];
const EMPTY_DEVICES_BY_POINT = new Map<string, IguaLinkedDevice[]>();
const EMPTY_BY_MUNICIPALITY = new Map<string, IguaMunicipalityStats>();
const EMPTY_LINKED_POINT_IDS = new Set<string>();

const EMPTY_CONTEXT: IguaMonitorContextValue = {
  configured: isIguaConfigured,
  loading: false,
  error: null,
  devicesByPoint: EMPTY_DEVICES_BY_POINT,
  byMunicipality: EMPTY_BY_MUNICIPALITY,
  linkedPointIds: EMPTY_LINKED_POINT_IDS,
  getDevicesForPoint: () => EMPTY_LINKED_DEVICES,
  getMunicipalityStats: () => undefined,
  getPointFlow: () => null,
};

const IguaMonitorContext = createContext<IguaMonitorContextValue | null>(null);

interface IguaMonitorProviderProps {
  points: WaterPoint[];
  children: React.ReactNode;
}

/**
 * Fetches the Iguá devices once (when configured) and derives the proximity
 * links for the current water points. The provider must live above every view
 * that shows Iguá monitoring data.
 */
export const IguaMonitorProvider: React.FC<IguaMonitorProviderProps> = ({
  points,
  children,
}) => {
  const [devices, setDevices] = useState<IguaDevice[]>([]);
  const [loading, setLoading] = useState(isIguaConfigured);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isIguaConfigured) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const list = await fetchDevices();
        if (cancelled) return;
        setDevices(list);
        setError(null);
      } catch {
        if (cancelled) return;
        setError('Não foi possível carregar o monitoramento Iguá');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const devicesByPoint = useMemo(
    () => buildDevicesByPoint(points, devices),
    [points, devices]
  );

  const byMunicipality = useMemo(
    () => buildMunicipalityStats(points, devicesByPoint),
    [points, devicesByPoint]
  );

  const linkedPointIds = useMemo(() => new Set(devicesByPoint.keys()), [devicesByPoint]);

  const getDevicesForPoint = useCallback(
    (pointId: string) => devicesByPoint.get(pointId) ?? EMPTY_LINKED_DEVICES,
    [devicesByPoint]
  );

  const getMunicipalityStats = useCallback(
    (municipalityId: string) => byMunicipality.get(municipalityId),
    [byMunicipality]
  );

  const getPointFlow = useCallback(
    (pointId: string) => sumLinkedFlowM3h(devicesByPoint.get(pointId)),
    [devicesByPoint]
  );

  const value = useMemo<IguaMonitorContextValue>(
    () => ({
      configured: isIguaConfigured,
      loading,
      error,
      devicesByPoint,
      byMunicipality,
      linkedPointIds,
      getDevicesForPoint,
      getMunicipalityStats,
      getPointFlow,
    }),
    [
      loading,
      error,
      devicesByPoint,
      byMunicipality,
      linkedPointIds,
      getDevicesForPoint,
      getMunicipalityStats,
      getPointFlow,
    ]
  );

  return (
    <IguaMonitorContext.Provider value={value}>{children}</IguaMonitorContext.Provider>
  );
};

export function useIguaMonitor(): IguaMonitorContextValue {
  return useContext(IguaMonitorContext) ?? EMPTY_CONTEXT;
}
