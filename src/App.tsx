import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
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
  Cloud,
  CloudOff,
  Loader2,
  LogIn,
  LogOut,
  Target,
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
import { IspMetasPanel } from './components/IspMetasPanel';
import { IguaMonitorProvider } from './context/IguaMonitorContext';
import { APP_VERSION } from './version';
import {
  fetchIsEditor,
  fetchRemoteDataset,
  getSession,
  isSupabaseConfigured,
  onAuthChange,
  signInWithGoogle,
  signOut,
  supabase,
} from './lib/supabase';
import {
  waterPointToInsert,
  waterPointToUpdate,
} from './lib/waterPoints';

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

type DataSource = 'local' | 'loading' | 'supabase' | 'error';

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
  const [showIspPanel, setShowIspPanel] = useState(false);
  const [isEditor, setIsEditor] = useState(false);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [authLoading, setAuthLoading] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<DataSource>(
    isSupabaseConfigured ? 'loading' : 'local'
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupMenuRef = useRef<HTMLDivElement | null>(null);
  const pointSyncTimers = useRef<Map<string, number>>(new Map());
  const pendingPointUpdates = useRef<Map<string, WaterPoint>>(new Map());
  const notesSyncTimers = useRef<Map<string, number>>(new Map());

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

  // Load the shared dataset from Supabase when configured.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;

    void (async () => {
      try {
        const remote = await fetchRemoteDataset();
        if (cancelled) return;
        setPoints(remote.points);
        // Supabase is the source of truth: also drop notes cleared remotely.
        setMunicipalityNotes(remote.municipalityNotes);
        setDataSource('supabase');
        if (remote.skipped > 0) {
          showToast(
            `${remote.skipped} ponto(s) sem município ou coordenada não exibido(s)`
          );
        }
      } catch {
        if (cancelled) return;
        setDataSource('error');
        showToast('Não foi possível carregar o Supabase; usando dados locais');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Resolve the Google session and editor allowlist.
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let cancelled = false;

    const applySession = async (session: Session | null) => {
      if (cancelled) return;
      setUserEmail(session?.user.email ?? null);

      if (!session) {
        setIsEditor(false);
        setAuthReady(true);
        return;
      }

      try {
        const editor = await fetchIsEditor();
        if (!cancelled) setIsEditor(editor);
      } catch {
        if (!cancelled) setIsEditor(false);
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    };

    getSession()
      .then((session) => void applySession(session))
      .catch(() => {
        if (!cancelled) {
          setIsEditor(false);
          setAuthReady(true);
        }
      });

    const unsubscribe = onAuthChange((session) => {
      void applySession(session);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // If the session loses editor permission, leave edit mode immediately.
  useEffect(() => {
    if (isSupabaseConfigured && authReady && !isEditor && mode === 'edit') {
      setMode('view');
      setRepositioningPointId(null);
      setPendingImport(null);
    }
  }, [authReady, isEditor, mode]);

  // Clear pending debounced writes when the app unmounts.
  useEffect(() => {
    const pointTimers = pointSyncTimers.current;
    const notesTimers = notesSyncTimers.current;
    const pendingUpdates = pendingPointUpdates.current;

    return () => {
      pointTimers.forEach((timer) => window.clearTimeout(timer));
      notesTimers.forEach((timer) => window.clearTimeout(timer));
      pointTimers.clear();
      notesTimers.clear();
      pendingUpdates.clear();
    };
  }, []);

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

  const canEdit = !isSupabaseConfigured || (authReady && isEditor);
  const canImportJson = !isSupabaseConfigured && mode === 'edit';

  const handleSelectMunicipality = (munId: string) => {
    setSelectedMunicipalityId(munId);
    setSelectedPointId(null);
    setRepositioningPointId(null);
    setShowIspPanel(false);
  };

  const handleBackToState = () => {
    setSelectedMunicipalityId(null);
    setSelectedPointId(null);
    setRepositioningPointId(null);
    setShowIspPanel(false);
  };

  const handleModeChange = (nextMode: AppMode) => {
    if (nextMode === 'edit' && !canEdit) {
      showToast(
        isSupabaseConfigured
          ? 'Entre com uma conta autorizada para editar'
          : 'Edição indisponível'
      );
      return;
    }

    setMode(nextMode);
    setRepositioningPointId(null);
    if (nextMode !== 'edit') {
      setPendingImport(null);
    }
  };

  const handleAuthClick = async () => {
    if (!isSupabaseConfigured) {
      showToast('Supabase não configurado');
      return;
    }

    if (userEmail) {
      setAuthLoading(true);
      try {
        await signOut();
        showToast('Sessão encerrada');
      } catch {
        showToast('Erro ao sair da conta');
      } finally {
        setAuthLoading(false);
      }
      return;
    }

    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch {
      setAuthLoading(false);
      showToast(
        'Erro ao entrar com Google. Verifique a configuração do provedor.'
      );
    }
  };

  // Debounce point writes so per-keystroke form edits do not flood Supabase.
  const schedulePointSync = (point: WaterPoint) => {
    const client = supabase;
    if (!client || !isEditor) return;

    pendingPointUpdates.current.set(point.id, point);
    const current = pointSyncTimers.current.get(point.id);
    if (current) window.clearTimeout(current);

    const timer = window.setTimeout(() => {
      pointSyncTimers.current.delete(point.id);
      const latest = pendingPointUpdates.current.get(point.id);
      if (!latest) return;
      pendingPointUpdates.current.delete(point.id);

      void client
        .from('water_points')
        .update(waterPointToUpdate(latest))
        .eq('id', latest.id)
        .then(({ error }) => {
          if (error) showToast('Erro ao salvar ponto no Supabase');
        });
    }, 700);

    pointSyncTimers.current.set(point.id, timer);
  };

  const scheduleNotesSync = (munId: string, notes: string) => {
    const client = supabase;
    if (!client || !isEditor) return;

    const current = notesSyncTimers.current.get(munId);
    if (current) window.clearTimeout(current);

    const timer = window.setTimeout(() => {
      notesSyncTimers.current.delete(munId);
      void client
        .from('municipalities')
        .update({ notes })
        .eq('id', munId)
        .then(({ error }) => {
          if (error) showToast('Erro ao salvar anotações no Supabase');
        });
    }, 700);

    notesSyncTimers.current.set(munId, timer);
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

    if (supabase && isEditor) {
      void supabase
        .from('water_points')
        .insert(waterPointToInsert(newPoint))
        .then(({ error }) => {
          if (error) showToast('Erro ao criar ponto no Supabase');
        });
    }
  };

  const handleUpdatePoint = (updated: WaterPoint) => {
    setPoints((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
    schedulePointSync(updated);
  };

  const handleMovePoint = (pointId: string, lon: number, lat: number) => {
    const current = points.find((p) => p.id === pointId);
    if (!current) return;

    const updated: WaterPoint = {
      ...current,
      lon,
      lat,
      estex: undefined,
      nortey: undefined,
    };

    setPoints((prev) =>
      prev.map((p) => (p.id === pointId ? updated : p))
    );
    schedulePointSync(updated);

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

    if (supabase && isEditor) {
      void supabase
        .from('water_points')
        .delete()
        .eq('id', pointId)
        .then(({ error }) => {
          if (error) showToast('Erro ao remover ponto no Supabase');
        });
    }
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
    scheduleNotesSync(munId, notes);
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
    if (isSupabaseConfigured) {
      setPendingImport(null);
      showToast('Importação JSON indisponível com Supabase');
      return;
    }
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
    <IguaMonitorProvider points={points}>
      <div className="h-dvh w-full flex flex-col bg-slate-50 text-slate-900 overflow-hidden pb-[env(safe-area-inset-bottom,0px)]">
      {/* Top Bar: Centered title with build version and Export action */}
      <header className="h-[calc(3rem_+_env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] px-3 sm:px-6 sm:h-14 sm:pt-0 shrink-0 bg-white border-b border-slate-200 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div className="min-w-0 flex items-center justify-start">
          <button
            type="button"
            onClick={() => setShowIspPanel(true)}
            aria-label="Abrir painel de metas ISP"
            title="Metas ISP"
            className={`inline-flex items-center gap-1.5 h-10 sm:h-9 px-2.5 sm:px-3 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              showIspPanel
                ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Target className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Metas ISP</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleBackToState}
          className="text-sm sm:text-base font-bold tracking-tight text-slate-900 truncate max-w-full min-w-0 cursor-pointer hover:text-slate-700 transition-colors tabular-nums"
        >
          Mapa Hídrico de Sergipe
          <span className="hidden sm:inline"> · v{APP_VERSION}</span>
        </button>

        <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0 min-w-0">
          {isSupabaseConfigured && (
            <button
              type="button"
              onClick={handleAuthClick}
              disabled={authLoading || !authReady}
              title={
                userEmail
                  ? `Sair de ${userEmail}`
                  : 'Entrar com uma conta Google autorizada'
              }
              aria-label={
                userEmail
                  ? `Sair de ${userEmail}`
                  : 'Entrar com uma conta Google autorizada'
              }
              className="h-11 w-11 justify-center px-0 sm:h-auto sm:w-auto sm:px-3 sm:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {authLoading || !authReady ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : userEmail ? (
                <LogOut className="w-3.5 h-3.5" />
              ) : (
                <LogIn className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {userEmail ? 'Sair' : 'Entrar'}
              </span>
              {userEmail && isEditor && (
                <span className="hidden lg:inline text-[10px] font-semibold uppercase tracking-wide text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                  editor
                </span>
              )}
            </button>
          )}

          <div className="relative" ref={backupMenuRef}>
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
                <div className="px-3.5 py-2 text-[11px] text-slate-500 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    {dataSource === 'supabase' ? (
                      <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : dataSource === 'loading' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <CloudOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span>
                      {dataSource === 'supabase'
                        ? 'Dados: Supabase'
                        : dataSource === 'loading'
                          ? 'Carregando Supabase...'
                          : dataSource === 'error'
                            ? 'Supabase indisponível · local'
                            : 'Dados locais'}
                    </span>
                  </div>
                  {userEmail && (
                    <div className="mt-0.5 truncate" title={userEmail}>
                      {userEmail}
                      {isEditor ? ' · editor' : ' · sem permissão de edição'}
                    </div>
                  )}
                </div>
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
                  disabled={!canImportJson}
                  aria-disabled={!canImportJson}
                  title={
                    isSupabaseConfigured
                      ? 'Importação JSON desativada: os dados são gerenciados pelo Supabase'
                      : mode !== 'edit'
                        ? 'Disponível apenas no Modo Edição'
                        : 'Restaurar dados a partir de um arquivo JSON'
                  }
                  onClick={() => {
                    if (!canImportJson) return;
                    setBackupMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className={`w-full px-3.5 py-2 text-left text-xs flex items-start gap-2.5 transition-colors ${
                    canImportJson
                      ? 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 cursor-pointer'
                      : 'text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Upload
                    className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                      canImportJson ? 'text-slate-500' : 'text-slate-300'
                    }`}
                  />
                  <span className="flex flex-col">
                    <span>Importar (JSON)</span>
                    {!canImportJson && (
                      <span className="text-[10px] font-normal text-slate-400">
                        {isSupabaseConfigured
                          ? 'Desativado com Supabase'
                          : 'Disponível no Modo Edição'}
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
              disabled={!canEdit}
              aria-pressed={mode === 'edit'}
              aria-disabled={!canEdit}
              aria-label="Modo Edição"
              title={
                !canEdit
                  ? 'Entre com uma conta Google autorizada para editar'
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 h-11 px-2.5 sm:h-9 sm:px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                !canEdit ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
              } ${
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
        {showIspPanel ? (
          <IspMetasPanel onClose={() => setShowIspPanel(false)} />
        ) : !selectedMunicipality ? (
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
        <div className="flex items-center gap-3">
          {isSupabaseConfigured && (
            <span
              className="inline-flex items-center gap-1"
              title={
                dataSource === 'supabase'
                  ? 'Dados carregados do Supabase'
                  : dataSource === 'loading'
                    ? 'Carregando dados do Supabase'
                    : dataSource === 'error'
                      ? 'Supabase indisponível; usando dados locais'
                      : 'Dados locais'
              }
            >
              {dataSource === 'supabase' ? (
                <Cloud className="w-3 h-3 text-emerald-600" />
              ) : dataSource === 'loading' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <CloudOff className="w-3 h-3 text-slate-400" />
              )}
              {dataSource === 'supabase'
                ? 'Supabase'
                : dataSource === 'loading'
                  ? 'Carregando...'
                  : 'Local'}
            </span>
          )}
          <span className="font-mono tabular-nums">v{APP_VERSION}</span>
        </div>
      </footer>
      </div>
    </IguaMonitorProvider>
  );
}
