import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AppMode,
  MapBaseLayer,
  Municipality,
  PointType,
  WaterPoint,
} from '../types/map';
import { QuadrantSummaryIcon, StationMarkerIcon } from './StationIcons';

export interface LeafletMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
}

function createBaseTileGroup(layer: Exclude<MapBaseLayer, 'clean'>): L.LayerGroup {
  if (layer === 'streets') {
    return L.layerGroup([
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap',
      }),
    ]);
  }

  // Esri World Imagery + Transportation & Place labels overlay
  return L.layerGroup([
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: '&copy; Esri',
      }
    ),
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        opacity: 0.78,
      }
    ),
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        opacity: 0.92,
      }
    ),
  ]);
}

function toLeafletLatLngs(polygons: number[][][][]): L.LatLngExpression[][][] {
  return polygons.map((poly) =>
    poly.map((ring) => ring.map(([lon, lat]) => [lat, lon] as [number, number]))
  );
}

function computeStateBounds(municipalities: Municipality[]): L.LatLngBounds {
  const bounds = L.latLngBounds([]);
  for (const mun of municipalities) {
    for (const poly of mun.polygons) {
      for (const ring of poly) {
        for (const [lon, lat] of ring) {
          bounds.extend([lat, lon]);
        }
      }
    }
  }
  return bounds.isValid() ? bounds : L.latLngBounds([-11.6, -38.3], [-9.5, -36.3]);
}

function computeMunicipalityBounds(
  municipality: Municipality,
  points: WaterPoint[]
): L.LatLngBounds {
  const bounds = L.latLngBounds([]);
  for (const poly of municipality.polygons) {
    for (const ring of poly) {
      for (const [lon, lat] of ring) {
        bounds.extend([lat, lon]);
      }
    }
  }
  for (const pt of points) {
    bounds.extend([pt.lat, pt.lon]);
  }
  bounds.extend([municipality.sede[1], municipality.sede[0]]);
  return bounds.isValid()
    ? bounds
    : L.latLngBounds(
        [municipality.sede[1] - 0.05, municipality.sede[0] - 0.05],
        [municipality.sede[1] + 0.05, municipality.sede[0] + 0.05]
      );
}

function getSummaryBaseRadius(zoom: number): number {
  return zoom >= 11 ? 14 : zoom >= 10 ? 12.5 : zoom <= 8 ? 9.5 : 11;
}

function createSummaryDivIcon(
  counts: Record<PointType, number>,
  isHovered: boolean,
  baseR: number,
  activeFilter: PointType | null
): L.DivIcon {
  const matchesFilter = !activeFilter || counts[activeFilter] > 0;

  let html: string;
  let boxSize = 10;

  if (activeFilter && !matchesFilter && !isHovered) {
    html = `<svg width="10" height="10" viewBox="-5 -5 10 10" style="display:block;overflow:visible;"><circle cx="0" cy="0" r="3" fill="#94A3B8" fill-opacity="0.55" stroke="#ffffff" stroke-width="0.8"/></svg>`;
  } else {
    const r = isHovered ? baseR * 1.22 : baseR;
    boxSize = Math.ceil(r * 2 + 8);
    const half = boxSize / 2;
    const svgInner = renderToStaticMarkup(
      <QuadrantSummaryIcon
        cx={0}
        cy={0}
        r={baseR}
        counts={counts}
        highlightAll={true}
        isHovered={isHovered}
        activeFilter={activeFilter}
      />
    );
    html = `<svg width="${boxSize}" height="${boxSize}" viewBox="${-half} ${-half} ${boxSize} ${boxSize}" style="display:block;overflow:visible;">${svgInner}</svg>`;
  }

  return L.divIcon({
    // Summary markers are purely visual: they must never steal pointer events
    // from the municipality polygons underneath them.
    className: 'pointer-events-none',
    html,
    iconSize: [boxSize, boxSize],
    iconAnchor: [boxSize / 2, boxSize / 2],
  });
}

