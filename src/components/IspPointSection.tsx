import React from 'react';
import { CircleCheck, Target } from 'lucide-react';
import {
  ISP_META_PCT,
  findIspItemsForPointName,
  fmtM3h,
  fmtMi,
  fmtPct,
  fmtPp,
  normalizePointName,
} from '../lib/ispMetas';
import { IspBadge } from './IspBadge';
import { MetaAviso } from './MetaAviso';

const LIMITE_ITENS = 8;

/**
 * Seção "Metas ISP" do painel de detalhe do ponto.
 * Cruza o nome exibido do ponto com `pontosMapa` do dataset ISP (match exato + aliases já resolvidos).
 */
export const IspPointSection: React.FC<{ pointName: string }> = ({ pointName }) => {
  const itens = findIspItemsForPointName(pointName);
  if (itens.length === 0) return null;

  const normPoint = normalizePointName(pointName);
  const visiveis = itens.slice(0, LIMITE_ITENS);
  const restantes = itens.length - visiveis.length;

  return (
    <section className="space-y-3" aria-label="Metas ISP">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
        <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
          <Target className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
          Metas ISP
        </h3>
        <div className="flex items-center gap-1.5 shrink-0">
          {itens.length > 1 && (
            <span className="text-[10px] text-slate-500 tabular-nums">
              {itens.length} itens
            </span>
          )}
          <span className="inline-flex items-center whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
            meta {fmtPct(ISP_META_PCT, 0)}
          </span>
        </div>
      </div>

      <ul className="space-y-2">
        {visiveis.map((item) => {
          const abaixo = item.abaixoMeta || item.ispRefPct < ISP_META_PCT;
          const gapPp = Math.max(0, ISP_META_PCT - item.ispRefPct);
          const normLocal = normalizePointName(item.local);
          const mostrarLocal =
            normLocal.length > 0 &&
            normLocal !== normPoint &&
            !normPoint.includes(normLocal);
          const deficit = item.contratoAno - item.fornecidoAno;
          const ispTitulo =
            item.tipo === 'ISO'
              ? 'ISP por item (fornecido ÷ contrato). A planilha agrega os itens ISO em 91,53%.'
              : 'ISP por item (fornecido ÷ contrato)';

          return (
            <li
              key={`${item.item}-${item.row}`}
              className={`rounded-md border px-3 py-2 space-y-2 ${
                abaixo
                  ? 'border-rose-300 bg-rose-50/50'
                  : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 break-words leading-snug">
                    {item.sistema}
                  </div>
                  {mostrarLocal && (
                    <div className="mt-0.5 text-[11px] text-slate-500 break-words leading-snug">
                      {item.local}
                    </div>
                  )}
                </div>
                <IspBadge
                  pct={item.ispRefPct}
                  title={ispTitulo}
                  className="shrink-0"
                />
              </div>

              <p className="text-[11px] text-slate-600 tabular-nums leading-relaxed">
                {item.regional} · {item.tipo === 'INT' ? 'INT' : 'ISO'} · contrato{' '}
                {fmtM3h(item.contratoH)} × fornecido {fmtM3h(item.fornecidoH)}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10px] text-slate-500">
                <span>ISP ano (meta {fmtPct(ISP_META_PCT, 0)})</span>
                <span className="tabular-nums">
                  Leituras: {item.coberturaMeses}/12 meses
                </span>
              </div>

              {abaixo ? (
                <MetaAviso
                  compacto
                  status="critico"
                  titulo={`Fora da meta: ISP ${fmtPct(item.ispRefPct)} < ${fmtPct(ISP_META_PCT, 0)}`}
                  detalhe={
                    deficit > 0
                      ? `${fmtPp(gapPp)} abaixo da meta de ${fmtPct(ISP_META_PCT, 0)} · déficit ${fmtMi(deficit)} m³/ano`
                      : `${fmtPp(gapPp)} abaixo da meta de ${fmtPct(ISP_META_PCT, 0)}`
                  }
                />
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                  <CircleCheck className="w-3 h-3" aria-hidden="true" />
                  Acima da meta {fmtPct(ISP_META_PCT, 0)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {restantes > 0 && (
        <p className="text-[10px] text-slate-500">
          +{restantes} {restantes === 1 ? 'outro item' : 'outros itens'} vinculado
          {restantes === 1 ? '' : 's'} a este ponto.
        </p>
      )}
    </section>
  );
};
