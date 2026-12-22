import React, { useMemo } from 'react';
import { RotateCcw, Search, Table2, TriangleAlert } from 'lucide-react';
import {
  ISP_ACIMA_META_PCT,
  ISP_META_PCT,
  fmtInt,
  fmtM3h,
  fmtMi,
  fmtPct,
  ispFaixa,
  ispMetasData,
  normalizePointName,
  type IspItem,
} from '../lib/ispMetas';
import { IspBadge } from './IspBadge';
import { MetaAviso } from './MetaAviso';

export type StatusFiltro = 'todos' | 'abaixo' | 'meta' | 'acima';
export type TipoFiltro = 'todos' | 'INT' | 'ISO';
export type SortKey = 'isp-asc' | 'isp-desc' | 'contrato-desc' | 'nome';

interface IspItemsTableProps {
  itens: IspItem[];
  search: string;
  onSearchChange: (value: string) => void;
  regional: string;
  onRegionalChange: (value: string) => void;
  tipo: TipoFiltro;
  onTipoChange: (value: TipoFiltro) => void;
  status: StatusFiltro;
  onStatusChange: (value: StatusFiltro) => void;
  sort: SortKey;
  onSortChange: (value: SortKey) => void;
  onReset: () => void;
}

const SELECT_CLASS =
  'h-10 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 outline-none transition-colors focus:border-slate-400 focus:ring-2 focus:ring-slate-200 sm:h-9';

const LABEL_CLASS =
  'block text-[10px] font-semibold uppercase tracking-wide text-slate-500';

const TIPO_BADGE_CLASS: Record<IspItem['tipo'], string> = {
  INT: 'border-sky-200 bg-sky-50 text-sky-700',
  ISO: 'border-violet-200 bg-violet-50 text-violet-700',
};

/**
 * Seção "Itens ISP (152)": busca por sistema/local + filtros de regional, tipo,
 * status e ordenação, com tabela rolável horizontalmente e destaque de linhas
 * abaixo da meta de 98%.
 */
