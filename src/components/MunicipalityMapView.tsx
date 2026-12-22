import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Eye,
  EyeOff,
  MapPin,
  Move,
  Search,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Droplets,
  RadioTower,
  X,
} from 'lucide-react';
import {
  AppMode,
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
  formatCoord,
  getMunicipalityBounds,
} from '../utils/geo';
import { StationMarkerIcon } from './StationIcons';
import { MapLayerSwitcher } from './MapLayerSwitcher';
import { LeafletMapHandle, LeafletMunicipalityMap } from './LeafletMapLayers';
import { useIguaMonitor } from '../context/IguaMonitorContext';
import {
  IGUA_STATUS_LABELS,
  IGUA_STATUS_STYLES,
  worstIguaStatus,
} from '../lib/igua';
import { formatM3h } from '../lib/waterPoints';

interface MunicipalityMapViewProps {
  municipality: Municipality;
  points: WaterPoint[];
  selectedPointId: string | null;
  mode: AppMode;
  repositioningPointId: string | null;
  mapLayer: MapBaseLayer;
  onChangeMapLayer: (layer: MapBaseLayer) => void;
  onBackToState: () => void;
  onSelectPoint: (pointId: string | null) => void;
  onAddPointAt: (type: PointType, lon: number, lat: number) => void;
  onMovePoint: (pointId: string, lon: number, lat: number) => void;
  onCancelReposition: () => void;
  onUpdateMunicipalityNotes: (municipalityId: string, notes: string) => void;
}

type IguaPointFilter = 'flow' | 'meter';

