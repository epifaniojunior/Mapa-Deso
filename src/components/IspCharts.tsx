import React, { useMemo } from 'react';
import {
  ISP_ACIMA_META_PCT,
  ISP_META_PCT,
  fmtInt,
  fmtM3h,
  fmtMi,
  fmtPct,
  ispFaixa,
  ispItemMonthPct,
  ispItemTemLeitura,
  type IspCicloResumo,
  type IspHistogramaBin,
  type IspItem,
  type IspMensal,
} from '../lib/ispMetas';

/* -------------------------------------------------------------------------- */
/*  Gauge (arco SVG) — global e mini gauges                                    */
/* -------------------------------------------------------------------------- */

const GAUGE_AXIS_MAX = 200;
const GAUGE_HEX: Record<ReturnType<typeof ispFaixa>, string> = {
  abaixo: '#e11d48',
  meta: '#059669',
  acima: '#d97706',
};

function polarPoint(cx: number, cy: number, r: number, frac: number) {
  const angle = Math.PI * (1 - frac);
  return { x: cx + r * Math.cos(angle), y: cy - r * Math.sin(angle) };
}

function gaugeArcPath(cx: number, cy: number, r: number): string {
  return `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
}

export const GaugeSvg: React.FC<{ pct: number; mini?: boolean }> = ({ pct, mini = false }) => {
  const faixa = ispFaixa(pct);
  const color = GAUGE_HEX[faixa];
  const valueFrac = Math.min(Math.max(pct / GAUGE_AXIS_MAX, 0), 1);
  const metaFrac = ISP_META_PCT / GAUGE_AXIS_MAX;

  if (mini) {
    const cx = 60;
    const cy = 56;
    const r = 44;
    const tickA = polarPoint(cx, cy, r - 6, metaFrac);
    const tickB = polarPoint(cx, cy, r + 6, metaFrac);
    return (
      <svg
        viewBox="0 0 120 66"
        preserveAspectRatio="xMidYMid meet"
        className="mx-auto block h-auto w-full max-w-[132px]"
        role="img"
        aria-label={`Gauge ISP: ${fmtPct(pct)}; meta ${fmtPct(ISP_META_PCT, 0)}`}
      >
        <title>{`ISP ${fmtPct(pct)} · meta ${fmtPct(ISP_META_PCT, 0)}`}</title>
        <path d={gaugeArcPath(cx, cy, r)} fill="none" stroke="#e2e8f0" strokeWidth={10} strokeLinecap="round" />
        {valueFrac > 0 && (
          <path
            d={gaugeArcPath(cx, cy, r)}
            fill="none"
            stroke={color}
            strokeWidth={10}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${valueFrac * 100} 100`}
          />
        )}
        <line x1={tickA.x} y1={tickA.y} x2={tickB.x} y2={tickB.y} stroke="#334155" strokeWidth={2} strokeLinecap="round">
          <title>{`Meta ${fmtPct(ISP_META_PCT, 0)}`}</title>
        </line>
      </svg>
    );
  }

  const cx = 100;
  const cy = 96;
  const r = 72;
  const tickA = polarPoint(cx, cy, r - 10, metaFrac);
  const tickB = polarPoint(cx, cy, r + 12, metaFrac);

  return (
    <svg
      viewBox="0 0 200 124"
      preserveAspectRatio="xMidYMid meet"
      className="mx-auto block h-auto w-full max-w-[232px]"
      role="img"
      aria-label={`Gauge do ISP global: ${fmtPct(pct)}; meta ${fmtPct(ISP_META_PCT, 0)}`}
    >
      <title>{`ISP global ${fmtPct(pct)} · meta ${fmtPct(ISP_META_PCT, 0)} (escala 0–${GAUGE_AXIS_MAX}%)`}</title>
      <path d={gaugeArcPath(cx, cy, r)} fill="none" stroke="#e2e8f0" strokeWidth={16} strokeLinecap="round" />
      {valueFrac > 0 && (
        <path
          d={gaugeArcPath(cx, cy, r)}
          fill="none"
          stroke={color}
          strokeWidth={16}
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${valueFrac * 100} 100`}
        />
      )}
      <line x1={tickA.x} y1={tickA.y} x2={tickB.x} y2={tickB.y} stroke="#334155" strokeWidth={2.2} strokeLinecap="round">
        <title>{`Meta ${fmtPct(ISP_META_PCT, 0)}`}</title>
      </line>
      <text x={cx} y={86} textAnchor="middle" fontSize={26} fontWeight={800} fill={color} className="tabular-nums">
        {fmtPct(pct)}
      </text>
      <text x={cx} y={102} textAnchor="middle" fontSize={10.5} fontWeight={500} fill="#64748b">
        meta {fmtPct(ISP_META_PCT, 0)}
      </text>
    </svg>
  );
};

/* -------------------------------------------------------------------------- */
/*  Farol de itens (donut SVG)                                                 */
/* -------------------------------------------------------------------------- */

export const FarolDonut: React.FC<{ abaixo: number; meta: number; acima: number }> = ({
  abaixo,
  meta,
  acima,
}) => {
  const total = abaixo + meta + acima;
  const cx = 88;
  const cy = 88;
  const r = 62;
  const strokeW = 24;
  const circ = 2 * Math.PI * r;

  const segments = [
    { key: 'abaixo', value: abaixo, color: '#f43f5e' },
    { key: 'meta', value: meta, color: '#10b981' },
    { key: 'acima', value: acima, color: '#f59e0b' },
  ];

  let acc = 0;

  return (
    <svg
      viewBox="0 0 176 176"
      preserveAspectRatio="xMidYMid meet"
      className="mx-auto block h-auto w-full max-w-[176px]"
      role="img"
      aria-label={`Farol de itens: ${abaixo} abaixo da meta, ${meta} na meta e ${acima} acima de 150%; total de ${total} itens`}
    >
      <title>{`Farol de itens: ${abaixo} abaixo da meta · ${meta} na meta · ${acima} acima de 150%`}</title>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#f1f5f9" strokeWidth={strokeW} />
      {total > 0 &&
        segments.map((seg) => {
          if (seg.value <= 0) return null;
          const dash = (seg.value / total) * circ;
          const offset = -(acc / total) * circ;
          acc += seg.value;
          return (
            <circle
              key={seg.key}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth={strokeW}
              strokeDasharray={`${Math.max(dash - 1.5, 0.5)} ${circ}`}
              strokeDashoffset={offset}
              transform={`rotate(-90 ${cx} ${cy})`}
            >
              <title>{`${seg.key === 'abaixo' ? 'Abaixo da meta' : seg.key === 'meta' ? 'Na meta' : 'Acima de 150%'}: ${seg.value} itens (${fmtPct((seg.value / total) * 100, 1)})`}</title>
            </circle>
          );
        })}
      <text x={cx} y={82} textAnchor="middle" fontSize={28} fontWeight={800} fill="#0f172a" className="tabular-nums">
        {total}
      </text>
      <text x={cx} y={99} textAnchor="middle" fontSize={11} fontWeight={500} fill="#64748b">
        itens
      </text>
    </svg>
  );
};

/* -------------------------------------------------------------------------- */
/*  Histograma de distribuição do ISP (barras HTML/CSS)                        */
/* -------------------------------------------------------------------------- */

const HIST_BAR_CLASS: Record<ReturnType<typeof ispFaixa>, string> = {
  abaixo: 'bg-rose-500',
  meta: 'bg-emerald-500',
  acima: 'bg-amber-500',
};

export const HistogramaBars: React.FC<{ bins: IspHistogramaBin[] }> = ({ bins }) => {
  const total = bins.reduce((sum, b) => sum + b.count, 0);
  const maxCount = Math.max(...bins.map((b) => b.count), 1);

  return (
    <div
      className="flex h-28 items-end gap-1.5 sm:gap-2"
      role="img"
      aria-label={`Histograma de ISP por item: ${bins.map((b) => `${b.rotulo}: ${b.count} itens`).join('; ')}`}
    >
      {bins.map((bin) => {
        const height = Math.max(3, Math.round((bin.count / maxCount) * 84));
        return (
          <div
            key={bin.id}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            title={`${bin.rotulo}: ${bin.count} ${bin.count === 1 ? 'item' : 'itens'} (${fmtPct(total ? (bin.count / total) * 100 : 0, 1)})`}
          >
            <span className="text-[10px] font-semibold leading-none tabular-nums text-slate-700">
              {bin.count}
            </span>
            <div
              className={`w-full max-w-[30px] rounded-t-[3px] ${HIST_BAR_CLASS[bin.faixa]}`}
              style={{ height: `${height}px` }}
            />
            <span className="whitespace-nowrap text-[10px] font-medium leading-none text-slate-500">
              {bin.rotulo}
            </span>
          </div>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Gráfico mensal: barras de demanda medida + linha de ISP (SVG responsivo)   */
/* -------------------------------------------------------------------------- */

const MONTHLY_W = 780;
const MONTHLY_H = 310;
const PLOT_LEFT = 58;
const PLOT_RIGHT = MONTHLY_W - 58;
const PLOT_TOP = 34;
const PLOT_BOTTOM = MONTHLY_H - 44;
const PLOT_W = PLOT_RIGHT - PLOT_LEFT;
const PLOT_H = PLOT_BOTTOM - PLOT_TOP;
const ISP_AXIS_MAX = 200;

/** Escala "redonda" com 4 intervalos (alinha grade do eixo esquerdo com 0–200% do direito). */
function niceMax4(maxValue: number): number {
  if (!(maxValue > 0)) return 4;
  const raw = maxValue / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const candidates = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const step = (candidates.find((c) => c * mag >= raw) ?? 10) * mag;
  return step * 4;
}

export const MonthlyIspChart: React.FC<{ months: IspMensal[]; ano: number }> = ({ months, ano }) => {
  if (months.length === 0) return null;

  const maxQ = Math.max(...months.map((m) => m.qTotal), 1);
  const qMax = niceMax4(maxQ);
  const slot = PLOT_W / months.length;
  const barW = Math.min(38, slot * 0.56);
  const xCenter = (i: number) => PLOT_LEFT + slot * (i + 0.5);
  const yQ = (q: number) =>
    PLOT_BOTTOM - (Math.min(Math.max(q, 0), qMax) / qMax) * PLOT_H;
  const yPct = (p: number) =>
    PLOT_BOTTOM - (Math.min(Math.max(p, 0), ISP_AXIS_MAX) / ISP_AXIS_MAX) * PLOT_H;
  const metaY = yPct(ISP_META_PCT);
  const pointsAttr = months
    .map((m, i) => `${xCenter(i).toFixed(2)},${yPct(m.ispMesPct).toFixed(2)}`)
    .join(' ');
  const lastIdx = months.length - 1;

  return (
    <div className="space-y-2">
      <ul
        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600"
        aria-label="Legenda do gráfico mensal"
      >
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-sky-400" aria-hidden="true" />
          Demanda medida (m³/h) — eixo esquerdo
        </li>
        <li className="inline-flex items-center gap-1.5">
          <svg width="22" height="10" viewBox="0 0 22 10" aria-hidden="true">
            <line x1="1" y1="5" x2="21" y2="5" stroke="#059669" strokeWidth="2.2" />
            <circle cx="11" cy="5" r="3" fill="#ffffff" stroke="#059669" strokeWidth="1.8" />
          </svg>
          ISP mensal (%) — eixo direito
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block w-5 border-t-2 border-dashed border-slate-600" aria-hidden="true" />
          Meta {fmtPct(ISP_META_PCT, 0)}
        </li>
      </ul>

      <div className="overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${MONTHLY_W} ${MONTHLY_H}`}
          preserveAspectRatio="xMidYMid meet"
          className="mx-auto block h-auto w-full min-w-[620px] max-w-[920px]"
          role="img"
          aria-label={`Evolução mensal do ISP em ${ano}: barras de demanda medida em m³/h e linha de ISP mensal em % de ${months[0].mes} a ${months[lastIdx].mes}, eixo direito de 0 a 200%, linha tracejada na meta de ${fmtPct(ISP_META_PCT, 0)}`}
        >
          <title>{`Evolução mensal ${ano} — demanda medida (m³/h) × ISP mensal (%)`}</title>

          {/* Grade + rótulos dos dois eixos */}
          {[0, 1, 2, 3, 4].map((k) => {
            const y = PLOT_BOTTOM - (k / 4) * PLOT_H;
            const qLabel = (qMax / 4) * k;
            const pLabel = (ISP_AXIS_MAX / 4) * k;
            return (
              <g key={k}>
                <line
                  x1={PLOT_LEFT}
                  x2={PLOT_RIGHT}
                  y1={y}
                  y2={y}
                  stroke={k === 0 ? '#cbd5e1' : '#e2e8f0'}
                  strokeWidth={1}
                />
                <text
                  x={PLOT_LEFT - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={11}
                  fill="#64748b"
                  className="tabular-nums"
                >
                  {fmtInt(qLabel)}
                </text>
                <text
                  x={PLOT_RIGHT + 8}
                  y={y + 3.5}
                  textAnchor="start"
                  fontSize={11}
                  fill="#64748b"
                  className="tabular-nums"
                >
                  {pLabel}%
                </text>
              </g>
            );
          })}

          <text x={PLOT_LEFT - 8} y={PLOT_TOP - 14} textAnchor="end" fontSize={10.5} fontWeight={600} fill="#64748b">
            m³/h
          </text>
          <text x={PLOT_RIGHT + 8} y={PLOT_TOP - 14} textAnchor="start" fontSize={10.5} fontWeight={600} fill="#64748b">
            %
          </text>

          {/* Barras de demanda medida */}
          {months.map((m, i) => {
            const cx = xCenter(i);
            const y = yQ(m.qTotal);
            const h = Math.max(1, PLOT_BOTTOM - y);
            return (
              <rect
                key={m.mes}
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={h}
                rx={3}
                fill="#38bdf8"
                fillOpacity={0.82}
              >
                <title>{`${m.mes}/${ano}: ${fmtInt(m.qTotal)} m³/h medidos · ISP mensal ${fmtPct(m.ispMesPct)} · ${m.itensComDado} itens com leitura (${fmtPct(m.coberturaPct, 1)})`}</title>
              </rect>
            );
          })}

          {/* Linha de referência da meta */}
          <g>
            <title>{`Meta ${fmtPct(ISP_META_PCT, 0)}`}</title>
            <line
              x1={PLOT_LEFT}
              x2={PLOT_RIGHT}
              y1={metaY}
              y2={metaY}
              stroke="#475569"
              strokeWidth={1.3}
              strokeDasharray="5 4"
            />
            <rect
              x={PLOT_LEFT + 4}
              y={metaY - 20}
              width={64}
              height={16}
              rx={3}
              fill="#ffffff"
              fillOpacity={0.93}
              stroke="#cbd5e1"
              strokeWidth={0.75}
            />
            <text x={PLOT_LEFT + 36} y={metaY - 8.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#475569">
              Meta {fmtPct(ISP_META_PCT, 0)}
            </text>
          </g>

          {/* Linha do ISP mensal (com contorno branco para contraste sobre as barras) */}
          <polyline
            points={pointsAttr}
            fill="none"
            stroke="#ffffff"
            strokeWidth={5}
            strokeLinejoin="round"
            strokeLinecap="round"
            opacity={0.9}
          />
          <polyline
            points={pointsAttr}
            fill="none"
            stroke="#059669"
            strokeWidth={2.4}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Pontos do ISP mensal */}
          {months.map((m, i) => {
            const cx = xCenter(i);
            const cy = yPct(m.ispMesPct);
            const last = i === lastIdx;
            return (
              <g key={m.mes}>
                <circle cx={cx} cy={cy} r={10} fill="transparent">
                  <title>{`${m.mes}/${ano}: ISP mensal ${fmtPct(m.ispMesPct)} · ${m.itensComDado} itens com leitura · demanda medida ${fmtInt(m.qTotal)} m³/h`}</title>
                </circle>
                <circle
                  cx={cx}
                  cy={cy}
                  r={last ? 4.4 : 3.5}
                  fill="#ffffff"
                  stroke="#059669"
                  strokeWidth={2.2}
                  pointerEvents="none"
                />
              </g>
            );
          })}

          {/* Rótulo do último ponto */}
          {(() => {
            const last = months[lastIdx];
            const cx = xCenter(lastIdx);
            const cy = yPct(last.ispMesPct);
            return (
              <text
                x={cx}
                y={cy - 9}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={700}
                fill="#047857"
                className="tabular-nums"
              >
                {fmtPct(last.ispMesPct, 1)}
              </text>
            );
          })()}

          {/* Rótulos dos meses */}
          {months.map((m, i) => (
            <text
              key={m.mes}
              x={xCenter(i)}
              y={PLOT_BOTTOM + 19}
              textAnchor="middle"
              fontSize={12.5}
              fontWeight={600}
              fill="#475569"
            >
              {m.mes}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Cobertura mensal (itens com leitura por mês)                               */
/* -------------------------------------------------------------------------- */

export const CoberturaMensalChart: React.FC<{
  months: IspMensal[];
  totalItens: number;
  ano: number;
}> = ({ months, totalItens, ano }) => {
  if (months.length === 0) return null;
  const minItens = Math.min(...months.map((m) => m.itensComDado));
  const maxItens = Math.max(...months.map((m) => m.itensComDado));

  return (
    <div
      className="flex items-end gap-1 sm:gap-1.5"
      role="img"
      aria-label={`Cobertura mensal: itens com leitura por mês, de ${minItens} a ${maxItens} dos ${totalItens} itens`}
    >
      {months.map((m) => {
        const fillPct = totalItens > 0 ? (m.itensComDado / totalItens) * 100 : 0;
        return (
          <div
            key={m.mes}
            className="flex min-w-0 flex-1 flex-col items-center gap-1"
            title={`${m.mes}/${ano}: ${m.itensComDado} de ${totalItens} itens com leitura (${fmtPct(m.coberturaPct, 1)})`}
          >
            <span className="text-[9px] font-medium leading-none tabular-nums text-slate-500 sm:text-[10px]">
              {m.itensComDado}
            </span>
            <div className="relative h-12 w-full max-w-[26px] overflow-hidden rounded-sm bg-slate-100">
              <div
                className="absolute inset-x-0 bottom-0 bg-sky-400"
                style={{ height: `${Math.min(100, fillPct)}%` }}
              />
            </div>
            <span className="text-[9px] font-semibold leading-none text-slate-500 sm:text-[10px]">
              {m.mes}
            </span>
          </div>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Mapa de calor mensal por item                                              */
/* -------------------------------------------------------------------------- */

export const HeatmapMensal: React.FC<{
  itens: IspItem[];
  months: IspMensal[];
  ano: number;
  limite?: number;
}> = ({ itens, months, ano, limite = 36 }) => {
  const { rows, totalComLeitura } = useMemo(() => {
    const indexes = months.map((m) => m.indice);
    const comLeitura = itens.filter((it) => ispItemTemLeitura(it, indexes));
    const ordenados = [...comLeitura].sort(
      (a, b) => a.ispRefPct - b.ispRefPct || a.item - b.item
    );
    return {
      totalComLeitura: comLeitura.length,
      rows: ordenados.slice(0, limite).map((item) => ({
        item,
        cells: months.map((m) => {
          const mes = item.meses[m.indice];
          return {
            mes: m.mes,
            indice: m.indice,
            q: mes?.q ?? null,
            pct: ispItemMonthPct(item, m.indice),
          };
        }),
      })),
    };
  }, [itens, months, limite]);

  if (months.length === 0 || rows.length === 0) return null;

  const primeiroMes = months[0].mes;
  const ultimoMes = months[months.length - 1].mes;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-900">
          Mapa de calor mensal por item ({primeiroMes}–{ultimoMes})
        </h3>
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500"
          aria-label="Legenda do mapa de calor"
        >
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded-sm bg-rose-500" aria-hidden="true" />
            ISP &lt; {fmtPct(ISP_META_PCT, 0)}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded-sm bg-emerald-500" aria-hidden="true" />
            ISP ≥ {fmtPct(ISP_META_PCT, 0)}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded-sm border border-slate-200 bg-slate-100" aria-hidden="true" />
            sem leitura
          </span>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        Célula = vazão do mês (q) ÷ contrato horário do item × 100. Mostrando os{' '}
        {rows.length} itens com leitura de menor ISP (de {totalComLeitura} itens com
        leitura; {itens.length} no total). Passe o cursor para ver os valores.
      </p>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[620px] border-separate border-spacing-0 text-left text-xs">
          <caption className="sr-only">
            Mapa de calor do ISP mensal ({primeiroMes} a {ultimoMes} de {ano}) para os{' '}
            {rows.length} itens com leitura de menor ISP anual
          </caption>
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-slate-500">
              <th
                scope="col"
                className="sticky left-0 z-10 border-b border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold"
              >
                Sistema
              </th>
              {months.map((m) => (
                <th
                  key={m.mes}
                  scope="col"
                  className="border-b border-slate-200 bg-slate-50 px-1 py-2 text-center font-semibold"
                >
                  {m.mes}
                </th>
              ))}
              <th
                scope="col"
                className="border-b border-slate-200 bg-slate-50 py-2 pl-2 pr-2.5 text-right font-semibold"
              >
                ISP ano
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, cells }) => (
              <tr key={item.item} className="group">
                <th
                  scope="row"
                  className="sticky left-0 z-[1] max-w-[190px] border-b border-slate-100 bg-white px-2.5 py-1 text-left font-normal group-hover:bg-slate-50"
                >
                  <div
                    className="truncate text-[11px] font-medium text-slate-800"
                    title={`${item.sistema} · ${item.local} · ${item.regional}`}
                  >
                    {item.sistema}
                  </div>
                </th>
                {cells.map((cell) => {
                  const descricao =
                    cell.pct === null
                      ? `${item.sistema} · ${cell.mes}/${ano}: sem leitura`
                      : `${item.sistema} · ${cell.mes}/${ano}: ISP ${fmtPct(cell.pct, 1)} (${fmtM3h(cell.q ?? 0)} ÷ ${fmtM3h(item.contratoH)})`;
                  return (
                    <td
                      key={cell.indice}
                      className="border-b border-slate-100 p-0.5"
                      title={descricao}
                      aria-label={descricao}
                    >
                      <div
                        className={`mx-auto h-5 w-full min-w-[18px] max-w-[30px] rounded-sm ${
                          cell.pct === null
                            ? 'bg-slate-100'
                            : cell.pct < ISP_META_PCT
                              ? 'bg-rose-500'
                              : 'bg-emerald-500'
                        }`}
                      />
                    </td>
                  );
                })}
                <td className="border-b border-slate-100 py-1 pl-2 pr-2.5 text-right">
                  <span
                    className={`text-[11px] font-bold tabular-nums ${
                      item.ispRefPct < ISP_META_PCT
                        ? 'text-rose-700'
                        : item.ispRefPct >= ISP_ACIMA_META_PCT
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {fmtPct(item.ispRefPct, 1)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[10px] text-slate-400">
        DEZ/{ano} é parcial e fica fora do mapa de calor. Itens sem leitura em nenhum
        mês não aparecem.
      </p>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Mini-gráfico do ciclo anterior (12 barras + linha do contrato mensal)      */
/* -------------------------------------------------------------------------- */

const CICLO_W = 340;
const CICLO_H = 74;
const CICLO_PAD_B = 6;
const MES_INICIAIS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export const CicloMiniChart: React.FC<{ ciclo: IspCicloResumo }> = ({ ciclo }) => {
  const refMensal = ciclo.contratoAno / 12;
  const maxVal = Math.max(...ciclo.vol12, refMensal, 1);
  const maxDomain = maxVal * 1.06;
  const plotH = CICLO_H - CICLO_PAD_B - 4;
  const slot = CICLO_W / ciclo.vol12.length;
  const barW = Math.min(20, slot * 0.62);
  const y = (v: number) => CICLO_H - CICLO_PAD_B - (Math.min(v, maxDomain) / maxDomain) * plotH;
  const yRef = y(refMensal);

  return (
    <svg
      viewBox={`0 0 ${CICLO_W} ${CICLO_H}`}
      preserveAspectRatio="xMidYMid meet"
      className="block h-auto w-full"
      role="img"
      aria-label={`Ciclo anterior: 12 barras de volume mensal e linha tracejada na demanda contratada mensal média de ${fmtMi(refMensal)} m³/mês`}
    >
      <title>{`Ciclo anterior — volume mensal (m³) × contrato mensal médio (${fmtInt(refMensal)} m³/mês)`}</title>
      {ciclo.vol12.map((v, i) => {
        const cx = slot * i + slot / 2;
        const top = y(v);
        return (
          <rect
            key={i}
            x={cx - barW / 2}
            y={top}
            width={barW}
            height={Math.max(1, CICLO_H - CICLO_PAD_B - top)}
            rx={2}
            fill="#94a3b8"
            fillOpacity={0.9}
          >
            <title>{`${MES_INICIAIS[i]}: ${fmtInt(v)} m³/mês · ${fmtPct((v / refMensal) * 100, 1)} da demanda contratada mensal`}</title>
          </rect>
        );
      })}
      <g>
        <title>{`Demanda contratada mensal média (contrato ÷ 12): ${fmtInt(refMensal)} m³/mês`}</title>
        <line
          x1={0}
          x2={CICLO_W}
          y1={yRef}
          y2={yRef}
          stroke="#0f172a"
          strokeWidth={1.4}
          strokeDasharray="4 3"
        />
      </g>
      <line
        x1={0}
        x2={CICLO_W}
        y1={CICLO_H - CICLO_PAD_B}
        y2={CICLO_H - CICLO_PAD_B}
        stroke="#cbd5e1"
        strokeWidth={1}
      />
    </svg>
  );
};
