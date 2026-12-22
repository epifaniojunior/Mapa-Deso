import React, { useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Move,
  Navigation,
  Trash2,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Clock,
  XCircle,
  Activity,
} from 'lucide-react';
import {
  AppMode,
  CustomField,
  OPERATIONAL_STATUSES,
  OperationalStatus,
  POINT_TYPE_CONFIG,
  POINT_TYPE_ORDER,
  PointType,
  WaterPoint,
} from '../types/map';
import { formatCoord } from '../utils/geo';
import { StationMarkerIcon } from './StationIcons';
import { useIguaMonitor } from '../context/IguaMonitorContext';
import {
  IGUA_STATUS_LABELS,
  IGUA_STATUS_STYLES,
  formatDistanceMeters,
  formatFlowPair,
  formatLastCom,
  formatLastComAbsolute,
  formatPressureMca,
  iguaDeviceLabel,
} from '../lib/igua';

interface PointDetailSidebarProps {
  point: WaterPoint;
  municipalityName: string;
  mode: AppMode;
  pointIndex: number;
  totalPoints: number;
  isRepositioning: boolean;
  onClose: () => void;
  onNavigatePoint: (direction: 'prev' | 'next') => void;
  onUpdatePoint: (updated: WaterPoint) => void;
  onDeletePoint: (pointId: string) => void;
  onToggleReposition: (pointId: string) => void;
}

const StatusDisplay: React.FC<{ status: OperationalStatus }> = ({ status }) => {
  if (status === 'Em Operação') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  }
  if (status === 'Em Manutenção') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  }
  if (status === 'Em Ampliação') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700">
        <Clock className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700">
      <XCircle className="w-3.5 h-3.5" />
      {status}
    </span>
  );
};