export const MunicipalityMapView: React.FC<MunicipalityMapViewProps> = ({
  municipality,
  points,
  selectedPointId,
  mode,
  repositioningPointId,
  mapLayer,
  onChangeMapLayer,
  onBackToState,
  onSelectPoint,
  onAddPointAt,
  onMovePoint,
  onCancelReposition,
  onUpdateMunicipalityNotes,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const leafletRef = useRef<LeafletMapHandle | null>(null);
  const iguaMonitor = useIguaMonitor();
  const {
    configured: iguaConfigured,
    getDevicesForPoint: getIguaDevicesForPoint,
    getPointFlow: getIguaPointFlow,
  } = iguaMonitor;

  const [pointSearch, setPointSearch] = useState('');
  const [iguaFilter, setIguaFilter] = useState<IguaPointFilter | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [legendExpanded, setLegendExpanded] = useState(() =>
    typeof window === 'undefined'
      ? true
      : window.matchMedia('(min-width: 768px)').matches
  );
  const [visibleTypes, setVisibleTypes] = useState<Record<PointType, boolean>>({
    ETA: true,
    UD: true,
    CAPTACAO_SUPERFICIAL: true,
    CAPTACAO_SUBTERRANEA: true,
  });
  const [showSede, setShowSede] = useState(true);
  const [hoveredPointId, setHoveredPointId] = useState<string | null>(null);
  const [addingType, setAddingType] = useState<PointType | null>(null);
  const [draggingPointId, setDraggingPointId] = useState<string | null>(null);

  const [zoom, setZoom] = useState(1);
  const [leafletZoomPercent, setLeafletZoomPercent] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  // Ensure default display is always "Mostrar todos" when opening a municipality
  useEffect(() => {
    setVisibleTypes({
      ETA: true,
      UD: true,
      CAPTACAO_SUPERFICIAL: true,
      CAPTACAO_SUBTERRANEA: true,
    });
    setShowSede(true);
    setPointSearch('');
    setIguaFilter(null);
    setHoveredPointId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [municipality.id]);

  const showAllLayers = () => {
    setVisibleTypes({
      ETA: true,
      UD: true,
      CAPTACAO_SUPERFICIAL: true,
      CAPTACAO_SUBTERRANEA: true,
    });
    setShowSede(true);
  };

  const hideAllLayers = () => {
    setVisibleTypes({
      ETA: false,
      UD: false,
      CAPTACAO_SUPERFICIAL: false,
      CAPTACAO_SUBTERRANEA: false,
    });
    setShowSede(false);
  };

  const allVisible =
    POINT_TYPE_ORDER.every((t) => visibleTypes[t]) && showSede;
  const allHidden =
    POINT_TYPE_ORDER.every((t) => !visibleTypes[t]) && !showSede;

  const projection = useMemo(() => {
    const bounds = getMunicipalityBounds(municipality, points);
    return createProjectionFromBounds(bounds, 960, 800, 72);
  }, [municipality, points]);

  const municipalityPathD = useMemo(
    () => buildMunicipalityPathD(municipality.polygons, projection.toSvg),
    [municipality, projection]
  );

  const sedeSvg = useMemo(
    () => projection.toSvg(municipality.sede[0], municipality.sede[1]),
    [municipality, projection]
  );

  const countsByType = useMemo(() => {
    const c: Record<PointType, number> = {
      ETA: 0,
      UD: 0,
      CAPTACAO_SUPERFICIAL: 0,
      CAPTACAO_SUBTERRANEA: 0,
    };
    for (const p of points) {
      c[p.type] += 1;
    }
    return c;
  }, [points]);

  const visiblePoints = useMemo(
    () => points.filter((p) => visibleTypes[p.type]),
    [points, visibleTypes]
  );

  const iguaPointIds = useMemo(() => {
    const withMeter = new Set<string>();
    const withFlow = new Set<string>();
    for (const p of visiblePoints) {
      if (getIguaDevicesForPoint(p.id).length === 0) continue;
      withMeter.add(p.id);
      if (getIguaPointFlow(p.id) !== null) withFlow.add(p.id);
    }
    return { withMeter, withFlow };
  }, [visiblePoints, getIguaDevicesForPoint, getIguaPointFlow]);

  const filteredSidebarPoints = useMemo(() => {
    const q = pointSearch.trim().toLowerCase();
    return visiblePoints.filter((p) => {
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.officialId && p.officialId.toLowerCase().includes(q)) ||
        p.code.toLowerCase().includes(q) ||
        p.status.toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (!iguaFilter) return true;
      return iguaFilter === 'meter'
        ? iguaPointIds.withMeter.has(p.id)
        : iguaPointIds.withFlow.has(p.id);
    });
  }, [visiblePoints, pointSearch, iguaFilter, iguaPointIds]);

  const hasActivePointFilters = Boolean(pointSearch.trim() || iguaFilter);
  const clearPointFilters = () => {
    setPointSearch('');
    setIguaFilter(null);
  };

  const placedMarkers = useMemo(() => {
    const threshold = 14 / zoom;
    const clusters: {
      anchorX: number;
      anchorY: number;
      items: { pt: WaterPoint; px: number; py: number }[];
    }[] = [];

    for (const pt of visiblePoints) {
      const [px, py] = projection.toSvg(pt.lon, pt.lat);
      const match = clusters.find(
        (c) => Math.hypot(c.anchorX - px, c.anchorY - py) <= threshold
      );
      if (match) {
        match.items.push({ pt, px, py });
      } else {
        clusters.push({ anchorX: px, anchorY: py, items: [{ pt, px, py }] });
      }
    }

    const result: {
      pt: WaterPoint;
      anchorX: number;
      anchorY: number;
      displayX: number;
      displayY: number;
      isClustered: boolean;
    }[] = [];

    for (const cl of clusters) {
      const n = cl.items.length;
      if (n === 1) {
        const { pt, px, py } = cl.items[0];
        result.push({
          pt,
          anchorX: px,
          anchorY: py,
          displayX: px,
          displayY: py,
          isClustered: false,
        });
      } else {
        const avgX = cl.items.reduce((acc, it) => acc + it.px, 0) / n;
        const avgY = cl.items.reduce((acc, it) => acc + it.py, 0) / n;
        const radius = (n === 2 ? 15 : 18) / zoom;
        cl.items.forEach(({ pt }, idx) => {
          const angle = (2 * Math.PI * idx) / n - Math.PI / 2;
          result.push({
            pt,
            anchorX: avgX,
            anchorY: avgY,
            displayX: avgX + Math.cos(angle) * radius,
            displayY: avgY + Math.sin(angle) * radius,
            isClustered: true,
          });
        });
      }
    }
    return result;
  }, [visiblePoints, projection, zoom]);

  const activeCoordPoint = useMemo(() => {
    const targetId = hoveredPointId || selectedPointId;
    if (!targetId) return null;
    return points.find((p) => p.id === targetId) || null;
  }, [points, hoveredPointId, selectedPointId]);

  const clientToLonLat = (clientX: number, clientY: number): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const scaleX = projection.width / rect.width;
    const scaleY = projection.height / rect.height;
    const scaleUniform = Math.max(scaleX, scaleY);
    const renderedW = projection.width / scaleUniform;
    const renderedH = projection.height / scaleUniform;
    const padX = (rect.width - renderedW) / 2;
    const padY = (rect.height - renderedH) / 2;

    const vbX = (clientX - rect.left - padX) * scaleUniform;
    const vbY = (clientY - rect.top - padY) * scaleUniform;

    const cx = projection.width / 2;
    const cy = projection.height / 2;
    const mapX = (vbX - pan.x - cx) / zoom + cx;
    const mapY = (vbY - pan.y - cy) / zoom + cy;

    return projection.toLonLat(mapX, mapY);
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (mode === 'edit' && addingType) {
      const coords = clientToLonLat(e.clientX, e.clientY);
      if (coords) {
        onAddPointAt(addingType, coords[0], coords[1]);
        setAddingType(null);
      }
      return;
    }
    if (mode === 'edit' && repositioningPointId) {
      const coords = clientToLonLat(e.clientX, e.clientY);
      if (coords) {
        onMovePoint(repositioningPointId, coords[0], coords[1]);
      }
      return;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (mapLayer !== 'clean') return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    setZoom((z) => Math.min(10, Math.max(0.8, Number((z * factor).toFixed(2)))));
  };

  const handleContainerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mapLayer !== 'clean' || addingType || repositioningPointId || draggingPointId) {
      return;
    }
    setIsPanning(true);
    setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleContainerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mapLayer !== 'clean') return;
    if (draggingPointId && mode === 'edit') {
      const coords = clientToLonLat(e.clientX, e.clientY);
      if (coords) {
        onMovePoint(draggingPointId, coords[0], coords[1]);
      }
      return;
    }
    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
    }
  };

  const handleContainerMouseUp = () => {
    setIsPanning(false);
    setDraggingPointId(null);
  };

  const handleZoomIn = () => {
    if (mapLayer !== 'clean') {
      leafletRef.current?.zoomIn();
    } else {
      setZoom((z) => Math.min(10, Number((z * 1.3).toFixed(2))));
    }
  };

  const handleZoomOut = () => {
    if (mapLayer !== 'clean') {
      leafletRef.current?.zoomOut();
    } else {
      setZoom((z) => Math.max(0.8, Number((z * 0.77).toFixed(2))));
    }
  };

  const resetZoom = () => {
    if (mapLayer !== 'clean') {
      leafletRef.current?.resetView();
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  const toggleType = (type: PointType) => {
    setVisibleTypes((prev) => ({ ...prev, [type]: !prev[type] }));
  };

  const graticule = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const lonStep = Math.max(0.02, Number(((projection.maxLon - projection.minLon) / 4).toFixed(2)));
    const latStep = Math.max(0.02, Number(((projection.maxLat - projection.minLat) / 4).toFixed(2)));

    const startLon = Math.floor(projection.minLon / lonStep) * lonStep;
    for (let lon = startLon; lon <= projection.maxLon + lonStep; lon += lonStep) {
      const [x] = projection.toSvg(lon, projection.maxLat);
      lines.push({ x1: x, y1: 0, x2: x, y2: projection.height });
    }
    const startLat = Math.floor(projection.minLat / latStep) * latStep;
    for (let lat = startLat; lat <= projection.maxLat + latStep; lat += latStep) {
      const [, y] = projection.toSvg(projection.minLon, lat);
      lines.push({ x1: 0, y1: y, x2: projection.width, y2: y });
    }
    return lines;
  }, [projection]);

  return (
    <div className="flex flex-1 min-h-0 min-w-0 flex-col lg:flex-row bg-slate-50">
      {/* Left Sidebar: Standardized directory & point actions */}
      <aside className={`w-full lg:w-[300px] xl:w-[320px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 ${selectedPointId ? 'hidden lg:flex' : 'flex'} flex-col min-h-0 max-h-[42dvh] overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible`}>
          <button
            type="button"
            onClick={onBackToState}
            className="lg:hidden inline-flex items-center gap-1.5 min-h-11 mx-2 px-2 text-xs font-medium text-slate-600 hover:text-slate-900  cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao mapa de Sergipe
          </button>
        <button
          type="button"
          aria-expanded={directoryOpen}
          aria-controls="map-directory"
          onClick={() => setDirectoryOpen((open) => !open)}
          className="lg:hidden flex min-h-11 shrink-0 items-center gap-2 px-4 text-sm font-semibold text-slate-900"
        >
          <span className="truncate">Pontos em {municipality.name}</span>
          <span className="ml-auto text-xs font-mono text-slate-500">{filteredSidebarPoints.length}</span>
          <ChevronDown aria-hidden="true" className={`size-4 shrink-0 ${directoryOpen ? 'rotate-180' : ''}`} />
        </button>
        <div id="map-directory" className={`${directoryOpen ? 'flex' : 'hidden'} lg:flex flex-col min-h-0 lg:flex-1 overflow-y-auto`}>
          <div className="p-4 border-b border-slate-200">
            <button
              type="button"
              onClick={onBackToState}
              className="hidden lg:inline-flex items-center gap-1.5 min-h-11 -mx-2 px-2 text-xs font-medium text-slate-600 hover:text-slate-900 mb-2.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar ao mapa de Sergipe
            </button>

            <div className="hidden lg:flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold text-slate-900">
                Pontos em {municipality.name}
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {filteredSidebarPoints.length}
              </span>
            </div>

            <label htmlFor="point-search" className="sr-only">
              Buscar ponto no município
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="point-search"
                type="text"
                value={pointSearch}
                onChange={(e) => setPointSearch(e.target.value)}
                placeholder="Buscar nome, ID, código ou status..."
                className="w-full pl-9 pr-3 py-2.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
              />
            </div>
            {iguaConfigured && (
              <div
                role="group"
                aria-label="Filtros rápidos Iguá"
                className="mt-2.5 flex flex-wrap gap-1.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    setIguaFilter((prev) => (prev === 'meter' ? null : 'meter'))
                  }
                  aria-pressed={iguaFilter === 'meter'}
                  aria-label={
                    iguaMonitor.loading
                      ? 'Com medidor Iguá'
                      : `Com medidor Iguá: ${iguaPointIds.withMeter.size} ${
                          iguaPointIds.withMeter.size === 1 ? 'ponto' : 'pontos'
                        }`
                  }
                  title="Pontos ligados a ao menos um medidor Iguá"
                  className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    iguaFilter === 'meter'
                      ? 'border-sky-300 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <RadioTower className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Com medidor Iguá</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-80">
                    {iguaMonitor.loading ? '…' : iguaPointIds.withMeter.size}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setIguaFilter((prev) => (prev === 'flow' ? null : 'flow'))
                  }
                  aria-pressed={iguaFilter === 'flow'}
                  aria-label={
                    iguaMonitor.loading
                      ? 'Com vazão Iguá'
                      : `Com vazão Iguá: ${iguaPointIds.withFlow.size} ${
                          iguaPointIds.withFlow.size === 1 ? 'ponto' : 'pontos'
                        }`
                  }
                  title="Pontos com medidor Iguá e leitura de vazão disponível"
                  className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    iguaFilter === 'flow'
                      ? 'border-sky-300 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Droplets className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Com vazão Iguá</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-80">
                    {iguaMonitor.loading ? '…' : iguaPointIds.withFlow.size}
                  </span>
                </button>
              </div>
            )}
            {hasActivePointFilters && (
              <button
                type="button"
                onClick={clearPointFilters}
                className="mt-1.5 inline-flex min-h-11 sm:min-h-9 items-center gap-1 text-[11px] font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                Limpar filtros
              </button>
            )}
          </div>

          {/* Add Point Controls (Edit Mode only) */}
          {mode === 'edit' && (
            <div className="p-4 border-b border-slate-200 bg-amber-50/40">
              <div className="text-xs font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-amber-700" />
                Adicionar novo ponto no mapa
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {POINT_TYPE_ORDER.map((type) => {
                  const isActive = addingType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setAddingType(isActive ? null : type)}
                      className={`flex items-center gap-1.5 min-h-11 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <StationMarkerIcon type={type} size={15} />
                      <span className="truncate">
                        {type === 'ETA'
                          ? 'ETA'
                          : type === 'UD'
                          ? 'UD'
                          : type === 'CAPTACAO_SUPERFICIAL'
                          ? 'Cap. Sup.'
                          : 'Poço'}
                      </span>
                    </button>
                  );
                })}
              </div>
              {addingType && (
                <p className="mt-2 text-[11px] text-amber-900 leading-snug">
                  Clique no local desejado dentro do mapa de {municipality.name} para posicionar o novo ponto.
                </p>
              )}
            </div>
          )}

          {/* List of Points in this Municipality */}
          <div className="lg:flex-1 lg:overflow-y-auto divide-y divide-slate-100">
            {filteredSidebarPoints.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-xs text-slate-500 leading-relaxed">
                  Nenhuma unidade local encontrada para os filtros atuais.
                </p>
                {hasActivePointFilters && (
                  <button
                    type="button"
                    onClick={clearPointFilters}
                    className="mt-1 inline-flex min-h-11 sm:min-h-9 items-center gap-1 px-2 text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Limpar filtros
                  </button>
                )}
                {mode === 'edit' && (
                  <p className="text-xs text-amber-700 mt-2">
                    Use os botões acima para adicionar um novo ponto no mapa.
                  </p>
                )}
              </div>
            ) : (
              filteredSidebarPoints.map((pt) => {
                const isSelected = pt.id === selectedPointId;
                const links = iguaMonitor.getDevicesForPoint(pt.id);
                const flowSum = links.length > 0 ? iguaMonitor.getPointFlow(pt.id) : null;
                const worstStatus =
                  links.length > 0
                    ? worstIguaStatus(links.map((link) => link.status))
                    : null;
                const hasDivergentType = links.some((link) => link.typeDivergent);
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => onSelectPoint(pt.id)}
                    onMouseEnter={() => setHoveredPointId(pt.id)}
                    onMouseLeave={() => setHoveredPointId(null)}
                    className={`w-full px-5 py-2.5 min-h-12 active:bg-slate-100 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-sky-50 text-slate-900'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <StationMarkerIcon
                      type={pt.type}
                      size={20}
                      selected={isSelected}
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {pt.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate tabular-nums">
                        {pt.officialId ? `ID ${pt.officialId} · ` : ''}
                        {pt.status}
                        {pt.flowRate ? ` · ${pt.flowRate}` : ''}
                      </div>
                    </div>
                    {worstStatus && (
                      <span
                        className="shrink-0 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 tabular-nums"
                        title={`${links.length} ${
                          links.length === 1 ? 'medidor Iguá' : 'medidores Iguá'
                        } · ${IGUA_STATUS_LABELS[worstStatus]}${
                          hasDivergentType
                            ? ' · tipo divergente entre as bases'
                            : ''
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${IGUA_STATUS_STYLES[worstStatus].dot}`}
                          aria-hidden="true"
                        />
                        <span className="sr-only">
                          Monitoramento Iguá:{' '}
                        </span>
                        {flowSum !== null ? formatM3h(flowSum) : 'sem leitura'}
                        {hasDivergentType && (
                          <AlertTriangle
                            className="w-3 h-3 shrink-0 text-amber-600"
                            aria-hidden="true"
                          />
                        )}
                        <span className="sr-only">
                          {' '}
                          · {IGUA_STATUS_LABELS[worstStatus]}
                          {hasDivergentType
                            ? ' · tipo divergente entre as bases'
                            : ''}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Isolated Municipality Map Viewport */}
      <div
        className={`flex-1 min-w-0 relative overflow-hidden bg-white select-none ${
          mapLayer === 'clean'
            ? addingType || repositioningPointId
              ? 'cursor-crosshair'
              : isPanning
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : ''
        }`}
        onWheel={handleWheel}
        onMouseDown={handleContainerMouseDown}
        onMouseMove={handleContainerMouseMove}
        onMouseUp={handleContainerMouseUp}
        onMouseLeave={handleContainerMouseUp}
      >
        {/* Stage Stack: Title + Layers (bottom sheet on phones) */}
        <div className="absolute z-20 left-3 bottom-3 sm:top-4 sm:bottom-auto sm:left-4 flex flex-col gap-2.5 max-w-[calc(100%_-_1.5rem)] sm:max-w-[310px] max-h-[45dvh] overflow-y-auto overscroll-contain sm:max-h-none sm:overflow-visible pointer-events-none">
          {/* Municipality Title Card */}
          <div className="hidden sm:block bg-white/95 backdrop-blur-xs border border-slate-200 rounded-md px-3.5 py-2 shadow-xs">
            <h1 className="text-sm font-semibold text-slate-900 leading-snug">
              {municipality.name}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {addingType
                ? `Modo de inserção: clique no mapa para adicionar ${POINT_TYPE_CONFIG[addingType].shortLabel}`
                : repositioningPointId
                ? 'Clique no mapa para definir a nova posição do ponto'
                : 'Clique em qualquer ícone para abrir os detalhes na barra lateral'}
            </p>
          </div>

          {/* Municipality Layers, Icons & Summary Box inside Stage */}
          <div
            className="pointer-events-auto bg-white/95 backdrop-blur-xs border border-slate-200 rounded-md p-3.5 shadow-xs"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-900 tracking-tight">
                Camadas e Ícones do Município
              </h2>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {points.length}
                </span>
                <button
                  type="button"
                  aria-expanded={legendExpanded}
                  onClick={() => setLegendExpanded((prev) => !prev)}
                  title={legendExpanded ? 'Recolher resumo' : 'Expandir resumo'}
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
              <div className="mt-2.5 space-y-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={showAllLayers}
                    className={`px-2.5 min-h-11 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                      allVisible
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Mostrar todos
                  </button>
                  <button
                    type="button"
                    onClick={hideAllLayers}
                    className={`px-2.5 min-h-11 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                      allHidden
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Ocultar todos
                  </button>
                </div>

                <div className="space-y-0.5">
                  {POINT_TYPE_ORDER.map((type) => {
                    const cfg = POINT_TYPE_CONFIG[type];
                    const active = visibleTypes[type];
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => toggleType(type)}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-2.5 min-h-11 active:bg-slate-50 rounded-md text-xs transition-colors cursor-pointer ${
                          active
                            ? 'text-slate-800 hover:bg-slate-50'
                            : 'text-slate-400 bg-slate-50/50'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <StationMarkerIcon type={type} size={17} />
                          <span className="truncate">{cfg.shortLabel}</span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[11px] tabular-nums text-slate-500">
                            {countsByType[type]}
                          </span>
                          {active ? (
                            <Eye className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-slate-300" />
                          )}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setShowSede((s) => !s)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-2.5 min-h-11 active:bg-slate-50 rounded-md text-xs transition-colors cursor-pointer ${
                      showSede ? 'text-slate-800 hover:bg-slate-50' : 'text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-[17px] h-[17px] flex items-center justify-center">
                        <span className="w-2.5 h-2.5 rounded-full bg-white border-2 border-slate-800 inline-block" />
                      </span>
                      <span>Sede Municipal</span>
                    </span>
                    {showSede ? (
                      <Eye className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-300" />
                    )}
                  </button>
                </div>

                {/* Municipality Summary Notes inside Stage Card */}
                {(mode === 'edit' || municipality.notes) && (
                  <div className="pt-2.5 border-t border-slate-100">
                    <label
                      htmlFor="mun-notes"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Resumo / Observações do Município
                    </label>
                    {mode === 'edit' ? (
                      <textarea
                        id="mun-notes"
                        rows={2}
                        value={municipality.notes}
                        onChange={(e) =>
                          onUpdateMunicipalityNotes(municipality.id, e.target.value)
                        }
                        placeholder="Ex.: Abastecido pela Adutora do Agreste / sistemas locais..."
                        className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
                      />
                    ) : (
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {municipality.notes}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {repositioningPointId && (
            <button
              type="button"
              onClick={onCancelReposition}
              onMouseDown={(e) => e.stopPropagation()}
              className="pointer-events-auto self-start inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md shadow-xs hover:bg-slate-800 cursor-pointer"
            >
              <Move className="w-3.5 h-3.5" />
              Cancelar reposicionamento
            </button>
          )}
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
              onClick={resetZoom}
              title="Centralizar município"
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
            ref={svgRef}
            viewBox={`0 0 ${projection.width} ${projection.height}`}
            className="w-full h-full"
            onClick={handleSvgClick}
            role="img"
            aria-label={`Mapa detalhado do município de ${municipality.name}`}
          >
          <g
            transform={`translate(${pan.x}, ${pan.y}) translate(${projection.width / 2}, ${projection.height / 2}) scale(${zoom}) translate(${-projection.width / 2}, ${-projection.height / 2})`}
          >
            {/* Subtle Coordinate Graticule */}
            {graticule.map((line, idx) => (
              <line
                key={idx}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke="#F1F5F9"
                strokeWidth={1 / zoom}
              />
            ))}

            {/* Isolated Municipality Polygon */}
            <path
              d={municipalityPathD}
              fill="#F8FAFC"
              stroke="#334155"
              strokeWidth={1.8 / zoom}
              strokeLinejoin="round"
            />

            {/* Sede Municipal */}
            {showSede && (
              <g transform={`translate(${sedeSvg[0]}, ${sedeSvg[1]})`}>
                <circle
                  r={5.5 / zoom}
                  fill="#FFFFFF"
                  stroke="#0F172A"
                  strokeWidth={2 / zoom}
                />
                <circle r={2 / zoom} fill="#0F172A" />
                <text
                  x={8 / zoom}
                  y={3 / zoom}
                  fontSize={12 / zoom}
                  fontWeight={600}
                  fill="#0F172A"
                  className="pointer-events-none select-none"
                  style={{
                    paintOrder: 'stroke',
                    stroke: '#ffffff',
                    strokeWidth: `${3 / zoom}px`,
                  }}
                >
                  {municipality.name} (Sede)
                </text>
              </g>
            )}

            {/* Leader lines and exact coordinate pins for co-located markers */}
            {placedMarkers
              .filter((m) => m.isClustered)
              .map((m) => (
                <g key={`pin-${m.pt.id}`} className="pointer-events-none">
                  <line
                    x1={m.anchorX}
                    y1={m.anchorY}
                    x2={m.displayX}
                    y2={m.displayY}
                    stroke="#475569"
                    strokeWidth={1.1 / zoom}
                  />
                  <circle
                    cx={m.anchorX}
                    cy={m.anchorY}
                    r={2.5 / zoom}
                    fill="#0F172A"
                    stroke="#FFFFFF"
                    strokeWidth={0.9 / zoom}
                  />
                </g>
              ))}

            {/* Point Icons in their Exact Locations */}
            {placedMarkers.map(({ pt, displayX, displayY }) => {
              const isSelected = pt.id === selectedPointId;
              const isHovered = pt.id === hoveredPointId;
              const iconSize = (isSelected ? 30 : isHovered ? 27 : 24) / zoom;

              return (
                <g
                  key={pt.id}
                  transform={`translate(${displayX}, ${displayY})`}
                  className={
                    mode === 'edit' && !addingType && !repositioningPointId
                      ? 'cursor-grab active:cursor-grabbing'
                      : 'cursor-pointer'
                  }
                  onMouseEnter={() => setHoveredPointId(pt.id)}
                  onMouseLeave={() => setHoveredPointId(null)}
                  onMouseDown={(e) => {
                    if (mode === 'edit' && !addingType && !repositioningPointId) {
                      e.stopPropagation();
                      setDraggingPointId(pt.id);
                      onSelectPoint(pt.id);
                    }
                  }}
                  onClick={(e) => {
                    if (addingType || repositioningPointId) return;
                    e.stopPropagation();
                    onSelectPoint(pt.id);
                  }}
                >
                  <circle r={22 / zoom} fill="transparent" />

                  <g transform={`translate(${-iconSize / 2}, ${-iconSize / 2})`}>
                    <StationMarkerIcon
                      type={pt.type}
                      size={iconSize}
                      selected={isSelected}
                    />
                  </g>

                  {(isSelected || isHovered) && (
                    <text
                      x={0}
                      y={-iconSize / 2 - 5 / zoom}
                      textAnchor="middle"
                      fontSize={11.5 / zoom}
                      fontWeight={600}
                      fill="#0F172A"
                      className="pointer-events-none select-none"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#ffffff',
                        strokeWidth: `${3.5 / zoom}px`,
                      }}
                    >
                      {pt.officialId ? `ID ${pt.officialId} · ${pt.name}` : pt.name}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
        ) : (
          <LeafletMunicipalityMap
            ref={leafletRef}
            mapLayer={mapLayer}
            municipality={municipality}
            visiblePoints={visiblePoints}
            allPoints={points}
            showSede={showSede}
            selectedPointId={selectedPointId}
            hoveredPointId={hoveredPointId}
            mode={mode}
            addingType={addingType}
            repositioningPointId={repositioningPointId}
            onHoverPointChange={setHoveredPointId}
            onSelectPoint={onSelectPoint}
            onAddPointAt={onAddPointAt}
            onClearAddingType={() => setAddingType(null)}
            onMovePoint={onMovePoint}
            onZoomPercentChange={setLeafletZoomPercent}
          />
        )}

        {/* Bottom Coordinate Bar */}
        <div className="pointer-events-none absolute bottom-[4.75rem] left-3 right-3 sm:bottom-4 sm:right-auto z-10 bg-white/95 border border-slate-200 rounded-md px-3 py-1.5 text-[11px] font-mono text-slate-600 tabular-nums shadow-xs flex items-center gap-3 truncate">
          {activeCoordPoint ? (
            <span className="hidden sm:flex items-center gap-1 text-slate-800 truncate">
              <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
              <span className="truncate">
                {activeCoordPoint.officialId
                  ? `ID ${activeCoordPoint.officialId}: `
                  : `${activeCoordPoint.name}: `}
                {activeCoordPoint.lat.toFixed(6)}, {activeCoordPoint.lon.toFixed(6)}
              </span>
            </span>
          ) : (
            <span className="hidden sm:flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="truncate">
                Sede: {formatCoord(municipality.sede[1], 'lat')},{' '}
                {formatCoord(municipality.sede[0], 'lon')}
              </span>
            </span>
          )}
          <span className="hidden sm:inline text-slate-300">|</span>
          <span>
            Zoom:{' '}
            {mapLayer === 'clean'
              ? `${Math.round(zoom * 100)}%`
              : `${leafletZoomPercent}%`}
          </span>
        </div>
      </div>
    </div>
  );
};