export const IspItemsTable: React.FC<IspItemsTableProps> = ({
  itens,
  search,
  onSearchChange,
  regional,
  onRegionalChange,
  tipo,
  onTipoChange,
  status,
  onStatusChange,
  sort,
  onSortChange,
  onReset,
}) => {
  const regionais = useMemo(
    () => ispMetasData.regionais.map((r) => r.regional),
    []
  );

  const abaixoTotal = useMemo(
    () => itens.filter((i) => i.ispRefPct < ISP_META_PCT).length,
    [itens]
  );

  const filtrados = useMemo(() => {
    const termo = normalizePointName(search);
    const lista = itens.filter((item) => {
      if (regional !== 'todas' && item.regional !== regional) return false;
      if (tipo !== 'todos' && item.tipo !== tipo) return false;
      const faixa = ispFaixa(item.ispRefPct);
      if (status === 'abaixo' && faixa !== 'abaixo') return false;
      if (status === 'meta' && faixa !== 'meta') return false;
      if (status === 'acima' && faixa !== 'acima') return false;
      if (termo) {
        const texto = normalizePointName(`${item.sistema} ${item.local}`);
        if (!texto.includes(termo)) return false;
      }
      return true;
    });

    return [...lista].sort((a, b) => {
      switch (sort) {
        case 'isp-asc':
          return a.ispRefPct - b.ispRefPct || a.item - b.item;
        case 'isp-desc':
          return b.ispRefPct - a.ispRefPct || a.item - b.item;
        case 'contrato-desc':
          return b.contratoAno - a.contratoAno || a.item - b.item;
        case 'nome':
          return (
            a.sistema.localeCompare(b.sistema, 'pt-BR') ||
            a.local.localeCompare(b.local, 'pt-BR') ||
            a.item - b.item
          );
      }
    });
  }, [itens, search, regional, tipo, status, sort]);

  const temFiltro =
    search.trim() !== '' ||
    regional !== 'todas' ||
    tipo !== 'todos' ||
    status !== 'todos' ||
    sort !== 'isp-asc';

  return (
    <section
      id="isp-itens"
      aria-labelledby="isp-itens-titulo"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2
            id="isp-itens-titulo"
            className="flex items-center gap-2 text-sm font-bold tracking-tight text-slate-900 sm:text-base"
          >
            <span className="text-slate-400" aria-hidden="true">
              <Table2 className="h-4 w-4" />
            </span>
            Itens ISP ({itens.length})
          </h2>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:text-xs">
            Cada linha é um item da planilha ISP. ISP % = fornecido ÷ contrato
            × 100 (use este valor para comparar com a meta de 98%).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="text-[11px] text-slate-500 tabular-nums"
            aria-live="polite"
          >
            Exibindo <strong className="font-semibold text-slate-900">{filtrados.length}</strong>{' '}
            de {itens.length}
          </span>
          {status !== 'abaixo' && abaixoTotal > 0 && (
            <button
              type="button"
              onClick={() => onStatusChange('abaixo')}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-semibold text-rose-800 transition-colors hover:bg-rose-100 sm:h-9"
            >
              <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Ver itens abaixo da meta ({abaixoTotal})
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,0.82fr))_auto] lg:items-end">
          <label className="block min-w-0">
            <span className={LABEL_CLASS}>Buscar sistema ou local</span>
            <span className="relative mt-1 block">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Ex.: ETA Lagarto, Poço 2…"
                aria-label="Buscar item ISP por sistema ou local"
                className="h-10 w-full rounded-md border border-slate-200 bg-white pl-8 pr-2.5 text-base text-slate-700 outline-none transition-colors placeholder:text-slate-400 focus:border-slate-400 focus:ring-2 focus:ring-slate-200 sm:h-9 sm:text-xs"
              />
            </span>
          </label>

          <label className="block min-w-0">
            <span className={LABEL_CLASS}>Regional</span>
            <select
              value={regional}
              onChange={(e) => onRegionalChange(e.target.value)}
              aria-label="Filtrar por regional"
              className={`${SELECT_CLASS} mt-1`}
            >
              <option value="todas">Todas</option>
              {regionais.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label className="block min-w-0">
            <span className={LABEL_CLASS}>Tipo</span>
            <select
              value={tipo}
              onChange={(e) => onTipoChange(e.target.value as TipoFiltro)}
              aria-label="Filtrar por tipo"
              className={`${SELECT_CLASS} mt-1`}
            >
              <option value="todos">Todos</option>
              <option value="INT">INT · Integrado</option>
              <option value="ISO">ISO · Isolado</option>
            </select>
          </label>

          <label className="block min-w-0">
            <span className={LABEL_CLASS}>Status</span>
            <select
              value={status}
              onChange={(e) => onStatusChange(e.target.value as StatusFiltro)}
              aria-label="Filtrar por status em relação à meta"
              className={`${SELECT_CLASS} mt-1`}
            >
              <option value="todos">Todos</option>
              <option value="abaixo">Abaixo da meta (&lt;98%)</option>
              <option value="meta">Na meta (98–150%)</option>
              <option value="acima">Acima de 150%</option>
            </select>
          </label>

          <label className="block min-w-0">
            <span className={LABEL_CLASS}>Ordenar por</span>
            <select
              value={sort}
              onChange={(e) => onSortChange(e.target.value as SortKey)}
              aria-label="Ordenar itens ISP"
              className={`${SELECT_CLASS} mt-1`}
            >
              <option value="isp-asc">ISP ↑ (menor primeiro)</option>
              <option value="isp-desc">ISP ↓ (maior primeiro)</option>
              <option value="contrato-desc">Contrato ↓ (maior)</option>
              <option value="nome">Nome (A–Z)</option>
            </select>
          </label>

          <button
            type="button"
            onClick={onReset}
            disabled={!temFiltro}
            title="Limpar filtros e ordenação"
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Limpar filtros</span>
          </button>
        </div>

        {status === 'abaixo' && (
          <MetaAviso
            compacto
            status="critico"
            titulo={`Filtro ativo: exibindo ${filtrados.length} de ${itens.length} itens abaixo da meta de ${ISP_META_PCT}%`}
            detalhe={
              filtrados.length === 0
                ? 'Nenhum item abaixo da meta com os demais filtros aplicados. Use “Limpar filtros” para voltar ao total.'
                : `ISP abaixo de ${ISP_META_PCT}% (fornecido ÷ contrato). Linhas destacadas em vermelho; use “Limpar filtros” para ver todos os ${itens.length} itens.`
            }
          />
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[860px] border-collapse text-left text-xs">
          <caption className="sr-only">
            Itens ISP {ispMetasData.ano} — {itens.length} itens com sistema,
            local, regional, tipo, contrato e fornecido (m³/ano), ISP % e meses
            com leitura. Itens com ISP abaixo de {ISP_META_PCT}% estão
            destacados em vermelho com ícone de alerta. Exibindo{' '}
            {filtrados.length} de {itens.length} itens.
          </caption>
          <thead>
            <tr className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <th scope="col" className="px-2.5 py-2 font-semibold">
                #
              </th>
              <th scope="col" className="px-2.5 py-2 font-semibold">
                Sistema
              </th>
              <th scope="col" className="px-2.5 py-2 font-semibold">
                Regional
              </th>
              <th scope="col" className="px-2.5 py-2 font-semibold">
                Tipo
              </th>
              <th scope="col" className="px-2.5 py-2 text-right font-semibold">
                Contrato <span className="normal-case text-slate-400">m³/ano</span>
              </th>
              <th scope="col" className="px-2.5 py-2 text-right font-semibold">
                Fornecido <span className="normal-case text-slate-400">m³/ano</span>
              </th>
              <th scope="col" className="px-2.5 py-2 text-right font-semibold">
                ISP %
              </th>
              <th scope="col" className="px-2.5 py-2 text-center font-semibold">
                Meses
              </th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((item) => {
              const abaixo = item.ispRefPct < ISP_META_PCT;
              const idsTexto = item.idsTexto.length
                ? item.idsTexto.join(', ')
                : item.ids.length
                  ? item.ids.join(', ')
                  : '—';
              const tituloIsp =
                item.tipo === 'ISO'
                  ? `ISP do item = fornecido ÷ contrato. A planilha agrega os itens ISO em ${fmtPct(ispMetasData.totais.isolado.ispPct)}.${abaixo ? ' Abaixo da meta 98%.' : ''}`
                  : `ISP do item = fornecido ÷ contrato.${abaixo ? ' Abaixo da meta 98%.' : ''}`;

              return (
                <tr
                  key={`${item.item}-${item.row}`}
                  className={`border-t border-slate-100 ${
                    abaixo
                      ? 'bg-rose-50/40 hover:bg-rose-50/70'
                      : 'hover:bg-slate-50/80'
                  }`}
                  title={abaixo ? 'Abaixo da meta 98%' : undefined}
                >
                  <td className="px-2.5 py-2 align-top text-[11px] tabular-nums text-slate-400">
                    {item.item}
                  </td>
                  <td className="max-w-[260px] px-2.5 py-2 align-top">
                    <div
                      title={`IDs: ${idsTexto} · Ref.: ${item.ref} · Linha ${item.row}`}
                    >
                      <div className="break-words text-[11.5px] font-semibold leading-snug text-slate-900">
                        {item.sistema}
                      </div>
                      <div className="mt-0.5 break-words text-[10.5px] leading-snug text-slate-500">
                        {item.local}
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2 align-top text-[10.5px] font-medium text-slate-600">
                    {item.regional}
                  </td>
                  <td className="px-2.5 py-2 align-top">
                    <span
                      title={item.tipo === 'INT' ? 'Integrado' : 'Isolado'}
                      className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${TIPO_BADGE_CLASS[item.tipo]}`}
                    >
                      {item.tipo}
                    </span>
                  </td>
                  <td
                    className="whitespace-nowrap px-2.5 py-2 text-right align-top text-[11px] tabular-nums text-slate-700"
                    title={`${fmtInt(item.contratoAno)} m³/ano (${fmtMi(item.contratoAno)}) · ${fmtM3h(item.contratoH)}`}
                  >
                    {fmtInt(item.contratoAno)}
                  </td>
                  <td
                    className={`whitespace-nowrap px-2.5 py-2 text-right align-top text-[11px] tabular-nums ${
                      abaixo ? 'font-medium text-rose-800' : 'text-slate-700'
                    }`}
                    title={`${fmtInt(item.fornecidoAno)} m³/ano (${fmtMi(item.fornecidoAno)}) · ${fmtM3h(item.fornecidoH)}`}
                  >
                    {fmtInt(item.fornecidoAno)}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right align-top">
                    <span className="inline-flex items-center gap-1">
                      {abaixo && (
                        <span title="Abaixo da meta 98%" className="inline-flex">
                          <TriangleAlert
                            className="h-3.5 w-3.5 text-rose-600"
                            aria-hidden="true"
                          />
                        </span>
                      )}
                      <IspBadge pct={item.ispRefPct} title={tituloIsp} />
                    </span>
                  </td>
                  <td
                    className={`whitespace-nowrap px-2.5 py-2 text-center align-top text-[11px] tabular-nums ${
                      item.coberturaMeses === 0
                        ? 'text-slate-400'
                        : 'text-slate-600'
                    }`}
                    title={`${item.coberturaMeses} de 12 meses com leitura`}
                  >
                    {item.coberturaMeses}/12
                  </td>
                </tr>
              );
            })}

            {filtrados.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center">
                  <p className="text-xs font-semibold text-slate-700">
                    Nenhum item encontrado com os filtros atuais.
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Ajuste a busca ou limpe os filtros para ver os{' '}
                    {itens.length} itens.
                  </p>
                  <button
                    type="button"
                    onClick={onReset}
                    className="mt-3 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Limpar filtros
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="text-[10.5px] leading-relaxed text-slate-500">
        ISP % colorido por faixa: <span className="font-semibold text-rose-700">vermelho &lt; {ISP_META_PCT}%</span>{' '}
        · <span className="font-semibold text-emerald-700">verde {ISP_META_PCT}–{ISP_ACIMA_META_PCT}%</span>{' '}
        · <span className="font-semibold text-amber-700">âmbar ≥ {ISP_ACIMA_META_PCT}%</span>.
        Itens ISO têm ISP individual próprio; na planilha o grupo ISO é agregado
        em {fmtPct(ispMetasData.totais.isolado.ispPct)} (fornecido ÷ contrato do
        grupo). Meses = cobertura de leitura no ano (0–12).
      </p>
    </section>
  );
};