export const PointDetailSidebar: React.FC<PointDetailSidebarProps> = ({
  point,
  municipalityName,
  mode,
  pointIndex,
  totalPoints,
  isRepositioning,
  onClose,
  onNavigatePoint,
  onUpdatePoint,
  onDeletePoint,
  onToggleReposition,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const iguaMonitor = useIguaMonitor();
  const linkedDevices = iguaMonitor.getDevicesForPoint(point.id);
  const monitoredFlowM3h = iguaMonitor.getPointFlow(point.id);

  const cfg = POINT_TYPE_CONFIG[point.type];
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${point.lat.toFixed(
    6
  )},${point.lon.toFixed(6)}`;

  const handleFieldChange = <K extends keyof WaterPoint>(
    key: K,
    value: WaterPoint[K]
  ) => {
    if (key === 'lat' || key === 'lon') {
      onUpdatePoint({
        ...point,
        [key]: value,
        estex: undefined,
        nortey: undefined,
      });
      return;
    }
    onUpdatePoint({ ...point, [key]: value });
  };

  const handleAddCustomField = () => {
    const newField: CustomField = {
      id: `cf-${Date.now()}`,
      label: '',
      value: '',
    };
    onUpdatePoint({
      ...point,
      customFields: [...(point.customFields || []), newField],
    });
  };

  const handleUpdateCustomField = (
    id: string,
    key: 'label' | 'value',
    val: string
  ) => {
    onUpdatePoint({
      ...point,
      customFields: (point.customFields || []).map((cf) =>
        cf.id === id ? { ...cf, [key]: val } : cf
      ),
    });
  };

  const handleRemoveCustomField = (id: string) => {
    onUpdatePoint({
      ...point,
      customFields: (point.customFields || []).filter((cf) => cf.id !== id),
    });
  };

  return (
    <aside
      role="region"
      aria-labelledby="point-detail-title"
      className="absolute inset-x-0 bottom-0 z-40 max-h-[75%] rounded-t-2xl border-t border-slate-200 bg-white flex flex-col shadow-[0_-8px_30px_rgba(15,23,42,0.18)] overflow-hidden lg:static lg:inset-auto lg:z-auto lg:max-h-none lg:w-[360px] xl:w-[400px] lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none"
    >
      {/* Mobile drag-handle affordance */}
      <div
        aria-hidden="true"
        className="lg:hidden mx-auto mt-2 h-1.5 w-10 rounded-full bg-slate-300 shrink-0"
      />

      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 shrink-0">
            <StationMarkerIcon type={point.type} size={28} selected />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-slate-500 truncate">
              {cfg.shortLabel} · {municipalityName}
            </div>
            <h2
              id="point-detail-title"
              className="text-base font-bold text-slate-900 leading-snug break-words"
            >
              {point.name}
            </h2>
            <div className="mt-1 flex items-center gap-2 flex-wrap">
              {point.officialId && (
                <>
                  <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                    ID {point.officialId}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                </>
              )}
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {point.code}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <StatusDisplay status={point.status} />
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Fechar detalhes"
          className="h-11 w-11 -mr-2 -mt-1 grid place-items-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Point Sequence Stepper */}
      {totalPoints > 1 && (
        <div className="px-4 sm:px-5 py-2 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Ponto {pointIndex + 1} de {totalPoints} em {municipalityName}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onNavigatePoint('prev')}
              title="Ponto anterior"
              className="h-11 w-11 grid place-items-center hover:bg-white border border-transparent hover:border-slate-200 rounded transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigatePoint('next')}
              title="Próximo ponto"
              className="h-11 w-11 grid place-items-center hover:bg-white border border-transparent hover:border-slate-200 rounded transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-6 pb-[calc(1rem_+_env(safe-area-inset-bottom,0px))] lg:pb-5">
        {mode === 'view' ? (
          <>
            {/* View Mode Sections */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-100 pb-1.5">
                Identificação da Unidade
              </h3>
              <dl className="space-y-2.5 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Classificação</dt>
                  <dd className="text-slate-900 font-medium">{cfg.detailLabel}</dd>
                </div>
                <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                  <div className="min-w-0">
                    <dt className="text-xs text-slate-500">ID</dt>
                    <dd className="font-mono text-xs font-semibold text-slate-900 tabular-nums mt-0.5">
                      {point.officialId || '—'}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-slate-500">Código</dt>
                    <dd className="font-mono text-xs text-slate-800 tabular-nums mt-0.5">
                      {point.code || '—'}
                    </dd>
                  </div>
                </div>
                <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                  <div className="min-w-0">
                    <dt className="text-xs text-slate-500">Regional</dt>
                    <dd className="text-xs text-slate-800 mt-0.5">
                      {point.regional || '—'}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-slate-500">Operador</dt>
                    <dd className="text-xs text-slate-800 mt-0.5">
                      {point.operator || '—'}
                    </dd>
                  </div>
                </div>
              </dl>
            </section>

            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-100 pb-1.5">
                Dados Técnicos e Operacionais
              </h3>
              <dl className="space-y-2.5 text-sm">
                <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                  <div className="min-w-0">
                    <dt className="text-xs text-slate-500">Vazão Nominal</dt>
                    <dd className="text-slate-900 font-medium tabular-nums">
                      {point.flowRate || 'Não informada'}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-slate-500">População Atendida</dt>
                    <dd className="text-slate-900 font-medium tabular-nums">
                      {point.populationServed || 'Não informada'}
                    </dd>
                  </div>
                </div>
                {linkedDevices.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-100">
                    <dt className="text-xs text-slate-500">
                      Vazão monitorada (Iguá)
                    </dt>
                    <dd className="text-slate-900 font-medium tabular-nums mt-0.5">
                      {monitoredFlowM3h !== null
                        ? formatFlowPair(monitoredFlowM3h)
                        : 'Sem leitura'}
                    </dd>
                    <dd className="text-[11px] text-slate-500 mt-0.5">
                      Somatório de {linkedDevices.length}{' '}
                      {linkedDevices.length === 1
                        ? 'medidor Iguá'
                        : 'medidores Iguá'}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-slate-500">Manancial / Fonte Hídrica</dt>
                  <dd className="text-slate-800 text-xs mt-0.5">
                    {point.waterSource || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Processo / Tecnologia</dt>
                  <dd className="text-slate-800 text-xs mt-0.5 leading-relaxed">
                    {point.treatmentProcess || '—'}
                  </dd>
                </div>
              </dl>
            </section>

            {linkedDevices.length > 0 && (
              <section className="space-y-3" aria-label="Monitoramento Iguá">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <Activity
                      className="w-3.5 h-3.5 text-sky-600"
                      aria-hidden="true"
                    />
                    Monitoramento Iguá
                  </h3>
                  <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                    {linkedDevices.length}{' '}
                    {linkedDevices.length === 1 ? 'medidor' : 'medidores'}
                  </span>
                </div>
                <ul className="space-y-2">
                  {linkedDevices.map(
                    ({ device, distanceM, status, typeDivergent, deviceType }) => {
                      const styles = IGUA_STATUS_STYLES[status];
                      const flowPair = formatFlowPair(device.flow_rate_m3h);
                      const pressure = formatPressureMca(device.pressure_mca);
                      const lastCom = formatLastCom(device.last_com_at);
                      const lastComTitle = formatLastComAbsolute(device.last_com_at);
                      const label = iguaDeviceLabel(device);
                      return (
                        <li
                          key={device.device_id}
                          className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 break-words">
                                {label}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {device.device_name ? `${device.device_name} · ` : ''}
                                a {formatDistanceMeters(distanceM)} do ponto
                              </div>
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${styles.pill}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${styles.dot}`}
                                aria-hidden="true"
                              />
                              {IGUA_STATUS_LABELS[status]}
                            </span>
                          </div>
                          {typeDivergent && (
                            <div className="flex items-start gap-1 text-[10px] leading-snug text-amber-700">
                              <AlertTriangle
                                className="w-3 h-3 shrink-0 mt-px"
                                aria-hidden="true"
                              />
                              <span>
                                Tipo divergente entre as bases: medidor{' '}
                                {deviceType ?? 'sem tipo'} · ponto {point.type}
                              </span>
                            </div>
                          )}
                          <dl
                            className={`grid gap-x-3 gap-y-1.5 text-[11px] ${
                              pressure ? 'grid-cols-2' : 'grid-cols-1'
                            }`}
                          >
                            <div className="min-w-0">
                              <dt className="text-slate-500">Vazão instantânea</dt>
                              <dd className="font-medium text-slate-900 tabular-nums">
                                {flowPair || 'Sem leitura'}
                              </dd>
                            </div>
                            {pressure && (
                              <div className="min-w-0">
                                <dt className="text-slate-500">Pressão</dt>
                                <dd className="font-medium text-slate-900 tabular-nums">
                                  {pressure}
                                </dd>
                              </div>
                            )}
                            <div className="col-span-full min-w-0">
                              <dt className="text-slate-500">Última comunicação</dt>
                              <dd
                                className="text-slate-800 tabular-nums"
                                title={lastComTitle}
                              >
                                {lastCom}
                              </dd>
                            </div>
                          </dl>
                        </li>
                      );
                    }
                  )}
                </ul>
              </section>
            )}

            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-100 pb-1.5">
                Localização Geográfica
              </h3>
              <dl className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                  <div className="min-w-0">
                    <dt className="text-slate-500">Latitude (SIRGAS 2000)</dt>
                    <dd className="font-mono text-slate-900 tabular-nums mt-0.5">
                      {point.lat.toFixed(6)}
                    </dd>
                    <dd className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatCoord(point.lat, 'lat')}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-slate-500">Longitude (SIRGAS 2000)</dt>
                    <dd className="font-mono text-slate-900 tabular-nums mt-0.5">
                      {point.lon.toFixed(6)}
                    </dd>
                    <dd className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatCoord(point.lon, 'lon')}
                    </dd>
                  </div>
                </div>
                {point.estex !== undefined && point.nortey !== undefined && (
                  <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3 pt-1.5 border-t border-slate-100">
                    <div className="min-w-0">
                      <dt className="text-slate-500">UTM Leste (estex)</dt>
                      <dd className="font-mono text-slate-800 tabular-nums mt-0.5">
                        {point.estex.toFixed(3)} m
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-slate-500">UTM Norte (nortey)</dt>
                      <dd className="font-mono text-slate-800 tabular-nums mt-0.5">
                        {point.nortey.toFixed(3)} m
                      </dd>
                    </div>
                  </div>
                )}
                <div>
                  <dt className="text-slate-500">Endereço / Referência</dt>
                  <dd className="text-slate-800 mt-0.5">
                    {point.address || '—'}
                  </dd>
                </div>
              </dl>
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir rota até este ponto no Google Maps"
                aria-label={`Criar rota até ${point.name} no Google Maps`}
                className="inline-flex w-full items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                Criar rota
              </a>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-100 pb-1.5">
                Observações e Notas
              </h3>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {point.notes || 'Nenhuma observação registrada.'}
              </p>
            </section>

            {point.customFields && point.customFields.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-100 pb-1.5">
                  Informações Adicionais
                </h3>
                <dl className="space-y-2 text-xs">
                  {point.customFields.map((cf) => (
                    <div
                      key={cf.id}
                      className="flex items-baseline justify-between gap-3"
                    >
                      <dt className="text-slate-500">{cf.label || 'Campo'}</dt>
                      <dd className="text-slate-900 font-medium text-right">
                        {cf.value || '—'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </>
        ) : (
          /* Edit Mode Form */
          <div className="space-y-5">
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="pt-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Nome da Unidade
                </label>
                <input
                  id="pt-name"
                  type="text"
                  value={point.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  className="w-full px-3 py-2.5 text-base sm:py-1.5 sm:text-sm border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="pt-type"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Tipo
                  </label>
                  <select
                    id="pt-type"
                    value={point.type}
                    onChange={(e) =>
                      handleFieldChange('type', e.target.value as PointType)
                    }
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-slate-400"
                  >
                    {POINT_TYPE_ORDER.map((t) => (
                      <option key={t} value={t}>
                        {POINT_TYPE_CONFIG[t].shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="pt-status"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="pt-status"
                    value={point.status}
                    onChange={(e) =>
                      handleFieldChange(
                        'status',
                        e.target.value as OperationalStatus
                      )
                    }
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-slate-400"
                  >
                    {OPERATIONAL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="pt-official-id"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    ID
                  </label>
                  <input
                    id="pt-official-id"
                    type="text"
                    value={point.officialId || ''}
                    placeholder="Ex.: 163"
                    onChange={(e) =>
                      handleFieldChange('officialId', e.target.value)
                    }
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="pt-code"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Código / Tag
                  </label>
                  <input
                    id="pt-code"
                    type="text"
                    value={point.code}
                    onChange={(e) => handleFieldChange('code', e.target.value)}
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="pt-regional"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Regional
                  </label>
                  <input
                    id="pt-regional"
                    type="text"
                    value={point.regional || ''}
                    placeholder="Ex.: CENTRO-OESTE"
                    onChange={(e) =>
                      handleFieldChange('regional', e.target.value)
                    }
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="pt-operator"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Operador
                  </label>
                  <input
                    id="pt-operator"
                    type="text"
                    value={point.operator}
                    onChange={(e) => handleFieldChange('operator', e.target.value)}
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="pt-flow"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Vazão Nominal
                  </label>
                  <input
                    id="pt-flow"
                    type="text"
                    value={point.flowRate}
                    placeholder="Ex.: 35,0 L/s"
                    onChange={(e) => handleFieldChange('flowRate', e.target.value)}
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="pt-pop"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    População Atendida
                  </label>
                  <input
                    id="pt-pop"
                    type="text"
                    value={point.populationServed}
                    placeholder="Ex.: 12.400 hab."
                    onChange={(e) =>
                      handleFieldChange('populationServed', e.target.value)
                    }
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="pt-source"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Manancial / Fonte Hídrica
                </label>
                <input
                  id="pt-source"
                  type="text"
                  value={point.waterSource}
                  onChange={(e) => handleFieldChange('waterSource', e.target.value)}
                  className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                />
              </div>

              <div>
                <label
                  htmlFor="pt-process"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Processo / Tecnologia
                </label>
                <input
                  id="pt-process"
                  type="text"
                  value={point.treatmentProcess}
                  onChange={(e) =>
                    handleFieldChange('treatmentProcess', e.target.value)
                  }
                  className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Coordenadas (SIRGAS 2000)
                </span>
                <button
                  type="button"
                  onClick={() => onToggleReposition(point.id)}
                  className={`inline-flex items-center gap-1.5 min-h-11 px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
                    isRepositioning
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Move className="w-3 h-3" />
                  {isRepositioning ? 'Clique no mapa...' : 'Reposicionar'}
                </button>
              </div>
              <div className="grid grid-cols-2 max-[359px]:grid-cols-1 gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="pt-lat"
                    className="block text-[11px] text-slate-500 mb-1"
                  >
                    Latitude
                  </label>
                  <input
                    id="pt-lat"
                    type="number"
                    step="any"
                    value={point.lat}
                    onChange={(e) =>
                      handleFieldChange('lat', parseFloat(e.target.value) || 0)
                    }
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="pt-lon"
                    className="block text-[11px] text-slate-500 mb-1"
                  >
                    Longitude
                  </label>
                  <input
                    id="pt-lon"
                    type="number"
                    step="any"
                    value={point.lon}
                    onChange={(e) =>
                      handleFieldChange('lon', parseFloat(e.target.value) || 0)
                    }
                    className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="pt-address"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Endereço / Localidade
                </label>
                <input
                  id="pt-address"
                  type="text"
                  value={point.address}
                  onChange={(e) => handleFieldChange('address', e.target.value)}
                  className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <label
                htmlFor="pt-notes"
                className="block text-xs font-medium text-slate-700"
              >
                Observações Técnicas
              </label>
              <textarea
                id="pt-notes"
                rows={3}
                value={point.notes}
                onChange={(e) => handleFieldChange('notes', e.target.value)}
                className="w-full px-2.5 py-2.5 text-base sm:py-1.5 sm:text-xs border border-slate-200 rounded-md focus:outline-none focus:border-slate-400"
              />
            </div>

            {/* Custom Fields */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Campos Personalizados
                </span>
                <button
                  type="button"
                  onClick={handleAddCustomField}
                  className="inline-flex items-center gap-1 min-h-11 px-1 -mx-1 text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar campo
                </button>
              </div>
              {(point.customFields || []).map((cf) => (
                <div key={cf.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={cf.label}
                    placeholder="Rótulo"
                    onChange={(e) =>
                      handleUpdateCustomField(cf.id, 'label', e.target.value)
                    }
                    className="w-2/5 min-w-0 px-2 py-2.5 text-base sm:py-1 sm:text-xs border border-slate-200 rounded focus:outline-none focus:border-slate-400"
                  />
                  <input
                    type="text"
                    value={cf.value}
                    placeholder="Valor"
                    onChange={(e) =>
                      handleUpdateCustomField(cf.id, 'value', e.target.value)
                    }
                    className="flex-1 min-w-0 px-2 py-2.5 text-base sm:py-1 sm:text-xs border border-slate-200 rounded focus:outline-none focus:border-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomField(cf.id)}
                    title="Remover campo"
                    className="h-11 w-11 grid place-items-center text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Delete Point */}
            <div className="pt-4 border-t border-slate-200">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-11 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir este ponto
                </button>
              ) : (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-md space-y-2">
                  <p className="text-xs text-rose-900 font-medium">
                    Confirmar exclusão de "{point.name}"?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDeletePoint(point.id)}
                      className="flex-1 min-h-11 px-3 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                    >
                      Sim, excluir
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="flex-1 min-h-11 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
