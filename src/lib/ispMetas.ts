import rawIspMetas from '../data/isp-metas.json';

export interface IspItemMes {
  q: number;
  varPct: number;
}

export interface IspItem {
  row: number;
  item: number;
  regional: string;
  local: string;
  sistema: string;
  tipo: 'INT' | 'ISO';
  ids: number[];
  idsTexto: string[];
  contratoAno: number;
  contratoH: number;
  fornecidoAno: number;
  fornecidoH: number;
  ref: string;
  /** Coluna M da planilha (ISO = agregado 91,53 em todas). */
  ispAnualPct: number;
  meses: Array<IspItemMes | null>;
  ispCalcPct: number;
  ispAgregado: boolean;
  /** ISP do item = fornecido ÷ contrato × 100. Use este campo para comparar com a meta. */
  ispRefPct: number;
  abaixoMeta: boolean;
  coberturaMeses: number;
  pontosMapa: string[];
  matchTipo: 'exact' | 'alias' | 'nospace' | 'none' | string;
}

export interface IspGroupTotals {
  itens: number;
  contratoAno: number;
  contratoH: number;
  fornecidoAno: number;
  fornecidoH: number;
  ispPct: number;
}

export interface IspTotais extends IspGroupTotals {
  abaixoMeta: number;
  acimaMeta150: number;
  integrado: IspGroupTotals;
  isolado: IspGroupTotals;
  abaixoMetaIntegrado: number;
  abaixoMetaIsolado: number;
}

export interface IspRegional extends IspGroupTotals {
  regional: string;
  abaixoMeta: number;
  acimaMeta150: number;
  integrado: IspGroupTotals;
  isolado: IspGroupTotals;
}

export interface IspMensal {
  mes: string;
  indice: number;
  qTotal: number;
  contratoHTotal: number;
  fornecidoHTotal: number;
  ispMesPct: number;
  itensComDado: number;
  linhasComDado: number;
  coberturaPct: number;
}

export interface IspCicloResumo {
  rotulo: string;
  contratoAno: number;
  contratoH: number;
  fornecidoAno: number;
  fornecidoH: number;
  ispPct: number;
  vol12: number[];
  itens: number;
  abaixoMeta: number;
}

export interface IspMetasData {
  metaPct: number;
  ano: number;
  fonte: string;
  atualizadoEm: string;
  totais: IspTotais;
  regionais: IspRegional[];
  mensal: IspMensal[];
  cicloResumo: IspCicloResumo;
  anexoVII: {
    ano1: number;
    ano2: number;
    ano3: number;
  };
  aliases: Record<string, string[]>;
  itens: IspItem[];
}

export const ispMetasData = rawIspMetas as unknown as IspMetasData;

/** Meta do Índice de Satisfação (ISP): 98%. */
export const ISP_META_PCT = 98;
/** A partir deste valor o item é destacado como "acima de 150%". */
export const ISP_ACIMA_META_PCT = 150;

export type IspFaixa = 'abaixo' | 'meta' | 'acima';

export const ISP_FAIXA_LABELS: Record<IspFaixa, string> = {
  abaixo: 'Abaixo da meta',
  meta: 'Na meta (98–150%)',
  acima: 'Acima de 150%',
};

/**
 * Normaliza nomes de pontos/sistemas para comparação:
 * NFD sem acentos, minúsculas, não-alfanumérico → espaço, espaços colapsados.
 */
export function normalizePointName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const ispItemsByPoint: Map<string, IspItem[]> = (() => {
  const index = new Map<string, IspItem[]>();
  for (const item of ispMetasData.itens) {
    const seen = new Set<string>();
    for (const pointName of item.pontosMapa || []) {
      const key = normalizePointName(pointName);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const bucket = index.get(key);
      if (bucket) bucket.push(item);
      else index.set(key, [item]);
    }
  }
  return index;
})();

/**
 * Retorna TODOS os itens ISP que têm o ponto informado em `pontosMapa`
 * (nomes normalizados — aceita acentos/maiúsculas diferentes).
 */
export function findIspItemsForPointName(pointName: string): IspItem[] {
  const key = normalizePointName(pointName);
  if (!key) return [];
  return ispItemsByPoint.get(key) ?? [];
}

/** Classifica o ISP em relação à meta 98% e ao limite de 150%. */
export function ispFaixa(pct: number): IspFaixa {
  if (pct < ISP_META_PCT) return 'abaixo';
  if (pct < ISP_ACIMA_META_PCT) return 'meta';
  return 'acima';
}

function formatDecimal(value: number, casas: number): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(value);
}

/** Ex.: fmtPct(113.44) → "113,44%"; fmtPct(98, 0) → "98%". */
export function fmtPct(n: number, casas = 2): string {
  if (!Number.isFinite(n)) return '—';
  return `${formatDecimal(n, casas)}%`;
}

/** Ex.: fmtMi(185528469) → "185,5 mi". */
export function fmtMi(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return `${formatDecimal(n / 1_000_000, 1)} mi`;
}

/** Inteiro com separador de milhar pt-BR: fmtInt(21179.05) → "21.179". */
export function fmtInt(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(n);
}

/** Vazão em m³/h com casas adaptadas ao magnitude: 21179 → "21.179 m³/h"; 49.17 → "49,2 m³/h"; 8.564 → "8,56 m³/h". */
export function fmtM3h(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const casas = abs >= 1000 ? 0 : abs >= 10 ? 1 : 2;
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: casas,
  }).format(n);
  return `${formatted} m³/h`;
}

