import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Pencil,
  Download,
  Upload,
  ChevronRight,
  ChevronDown,
  Archive,
  AlertTriangle,
  Check,
} from 'lucide-react';
import rawData from './data/sergipeData.json';
import {
  AppMode,
  MapBaseLayer,
  Municipality,
  POINT_TYPE_CONFIG,
  PointType,
  SergipeDataset,
  WaterPoint,
} from './types/map';
import { StateMapView } from './components/StateMapView';
import { MunicipalityMapView } from './components/MunicipalityMapView';
import { PointDetailSidebar } from './components/PointDetailSidebar';
import { APP_VERSION } from './version';

const baseDataset = rawData as unknown as SergipeDataset;
const LEGACY_STORAGE_KEY = 'sergipe_water_map_edits_v1';
const STORAGE_KEY = 'sergipe_water_map_edits_v2';

interface StoredEdits {
  version: string;
  municipalityNotes: Record<string, string>;
  points: WaterPoint[];
}

interface PendingImport {
  fileName: string;
  points: WaterPoint[];
  municipalityNotes?: Record<string, string>;
}

function loadInitialState(): {
  points: WaterPoint[];
  municipalityNotes: Record<string, string>;
} {
  const defaultNotes: Record<string, string> = {};
  for (const m of baseDataset.municipalities) {
    if (m.notes) defaultNotes[m.id] = m.notes;
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<StoredEdits>;
      if (Array.isArray(parsed.points)) {
        return {
          points: parsed.points,
          municipalityNotes: { ...defaultNotes, ...(parsed.municipalityNotes || {}) },
        };
      }
    }

    // Migrate notes and user-added custom points from v1 while replacing base ETAs/UDs with georeferenced v0.0.12 data
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as Partial<StoredEdits>;
      const migratedNotes = { ...defaultNotes, ...(parsed.municipalityNotes || {}) };
      const customAdded = Array.isArray(parsed.points)
        ? parsed.points.filter((p) => !/^\d{7}-(ETA|UD|CAPTACAO_)/.test(p.id))
        : [];
      return {
        points: [...baseDataset.points, ...customAdded],
        municipalityNotes: migratedNotes,
      };
    }
  } catch {
    // Ignore malformed storage and fall back to base dataset
  }

  return {
    points: baseDataset.points,
    municipalityNotes: defaultNotes,
  };
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);

  const [points, setPoints] = useState<WaterPoint[]>(initial.points);
  const [municipalityNotes, setMunicipalityNotes] = useState<Record<string, string>>(
    initial.municipalityNotes
  );
  const [mode, setMode] = useState<AppMode>('view');
  const [selectedMunicipalityId, setSelectedMunicipalityId] = useState<string | null>(
    null
  );
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [repositioningPointId, setRepositioningPointId] = useState<string | null>(
    null
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [backupMenuOpen, setBackupMenuOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [mapLayer, setMapLayer] = useState<MapBaseLayer>('clean');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!backupMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        backupMenuRef.current &&
        !backupMenuRef.current.contains(event.target as Node)
      ) {
        setBackupMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setBackupMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [backupMenuOpen]);

  useEffect(() => {
    if (!pendingImport) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPendingImport(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pendingImport]);

  // Persist edits automatically to localStorage
  useEffect(() => {
    try {
      const payload: StoredEdits = {
        version: APP_VERSION,
        municipalityNotes,
        points,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [points, municipalityNotes]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 2800);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const municipalities: Municipality[] = useMemo(() => {
    return baseDataset.municipalities.map((m) => ({
      ...m,
      notes: municipalityNotes[m.id] ?? m.notes ?? '',
    }));
  }, [municipalityNotes]);

  const selectedMunicipality = useMemo(
    () =>
      municipalities.find((m) => m.id === selectedMunicipalityId) || null,
    [municipalities, selectedMunicipalityId]
  );

  const municipalityPoints = useMemo(() => {
    if (!selectedMunicipalityId) return [];
    return points.filter((p) => p.municipalityId === selectedMunicipalityId);
  }, [points, selectedMunicipalityId]);

  const selectedPoint = useMemo(
    () => points.find((p) => p.id === selectedPointId) || null,
    [points, selectedPointId]
  );

  const selectedPointIndex = useMemo(() => {
    if (!selectedPoint) return -1;
    return municipalityPoints.findIndex((p) => p.id === selectedPoint.id);
  }, [municipalityPoints, selectedPoint]);

  const handleSelectMunicipality = (munId: string) => {
    setSelectedMunicipalityId(munId);
    setSelectedPointId(null);
    setRepositioningPointId(null);
  };

  const handleBackToState = () => {
    setSelectedMunicipalityId(null);
    setSelectedPointId(null);
    setRepositioningPointId(null);
  };

  const handleModeChange = (nextMode: AppMode) => {
    setMode(nextMode);
    setRepositioningPointId(null);
    if (nextMode !== 'edit') {
      setPendingImport(null);
    }
  };

  const handleAddPointAt = (type: PointType, lon: number, lat: number) => {
    if (!selectedMunicipality) return;
    const cfg = POINT_TYPE_CONFIG[type];
    const countSameType =
      municipalityPoints.filter((p) => p.type === type).length + 1;
    const newId = `${selectedMunicipality.id}-${type}-${Date.now()}`;

    const newPoint: WaterPoint = {
      id: newId,
      officialId: '',
      municipalityId: selectedMunicipality.id,
      type,
      name: `${cfg.shortLabel} ${selectedMunicipality.name} ${String(
        countSameType
      ).padStart(2, '0')}`,
      code: `SE-${selectedMunicipality.id.slice(-4)}-${cfg.shortLabel
        .slice(0, 3)
        .toUpperCase()}-${String(countSameType).padStart(2, '0')}`,
      lon,
      lat,
      regional: '',
      status: 'Em Operação',
      flowRate: '',
      populationServed: '',
      waterSource: cfg.defaultSource,
      treatmentProcess: cfg.defaultProcess,
      operator: 'DESO / Sistema Estadual',
      address: `${selectedMunicipality.name}, SE`,
      notes: '',
      customFields: [],
    };

    setPoints((prev) => [...prev, newPoint]);
    setSelectedPointId(newId);
    showToast(`Ponto adicionado em ${selectedMunicipality.name}`);
  };

  const handleUpdatePoint = (updated: WaterPoint) => {
    setPoints((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
  };

  const handleMovePoint = (pointId: string, lon: number, lat: number) => {
    setPoints((prev) =>
      prev.map((p) =>
        p.id === pointId
          ? { ...p, lon, lat, estex: undefined, nortey: undefined }
          : p
      )
    );
    if (repositioningPointId === pointId) {
      setRepositioningPointId(null);
      showToast('Posição atualizada no mapa');
    }
  };

  const handleDeletePoint = (pointId: string) => {
    setPoints((prev) => prev.filter((p) => p.id !== pointId));
    if (selectedPointId === pointId) {
      setSelectedPointId(null);
    }
    setRepositioningPointId(null);
    showToast('Ponto removido');
  };

  const handleNavigatePoint = (direction: 'prev' | 'next') => {
    if (municipalityPoints.length === 0 || selectedPointIndex === -1) return;
    const nextIdx =
      direction === 'next'
        ? (selectedPointIndex + 1) % municipalityPoints.length
        : (selectedPointIndex - 1 + municipalityPoints.length) %
          municipalityPoints.length;
    setSelectedPointId(municipalityPoints[nextIdx].id);
    setRepositioningPointId(null);
  };

  const handleUpdateMunicipalityNotes = (munId: string, notes: string) => {
    setMunicipalityNotes((prev) => ({ ...prev, [munId]: notes }));
  };

  const handleExportJson = () => {
    const payload: StoredEdits = {
      version: APP_VERSION,
      municipalityNotes,
      points,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sergipe-mapa-hidrico-v${APP_VERSION}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Arquivo JSON exportado');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<StoredEdits>;
        if (!Array.isArray(parsed.points)) {
          showToast('Arquivo inválido: lista de pontos ausente');
          return;
        }
        setPendingImport({
          fileName: file.name,
          points: parsed.points,
          municipalityNotes: parsed.municipalityNotes,
        });
      } catch {
        showToast('Erro ao ler o arquivo JSON');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    setPoints(pendingImport.points);
    if (pendingImport.municipalityNotes) {
      setMunicipalityNotes(pendingImport.municipalityNotes);
    }
    setSelectedPointId(null);
    setRepositioningPointId(null);
    setPendingImport(null);
    showToast('Dados importados com sucesso');
  };

  return (
    <div className="h-dvh w-full flex flex-col bg-slate-50 text-slate-900 overflow-hidden pb-[env(safe-area-inset-bottom,0px)]">
      {/* Top Bar: Centered title with build version and Export action */}
      <header className="h-[calc(3rem_+_env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] px-3 sm:px-6 sm:h-14 sm:pt-0 shrink-0 bg-white border-b border-slate-200 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div className="min-w-0" />

        <button
          type="button"
          onClick={handleBackToState}
          className="text-sm sm:text-base font-bold tracking-tight text-slate-900 truncate max-w-full min-w-0 cursor-pointer hover:text-slate-700 transition-colors tabular-nums"
        >
          Mapa Hídrico de Sergipe
          <span className="hidden sm:inline"> · v{APP_VERSION}</span>
        </button>

        <div className="flex justify-end shrink-0 relative min-w-0" ref={backupMenuRef}>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => setBackupMenuOpen((prev) => !prev)}
            aria-expanded={backupMenuOpen}
            aria-haspopup="menu"
            aria-label="Backup de dados"
            className="h-11 w-11 justify-center px-0 sm:h-auto sm:w-auto sm:px-4 sm:py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Backup</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${
                backupMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {backupMenuOpen && (
            <div
              role="menu"
              aria-label="Opções de backup"
              className="absolute right-0 top-full mt-1.5 w-56 bg-white border border-slate-200 rounded-lg shadow-lg py-1.5 z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setBackupMenuOpen(false);
                  handleExportJson();
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Exportar (JSON)</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={mode !== 'edit'}
                aria-disabled={mode !== 'edit'}
                title={
                  mode !== 'edit'
                    ? 'Disponível apenas no Modo Edição'
                    : 'Restaurar dados a partir de um arquivo JSON'
                }
                onClick={() => {
                  if (mode !== 'edit') return;
                  setBackupMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className={`w-full px-3.5 py-2 text-left text-xs flex items-start gap-2.5 transition-colors ${
                  mode === 'edit'
                    ? 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 cursor-pointer'
                    : 'text-slate-400 cursor-not-allowed'
                }`}
              >
                <Upload
                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                    mode === 'edit' ? 'text-slate-500' : 'text-slate-300'
                  }`}
                />
                <span className="flex flex-col">
                  <span>Importar (JSON)</span>
                  {mode !== 'edit' && (
                    <span className="text-[10px] font-normal text-slate-400">
                      Disponível no Modo Edição
                    </span>
                  )}
                </span>
              </button>
              <div className="mt-1 border-t border-slate-100 px-3 py-2 text-[11px] text-slate-400 sm:hidden">
                Versão {APP_VERSION}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Workspace Toolbar: Breadcrumb & View/Edit Mode Switch */}
      <div className="shrink-0 bg-slate-50 border-b border-slate-200 px-3 py-1 sm:px-6 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-4 min-h-[52px]">
        {/* Contextual Breadcrumb */}
        <div className="flex flex-1 items-center gap-2 text-xs text-slate-600 min-w-0 overflow-hidden">
          <button
            type="button"
            onClick={handleBackToState}
            className={`hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer ${
              !selectedMunicipality ? 'font-semibold text-slate-900' : ''
            }`}
          >
            Sergipe
            <span className="hidden sm:inline"> (75 municípios)</span>
          </button>
          {selectedMunicipality && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-semibold text-slate-900 truncate min-w-0">
                {selectedMunicipality.name}
              </span>
              {selectedPoint && (
                <>
                  <ChevronRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="hidden sm:inline-block text-slate-700 truncate max-w-[120px] sm:max-w-[220px]">
                    {selectedPoint.name}
                  </span>
                </>
              )}
            </>
          )}
        </div>

        {/* Mode Switch */}
        <div className="flex items-center gap-3 flex-wrap shrink-0">

          {/* Segmented Control: Modo Visualização vs Modo Edição */}
          <div
            role="group"
            aria-label="Modo de operação"
            className="flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg"
          >
            <button
              type="button"
              onClick={() => handleModeChange('view')}
              aria-pressed={mode === 'view'}
              aria-label="Modo Visualização"
              className={`inline-flex items-center gap-1.5 h-11 px-2.5 sm:h-9 sm:px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'view'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Modo Visualização</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('edit')}
              aria-pressed={mode === 'edit'}
              aria-label="Modo Edição"
              className={`inline-flex items-center gap-1.5 h-11 px-2.5 sm:h-9 sm:px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'edit'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Modo Edição</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 flex min-h-0 min-w-0 overflow-hidden relative">
        {!selectedMunicipality ? (
          <StateMapView
            municipalities={municipalities}
            points={points}
            projectionText={baseDataset.projection}
            mapLayer={mapLayer}
            onChangeMapLayer={setMapLayer}
            onSelectMunicipality={handleSelectMunicipality}
          />
        ) : (
          <>
            <MunicipalityMapView
              municipality={selectedMunicipality}
              points={municipalityPoints}
              selectedPointId={selectedPointId}
              mode={mode}
              repositioningPointId={repositioningPointId}
              mapLayer={mapLayer}
              onChangeMapLayer={setMapLayer}
              onBackToState={handleBackToState}
              onSelectPoint={(id) => {
                setSelectedPointId(id);
                setRepositioningPointId(null);
              }}
              onAddPointAt={handleAddPointAt}
              onMovePoint={handleMovePoint}
              onCancelReposition={() => setRepositioningPointId(null)}
              onUpdateMunicipalityNotes={handleUpdateMunicipalityNotes}
            />
            {selectedPoint && (
              <PointDetailSidebar
                key={selectedPoint.id}
                point={selectedPoint}
                municipalityName={selectedMunicipality.name}
                mode={mode}
                pointIndex={selectedPointIndex}
                totalPoints={municipalityPoints.length}
                isRepositioning={repositioningPointId === selectedPoint.id}
                onClose={() => {
                  setSelectedPointId(null);
                  setRepositioningPointId(null);
                }}
                onNavigatePoint={handleNavigatePoint}
                onUpdatePoint={handleUpdatePoint}
                onDeletePoint={handleDeletePoint}
                onToggleReposition={(id) =>
                  setRepositioningPointId((prev) => (prev === id ? null : id))
                }
              />
            )}
          </>
        )}

        {/* Import Overwrite Confirmation Modal */}
        {pendingImport && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-warning-title"
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4.5 h-4.5 text-amber-600" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h2
                    id="import-warning-title"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Substituir dados atuais?
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    A importação irá <strong>reescrever todos os dados</strong>{' '}
                    atuais do aplicativo (pontos e anotações dos municípios)
                    pelo conteúdo do arquivo JSON selecionado.
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Arquivo:</span>
                  <span className="font-mono font-medium text-slate-900 truncate max-w-[45%]">
                    {pendingImport.fileName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Pontos encontrados:</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {pendingImport.points.length}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="min-h-11 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="min-h-11 px-3.5 text-xs font-medium text-white bg-amber-600 rounded-md hover:bg-amber-700 transition-colors cursor-pointer"
                >
                  Confirmar e reescrever
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Quiet Toast Notification */}
        {toastMessage && (
          <div
            role="status"
            className="fixed top-[7rem] sm:top-auto sm:bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-3 sm:px-4 py-2 rounded-md text-xs font-medium shadow-lg flex items-center gap-2 max-w-[calc(100vw-2rem)] text-center"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}
      </main>

      {/* Quiet Footer with Build Version */}
      <footer className="h-7 shrink-0 bg-white border-t border-slate-200 px-6 hidden sm:flex items-center justify-between text-[11px] text-slate-500">
        <span>
          Levantamento Estadual de ETAs, UDs e Captações · Sergipe
        </span>
        <span className="font-mono tabular-nums">v{APP_VERSION}</span>
      </footer>
    </div>
  );
}
