import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  ChartColumn,
  CircleAlert,
  CircleCheck,
  FileSpreadsheet,
  Gauge,
  History,
  Layers,
  MapPinned,
  Target,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Waves,
} from 'lucide-react';
import {
  ISP_META_PCT,
  fmtInt,
  fmtM3h,
  fmtMi,
  fmtPct,
  fmtPp,
  ispHistograma,
  ispItemDeficit,
  ispMetasData,
  summarizeIspFaixas,
} from '../lib/ispMetas';
import { IspBadge } from './IspBadge';
import { MetaAviso } from './MetaAviso';
import {
  CicloMiniChart,
  CoberturaMensalChart,
  FarolDonut,
  GaugeSvg,
  HeatmapMensal,
  HistogramaBars,
  MonthlyIspChart,
} from './IspCharts';
import {
  IspItemsTable,
  type SortKey,
  type StatusFiltro,
  type TipoFiltro,
} from './IspItemsTable';

const CARD = 'rounded-xl border border-slate-200 bg-white p-4 sm:p-5';

function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

const SectionTitle: React.FC<{
  id: string;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
}> = ({ id, icon, title, subtitle }) => (
  <div className="min-w-0">
    <h2
      id={id}
      className="flex items-center gap-2 text-sm font-bold tracking-tight text-slate-900 sm:text-base"
    >
      <span className="shrink-0 text-slate-400" aria-hidden="true">
        {icon}
      </span>
      {title}
    </h2>
    {subtitle && (
      <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:text-xs">
        {subtitle}
      </p>
    )}
  </div>
);

const KpiCard: React.FC<{
  label: string;
  icon: React.ReactNode;
  critico?: boolean;
  children: React.ReactNode;
}> = ({ label, icon, critico = false, children }) => (
  <div
    className={`rounded-xl border p-4 ${
      critico ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-white'
    }`}
  >
    <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
      <span className="text-slate-400" aria-hidden="true">
        {icon}
      </span>
      {label}
    </p>
    <div className="mt-2">{children}</div>
  </div>
);

interface IspMetasPanelProps {
  onClose: () => void;
}

/**
 * Painel "Metas ISP — 2026": dashboards customizados (SVG/CSS, sem libs de
 * gráfico) + tabela filtrável dos 152 itens da planilha ISP por mês.
 */