/* ============================================================================
 * 1. State-wide Leaflet Map (75 municipalities + 4-quadrant summary markers)
 * ========================================================================== */

interface LeafletStateMapProps {
  mapLayer: Exclude<MapBaseLayer, 'clean'>;
  municipalities: Municipality[];
  countsByMun: Record<string, Record<PointType, number>>;
  activeFilter: PointType | null;
  hoveredMunId: string | null;
  onHoverChange: (munId: string | null, pos?: { x: number; y: number }) => void;
  onSelectMunicipality: (munId: string) => void;
}

export const LeafletStateMap = forwardRef<LeafletMapHandle, LeafletStateMapProps>(
  (
    {
      mapLayer,
      municipalities,
      countsByMun,
      activeFilter,
      hoveredMunId,
      onHoverChange,
      onSelectMunicipality,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<L.Map | null>(null);
    const tileGroupRef = useRef<L.LayerGroup | null>(null);
    const polygonLayerRef = useRef<L.LayerGroup | null>(null);
    const markerLayerRef = useRef<L.LayerGroup | null>(null);
    const polygonsByMunRef = useRef<Record<string, L.Polygon>>({});
    const summaryMarkersByMunRef = useRef<Record<string, L.Marker>>({});
    const previousHoveredMunIdRef = useRef<string | null>(null);
    const stateBoundsRef = useRef<L.LatLngBounds | null>(null);

    const [leafletZoom, setLeafletZoom] = useState<number>(9);

    const callbacksRef = useRef({
      onHoverChange,
      onSelectMunicipality,
    });
    callbacksRef.current = { onHoverChange, onSelectMunicipality };

    useImperativeHandle(ref, () => ({
      zoomIn: () => mapRef.current?.zoomIn(),
      zoomOut: () => mapRef.current?.zoomOut(),
      resetView: () => {
        if (mapRef.current && stateBoundsRef.current) {
          mapRef.current.fitBounds(stateBoundsRef.current, { padding: [36, 36] });
        }
      },
    }));

    // Initialize Leaflet map once
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;

      const map = L.map(el, {
        zoomControl: false,
        attributionControl: false,
        minZoom: 7,
        maxZoom: 18,
      });

      L.control
        .attribution({ position: 'bottomleft', prefix: false })
        .addTo(map);

      const polygonGroup = L.layerGroup().addTo(map);
      const markerGroup = L.layerGroup().addTo(map);

      mapRef.current = map;
      polygonLayerRef.current = polygonGroup;
      markerLayerRef.current = markerGroup;

      const initialBounds = computeStateBounds(municipalities);
      stateBoundsRef.current = initialBounds;
      map.fitBounds(initialBounds, { padding: [36, 36], animate: false });
      setLeafletZoom(map.getZoom());

      const handleZoomEnd = () => {
        setLeafletZoom(map.getZoom());
      };

      map.on('zoomend', handleZoomEnd);

      const resizeObserver = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObserver.observe(el);

      return () => {
        resizeObserver.disconnect();
        map.off('zoomend', handleZoomEnd);
        map.remove();
        mapRef.current = null;
        tileGroupRef.current = null;
        polygonLayerRef.current = null;
        markerLayerRef.current = null;
        polygonsByMunRef.current = {};
        summaryMarkersByMunRef.current = {};
        previousHoveredMunIdRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const hoveredMunIdRef = useRef<string | null>(hoveredMunId);
    hoveredMunIdRef.current = hoveredMunId;

    // Switch base tile layer cleanly
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (tileGroupRef.current) {
        map.removeLayer(tileGroupRef.current);
      }
      const nextTiles = createBaseTileGroup(mapLayer);
      nextTiles.addTo(map);
      // Ensure tile layer always sits behind vector polygons
      nextTiles.eachLayer((layer) => {
        if ('bringToBack' in layer && typeof layer.bringToBack === 'function') {
          layer.bringToBack();
        }
      });
      tileGroupRef.current = nextTiles;
    }, [mapLayer]);

    // Build municipality polygons once when dataset loads
    useEffect(() => {
      const polyGroup = polygonLayerRef.current;
      if (!polyGroup) return;

      polyGroup.clearLayers();
      polygonsByMunRef.current = {};
      stateBoundsRef.current = computeStateBounds(municipalities);

      for (const mun of municipalities) {
        const polygon = L.polygon(toLeafletLatLngs(mun.polygons), {
          color: '#334155',
          weight: 1.2,
          fillColor: '#0EA5E9',
          fillOpacity: 0.08,
          lineJoin: 'round',
        });

        polygon.on('mouseover', (e) => {
          callbacksRef.current.onHoverChange(mun.id, {
            x: e.containerPoint.x,
            y: e.containerPoint.y,
          });
        });
        polygon.on('mouseout', () => {
          callbacksRef.current.onHoverChange(null);
        });
        polygon.on('click', () => {
          callbacksRef.current.onSelectMunicipality(mun.id);
        });

        polygon.addTo(polyGroup);
        polygonsByMunRef.current[mun.id] = polygon;
      }
    }, [municipalities]);

    // Update polygon styles without recreating any layer
    useEffect(() => {
      for (const mun of municipalities) {
        const poly = polygonsByMunRef.current[mun.id];
        if (!poly) continue;
        const c = countsByMun[mun.id];
        const matchesFilter = !activeFilter || (c?.[activeFilter] ?? 0) > 0;
        const isHovered = hoveredMunId === mun.id;

        if (mapLayer === 'satellite') {
          poly.setStyle({
            color: isHovered ? '#FFFFFF' : '#E2E8F0',
            weight: isHovered ? 2.4 : 1.3,
            opacity: activeFilter && !matchesFilter && !isHovered ? 0.45 : 0.9,
            fillColor: isHovered
              ? '#38BDF8'
              : activeFilter && !matchesFilter
              ? '#0F172A'
              : '#38BDF8',
            fillOpacity: isHovered
              ? 0.28
              : activeFilter && !matchesFilter
              ? 0.35
              : 0.06,
          });
        } else {
          poly.setStyle({
            color: isHovered ? '#0F172A' : '#334155',
            weight: isHovered ? 2.2 : 1.15,
            opacity: activeFilter && !matchesFilter && !isHovered ? 0.45 : 0.85,
            fillColor: isHovered
              ? '#0284C7'
              : activeFilter && !matchesFilter
              ? '#94A3B8'
              : '#0EA5E9',
            fillOpacity: isHovered
              ? 0.24
              : activeFilter && !matchesFilter
              ? 0.22
              : 0.07,
          });
        }

        if (isHovered) {
          poly.bringToFront();
        }
      }
    }, [municipalities, countsByMun, activeFilter, hoveredMunId, mapLayer]);

    // Create the summary markers only when their data, filter, zoom, or base
    // layer changes. Hover changes are handled by the effect below, so moving
    // the mouse never rebuilds all 75 divIcon markers.
    useEffect(() => {
      const markerGroup = markerLayerRef.current;
      if (!markerGroup) return;

      markerGroup.clearLayers();
      summaryMarkersByMunRef.current = {};

      const baseR = getSummaryBaseRadius(leafletZoom);
      const currentHoveredMunId = hoveredMunIdRef.current;

      for (const mun of municipalities) {
        const c = countsByMun[mun.id];
        if (!c) continue;

        const total =
          c.ETA + c.UD + c.CAPTACAO_SUPERFICIAL + c.CAPTACAO_SUBTERRANEA;
        // No point in this municipality: do not render a summary marker.
        if (total === 0) continue;

        const isHovered = currentHoveredMunId === mun.id;
        const marker = L.marker([mun.centroid[1], mun.centroid[0]], {
          icon: createSummaryDivIcon(c, isHovered, baseR, activeFilter),
          interactive: false,
          zIndexOffset: isHovered ? 500 : 0,
        });
        marker.addTo(markerGroup);
        summaryMarkersByMunRef.current[mun.id] = marker;
      }

      previousHoveredMunIdRef.current = currentHoveredMunId;
    }, [municipalities, countsByMun, activeFilter, mapLayer, leafletZoom]);

    // On hover, restyle only the marker that lost hover and the one that gained it.
    useEffect(() => {
      const previousMunId = previousHoveredMunIdRef.current;
      if (previousMunId === hoveredMunId) return;

      const baseR = getSummaryBaseRadius(leafletZoom);

      const updateMarker = (munId: string, isHovered: boolean) => {
        const marker = summaryMarkersByMunRef.current[munId];
        const c = countsByMun[munId];
        if (!marker || !c) return;

        marker.setIcon(createSummaryDivIcon(c, isHovered, baseR, activeFilter));
        marker.setZIndexOffset(isHovered ? 500 : 0);
      };

      if (previousMunId) updateMarker(previousMunId, false);
      if (hoveredMunId) updateMarker(hoveredMunId, true);

      previousHoveredMunIdRef.current = hoveredMunId;
    }, [hoveredMunId, countsByMun, activeFilter, leafletZoom]);

    return (
      <div
        ref={containerRef}
        className="w-full h-full isolate z-0"
        aria-label="Mapa interativo dos municípios de Sergipe com camadas"
      />
    );
  }
);