/** Pontos percentuais: fmtPp(15.44) → "15,44 p.p.". */
export function fmtPp(n: number, casas = 2): string {
  if (!Number.isFinite(n)) return '—';
  return `${formatDecimal(n, casas)} p.p.`;
}

/** ISP mensal derivado de um item: q do mês ÷ contrato horário do item × 100. */
export function ispItemMonthPct(item: IspItem, monthIndex: number): number | null {
  const mes = item.meses[monthIndex];
  if (!mes || !Number.isFinite(mes.q)) return null;
  if (!Number.isFinite(item.contratoH) || item.contratoH <= 0) return null;
  return (mes.q / item.contratoH) * 100;
}

/** Déficit anual do item: contrato − fornecido (m³/ano). Positivo = fornecido abaixo do contrato. */
export function ispItemDeficit(item: IspItem): number {
  return item.contratoAno - item.fornecidoAno;
}

export interface IspFaixaResumo {
  total: number;
  abaixo: number;
  meta: number;
  acima: number;
}

/** Contagem de itens por faixa de ISP (abaixo / na meta / acima de 150%). */
export function summarizeIspFaixas(itens: IspItem[]): IspFaixaResumo {
  const resumo: IspFaixaResumo = { total: itens.length, abaixo: 0, meta: 0, acima: 0 };
  for (const item of itens) resumo[ispFaixa(item.ispRefPct)] += 1;
  return resumo;
}

export interface IspHistogramaBin {
  id: string;
  rotulo: string;
  min: number;
  max: number | null;
  faixa: IspFaixa;
  count: number;
}

const ISP_HISTOGRAM_DEFS: ReadonlyArray<Omit<IspHistogramaBin, 'count'>> = [
  { id: 'lt50', rotulo: '<50%', min: 0, max: 50, faixa: 'abaixo' },
  { id: '50-70', rotulo: '50–70%', min: 50, max: 70, faixa: 'abaixo' },
  { id: '70-98', rotulo: '70–98%', min: 70, max: 98, faixa: 'abaixo' },
  { id: '98-110', rotulo: '98–110%', min: 98, max: 110, faixa: 'meta' },
  { id: '110-150', rotulo: '110–150%', min: 110, max: 150, faixa: 'meta' },
  { id: 'ge150', rotulo: '≥150%', min: 150, max: null, faixa: 'acima' },
];

/** Histograma de itens por faixa de ISP (fornecido ÷ contrato). */
export function ispHistograma(itens: IspItem[]): IspHistogramaBin[] {
  const bins = ISP_HISTOGRAM_DEFS.map((def) => ({ ...def, count: 0 }));
  for (const item of itens) {
    const pct = item.ispRefPct;
    if (!Number.isFinite(pct)) continue;
    const bin = bins.find(
      (b) => pct >= b.min && (b.max === null || pct < b.max)
    );
    if (bin) bin.count += 1;
  }
  return bins;
}

/** true se o item tem pelo menos uma leitura mensal (opcionalmente restrito aos índices informados). */
export function ispItemTemLeitura(
  item: IspItem,
  monthIndexes?: readonly number[]
): boolean {
  if (monthIndexes) return monthIndexes.some((i) => item.meses[i] != null);
  return item.meses.some((m) => m != null);
}

export interface IspItemMeta {
  /** Vazão meta: 98% da demanda contratada horária (m³/h). */
  metaH: number;
  /** Volume meta: 98% da demanda contratada anual (m³/ano). */
  metaAno: number;
  /** Vazão meta convertida em litros por segundo (l/s). */
  metaLps: number;
  /** Quanto falta de vazão para atingir a meta (m³/h); 0 se já atingiu. */
  gapH: number;
  /** Quanto falta de volume para atingir a meta (m³/ano); 0 se já atingiu. */
  gapAno: number;
  /** Folga de vazão acima da meta (m³/h); 0 se está abaixo. */
  folgaH: number;
  /** Folga de volume acima da meta (m³/ano); 0 se está abaixo. */
  folgaAno: number;
  /** Pontos percentuais abaixo da meta (0 se já atingiu). */
  gapPp: number;
}

/**
 * Metas que um item precisa bater para atingir o ISP de 98%
 * (98% da demanda contratada) e a distância (falta/folga) até elas.
 */
export function ispItemMeta(item: IspItem): IspItemMeta {
  const metaH = item.contratoH * (ISP_META_PCT / 100);
  const metaAno = item.contratoAno * (ISP_META_PCT / 100);
  return {
    metaH,
    metaAno,
    metaLps: metaH / 3.6,
    gapH: Math.max(0, metaH - item.fornecidoH),
    gapAno: Math.max(0, metaAno - item.fornecidoAno),
    folgaH: Math.max(0, item.fornecidoH - metaH),
    folgaAno: Math.max(0, item.fornecidoAno - metaAno),
    gapPp: Math.max(0, ISP_META_PCT - item.ispRefPct),
  };
}

/** Volume anual em m³/ano (pt-BR, casas adaptadas): 430752 → "430.752 m³/ano". */
export function fmtM3Ano(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const casas = abs >= 1000 ? 0 : abs >= 10 ? 1 : 2;
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: casas,
  }).format(n);
  return `${formatted} m³/ano`;
}

/** Vazão em litros por segundo com 2 casas: fmtLps(13.386) → "13,39 l/s". */
export function fmtLps(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return `${formatDecimal(n, 2)} l/s`;
}