export const IspMetasPanel: React.FC<IspMetasPanelProps> = ({ onClose }) => {
  const data = ispMetasData;
  const totais = data.totais;
  const ano = data.ano;
  const metaOk = totais.ispPct >= ISP_META_PCT;
  const gapGlobal = totais.ispPct - ISP_META_PCT;
  const abaixoPct = totais.itens > 0 ? (totais.abaixoMeta / totais.itens) * 100 : 0;

  // Filtros da tabela (controlados aqui para o atalho "Ver abaixo da meta")
  const [search, setSearch] = useState('');
  const [regional, setRegional] = useState('todas');
  const [tipo, setTipo] = useState<TipoFiltro>('todos');
  const [status, setStatus] = useState<StatusFiltro>('todos');
  const [sort, setSort] = useState<SortKey>('isp-asc');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const resetFilters = () => {
    setSearch('');
    setRegional('todas');
    setTipo('todos');
    setStatus('todos');
    setSort('isp-asc');
  };

  const verAbaixo = () => {
    setSearch('');
    setRegional('todas');
    setTipo('todos');
    setStatus('abaixo');
    document
      .getElementById('isp-itens')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* ----------------------------- Dados derivados ---------------------------- */
  const months = data.mensal.filter((m) => m.mes !== 'DEZ');
  const dezMes = data.mensal.find((m) => m.mes === 'DEZ') ?? null;

  const leiturasMes = months.map((m) => m.itensComDado);
  const minLeit = Math.min(...leiturasMes);
  const maxLeit = Math.max(...leiturasMes);
  const leiturasTexto =
    minLeit === maxLeit ? `${minLeit}` : `${minLeit}–${maxLeit}`;

  const coberturas = months.map((m) => m.coberturaPct);
  const minCob = Math.min(...coberturas);
  const maxCob = Math.max(...coberturas);

  const faixaResumo = summarizeIspFaixas(data.itens);
  const histograma = ispHistograma(data.itens);

  const regionaisAbaixo = data.regionais.filter((r) => r.ispPct < ISP_META_PCT);
  const muitoBaixos = data.itens.filter((i) => i.ispRefPct < 50).length;

  const deficits = data.itens
    .filter((i) => i.ispRefPct < ISP_META_PCT)
    .map((item) => ({ item, deficit: ispItemDeficit(item) }))
    .filter((d) => d.deficit > 0)
    .sort((a, b) => b.deficit - a.deficit);
  const topDeficits = deficits.slice(0, 10);
  const maxDeficit = topDeficits[0]?.deficit ?? 1;
  const somaDeficits = deficits.reduce((acc, d) => acc + d.deficit, 0);

  const maxRegional = Math.max(
    ...data.regionais.map((r) => Math.max(r.contratoAno, r.fornecidoAno)),
    1
  );

  const ciclo = data.cicloResumo;
  const deltaIspCiclo = totais.ispPct - ciclo.ispPct;
  const refMensalCiclo = ciclo.contratoAno / 12;

  const alertasResumo: string[] = [];
  if (totais.abaixoMeta > 0) {
    alertasResumo.push(
      `${totais.abaixoMeta} de ${totais.itens} itens (${fmtPct(abaixoPct, 1)}) abaixo da meta`
    );
  }
  if (regionaisAbaixo.length > 0) {
    alertasResumo.push(
      `regional ${regionaisAbaixo
        .map((r) => `${r.regional} ${fmtPct(r.ispPct)}`)
        .join(', ')}`
    );
  }
  if (totais.isolado.ispPct < ISP_META_PCT) {
    alertasResumo.push(`Isolado ${fmtPct(totais.isolado.ispPct)}`);
  }
  const detalheBannerOk =
    alertasResumo.length > 0
      ? `${fmtPp(gapGlobal)} acima da meta no consolidado; porém: ${alertasResumo.join(' · ')}.`
      : `${fmtPp(gapGlobal)} acima da meta no consolidado, com todos os recortes dentro da meta.`;

  const blocosTipo: Array<{
    key: 'INT' | 'ISO';
    titulo: string;
    dados: typeof totais.integrado;
    abaixoMeta: number;
  }> = [
    {
      key: 'INT',
      titulo: 'Integrado',
      dados: totais.integrado,
      abaixoMeta: totais.abaixoMetaIntegrado,
    },
    {
      key: 'ISO',
      titulo: 'Isolado',
      dados: totais.isolado,
      abaixoMeta: totais.abaixoMetaIsolado,
    },
  ];

  const farolLegenda: Array<{
    key: string;
    label: string;
    count: number;
    dot: string;
    text: string;
  }> = [
    {
      key: 'abaixo',
      label: 'Abaixo da meta (<98%)',
      count: faixaResumo.abaixo,
      dot: 'bg-rose-500',
      text: 'text-rose-700',
    },
    {
      key: 'meta',
      label: 'Na meta (98–150%)',
      count: faixaResumo.meta,
      dot: 'bg-emerald-500',
      text: 'text-emerald-700',
    },
    {
      key: 'acima',
      label: 'Acima de 150%',
      count: faixaResumo.acima,
      dot: 'bg-amber-500',
      text: 'text-amber-700',
    },
  ];

  return (
    <div
      role="region"
      aria-label="Painel de metas ISP"
      className="flex-1 min-h-0 min-w-0 overflow-y-auto bg-slate-50"
    >
      <div className="mx-auto w-full max-w-6xl space-y-5 px-3 py-4 sm:px-6 sm:py-6">
        {/* Cabeçalho */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 sm:h-9 sm:px-3"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Voltar ao mapa</span>
            </button>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-bold tracking-tight text-slate-900 sm:text-2xl">
                <Target
                  className="h-5 w-5 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                Metas ISP — {ano}
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  <FileSpreadsheet className="h-3 w-3" aria-hidden="true" />
                  Planilha ISP por mês
                </span>
              </h1>
              <p className="mt-1 text-[11px] leading-snug text-slate-500 sm:text-xs">
                Índice de Satisfação · meta {fmtPct(ISP_META_PCT, 0)} · demanda
                contratada × fornecida
              </p>
            </div>
          </div>
          <p className="flex shrink-0 items-center gap-1.5 text-[10.5px] text-slate-400 sm:pt-2">
            <CalendarDays className="h-3 w-3" aria-hidden="true" />
            Atualizado em {formatDateBR(data.atualizadoEm)}
          </p>
        </div>

        {/* Banner da meta */}
        {metaOk ? (
          <MetaAviso
            status="ok"
            titulo={`Meta de ${fmtPct(ISP_META_PCT, 0)} atingida — ISP geral ${fmtPct(totais.ispPct)}`}
            detalhe={detalheBannerOk}
          />
        ) : (
          <MetaAviso
            status="critico"
            titulo={`Meta não atingida: ISP geral ${fmtPct(totais.ispPct)} está ${fmtPp(ISP_META_PCT - totais.ispPct)} abaixo da meta de ${fmtPct(ISP_META_PCT, 0)}`}
            detalhe={`${totais.abaixoMeta} de ${totais.itens} itens (${fmtPct(abaixoPct, 1)}) estão abaixo da meta.`}
          />
        )}

        {/* KPIs */}
        <section
          aria-label="Indicadores gerais de metas ISP"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <KpiCard
            label="ISP Global"
            icon={<Gauge className="h-3.5 w-3.5" />}
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span
                className={`text-2xl font-extrabold leading-none tracking-tight tabular-nums sm:text-3xl ${
                  metaOk ? 'text-slate-900' : 'text-rose-700'
                }`}
              >
                {fmtPct(totais.ispPct)}
              </span>
              {metaOk ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  acima da meta {fmtPct(ISP_META_PCT, 0)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                  <TrendingDown className="h-3 w-3" aria-hidden="true" />
                  abaixo da meta {fmtPct(ISP_META_PCT, 0)}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] text-slate-600 tabular-nums">
              {metaOk ? `+${fmtPp(gapGlobal)}` : `−${fmtPp(ISP_META_PCT - totais.ispPct)}`}{' '}
              frente à meta · {totais.itens} itens
            </p>
          </KpiCard>

          <KpiCard
            label="Contrato · demanda contratada"
            icon={<FileSpreadsheet className="h-3.5 w-3.5" />}
          >
            <div
              className="flex flex-wrap items-baseline gap-x-1.5"
              title={`${fmtInt(totais.contratoAno)} m³/ano`}
            >
              <span className="text-2xl font-extrabold leading-none tracking-tight text-slate-900 tabular-nums sm:text-[28px]">
                {fmtMi(totais.contratoAno)}
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                m³/ano
              </span>
            </div>
            <p className="mt-2 text-[11px] text-slate-600 tabular-nums">
              {fmtM3h(totais.contratoH)}{' '}
              <span className="text-slate-400">·</span> {totais.itens} itens
            </p>
          </KpiCard>

          <KpiCard
            label="Fornecido · demanda medida"
            icon={<Waves className="h-3.5 w-3.5" />}
          >
            <div
              className="flex flex-wrap items-baseline gap-x-1.5"
              title={`${fmtInt(totais.fornecidoAno)} m³/ano`}
            >
              <span className="text-2xl font-extrabold leading-none tracking-tight text-slate-900 tabular-nums sm:text-[28px]">
                {fmtMi(totais.fornecidoAno)}
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                m³/ano
              </span>
            </div>
            <p className="mt-2 text-[11px] text-slate-600 tabular-nums">
              {fmtM3h(totais.fornecidoH)}{' '}
              <span className="text-slate-400">·</span> {totais.itens} itens
            </p>
          </KpiCard>

          <KpiCard
            label="Itens abaixo da meta"
            icon={<TriangleAlert className="h-3.5 w-3.5 text-rose-500" />}
            critico
          >
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-2xl font-extrabold leading-none tracking-tight text-rose-700 tabular-nums sm:text-[28px]">
                {totais.abaixoMeta}
              </span>
              <span className="text-sm font-semibold text-rose-800 tabular-nums">
                de {totais.itens}
              </span>
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] font-medium text-rose-800 tabular-nums">
              <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-100/70 px-2 py-0.5 text-[10px] font-semibold">
                {fmtPct(abaixoPct, 1)} dos itens
              </span>
              <span>{totais.acimaMeta150} acima de 150%</span>
            </p>
          </KpiCard>

          <KpiCard
            label={`Integrado (INT) · ${totais.integrado.itens} itens`}
            icon={<Layers className="h-3.5 w-3.5" />}
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span
                className={`text-2xl font-extrabold leading-none tracking-tight tabular-nums sm:text-[28px] ${
                  totais.integrado.ispPct >= ISP_META_PCT
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                }`}
              >
                {fmtPct(totais.integrado.ispPct)}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  totais.integrado.ispPct >= ISP_META_PCT
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {totais.integrado.ispPct >= ISP_META_PCT
                  ? `acima da meta ${fmtPct(ISP_META_PCT, 0)}`
                  : `abaixo da meta ${fmtPct(ISP_META_PCT, 0)}`}
              </span>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-slate-600 tabular-nums">
              {totais.abaixoMetaIntegrado} de {totais.integrado.itens} abaixo
              da meta · contrato {fmtMi(totais.integrado.contratoAno)} ·{' '}
              {fmtM3h(totais.integrado.contratoH)}
            </p>
          </KpiCard>

          <KpiCard
            label={`Isolado (ISO) · ${totais.isolado.itens} itens`}
            icon={<CircleAlert className="h-3.5 w-3.5 text-rose-500" />}
            critico
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-2xl font-extrabold leading-none tracking-tight text-rose-700 tabular-nums sm:text-[28px]">
                {fmtPct(totais.isolado.ispPct)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                abaixo da meta {fmtPct(ISP_META_PCT, 0)}
              </span>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-rose-800 tabular-nums">
              {totais.abaixoMetaIsolado} de {totais.isolado.itens} abaixo da
              meta · {fmtPp(ISP_META_PCT - totais.isolado.ispPct)} abaixo de
              98% · contrato {fmtMi(totais.isolado.contratoAno)} m³/ano
            </p>
          </KpiCard>
        </section>

        {/* Resumo & alertas */}
        <section aria-labelledby="isp-resumo" className="space-y-3">
          <SectionTitle
            id="isp-resumo"
            icon={<Gauge className="h-4 w-4" />}
            title="Resumo & alertas"
            subtitle="Farol de itens, gauge do ISP global e os recortes que exigem atenção."
          />
          <div className="grid items-stretch gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {/* Farol de itens */}
            <div className={CARD}>
              <h3 className="text-xs font-bold text-slate-900">Farol de itens</h3>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                Os {faixaResumo.total} itens frente à meta de{' '}
                {fmtPct(ISP_META_PCT, 0)} e ao limite de 150%.
              </p>
              <div className="mt-3 grid grid-cols-[minmax(0,132px)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[minmax(0,150px)_minmax(0,1fr)]">
                <FarolDonut
                  abaixo={faixaResumo.abaixo}
                  meta={faixaResumo.meta}
                  acima={faixaResumo.acima}
                />
                <ul className="space-y-2">
                  {farolLegenda.map((row) => (
                    <li
                      key={row.key}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50/70 px-2 py-1.5 text-[11px]"
                    >
                      <span className="flex min-w-0 items-center gap-1.5 text-slate-700">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-sm ${row.dot}`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span
                        className={`shrink-0 font-bold tabular-nums ${row.text}`}
                      >
                        {row.count}{' '}
                        <span className="font-normal text-slate-400">
                          ({fmtPct((row.count / faixaResumo.total) * 100, 1)})
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[10.5px] leading-snug text-slate-500 tabular-nums">
                {faixaResumo.abaixo} abaixo de 98% · {faixaResumo.meta} entre 98%
                e 150% · {faixaResumo.acima} com 150% ou mais.
              </p>
            </div>

            {/* Gauge global + mini gauges */}
            <div className={`${CARD} flex flex-col`}>
              <h3 className="text-xs font-bold text-slate-900">
                Gauge do ISP global
              </h3>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                Escala 0–200%; marca escura = meta {fmtPct(ISP_META_PCT, 0)}.
              </p>
              <div className="mt-2 flex-1">
                <GaugeSvg pct={totais.ispPct} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                <div className="min-w-0 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Integrado
                  </p>
                  <GaugeSvg pct={totais.integrado.ispPct} mini />
                  <p className="mt-0.5 text-[11px] font-bold tabular-nums text-emerald-700">
                    {fmtPct(totais.integrado.ispPct)}
                  </p>
                  <p className="text-[9.5px] text-slate-500 tabular-nums">
                    {totais.integrado.itens} itens · {totais.abaixoMetaIntegrado}{' '}
                    abaixo da meta
                  </p>
                </div>
                <div className="min-w-0 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Isolado
                  </p>
                  <GaugeSvg pct={totais.isolado.ispPct} mini />
                  <p className="mt-0.5 text-[11px] font-bold tabular-nums text-rose-700">
                    {fmtPct(totais.isolado.ispPct)}{' '}
                    <span className="font-semibold">· abaixo da meta</span>
                  </p>
                  <p className="text-[9.5px] text-slate-500 tabular-nums">
                    {totais.isolado.itens} itens · {totais.abaixoMetaIsolado}{' '}
                    abaixo da meta
                  </p>
                </div>
              </div>
            </div>

            {/* Alertas */}
            <div className="space-y-3 rounded-xl border border-rose-200 bg-white p-4 sm:p-5 lg:col-span-2 xl:col-span-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <TriangleAlert
                    className="h-4 w-4 text-rose-600"
                    aria-hidden="true"
                  />
                  Alertas de meta
                </h3>
                <span className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 tabular-nums">
                  meta {fmtPct(ISP_META_PCT, 0)}
                </span>
              </div>

              <div className="space-y-2">
                {regionaisAbaixo.map((r) => (
                  <MetaAviso
                    key={r.regional}
                    compacto
                    status="critico"
                    titulo={`${r.regional} abaixo da meta: ${fmtPct(r.ispPct)}`}
                    detalhe={`${fmtPp(ISP_META_PCT - r.ispPct)} abaixo de 98% · ${r.abaixoMeta} de ${r.itens} itens da regional fora da meta.`}
                  />
                ))}
                {totais.isolado.ispPct < ISP_META_PCT && (
                  <MetaAviso
                    compacto
                    status="critico"
                    titulo={`Isolado abaixo da meta: ${fmtPct(totais.isolado.ispPct)}`}
                    detalhe={`${fmtPp(ISP_META_PCT - totais.isolado.ispPct)} abaixo de 98% · ${totais.abaixoMetaIsolado} de ${totais.isolado.itens} itens ISO fora da meta.`}
                  />
                )}
                {totais.abaixoMeta > 0 && (
                  <MetaAviso
                    compacto
                    status="critico"
                    titulo={`${totais.abaixoMeta} de ${totais.itens} itens abaixo da meta (${fmtPct(abaixoPct, 1)})`}
                    detalhe={`${muitoBaixos} itens têm ISP abaixo de 50%. Déficit somado dos itens abaixo da meta: ${fmtMi(somaDeficits)} m³/ano.`}
                  />
                )}
                {regionaisAbaixo.length === 0 &&
                  totais.isolado.ispPct >= ISP_META_PCT &&
                  totais.abaixoMeta === 0 && (
                    <MetaAviso
                      compacto
                      status="ok"
                      titulo="Nenhum recorte abaixo da meta"
                      detalhe="Todos os itens e regionais estão com ISP igual ou acima de 98%."
                    />
                  )}
              </div>

              {totais.abaixoMeta > 0 && (
                <button
                  type="button"
                  onClick={verAbaixo}
                  className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100 sm:h-9"
                >
                  <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Ver itens abaixo da meta ({totais.abaixoMeta})
                </button>
              )}
              <p className="text-[10px] leading-snug text-slate-500">
                Alertas calculados pelo ISP por item (fornecido ÷ contrato). Os
                itens ISO têm ISP individual próprio; o grupo ISO é agregado em{' '}
                {fmtPct(totais.isolado.ispPct)} na planilha.
              </p>
            </div>
          </div>
        </section>

        {/* Evolução mensal */}
        <section aria-labelledby="isp-evolucao" className="space-y-3">
          <SectionTitle
            id="isp-evolucao"
            icon={<ChartColumn className="h-4 w-4" />}
            title={`Evolução mensal ${ano}`}
            subtitle="Demanda medida (barras, eixo esquerdo em m³/h) e ISP mensal (linha, eixo direito em %)."
          />
          <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
            <div className={CARD}>
              <MonthlyIspChart months={months} ano={ano} />
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[10.5px] leading-relaxed text-slate-500 tabular-nums">
                ISP mensal = vazão medida ÷ demanda contratada dos{' '}
                {leiturasTexto} itens com leitura no mês (de {totais.itens}).{' '}
                {dezMes
                  ? `DEZ/${ano} parcial (${dezMes.itensComDado} ${
                      dezMes.itensComDado === 1 ? 'item' : 'itens'
                    }) — fora do gráfico.`
                  : ''}
              </p>
            </div>
            <div className={`${CARD} flex flex-col`}>
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <CalendarDays
                  className="h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                Cobertura mensal
              </h3>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                Itens com leitura por mês (de {totais.itens}).
              </p>
              <div className="mt-4 flex flex-1 items-end">
                <div className="w-full">
                  <CoberturaMensalChart
                    months={months}
                    totalItens={totais.itens}
                    ano={ano}
                  />
                </div>
              </div>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[10.5px] leading-relaxed text-slate-500 tabular-nums">
                Cobertura de {fmtPct(minCob, 1)} ({minLeit}{' '}
                {minLeit === 1 ? 'item' : 'itens'}) a {fmtPct(maxCob, 1)} (
                {maxLeit} {maxLeit === 1 ? 'item' : 'itens'}). Meses sem leitura
                não entram no ISP mensal.
              </p>
            </div>
          </div>
        </section>

        {/* Visão regional */}
        <section aria-labelledby="isp-regionais" className="space-y-3">
          <SectionTitle
            id="isp-regionais"
            icon={<MapPinned className="h-4 w-4" />}
            title="Visão regional"
            subtitle="Desempenho das quatro regionais frente à meta de 98%, barras de contrato × fornecido e comparação INT × ISO."
          />

          <div className={CARD}>
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Desempenho por regional
                </h3>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                  Barras na mesma escala (0–200%); linha tracejada = meta{' '}
                  {fmtPct(ISP_META_PCT, 0)}. Regionais abaixo da meta ficam em
                  destaque vermelho.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-sm bg-emerald-500"
                    aria-hidden="true"
                  />
                  ≥ meta
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-sm bg-rose-500"
                    aria-hidden="true"
                  />
                  abaixo da meta
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="inline-block h-3 border-l border-dashed border-slate-800"
                    aria-hidden="true"
                  />
                  meta 98%
                </span>
              </div>
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {data.regionais.map((r) => {
                const abaixo = r.ispPct < ISP_META_PCT;
                const gap = ISP_META_PCT - r.ispPct;
                const largura = Math.min(100, Math.max(0, (r.ispPct / 200) * 100));
                return (
                  <div
                    key={r.regional}
                    className={`rounded-lg border p-3 ${
                      abaixo
                        ? 'border-rose-300 bg-rose-50/40'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1.5">
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold tracking-tight text-slate-900">
                          {r.regional}
                        </h4>
                        <p className="text-[10px] text-slate-500 tabular-nums">
                          {r.itens} itens · {r.abaixoMeta} abaixo da meta ·{' '}
                          {r.acimaMeta150} acima de 150%
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`text-base font-extrabold leading-none tabular-nums ${
                            abaixo ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {fmtPct(r.ispPct)}
                        </span>
                        {abaixo ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800"
                            title={`${fmtPp(gap)} abaixo de 98%`}
                          >
                            <TriangleAlert
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            abaixo da meta
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            <CircleCheck
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            ≥ meta
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className="mt-3"
                      title={`${r.regional}: ISP ${fmtPct(r.ispPct)} = fornecido ${fmtMi(r.fornecidoAno)} ÷ contrato ${fmtMi(r.contratoAno)} m³/ano · escala 0–200% · meta 98%`}
                    >
                      <div className="relative h-5 overflow-hidden rounded-md bg-white ring-1 ring-inset ring-slate-200">
                        <div
                          className={`h-full rounded-r-sm ${
                            abaixo ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${largura}%` }}
                        />
                        <div
                          className="pointer-events-none absolute inset-y-0 left-[49%] border-l border-dashed border-slate-900"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="relative mt-1 h-3 select-none text-[9px] tabular-nums text-slate-400">
                        <span className="absolute left-0">0%</span>
                        <span className="absolute left-[24.5%] -translate-x-1/2">
                          50%
                        </span>
                        <span className="absolute left-[49%] -translate-x-1/2 font-semibold text-slate-600">
                          98%
                        </span>
                        <span className="absolute left-[74.5%] -translate-x-1/2">
                          150%
                        </span>
                        <span className="absolute right-0">200%</span>
                      </div>
                    </div>

                    {abaixo ? (
                      <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-rose-800 tabular-nums">
                        <TriangleAlert
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        {fmtPp(gap)} abaixo de 98%
                      </p>
                    ) : (
                      <p className="mt-2 text-[11px] font-medium text-slate-700 tabular-nums">
                        {fmtPp(r.ispPct - ISP_META_PCT)} acima de 98%
                      </p>
                    )}
                    <p className="mt-0.5 text-[10px] text-slate-600 tabular-nums">
                      INT {fmtPct(r.integrado.ispPct)} ({r.integrado.itens}{' '}
                      itens) · ISO {fmtPct(r.isolado.ispPct)} ({r.isolado.itens}{' '}
                      itens)
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            {/* Contrato × Fornecido por regional */}
            <div className={CARD}>
              <h3 className="text-xs font-bold text-slate-900">
                Contrato × Fornecido por regional
              </h3>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                Volume anual (m³/ano) em barras agrupadas; fornecimento em
                vermelho quando a regional fica abaixo de 98%.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-sm bg-sky-700"
                    aria-hidden="true"
                  />
                  Contrato (m³/ano)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-sm bg-emerald-500"
                    aria-hidden="true"
                  />
                  Fornecido (≥98%)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-sm bg-rose-500"
                    aria-hidden="true"
                  />
                  Fornecido (&lt;98%)
                </span>
              </div>

              <div className="mt-4 flex gap-2">
                <div
                  className="relative h-40 w-12 shrink-0 text-right text-[9px] tabular-nums text-slate-400"
                  aria-hidden="true"
                >
                  <span className="absolute right-0 top-0 -translate-y-1/2">
                    {fmtMi(maxRegional)}
                  </span>
                  <span className="absolute right-0 top-1/2 -translate-y-1/2">
                    {fmtMi(maxRegional / 2)}
                  </span>
                  <span className="absolute bottom-0 right-0 translate-y-1/2">
                    0
                  </span>
                </div>
                <div className="relative h-40 min-w-0 flex-1">
                  {[0, 50, 100].map((p) => (
                    <div
                      key={p}
                      className={`absolute inset-x-0 border-t ${
                        p === 0
                          ? 'border-slate-300'
                          : 'border-dashed border-slate-200'
                      }`}
                      style={{ bottom: `${p}%` }}
                      aria-hidden="true"
                    />
                  ))}
                  <div className="absolute inset-0 flex items-end">
                    {data.regionais.map((r) => {
                      const abaixo = r.ispPct < ISP_META_PCT;
                      return (
                        <div
                          key={r.regional}
                          className="flex h-full min-w-0 flex-1 items-end justify-center gap-1 sm:gap-1.5"
                          title={`${r.regional}: contrato ${fmtMi(r.contratoAno)} m³/ano × fornecido ${fmtMi(r.fornecidoAno)} m³/ano · ISP ${fmtPct(r.ispPct)}`}
                        >
                          <div
                            className="w-4 rounded-t-sm bg-sky-700 sm:w-5"
                            style={{
                              height: `${(r.contratoAno / maxRegional) * 100}%`,
                            }}
                          />
                          <div
                            className={`w-4 rounded-t-sm sm:w-5 ${
                              abaixo ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                            style={{
                              height: `${(r.fornecidoAno / maxRegional) * 100}%`,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="mt-1.5 flex gap-2">
                <div className="w-12 shrink-0" aria-hidden="true" />
                <div className="grid min-w-0 flex-1 grid-cols-4 gap-1">
                  {data.regionais.map((r) => (
                    <div key={r.regional} className="min-w-0 text-center">
                      <p
                        className="truncate text-[9.5px] font-semibold text-slate-600"
                        title={r.regional}
                      >
                        {r.regional}
                      </p>
                      <p
                        className={`text-[10px] font-bold tabular-nums ${
                          r.ispPct < ISP_META_PCT
                            ? 'text-rose-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {fmtPct(r.ispPct)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[10.5px] leading-snug text-slate-500 tabular-nums">
                NORTE responde por {fmtMi(data.regionais[3]?.fornecidoAno ?? 0)}{' '}
                dos {fmtMi(totais.fornecidoAno)} m³/ano fornecidos; SUL é a única
                regional com ISP abaixo de 98%.
              </p>
            </div>

            {/* Integrado × Isolado */}
            <div className={CARD}>
              <h3 className="text-xs font-bold text-slate-900">
                Integrado × Isolado
              </h3>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                O fornecimento integrado (INT) puxa o ISP global para cima; o
                isolado (ISO) está abaixo da meta.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {blocosTipo.map(({ key, titulo, dados, abaixoMeta }) => {
                  const abaixo = dados.ispPct < ISP_META_PCT;
                  return (
                    <div
                      key={key}
                      className={`rounded-lg border p-3 ${
                        abaixo
                          ? 'border-rose-300 bg-rose-50/50'
                          : 'border-emerald-200 bg-emerald-50/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold text-slate-900">
                          {titulo}{' '}
                          <span className="font-medium text-slate-500">
                            ({key})
                          </span>
                        </h4>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                            key === 'INT'
                              ? 'border-sky-200 bg-sky-50 text-sky-700'
                              : 'border-violet-200 bg-violet-50 text-violet-700'
                          }`}
                        >
                          {dados.itens} itens
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span
                          className={`text-2xl font-extrabold leading-none tabular-nums ${
                            abaixo ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {fmtPct(dados.ispPct)}
                        </span>
                        {abaixo ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-800 tabular-nums">
                            <TriangleAlert
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            {fmtPp(ISP_META_PCT - dados.ispPct)} abaixo de 98%
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 tabular-nums">
                            <CircleCheck
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            {fmtPp(dados.ispPct - ISP_META_PCT)} acima de 98%
                          </span>
                        )}
                      </div>
                      <div
                        className="relative mt-2.5 h-2 overflow-hidden rounded-full bg-white ring-1 ring-inset ring-slate-200"
                        title={`Escala 0–200% · meta 98% · ${titulo} ${fmtPct(dados.ispPct)}`}
                      >
                        <div
                          className={`h-full ${
                            abaixo ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                          style={{
                            width: `${Math.min(100, (dados.ispPct / 200) * 100)}%`,
                          }}
                        />
                        <div
                          className="absolute inset-y-0 left-[49%] border-l border-dashed border-slate-900"
                          aria-hidden="true"
                        />
                      </div>
                      <dl className="mt-2.5 space-y-1 text-[11px] tabular-nums">
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Contrato</dt>
                          <dd className="text-right font-medium text-slate-800">
                            {fmtMi(dados.contratoAno)} m³/ano
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Fornecido</dt>
                          <dd className="text-right font-medium text-slate-800">
                            {fmtMi(dados.fornecidoAno)} m³/ano
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">
                            Itens abaixo da meta
                          </dt>
                          <dd
                            className={`text-right font-semibold ${
                              abaixoMeta > 0
                                ? 'text-rose-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {abaixoMeta} de {dados.itens}
                          </dd>
                        </div>
                      </dl>
                      {key === 'ISO' && (
                        <p
                          className="mt-2 text-[10px] leading-snug text-slate-500"
                          title="O ISP individual de cada item ISO é fornecido ÷ contrato do item; a planilha agrega o grupo ISO em 91,53%."
                        >
                          Itens ISO têm ISP individual próprio; a planilha agrega
                          o grupo em 91,53%.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Distribuição & dispersão */}
        <section aria-labelledby="isp-distribuicao" className="space-y-3">
          <SectionTitle
            id="isp-distribuicao"
            icon={<ChartColumn className="h-4 w-4" />}
            title="Distribuição & dispersão"
            subtitle="Como os itens se distribuem nas faixas de ISP, onde estão os maiores déficits anuais e o mapa de calor mês a mês."
          />
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            {/* Histograma */}
            <div className={CARD}>
              <h3 className="text-xs font-bold text-slate-900">
                Histograma de ISP por item
              </h3>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                Contagem de itens em cada faixa de ISP (fornecido ÷ contrato).
                Vermelho &lt; 98%, verde 98–150% e âmbar ≥ 150%.
              </p>
              <div className="mt-3">
                <HistogramaBars bins={histograma} />
              </div>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[10.5px] leading-snug text-slate-500 tabular-nums">
                {faixaResumo.abaixo} itens abaixo de 98% ({muitoBaixos} com menos
                de 50%) · {faixaResumo.meta} entre 98% e 150% ·{' '}
                {faixaResumo.acima} com 150% ou mais.
              </p>
            </div>

            {/* Top 10 déficits */}
            <div className={CARD}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <h3 className="text-xs font-bold text-slate-900">
                  Top 10 maiores déficits anuais
                </h3>
                <span className="text-[10px] text-slate-500">
                  déficit = contrato − fornecido
                </span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                Itens abaixo da meta de 98% com maior volume contratado não
                fornecido (m³/ano).
              </p>
              <ol className="mt-3 space-y-2">
                {topDeficits.map(({ item, deficit }, idx) => (
                  <li key={`${item.item}-${item.row}`} className="space-y-1">
                    <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                      <div className="flex min-w-0 flex-1 items-start gap-1.5">
                        <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-slate-100 text-[9px] font-bold tabular-nums text-slate-500">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p
                            className="truncate text-[11px] font-semibold leading-snug text-slate-900"
                            title={`${item.sistema} · ${item.local}`}
                          >
                            {item.sistema}
                          </p>
                          <p
                            className="truncate text-[10px] leading-snug text-slate-500"
                            title={`${item.local} · ${item.regional} · ${item.tipo}`}
                          >
                            {item.regional} · {item.tipo} · {item.local}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-[11px] font-semibold tabular-nums text-slate-700">
                          {fmtMi(deficit)}
                          <span className="text-[9px] font-normal text-slate-400">
                            {' '}
                            m³/ano
                          </span>
                        </span>
                        <IspBadge
                          pct={item.ispRefPct}
                          casas={1}
                          title={`ISP ${fmtPct(item.ispRefPct)} · abaixo da meta 98%`}
                        />
                      </div>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-rose-500"
                        style={{
                          width: `${Math.max(1.5, (deficit / maxDeficit) * 100)}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ol>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[10.5px] leading-snug text-slate-500 tabular-nums">
                Déficit somado dos {deficits.length} itens abaixo da meta:{' '}
                <strong className="font-semibold text-slate-700">
                  {fmtMi(somaDeficits)} m³/ano
                </strong>
                . Barras normalizadas pelo maior déficit ({fmtMi(maxDeficit)}{' '}
                m³/ano — {topDeficits[0]?.item.sistema}).
              </p>
            </div>
          </div>

          {/* Mapa de calor mensal */}
          <div className={CARD}>
            <HeatmapMensal
              itens={data.itens}
              months={months}
              ano={ano}
              limite={30}
            />
          </div>
        </section>

        {/* Itens ISP (tabela filtrável) */}
        <IspItemsTable
          itens={data.itens}
          search={search}
          onSearchChange={setSearch}
          regional={regional}
          onRegionalChange={setRegional}
          tipo={tipo}
          onTipoChange={setTipo}
          status={status}
          onStatusChange={setStatus}
          sort={sort}
          onSortChange={setSort}
          onReset={resetFilters}
        />

        {/* Ciclo anterior */}
        <section aria-labelledby="isp-ciclo" className="space-y-3">
          <SectionTitle
            id="isp-ciclo"
            icon={<History className="h-4 w-4" />}
            title="Ciclo anterior (RESUMO)"
            subtitle="Referência de fechamento do ciclo anterior para comparar com 2026."
          />
          <div
            className={`${CARD} grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center`}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800 tabular-nums">
                  <CircleCheck
                    className="h-3.5 w-3.5 text-emerald-600"
                    aria-hidden="true"
                  />
                  ISP {fmtPct(ciclo.ispPct)} · {ciclo.abaixoMeta} de{' '}
                  {ciclo.itens} abaixo da meta
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  acima de 98%
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] tabular-nums sm:grid-cols-3">
                <div>
                  <dt className="text-slate-500">ISP ciclo anterior</dt>
                  <dd className="font-bold text-slate-900">
                    {fmtPct(ciclo.ispPct)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">2026 vs ciclo anterior</dt>
                  <dd
                    className={`font-bold ${
                      deltaIspCiclo < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {deltaIspCiclo === 0
                      ? '0,00 p.p.'
                      : `${deltaIspCiclo > 0 ? '+' : '−'}${fmtPp(Math.abs(deltaIspCiclo))}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Abaixo da meta</dt>
                  <dd className="font-bold text-slate-900">
                    {ciclo.abaixoMeta} de {ciclo.itens}{' '}
                    <span className="font-normal text-slate-500">
                      (2026: {totais.abaixoMeta})
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Contrato</dt>
                  <dd className="font-bold text-slate-900">
                    {fmtMi(ciclo.contratoAno)} m³/ano
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Fornecido</dt>
                  <dd className="font-bold text-slate-900">
                    {fmtMi(ciclo.fornecidoAno)} m³/ano
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Contrato ÷ 12</dt>
                  <dd className="font-bold text-slate-900">
                    {fmtMi(refMensalCiclo)} m³/mês
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-[10.5px] leading-snug text-slate-500 tabular-nums">
                No ciclo anterior o ISP ficou {fmtPp(ciclo.ispPct - ISP_META_PCT)}{' '}
                acima da meta, mas {ciclo.abaixoMeta} itens já estavam abaixo de
                98%; em 2026 são {totais.abaixoMeta} itens e o ISP consolidado
                caiu {fmtPp(Math.abs(deltaIspCiclo))}.
              </p>
            </div>

            <div className="min-w-0">
              <CicloMiniChart ciclo={ciclo} />
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-sm bg-slate-400"
                    aria-hidden="true"
                  />
                  Volume mensal (m³/mês)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="inline-block w-5 border-t border-dashed border-slate-900"
                    aria-hidden="true"
                  />
                  Contrato ÷ 12 ({fmtMi(refMensalCiclo)} m³/mês ·{' '}
                  {fmtInt(refMensalCiclo)} m³)
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