LeafletStateMap.displayName = 'LeafletStateMap';

/* ============================================================================
 * 2. Municipality-level Leaflet Map (Boundary, Sede, Co-located Fan-out, Edit)
 * ========================================================================== */

interface LeafletMunicipalityMapProps {
  mapLayer: Exclude<MapBaseLayer, 'clean'>;
  municipality: Municipality;
  visiblePoints: WaterPoint[];
  allPoints: WaterPoint[];
  showSede: boolean;
  selectedPointId: string | null;
  hoveredPointId: string | null;
  mode: AppMode;
  addingType: PointType | null;
  repositioningPointId: string | null;
  onHoverPointChange: (pointId: string | null) => void;
  onSelectPoint: (pointId: string | null) => void;
  onAddPointAt: (type: PointType, lon: number, lat: number) => void;
  onClearAddingType: () => void;
  onMovePoint: (pointId: string, lon: number, lat: number) => void;
  onZoomPercentChange?: (zoomPercent: number) => void;
}

export const LeafletMunicipalityMap = forwardRef<
  LeafletMapHandle,
  LeafletMunicipalityMapProps
>(
  (
    {
      mapLayer,
      municipality,
      visiblePoints,
      allPoints,
      showSede,
      selectedPointId,
      hoveredPointId,
      mode,
      addingType,
      repositioningPointId,
      onHoverPointChange,
      onSelectPoint,
      onAddPointAt,
      onClearAddingType,
      onMovePoint,
      onZoomPercentChange,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<L.Map | null>(null);
    const tileGroupRef = useRef<L.LayerGroup | null>(null);
    const boundaryLayerRef = useRef<L.LayerGroup | null>(null);
    const sedeLayerRef = useRef<L.LayerGroup | null>(null);
    const pointsLayerRef = useRef<L.LayerGroup | null>(null);
    const fitBoundsRef = useRef<L.LatLngBounds | null>(null);
    const baseZoomRef = useRef<number>(12);

    const [leafletZoom, setLeafletZoom] = useState<number>(12);

    const stateRef = useRef({
      mode,
      addingType,
      repositioningPointId,
      onHoverPointChange,
      onSelectPoint,
      onAddPointAt,
      onClearAddingType,
      onMovePoint,
      onZoomPercentChange,
    });
    stateRef.current = {
      mode,
      addingType,
      repositioningPointId,
      onHoverPointChange,
      onSelectPoint,
      onAddPointAt,
      onClearAddingType,
      onMovePoint,
      onZoomPercentChange,
    };

    const reportZoom = (z: number) => {
      setLeafletZoom(z);
      const pct = Math.max(
        25,
        Math.round(Math.pow(2, z - baseZoomRef.current) * 100)
      );
      stateRef.current.onZoomPercentChange?.(pct);
    };

    useImperativeHandle(ref, () => ({
      zoomIn: () => mapRef.current?.zoomIn(),
      zoomOut: () => mapRef.current?.zoomOut(),
      resetView: () => {
        if (mapRef.current && fitBoundsRef.current) {
          mapRef.current.fitBounds(fitBoundsRef.current, { padding: [56, 56] });
          baseZoomRef.current = mapRef.current.getZoom();
          reportZoom(mapRef.current.getZoom());
        }
      },
    }));

    // Initialize Leaflet map once
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;

      const map = L.map(el, {
        zoomControl: false,
        attributionControl: false,
        minZoom: 8,
        maxZoom: 19,
      });

      L.control
        .attribution({ position: 'bottomright', prefix: false })
        .addTo(map);

      const boundaryGroup = L.layerGroup().addTo(map);
      const sedeGroup = L.layerGroup().addTo(map);
      const pointsGroup = L.layerGroup().addTo(map);

      mapRef.current = map;
      boundaryLayerRef.current = boundaryGroup;
      sedeLayerRef.current = sedeGroup;
      pointsLayerRef.current = pointsGroup;

      const initialBounds = computeMunicipalityBounds(municipality, allPoints);
      fitBoundsRef.current = initialBounds;
      map.fitBounds(initialBounds, { padding: [56, 56], animate: false });
      baseZoomRef.current = map.getZoom();
      reportZoom(map.getZoom());

      const handleZoomEnd = () => {
        reportZoom(map.getZoom());
      };

      const handleMapClick = (e: L.LeafletMouseEvent) => {
        const {
          mode: curMode,
          addingType: curAdding,
          repositioningPointId: curReposition,
          onAddPointAt: addFn,
          onClearAddingType: clearFn,
          onMovePoint: moveFn,
        } = stateRef.current;

        const lon = Number(e.latlng.lng.toFixed(6));
        const lat = Number(e.latlng.lat.toFixed(6));

        if (curMode === 'edit' && curAdding) {
          addFn(curAdding, lon, lat);
          clearFn();
          return;
        }
        if (curMode === 'edit' && curReposition) {
          moveFn(curReposition, lon, lat);
        }
      };

      map.on('zoomend', handleZoomEnd);
      map.on('click', handleMapClick);

      const resizeObserver = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObserver.observe(el);

      return () => {
        resizeObserver.disconnect();
        map.off('zoomend', handleZoomEnd);
        map.off('click', handleMapClick);
        map.remove();
        mapRef.current = null;
        tileGroupRef.current = null;
        boundaryLayerRef.current = null;
        sedeLayerRef.current = null;
        pointsLayerRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Re-fit bounds when switching municipality
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const bounds = computeMunicipalityBounds(municipality, allPoints);
      fitBoundsRef.current = bounds;
      map.fitBounds(bounds, { padding: [56, 56], animate: false });
      baseZoomRef.current = map.getZoom();
      reportZoom(map.getZoom());
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [municipality.id]);

    // Update cursor based on add/reposition state
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const container = map.getContainer();
      if (mode === 'edit' && (addingType || repositioningPointId)) {
        container.style.cursor = 'crosshair';
      } else {
        container.style.cursor = '';
      }
    }, [mode, addingType, repositioningPointId]);

    // Switch base tile layer cleanly
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (tileGroupRef.current) {
        map.removeLayer(tileGroupRef.current);
      }
      const nextTiles = createBaseTileGroup(mapLayer);
      nextTiles.addTo(map);
      nextTiles.eachLayer((layer) => {
        if ('bringToBack' in layer && typeof layer.bringToBack === 'function') {
          layer.bringToBack();
        }
      });
      tileGroupRef.current = nextTiles;
    }, [mapLayer]);

    // Draw municipality boundary polygon
    useEffect(() => {
      const boundaryGroup = boundaryLayerRef.current;
      if (!boundaryGroup) return;
      boundaryGroup.clearLayers();

      const poly = L.polygon(toLeafletLatLngs(municipality.polygons), {
        color: mapLayer === 'satellite' ? '#F8FAFC' : '#1E293B',
        weight: mapLayer === 'satellite' ? 2.4 : 2.2,
        opacity: 0.9,
        fillColor: mapLayer === 'satellite' ? '#FFFFFF' : '#0EA5E9',
        fillOpacity: mapLayer === 'satellite' ? 0.05 : 0.06,
        interactive: false,
        lineJoin: 'round',
      });
      poly.addTo(boundaryGroup);
    }, [municipality, mapLayer]);

    // Draw Sede Municipal marker
    useEffect(() => {
      const sedeGroup = sedeLayerRef.current;
      if (!sedeGroup) return;
      sedeGroup.clearLayers();

      if (!showSede) return;

      const textShadow =
        mapLayer === 'satellite'
          ? '0 1px 3px rgba(15,23,42,0.95), 0 0 4px rgba(15,23,42,0.9)'
          : '0 0 3px #ffffff, 0 0 5px #ffffff, 0 1px 2px #ffffff';
      const textColor = mapLayer === 'satellite' ? '#FFFFFF' : '#0F172A';

      const icon = L.divIcon({
        className: '',
        html: `<div style="display:flex;align-items:center;gap:6px;white-space:nowrap;pointer-events:none;">
          <span style="width:12px;height:12px;border-radius:9999px;background:#ffffff;border:2.2px solid #0F172A;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 1px 3px rgba(0,0,0,0.3);flex-shrink:0;">
            <span style="width:4px;height:4px;border-radius:9999px;background:#0F172A;"></span>
          </span>
          <span style="font-size:12px;font-weight:700;color:${textColor};text-shadow:${textShadow};font-family:var(--font-sans);">${municipality.name} (Sede)</span>
        </div>`,
        iconSize: [18, 18],
        iconAnchor: [6, 9],
      });

      L.marker([municipality.sede[1], municipality.sede[0]], {
        icon,
        interactive: false,
      }).addTo(sedeGroup);
    }, [municipality, showSede, mapLayer]);

    // Draw water points with pixel-space co-located fan-out clustering & edit drag support
    useEffect(() => {
      const map = mapRef.current;
      const pointsGroup = pointsLayerRef.current;
      if (!map || !pointsGroup) return;

      pointsGroup.clearLayers();

      const isTargetingMap =
        mode === 'edit' && Boolean(addingType || repositioningPointId);
      const isDraggable = mode === 'edit' && !isTargetingMap;

      // Group points that project within 16px of each other at current zoom
      const clusters: {
        anchorPt: L.Point;
        items: { pt: WaterPoint; lp: L.Point }[];
      }[] = [];

      for (const pt of visiblePoints) {
        const lp = map.latLngToLayerPoint([pt.lat, pt.lon]);
        const match = clusters.find(
          (c) => Math.hypot(c.anchorPt.x - lp.x, c.anchorPt.y - lp.y) <= 16
        );
        if (match) {
          match.items.push({ pt, lp });
        } else {
          clusters.push({ anchorPt: lp, items: [{ pt, lp }] });
        }
      }

      for (const cl of clusters) {
        const n = cl.items.length;
        const avgX = cl.items.reduce((acc, it) => acc + it.lp.x, 0) / n;
        const avgY = cl.items.reduce((acc, it) => acc + it.lp.y, 0) / n;
        const anchorLatLng = map.layerPointToLatLng(L.point(avgX, avgY));

        if (n > 1) {
          // Draw exact anchor dot
          L.circleMarker(anchorLatLng, {
            radius: 3.5,
            color: '#FFFFFF',
            weight: 1.5,
            fillColor: '#0F172A',
            fillOpacity: 1,
            interactive: false,
          }).addTo(pointsGroup);
        }

        cl.items.forEach(({ pt }, idx) => {
          let displayLatLng: L.LatLng = L.latLng(pt.lat, pt.lon);
          if (n > 1) {
            const radiusPx = n === 2 ? 18 : 22;
            const angle = (2 * Math.PI * idx) / n - Math.PI / 2;
            const offsetPoint = L.point(
              avgX + Math.cos(angle) * radiusPx,
              avgY + Math.sin(angle) * radiusPx
            );
            displayLatLng = map.layerPointToLatLng(offsetPoint);

            L.polyline([anchorLatLng, displayLatLng], {
              color: mapLayer === 'satellite' ? '#E2E8F0' : '#475569',
              weight: 1.5,
              opacity: 0.9,
              interactive: false,
            }).addTo(pointsGroup);
          }

          const isSelected = pt.id === selectedPointId;
          const isHovered = pt.id === hoveredPointId;
          const iconSize = isSelected ? 30 : isHovered ? 27 : 24;
          // 44x44 transparent hit box around the visible marker (touch target).
          const hitSize = 44;
          const svgMarkup = renderToStaticMarkup(
            <StationMarkerIcon
              type={pt.type}
              size={iconSize}
              selected={isSelected}
            />
          );

          const rawLabel = pt.officialId
            ? `ID ${pt.officialId} · ${pt.name}`
            : pt.name;
          const labelText = rawLabel
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
          const labelHtml =
            isSelected || isHovered
              ? `<div style="position:absolute;bottom:${hitSize / 2 + iconSize / 2 + 4}px;left:50%;transform:translateX(-50%);white-space:nowrap;background:rgba(15,23,42,0.92);color:#ffffff;font-size:11px;font-weight:600;padding:2px 7px;border-radius:4px;box-shadow:0 2px 6px rgba(0,0,0,0.28);pointer-events:none;font-family:var(--font-sans);">${labelText}</div>`
              : '';

          const icon = L.divIcon({
            className: '',
            html: `<div style="position:relative;width:${hitSize}px;height:${hitSize}px;cursor:${
              isDraggable ? 'grab' : 'pointer'
            };">${labelHtml}<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:${iconSize}px;height:${iconSize}px;filter:drop-shadow(0 1px 2px rgba(15,23,42,0.4));">${svgMarkup}</div></div>`,
            iconSize: [hitSize, hitSize],
            iconAnchor: [hitSize / 2, hitSize / 2],
          });

          const marker = L.marker(displayLatLng, {
            icon,
            interactive: !isTargetingMap,
            draggable: isDraggable,
            zIndexOffset: isSelected ? 900 : isHovered ? 700 : 100,
          });

          marker.on('mouseover', () => {
            stateRef.current.onHoverPointChange(pt.id);
          });
          marker.on('mouseout', () => {
            stateRef.current.onHoverPointChange(null);
          });
          marker.on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            stateRef.current.onSelectPoint(pt.id);
          });
          marker.on('dragstart', () => {
            stateRef.current.onSelectPoint(pt.id);
          });
          marker.on('dragend', () => {
            const ll = marker.getLatLng();
            stateRef.current.onMovePoint(
              pt.id,
              Number(ll.lng.toFixed(6)),
              Number(ll.lat.toFixed(6))
            );
          });

          marker.addTo(pointsGroup);
        });
      }
    }, [
      visiblePoints,
      selectedPointId,
      hoveredPointId,
      mode,
      addingType,
      repositioningPointId,
      mapLayer,
      leafletZoom,
    ]);

    return (
      <div
        ref={containerRef}
        className="w-full h-full isolate z-0"
        aria-label={`Mapa detalhado de ${municipality.name} com camadas`}
      />
    );
  }
);

LeafletMunicipalityMap.displayName = 'LeafletMunicipalityMap';
