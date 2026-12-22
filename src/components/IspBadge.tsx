import React from 'react';
import { fmtPct, ispFaixa, type IspFaixa } from '../lib/ispMetas';

export const ISP_FAIXA_BADGE_CLASS: Record<IspFaixa, string> = {
  abaixo: 'border-rose-200 bg-rose-50 text-rose-700',
  meta: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  acima: 'border-amber-200 bg-amber-50 text-amber-800',
};

export const ISP_FAIXA_TEXT_CLASS: Record<IspFaixa, string> = {
  abaixo: 'text-rose-700',
  meta: 'text-emerald-700',
  acima: 'text-amber-700',
};

export const ISP_FAIXA_BAR_CLASS: Record<IspFaixa, string> = {
  abaixo: 'bg-rose-500',
  meta: 'bg-emerald-500',
  acima: 'bg-amber-500',
};

interface IspBadgeProps {
  pct: number;
  casas?: number;
  title?: string;
  className?: string;
}

/** Badge de ISP colorido por faixa: rose (<98%), emerald (98–150%) e amber (≥150%). */
export const IspBadge: React.FC<IspBadgeProps> = ({
  pct,
  casas = 2,
  title,
  className = '',
}) => {
  const faixa = ispFaixa(pct);
  return (
    <span
      title={title}
      className={`inline-flex items-center justify-center whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums ${ISP_FAIXA_BADGE_CLASS[faixa]} ${className}`}
    >
      {fmtPct(pct, casas)}
    </span>
  );
};
