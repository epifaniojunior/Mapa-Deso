import React from 'react';
import {
  ISP_META_PCT,
  fmtM3h,
  fmtMi,
  fmtPct,
  fmtPp,
  ispItemMeta,
  ispItemMonthPct,
  ispItemTemLeitura,
  ispMetasData,
  type IspItem,
  type IspItemMeta,
} from '../lib/ispMetas';

/** Meses considerados no gráfico: JAN–NOV (DEZ é parcial e fica fora). */
const MESES_JAN_NOV = [
  'JAN',
  'FEV',
  'MAR',
  'ABR',
  'MAI',
  'JUN',
  'JUL',
  'AGO',
  'SET',
  'OUT',
  'NOV',
] as const;
const INDICES_JAN_NOV = MESES_JAN_NOV.map((_, i) => i);

const COR = {
  emerald: '#059669',
  rose: '#e11d48',
  amber: '#d97706',
  petrol: '#0c4a6e',
  slateBar: '#64748b',
  grid: '#e2e8f0',
  baseline: '#cbd5e1',
  axis: '#64748b',
  unit: '#475569',
  text: '#334155',
  dark: '#0f172a',
} as const;

/** Rótulo com contorno branco para ficar legível sobre barras/linhas. */
const HALO = {
  stroke: '#ffffff',
  strokeWidth: 2.4,
  paintOrder: 'stroke' as const,
  strokeLinejoin: 'round' as const,
};

