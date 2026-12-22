import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  MapPin,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Droplets,
  RadioTower,
  X,
} from 'lucide-react';
import {
  MapBaseLayer,
  Municipality,
  POINT_TYPE_CONFIG,
  POINT_TYPE_ORDER,
  PointType,
  WaterPoint,
} from '../types/map';
import {
  buildMunicipalityPathD,
  createProjectionFromBounds,
  getStateBounds,
} from '../utils/geo';
import { LegendColorSwatch, QuadrantSummaryIcon } from './StationIcons';
import { MapLayerSwitcher } from './MapLayerSwitcher';
import { LeafletMapHandle, LeafletStateMap } from './LeafletMapLayers';
import { useIguaMonitor } from '../context/IguaMonitorContext';
import { IGUA_STATUS_LABELS, IGUA_STATUS_STYLES } from '../lib/igua';

interface StateMapViewProps {
  municipalities: Municipality[];
  points: WaterPoint[];
  projectionText: string;
  mapLayer: MapBaseLayer;
  onChangeMapLayer: (layer: MapBaseLayer) => void;
  onSelectMunicipality: (municipalityId: string) => void;
}

type IguaQuickFilter = 'flow' | 'meter';

export const StateMapView: React.FC<StateMapViewProps> = ({
  municipalities,
  points,
  projectionText,
  mapLayer,
  onChangeMapLayer,
  onSelectMunicipality,
}) => {
  const leafletRef = useRef<LeafletMapHandle | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const iguaMonitor = useIguaMonitor();
  const { getDevicesForPoint: getIguaDevicesForPoint, getPointFlow: getIguaPointFlow } =
    iguaMonitor;
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<PointType | null>(null);
  const [iguaFilter, setIguaFilter] = useState<IguaQuickFilter | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [legendExpanded, setLegendExpanded] = useState(() =>
    typeof window === 'undefined'
      ? true
      : window.matchMedia('(min-width: 768px)').matches
  );
  const [canHover, setCanHover] = useState(() =>
    typeof window === 'undefined'
      ? true
      : window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
  const [hoveredMunId, setHoveredMunId] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [tooltipSize, setTooltipSize] = useState({ width: 0, height: 0 });

  const countsByMun = useMemo(() => {
    const map: Record<string, Record<PointType, number>> = {};
    for (const m of municipalities) {
      map[m.id] = {
        ETA: 0,
        UD: 0,
        CAPTACAO_SUPERFICIAL: 0,
        CAPTACAO_SUBTERRANEA: 0,
      };
    }
    for (const pt of points) {
      if (map[pt.municipalityId]) {
        map[pt.municipalityId][pt.type] += 1;
      }
    }
    return map;
  }, [municipalities, points]);

  const iguaMunicipalities = useMemo(() => {
    const withMeter = new Set<string>();
    const withFlow = new Set<string>();
    for (const pt of points) {
      if (getIguaDevicesForPoint(pt.id).length === 0) continue;
      withMeter.add(pt.municipalityId);
      if (getIguaPointFlow(pt.id) !== null) {
        withFlow.add(pt.municipalityId);
      }
    }
    return { withMeter, withFlow };
  }, [points, getIguaDevicesForPoint, getIguaPointFlow]);

  const iguaQuickCounts = useMemo(
    () => ({
      flow: iguaMunicipalities.withFlow.size,
      meter: iguaMunicipalities.withMeter.size,
    }),
    [iguaMunicipalities]
  );

  const stateTotals = useMemo(() => {
    const totals: Record<PointType, number> = {
      ETA: 0,
      UD: 0,
      CAPTACAO_SUPERFICIAL: 0,
      CAPTACAO_SUBTERRANEA: 0,
    };
    for (const pt of points) {
      totals[pt.type] += 1;
    }
    return totals;
  }, [points]);

  const projection = useMemo(() => {
    const bounds = getStateBounds(municipalities);
    return createProjectionFromBounds(bounds, 960, 860, 44);
  }, [municipalities]);

  const munPaths = useMemo(() => {
    return municipalities.map((mun) => {
      const d = buildMunicipalityPathD(mun.polygons, projection.toSvg);
      const [cx, cy] = projection.toSvg(mun.centroid[0], mun.centroid[1]);
      return { mun, d, cx, cy };
    });
  }, [municipalities, projection]);

  const filteredMunicipalities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return municipalities.filter((m) => {
      const matchesSearch = !q || m.name.toLowerCase().includes(q);
      const matchesTypeFilter =
        !activeFilter || (countsByMun[m.id]?.[activeFilter] ?? 0) > 0;
      const matchesIguaFilter =
        !iguaFilter ||
        (iguaFilter === 'flow'
          ? iguaMunicipalities.withFlow.has(m.id)
          : iguaMunicipalities.withMeter.has(m.id));
      return matchesSearch && matchesTypeFilter && matchesIguaFilter;
    });
  }, [
    municipalities,
    searchQuery,
    activeFilter,
    countsByMun,
    iguaFilter,
    iguaMunicipalities,
  ]);

  const hasActiveDirectoryFilters = Boolean(
    searchQuery.trim() || activeFilter || iguaFilter
  );
  const clearDirectoryFilters = () => {
    setSearchQuery('');
    setActiveFilter(null);
    setIguaFilter(null);
  };

  const hoveredMun = useMemo(
    () => municipalities.find((m) => m.id === hoveredMunId) || null,
    [municipalities, hoveredMunId]
  );

  const hoveredMunIgua = hoveredMun
    ? iguaMonitor.getMunicipalityStats(hoveredMun.id)
    : undefined;

  // Track the map stage size so the floating tooltip can be clamped to it.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateStageSize = () => {
      setStageSize({ width: el.clientWidth, height: el.clientHeight });
    };

    updateStageSize();
    const observer = new ResizeObserver(updateStageSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Clear hover state when switching between the SVG and Leaflet renderers.
  useEffect(() => {
    setHoveredMunId(null);
  }, [mapLayer]);

  // Hover tooltips only make sense for mouse/trackpad pointers. Touch devices
  // can leave the tooltip stuck after a tap, so gate rendering on capability.
  useEffect(() => {
    const query = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setCanHover(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // Measure the tooltip so clamping uses its real size instead of hardcoded values.
  useLayoutEffect(() => {
    if (!hoveredMun) return;
    const el = tooltipRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    setTooltipSize((prev) =>
      Math.abs(prev.width - rect.width) < 0.5 &&
      Math.abs(prev.height - rect.height) < 0.5
        ? prev
        : { width: rect.width, height: rect.height }
    );
  }, [hoveredMun, hoveredMunIgua, countsByMun]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (mapLayer !== 'clean') return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((prev) => Math.min(5, Math.max(1, Number((prev * factor).toFixed(2)))));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mapLayer !== 'clean' || zoom <= 1) return;
    setIsPanning(true);
    setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (mapLayer === 'clean' && isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  const handleZoomIn = () => {
    if (mapLayer !== 'clean') {
      leafletRef.current?.zoomIn();
    } else {
      setZoom((z) => Math.min(5, Number((z * 1.25).toFixed(2))));
    }
  };

  const handleZoomOut = () => {
    if (mapLayer !== 'clean') {
      leafletRef.current?.zoomOut();
    } else {
      setZoom((z) => Math.max(1, Number((z * 0.8).toFixed(2))));
    }
  };

  const resetView = () => {
    if (mapLayer !== 'clean') {
      leafletRef.current?.resetView();
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  // Clamp the hover tooltip inside the map stage (never the window) and flip it
  // to the left of the cursor when there is not enough room on the right.
  const tooltipMargin = 8;
  const tooltipOffset = 16;
  const tooltipWidth = tooltipSize.width || 260;
  const tooltipHeight = tooltipSize.height || 170;

  let tooltipLeft = mousePos.x + tooltipOffset;
  if (
    stageSize.width > 0 &&
    tooltipLeft + tooltipWidth + tooltipMargin > stageSize.width
  ) {
    tooltipLeft = mousePos.x - tooltipWidth - tooltipOffset;
  }
  if (stageSize.width > 0) {
    tooltipLeft = Math.max(
      tooltipMargin,
      Math.min(tooltipLeft, stageSize.width - tooltipWidth - tooltipMargin)
    );
  }

  let tooltipTop = Math.max(mousePos.y - 12, tooltipMargin);
  if (stageSize.height > 0) {
    tooltipTop = Math.max(
      tooltipMargin,
      Math.min(tooltipTop, stageSize.height - tooltipHeight - tooltipMargin)
    );
  }

  return (
    <div className="flex flex-1 min-h-0 min-w-0 flex-col lg:flex-row bg-slate-50">
      {/* Left Sidebar: Municipality Search & Directory */}
      <aside className="w-full lg:w-[300px] xl:w-[320px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col min-h-0 max-h-[38dvh] overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible">
        <button
          type="button"
          aria-expanded={directoryOpen}
          aria-controls="map-directory"
          onClick={() => setDirectoryOpen((open) => !open)}
          className="lg:hidden flex min-h-11 shrink-0 items-center gap-2 px-4 text-sm font-semibold text-slate-900"
        >
          <span className="truncate">Municípios de Sergipe</span>
          <span className="ml-auto text-xs font-mono text-slate-500">{filteredMunicipalities.length}</span>
          <ChevronDown aria-hidden="true" className={`size-4 shrink-0 ${directoryOpen ? 'rotate-180' : ''}`} />
        </button>
        <div id="map-directory" className={`${directoryOpen ? 'flex' : 'hidden'} lg:flex flex-col min-h-0 lg:flex-1 overflow-y-auto`}>
          <div className="p-4 border-b border-slate-200">
            <div className="hidden lg:flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold text-slate-900">
                Municípios de Sergipe
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {filteredMunicipalities.length}
              </span>
            </div>
            <label htmlFor="mun-search" className="sr-only">
              Buscar município de Sergipe
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="mun-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar município..."
                className="w-full pl-9 pr-3 py-2.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
              />
            </div>
            {iguaMonitor.configured && (
              <div
                role="group"
                aria-label="Filtros rápidos Iguá"
                className="mt-2.5 flex flex-wrap gap-1.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    setIguaFilter((prev) => (prev === 'flow' ? null : 'flow'))
                  }
                  aria-pressed={iguaFilter === 'flow'}
                  aria-label={
                    iguaMonitor.loading
                      ? 'Com vazão Iguá'
                      : `Com vazão Iguá: ${iguaQuickCounts.flow} ${
                          iguaQuickCounts.flow === 1 ? 'município' : 'municípios'
                        }`
                  }
                  title="Municípios com ao menos um ponto ligado a medidor Iguá com leitura de vazão"
                  className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    iguaFilter === 'flow'
                      ? 'border-sky-300 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Droplets className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Com vazão Iguá</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-80">
                    {iguaMonitor.loading ? '…' : iguaQuickCounts.flow}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setIguaFilter((prev) => (prev === 'meter' ? null : 'meter'))
                  }
                  aria-pressed={iguaFilter === 'meter'}
                  aria-label={
                    iguaMonitor.loading
                      ? 'Com medidor Iguá'
                      : `Com medidor Iguá: ${iguaQuickCounts.meter} ${
                          iguaQuickCounts.meter === 1 ? 'município' : 'municípios'
                        }`
                  }
                  title="Municípios com ao menos um ponto ligado a medidor Iguá"
                  className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    iguaFilter === 'meter'
                      ? 'border-sky-300 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <RadioTower className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Com medidor Iguá</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-80">
                    {iguaMonitor.loading ? '…' : iguaQuickCounts.meter}
                  </span>
                </button>
              </div>
            )}
            {hasActiveDirectoryFilters && (
              <button
                type="button"
                onClick={clearDirectoryFilters}
                className="mt-1.5 inline-flex min-h-11 sm:min-h-9 items-center gap-1 text-[11px] font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                Limpar filtros
              </button>
            )}
          </div>

          <div className="lg:flex-1 lg:overflow-y-auto divide-y divide-slate-100">
            {filteredMunicipalities.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 space-y-1">
                <p>Nenhum município encontrado para os filtros atuais.</p>
                {hasActiveDirectoryFilters && (
                  <button
                    type="button"
                    onClick={clearDirectoryFilters}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 px-2 text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Limpar filtros
                  </button>
                )}
              </div>
            ) : (
              filteredMunicipalities.map((mun) => {
                const c = countsByMun[mun.id];
                const total =
                  c.ETA + c.UD + c.CAPTACAO_SUPERFICIAL + c.CAPTACAO_SUBTERRANEA;
                const isHovered = hoveredMunId === mun.id;
                const iguaStats = iguaMonitor.getMunicipalityStats(mun.id);
                const typeParts: string[] = [];
                if (c.ETA > 0) typeParts.push(`${c.ETA} ETA`);
                if (c.UD > 0) typeParts.push(`${c.UD} UD`);
                if (c.CAPTACAO_SUPERFICIAL > 0) {
                  typeParts.push(`${c.CAPTACAO_SUPERFICIAL} Sup`);
                }
                if (c.CAPTACAO_SUBTERRANEA > 0) {
                  typeParts.push(`${c.CAPTACAO_SUBTERRANEA} Poço`);
                }
                return (
                  <button
                    key={mun.id}
                    type="button"
                    onClick={() => onSelectMunicipality(mun.id)}
                    onMouseEnter={() => setHoveredMunId(mun.id)}
                    onMouseLeave={() => setHoveredMunId(null)}
                    className={`w-full px-5 py-2.5 min-h-12 active:bg-slate-100 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isHovered ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {mun.name}
                      </div>
                      <div className="text-xs text-slate-500 truncate tabular-nums">
                        {typeParts.length > 0
                          ? typeParts.join(' · ')
                          : 'Sem pontos locais'}
                      </div>
                      {iguaStats && (
                        <div
                          className="mt-1 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 tabular-nums"
                          title={`${iguaStats.devices} ${
                            iguaStats.devices === 1
                              ? 'medidor Iguá'
                              : 'medidores Iguá'
                          } · ${IGUA_STATUS_LABELS[iguaStats.worstStatus]}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${IGUA_STATUS_STYLES[iguaStats.worstStatus].dot}`}
                            aria-hidden="true"
                          />
                          {iguaStats.devices}{' '}
                          {iguaStats.devices === 1
                            ? 'medidor Iguá'
                            : 'medidores Iguá'}
                        </div>
                      )}
                    </div>
                    <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                      {total}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Main State Map Viewport */}
      <div
        ref={stageRef}
        className={`flex-1 min-w-0 relative overflow-hidden bg-white select-none ${
          mapLayer === 'clean' && zoom > 1
            ? isPanning
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : ''
        }`}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setIsPanning(false);
          setHoveredMunId(null);
        }}
      >
        {/* Top-Left Stage Stack: Title + Legenda (bottom sheet on phones) */}
        <div className="absolute z-10 left-3 bottom-3 sm:top-4 sm:bottom-auto sm:left-4 flex flex-col gap-2.5 max-w-[calc(100%_-_1.5rem)] sm:max-w-[310px] max-h-[40dvh] overflow-y-auto overscroll-contain sm:max-h-none sm:overflow-visible pointer-events-none">
          {/* Title Box */}
          <div className="hidden sm:block bg-white/95 backdrop-blur-xs border border-slate-200 rounded-md px-3.5 py-2 shadow-xs">
            <h1 className="text-sm font-semibold text-slate-900">
              Estado de Sergipe — Visão Geral
            </h1>
            <p className="text-xs text-slate-500">
              Clique em um município no mapa para abrir suas estações e captações
            </p>
          </div>

          {/* Legenda do Levantamento inside Map Stage */}
          <div
            className="pointer-events-auto bg-white/95 backdrop-blur-xs border border-slate-200 rounded-md p-3.5 shadow-xs"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-900 tracking-tight">
                Legenda do Levantamento
              </h2>
              <div className="flex items-center gap-2">
                {activeFilter && (
                  <button
                    type="button"
                    onClick={() => setActiveFilter(null)}
                    className="text-[11px] font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={legendExpanded}
                  onClick={() => setLegendExpanded((prev) => !prev)}
                  title={legendExpanded ? 'Recolher legenda' : 'Expandir legenda'}
                  className="h-11 w-11 -m-2 grid place-items-center text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                >
                  {legendExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {legendExpanded && (
              <div className="mt-2.5 space-y-0.5">
                {POINT_TYPE_ORDER.map((type) => {
                    const cfg = POINT_TYPE_CONFIG[type];
                    const count = stateTotals[type];
                    const isSelected = activeFilter === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setActiveFilter(isSelected ? null : type)}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-2.5 min-h-11 active:bg-slate-100 rounded-md text-left text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-slate-100 text-slate-900 font-medium ring-1 ring-slate-300'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <LegendColorSwatch type={type} />
                          <span className="truncate">{cfg.legendLabel}</span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                          {count}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        </div>

        {/* Top-Right Controls: Zoom + Layer Switcher */}
        <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-md p-1 shadow-xs">
            <button
              type="button"
              onClick={handleZoomIn}
              title="Aproximar"
              className="h-11 w-11 sm:h-9 sm:w-9 grid place-items-center text-slate-700 hover:bg-slate-100 rounded transition-colors cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              title="Afastar"
              className="h-11 w-11 sm:h-9 sm:w-9 grid place-items-center text-slate-700 hover:bg-slate-100 rounded transition-colors cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              title="Ajustar mapa à tela"
              className="h-11 w-11 sm:h-9 sm:w-9 grid place-items-center text-slate-700 hover:bg-slate-100 rounded transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <MapLayerSwitcher value={mapLayer} onChange={onChangeMapLayer} />
        </div>

        {/* Map Canvas: Clean Vector SVG or Leaflet Streets / Satellite */}
        {mapLayer === 'clean' ? (
          <svg
            viewBox={`0 0 ${projection.width} ${projection.height}`}
            className="w-full h-full"
            role="img"
            aria-label="Mapa interativo dos municípios do estado de Sergipe"
          >
            <g
              transform={`translate(${pan.x}, ${pan.y}) translate(${projection.width / 2}, ${projection.height / 2}) scale(${zoom}) translate(${-projection.width / 2}, ${-projection.height / 2})`}
            >
              {/* Municipality Polygons */}
              {munPaths.map(({ mun, d }) => {
                const c = countsByMun[mun.id];
                const matchesFilter = !activeFilter || c[activeFilter] > 0;
                const isHovered = hoveredMunId === mun.id;

                let fill = '#FFFFFF';
                if (isHovered) {
                  fill = '#E0F2FE';
                } else if (activeFilter && matchesFilter) {
                  fill = '#F8FAFC';
                } else if (activeFilter && !matchesFilter) {
                  fill = '#F1F5F9';
                }

                return (
                  <path
                    key={mun.id}
                    d={d}
                    fill={fill}
                    fillOpacity={activeFilter && !matchesFilter ? 0.55 : 1}
                    stroke={isHovered ? '#0F172A' : '#475569'}
                    strokeWidth={(isHovered ? 1.5 : 0.75) / Math.sqrt(zoom)}
                    strokeLinejoin="round"
                    className="cursor-pointer transition-colors duration-100"
                    onMouseEnter={() => setHoveredMunId(mun.id)}
                    onClick={() => onSelectMunicipality(mun.id)}
                  />
                );
              })}

              {/* 4-Quadrant Summary Circle Icons (PDF Page 1 standard) */}
              {munPaths.map(({ mun, cx, cy }) => {
                const c = countsByMun[mun.id];
                const total =
                  c.ETA + c.UD + c.CAPTACAO_SUPERFICIAL + c.CAPTACAO_SUBTERRANEA;
                const matchesFilter = !activeFilter || c[activeFilter] > 0;
                const isHovered = hoveredMunId === mun.id;

                // Municipalities without any point get no summary icon at all.
                if (total === 0) return null;

                if (activeFilter && !matchesFilter && !isHovered) {
                  return (
                    <circle
                      key={`dim-${mun.id}`}
                      cx={cx}
                      cy={cy}
                      r={3 / Math.sqrt(zoom)}
                      fill="#94A3B8"
                      fillOpacity={0.35}
                      className="pointer-events-none"
                    />
                  );
                }

                return (
                  <QuadrantSummaryIcon
                    key={`q-${mun.id}`}
                    cx={cx}
                    cy={cy}
                    r={11.5 / Math.pow(zoom, 0.72)}
                    counts={c}
                    highlightAll={true}
                    isHovered={isHovered}
                    activeFilter={activeFilter}
                  />
                );
              })}
            </g>
          </svg>
        ) : (
          <LeafletStateMap
            ref={leafletRef}
            mapLayer={mapLayer}
            municipalities={municipalities}
            countsByMun={countsByMun}
            activeFilter={activeFilter}
            hoveredMunId={hoveredMunId}
            onHoverChange={(munId, pos) => {
              setHoveredMunId(munId);
              if (pos) setMousePos(pos);
            }}
            onSelectMunicipality={onSelectMunicipality}
          />
        )}

        {/* Floating Hover Tooltip (pointer devices only) */}
        {hoveredMun && !isPanning && canHover && (
          <div
            ref={tooltipRef}
            className="pointer-events-none absolute z-20 bg-slate-900 text-white rounded-md px-3.5 py-2.5 shadow-lg"
            style={{
              left: tooltipLeft,
              top: tooltipTop,
              maxWidth: 'min(260px, calc(100% - 16px))',
            }}
          >
            <div className="text-sm font-semibold leading-snug">
              {hoveredMun.name}
            </div>
            <div className="text-[11px] text-slate-300 mb-2">
              {hoveredMun.microrregiao} · {hoveredMun.mesorregiao}
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular-nums border-t border-slate-700/80 pt-1.5">
              {POINT_TYPE_ORDER.map((t) => (
                <div key={t} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <span
                      className="w-2 h-2 rounded-[1px]"
                      style={{ backgroundColor: POINT_TYPE_CONFIG[t].page1Color }}
                    />
                    {t === 'ETA'
                      ? 'ETA'
                      : t === 'UD'
                      ? 'UD'
                      : t === 'CAPTACAO_SUPERFICIAL'
                      ? 'Sup.'
                      : 'Poço'}
                  </span>
                  <span className="font-mono font-medium text-white">
                    {countsByMun[hoveredMun.id][t]}
                  </span>
                </div>
              ))}
            </div>
            {hoveredMunIgua && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-300 tabular-nums">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${IGUA_STATUS_STYLES[hoveredMunIgua.worstStatus].dot}`}
                  aria-hidden="true"
                />
                {hoveredMunIgua.devices}{' '}
                {hoveredMunIgua.devices === 1 ? 'medidor Iguá' : 'medidores Iguá'}{' '}
                monitorando
              </div>
            )}
            <div className="mt-2 text-[11px] text-sky-300 flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              Clique para abrir o município
            </div>
          </div>
        )}

        {/* Cartographic Scale & North Arrow (PDF Page 1 Metadata) */}
        <div className="pointer-events-none absolute bottom-4 right-4 z-10 bg-white/95 border border-slate-200 rounded-md px-3.5 py-2.5 text-slate-700 shadow-xs hidden sm:flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-3">
            <svg width="20" height="24" viewBox="0 0 20 24" aria-hidden="true">
              <polygon points="10,2 15,19 10,15 5,19" fill="#0F172A" />
              <text
                x="10"
                y="23.5"
                textAnchor="middle"
                fontSize="6"
                fontWeight="700"
                fill="#0F172A"
              >
                N
              </text>
            </svg>
            <div className="flex flex-col">
              <div className="flex items-center text-[10px] font-mono tabular-nums text-slate-600 justify-between w-28">
                <span>0</span>
                <span>10</span>
                <span>20 km</span>
              </div>
              <div className="w-28 h-1.5 flex border border-slate-800 mt-0.5">
                <div className="flex-1 bg-slate-900" />
                <div className="flex-1 bg-white" />
                <div className="flex-1 bg-slate-900" />
                <div className="flex-1 bg-white" />
              </div>
            </div>
          </div>
          <div className="text-[10px] font-mono text-slate-500 tabular-nums">
            {projectionText}
          </div>
        </div>
      </div>
    </div>
  );
};