function formatarExatoM3Ano(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n)} m³/ano`;
}

function formatarTickM3h(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return fmtM3h(n).replace(' m³/h', '');
}

function statusMes(ispPct: number): string {
  const diff = ispPct - ISP_META_PCT;
  if (Math.abs(diff) < 0.005) return `na meta ${fmtPct(ISP_META_PCT, 0)}`;
  return diff > 0
    ? `acima da meta (${fmtPp(diff)} acima de ${fmtPct(ISP_META_PCT, 0)})`
    : `abaixo da meta (${fmtPp(-diff)} abaixo de ${fmtPct(ISP_META_PCT, 0)})`;
}

/**
 * Eixo direito de ISP (%): parte de 150% e arredonda para cima em degraus
 * "redondos" com 3 a 5 intervalos, para os rótulos ficarem limpos.
 */
function eixoIsp(maxValue: number): { max: number; ticks: number[] } {
  const alvo = Math.max(150, maxValue);
  for (const step of [50, 100, 200, 250, 500]) {
    const max = Math.ceil(alvo / step) * step;
    const intervalos = Math.round(max / step);
    if (intervalos >= 3 && intervalos <= 5) {
      return {
        max,
        ticks: Array.from({ length: intervalos + 1 }, (_, k) => k * step),
      };
    }
  }
  const step = 1000;
  const max = Math.ceil(alvo / step) * step;
  const intervalos = Math.max(3, Math.round(max / step));
  return {
    max,
    ticks: Array.from({ length: intervalos + 1 }, (_, k) => k * step),
  };
}

/* -------------------------------------------------------------------------- */
/*  Caso mensal (JAN–NOV): barras de vazão + linha de ISP + linhas de meta     */
/* -------------------------------------------------------------------------- */

const MW = 300;
const MH = 200;
const M_LEFT = 40;
const M_RIGHT = 270;
const M_TOP = 22;
const M_BOTTOM = 174;
const M_PLOT_W = M_RIGHT - M_LEFT;
const M_PLOT_H = M_BOTTOM - M_TOP;
const M_SLOT = M_PLOT_W / MESES_JAN_NOV.length;
const M_BAR_W = 10.5;

interface LeituraMes {
  mes: string;
  indice: number;
  q: number;
  isp: number;
  ok: boolean;
}

interface PontoMes extends LeituraMes {
  x: number;
  yIsp: number;
}

const MonthlyItemSvg: React.FC<{ item: IspItem; meta: IspItemMeta }> = ({
  item,
  meta,
}) => {
  const ano = ispMetasData.ano;

  const leituras: Array<LeituraMes | null> = MESES_JAN_NOV.map((mes, indice) => {
    const dado = item.meses[indice];
    if (!dado || !Number.isFinite(dado.q)) return null;
    const isp = ispItemMonthPct(item, indice);
    if (isp === null || !Number.isFinite(isp)) return null;
    return { mes, indice, q: dado.q, isp, ok: dado.q >= meta.metaH };
  });
  const comLeitura = leituras.filter((l): l is LeituraMes => l !== null);
  const maiorIsp = Math.max(...comLeitura.map((l) => l.isp), 0);
  const eixo = eixoIsp(maiorIsp);

  // Eixos sincronizados: max esquerdo = max direito × contratoH / 100.
  // Assim a linha de metaH (eixo esquerdo) coincide com a linha de 98% (eixo direito).
  const contratoSeguro = item.contratoH > 0 ? item.contratoH : 1;
  const maxQ = (eixo.max * contratoSeguro) / 100;

  const xMes = (indice: number) => M_LEFT + M_SLOT * (indice + 0.5);
  const yQ = (q: number) =>
    M_BOTTOM -
    (Math.min(Math.max(q, 0), maxQ) / maxQ) * M_PLOT_H;
  const yIsp = (isp: number) =>
    M_BOTTOM -
    (Math.min(Math.max(isp, 0), eixo.max) / eixo.max) * M_PLOT_H;

  const yContrato = yQ(item.contratoH);
  const yMeta = yQ(meta.metaH);

  const pontos: PontoMes[] = comLeitura.map((l) => ({
    ...l,
    x: xMes(l.indice),
    yIsp: yIsp(l.isp),
  }));

  // Quebra a polilinha em segmentos contínuos (meses sem leitura deixam lacuna).
  const segmentos: PontoMes[][] = [];
  let segmentoAtual: PontoMes[] = [];
  for (let i = 0; i < MESES_JAN_NOV.length; i += 1) {
    const ponto = pontos.find((p) => p.indice === i);
    if (ponto) {
      segmentoAtual.push(ponto);
    } else if (segmentoAtual.length > 0) {
      segmentos.push(segmentoAtual);
      segmentoAtual = [];
    }
  }
  if (segmentoAtual.length > 0) segmentos.push(segmentoAtual);

  const tituloLeitura = (l: { mes: string; q: number; isp: number }) =>
    `${l.mes}/${ano}: ${fmtM3h(l.q)} · ISP ${fmtPct(l.isp)} · ${statusMes(l.isp)} · meta de vazão ${fmtM3h(meta.metaH)}`;

  const temLacuna = comLeitura.length < MESES_JAN_NOV.length;

  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-white p-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        Evolução mensal {ano} · JAN–NOV · vazão × ISP
      </p>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${MW} ${MH}`}
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-auto"
          role="img"
          aria-label={`${item.sistema}: evolução mensal ${ano} de JAN a NOV. Barras verticais de vazão medida em m³/h, verdes quando atingem a meta de ${fmtM3h(meta.metaH)} e vermelhas quando ficam abaixo; linha azul-escura de ISP mensal em % (eixo direito, 0 a ${eixo.max}%) contra a meta de 98%. Demanda contratada ${fmtM3h(item.contratoH)}. ${comLeitura.length} de 11 meses com leitura.`}
        >
          <title>
            {`${item.sistema} — evolução mensal JAN–NOV/${ano}: vazão medida (m³/h) × ISP mensal (%). Contrato ${fmtM3h(item.contratoH)} · meta 98% ${fmtM3h(meta.metaH)}.`}
          </title>

          {/* Unidades dos eixos */}
          <text x={2} y={11} fontSize={8.5} fontWeight={600} fill={COR.unit}>
            m³/h
          </text>
          <text
            x={MW - 2}
            y={11}
            textAnchor="end"
            fontSize={8.5}
            fontWeight={600}
            fill={COR.unit}
          >
            % ISP
          </text>

          {/* Grade + rótulos dos dois eixos (alinhados) */}
          {eixo.ticks.map((tick) => {
            const y = M_BOTTOM - (tick / eixo.max) * M_PLOT_H;
            const qTick = (tick / 100) * item.contratoH;
            return (
              <g key={tick}>
                <line
                  x1={M_LEFT}
                  x2={M_RIGHT}
                  y1={y}
                  y2={y}
                  stroke={tick === 0 ? COR.baseline : COR.grid}
                  strokeWidth={1}
                />
                <text
                  x={M_LEFT - 4}
                  y={y + 3}
                  textAnchor="end"
                  fontSize={9}
                  fill={COR.axis}
                  className="tabular-nums"
                >
                  {formatarTickM3h(qTick)}
                </text>
                <text
                  x={M_RIGHT + 4}
                  y={y + 3}
                  textAnchor="start"
                  fontSize={9}
                  fill={COR.axis}
                  className="tabular-nums"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {/* Barras de vazão medida (m³/h) */}
          {leituras.map((leitura, indice) => {
            if (!leitura) return null;
            const cx = xMes(indice);
            const y = yQ(leitura.q);
            const altura = Math.max(1.2, M_BOTTOM - y);
            const cor = leitura.ok ? COR.emerald : COR.rose;
            return (
              <rect
                key={leitura.mes}
                x={cx - M_BAR_W / 2}
                y={y}
                width={M_BAR_W}
                height={altura}
                rx={1.5}
                fill={cor}
                fillOpacity={0.92}
              >
                <title>{tituloLeitura(leitura)}</title>
              </rect>
            );
          })}

          {/* Linha tracejada: demanda contratada (eixo esquerdo, m³/h) */}
          <g>
            <title>{`Demanda contratada: ${fmtM3h(item.contratoH)} (100% do contrato)`}</title>
            <line
              x1={M_LEFT}
              x2={M_RIGHT}
              y1={yContrato}
              y2={yContrato}
              stroke={COR.slateBar}
              strokeWidth={1.1}
              strokeDasharray="3 3"
            />
          </g>

          {/* Linha tracejada: meta 98% = metaH no eixo esquerdo = 98% no eixo direito */}
          <g>
            <title>{`Meta ${fmtPct(ISP_META_PCT, 0)}: vazão meta ${fmtM3h(meta.metaH)} · 98% no eixo direito`}</title>
            <line
              x1={M_LEFT}
              x2={M_RIGHT}
              y1={yMeta}
              y2={yMeta}
              stroke={COR.dark}
              strokeWidth={1.25}
              strokeDasharray="5 3"
            />
          </g>

          {/* Polilinha do ISP mensal (%) — segmentos contínuos */}
          {segmentos.map((segmento, idx) => {
            if (segmento.length < 2) return null;
            const pts = segmento
              .map((p) => `${p.x.toFixed(2)},${p.yIsp.toFixed(2)}`)
              .join(' ');
            return (
              <g key={`seg-${idx}`} pointerEvents="none">
                <polyline
                  points={pts}
                  fill="none"
                  stroke="#ffffff"
                  strokeOpacity={0.8}
                  strokeWidth={4}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <polyline
                  points={pts}
                  fill="none"
                  stroke={COR.petrol}
                  strokeWidth={1.8}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {/* Pontos do ISP mensal (%) com área de tooltip ampliada */}
          {pontos.map((p) => (
            <g key={`pt-${p.indice}`}>
              <circle
                cx={p.x}
                cy={p.yIsp}
                r={2.5}
                fill="#ffffff"
                stroke={COR.petrol}
                strokeWidth={1.5}
                pointerEvents="none"
              />
              <circle cx={p.x} cy={p.yIsp} r={8} fill="transparent">
                <title>{tituloLeitura(p)}</title>
              </circle>
            </g>
          ))}

          {/* Rótulos das linhas de referência */}
          <text
            x={M_LEFT + 4}
            y={yContrato - 4}
            fontSize={8.8}
            fontWeight={600}
            fill="#475569"
            {...HALO}
          >
            Contrato {fmtM3h(item.contratoH)}
          </text>
          <text
            x={M_LEFT + 4}
            y={yMeta + 9.5}
            fontSize={8.8}
            fontWeight={700}
            fill={COR.dark}
            {...HALO}
          >
            Meta 98% · {fmtM3h(meta.metaH)}
          </text>
          <text
            x={M_RIGHT - 4}
            y={yMeta - 3.5}
            textAnchor="end"
            fontSize={8.5}
            fontWeight={700}
            fill={COR.dark}
            {...HALO}
          >
            98%
          </text>

          {/* Rótulos dos meses (meses sem leitura ficam mais claros) */}
          {MESES_JAN_NOV.map((mes, indice) => {
            const temDado = leituras[indice] !== null;
            return (
              <text
                key={mes}
                x={xMes(indice)}
                y={M_BOTTOM + 14}
                textAnchor="middle"
                fontSize={8.8}
                fontWeight={temDado ? 600 : 400}
                fill={temDado ? '#475569' : '#cbd5e1'}
              >
                {mes}
              </text>
            );
          })}
        </svg>
      </div>

      <ul
        className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] leading-none text-slate-600"
        aria-label="Legenda do gráfico mensal do item"
      >
        <li className="inline-flex items-center gap-1">
          <span
            className="inline-block h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: COR.emerald }}
            aria-hidden="true"
          />
          Vazão ≥ meta
        </li>
        <li className="inline-flex items-center gap-1">
          <span
            className="inline-block h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: COR.rose }}
            aria-hidden="true"
          />
          Vazão &lt; meta
        </li>
        <li className="inline-flex items-center gap-1">
          <span
            className="inline-block h-[2px] w-3 rounded-full"
            style={{ backgroundColor: COR.petrol }}
            aria-hidden="true"
          />
          ISP mensal (%)
        </li>
        <li className="inline-flex items-center gap-1">
          <span
            className="inline-block w-3 border-t border-dashed border-slate-500"
            aria-hidden="true"
          />
          Contrato
        </li>
        <li className="inline-flex items-center gap-1">
          <span
            className="inline-block w-3 border-t border-dashed border-slate-900"
            aria-hidden="true"
          />
          Meta 98%
        </li>
      </ul>

      {temLacuna && (
        <p className="text-[9.5px] leading-snug text-slate-400">
          Meses sem leitura não têm barra nem ponto.
        </p>
      )}

      <p className="text-[10px] leading-snug text-slate-500">
        ISP mensal = vazão medida no mês ÷ demanda contratada (m³/h) × 100 ·
        DEZ/{ano} parcial (fora do gráfico).
      </p>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Caso anual (sem leituras JAN–NOV): Contrato × Meta 98% × Fornecido         */
/* -------------------------------------------------------------------------- */

const AW = 300;
const AH = 88;
const A_BAR_X = 60;
const A_BAR_W = 156;
const A_VALUE_X = 220;
const A_ROW_H = 26;
const A_TOP = 7;

const AnnualItemSvg: React.FC<{ item: IspItem; meta: IspItemMeta }> = ({
  item,
  meta,
}) => {
  const fornecidoOk = item.fornecidoAno >= meta.metaAno;
  const fornecidoCor = fornecidoOk ? COR.emerald : COR.rose;
  const linhas = [
    {
      id: 'contrato',
      rotulo: 'Contrato',
      valor: item.contratoAno,
      cor: COR.slateBar,
    },
    {
      id: 'meta',
      rotulo: 'Meta 98%',
      valor: meta.metaAno,
      cor: COR.amber,
    },
    {
      id: 'fornecido',
      rotulo: 'Fornecido',
      valor: item.fornecidoAno,
      cor: fornecidoCor,
    },
  ];
  const maxValor = Math.max(
    item.contratoAno,
    meta.metaAno,
    item.fornecidoAno,
    1
  );
  const ano = ispMetasData.ano;

  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-white p-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        Consolidado anual {ano} · m³/ano
      </p>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${AW} ${AH}`}
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-auto"
          role="img"
          aria-label={`${item.sistema}: consolidado anual — contrato ${fmtMi(item.contratoAno)} m³/ano, meta 98% ${fmtMi(meta.metaAno)} m³/ano e fornecido ${fmtMi(item.fornecidoAno)} m³/ano (${fornecidoOk ? 'acima' : 'abaixo'} da meta); ISP do item ${fmtPct(item.ispRefPct)}.`}
        >
          <title>
            {`${item.sistema} — consolidado anual ${ano}: contrato ${formatarExatoM3Ano(item.contratoAno)} · meta 98% ${formatarExatoM3Ano(meta.metaAno)} · fornecido ${formatarExatoM3Ano(item.fornecidoAno)} · ISP ${fmtPct(item.ispRefPct)}.`}
          </title>

          {linhas.map((linha, idx) => {
            const centro = A_TOP + A_ROW_H * idx + A_ROW_H / 2;
            const largura =
              linha.valor > 0
                ? Math.max(2, (linha.valor / maxValor) * A_BAR_W)
                : 0;
            const title = `${linha.rotulo}: ${formatarExatoM3Ano(linha.valor)} (${fmtMi(linha.valor)}) · ISP do item ${fmtPct(item.ispRefPct)}`;
            return (
              <g key={linha.id}>
                <title>{title}</title>
                <rect
                  x={A_BAR_X}
                  y={centro - 6}
                  width={A_BAR_W}
                  height={12}
                  rx={2.5}
                  fill="#f1f5f9"
                />
                <rect
                  x={A_BAR_X}
                  y={centro - 6}
                  width={largura}
                  height={12}
                  rx={2.5}
                  fill={linha.cor}
                />
                <rect
                  x={2}
                  y={centro - 2.5}
                  width={5}
                  height={5}
                  rx={1}
                  fill={linha.cor}
                />
                <text
                  x={10}
                  y={centro + 3.3}
                  fontSize={9.5}
                  fontWeight={600}
                  fill={COR.text}
                >
                  {linha.rotulo}
                </text>
                <text
                  x={A_VALUE_X}
                  y={centro + 3.3}
                  fontSize={9.5}
                  fontWeight={700}
                  fill={COR.dark}
                  className="tabular-nums"
                >
                  {fmtMi(linha.valor)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <ul
        className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] leading-none text-slate-600"
        aria-label="Legenda do consolidado anual do item"
      >
        <li className="inline-flex items-center gap-1">
          <span
            className="inline-block h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: COR.slateBar }}
            aria-hidden="true"
          />
          Contrato (m³/ano)
        </li>
        <li className="inline-flex items-center gap-1">
          <span
            className="inline-block h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: COR.amber }}
            aria-hidden="true"
          />
          Meta 98%
        </li>
        <li className="inline-flex items-center gap-1">
          <span
            className="inline-block h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: fornecidoCor }}
            aria-hidden="true"
          />
          Fornecido ({fornecidoOk ? '≥ meta' : '< meta'})
        </li>
      </ul>

      <p className="text-[10px] leading-snug text-slate-500">
        Sem leituras mensais na planilha ISP para este item — exibindo o
        consolidado anual.
      </p>
    </div>
  );
};

/**
 * Gráfico do item ISP na sidebar do ponto:
 * - com leituras em JAN–NOV: barras de vazão (m³/h) + linha de ISP mensal (%)
 *   + linhas tracejadas de contrato e meta 98% (DEZ parcial fica fora);
 * - sem leituras: consolidado anual Contrato × Meta 98% × Fornecido (m³/ano).
 */
export const IspItemChart: React.FC<{ item: IspItem }> = ({ item }) => {
  const meta = ispItemMeta(item);
  const temMensal = ispItemTemLeitura(item, INDICES_JAN_NOV);
  return temMensal ? (
    <MonthlyItemSvg item={item} meta={meta} />
  ) : (
    <AnnualItemSvg item={item} meta={meta} />
  );
};
