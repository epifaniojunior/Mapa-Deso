import React from 'react';
import { CircleCheck, TriangleAlert } from 'lucide-react';

export type MetaAvisoStatus = 'critico' | 'ok';

interface MetaAvisoProps {
  status: MetaAvisoStatus;
  titulo: React.ReactNode;
  detalhe?: React.ReactNode;
  /** Versão compacta para cards/listas. */
  compacto?: boolean;
  className?: string;
  /** Padrão: "alert" quando crítico e "status" quando ok. */
  role?: 'alert' | 'status';
}

/**
 * Bloco reutilizável de aviso de meta:
 * - crítico: bloco vermelho com ícone de alerta e role="alert";
 * - ok: faixa/selo verde discreto com role="status".
 */
export const MetaAviso: React.FC<MetaAvisoProps> = ({
  status,
  titulo,
  detalhe,
  compacto = false,
  className = '',
  role,
}) => {
  const critico = status === 'critico';
  const Icone = critico ? TriangleAlert : CircleCheck;

  return (
    <div
      role={role ?? (critico ? 'alert' : 'status')}
      className={`flex items-start border ${compacto ? 'gap-2 rounded-md px-3 py-2' : 'gap-2.5 rounded-xl px-4 py-3'} ${
        critico
          ? 'border-rose-200 bg-rose-50 text-rose-900'
          : 'border-emerald-200 bg-emerald-50 text-emerald-900'
      } ${className}`}
    >
      <Icone
        className={`shrink-0 mt-0.5 ${compacto ? 'w-3.5 h-3.5' : 'w-4 h-4'} ${
          critico ? 'text-rose-600' : 'text-emerald-600'
        }`}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <p
          className={`font-semibold leading-snug ${
            compacto ? 'text-[11px]' : 'text-xs sm:text-sm'
          }`}
        >
          {titulo}
        </p>
        {detalhe && (
          <p
            className={`leading-snug ${
              compacto ? 'mt-0.5 text-[10.5px]' : 'mt-1 text-[11px] sm:text-xs leading-relaxed'
            } ${critico ? 'text-rose-800' : 'text-emerald-800'}`}
          >
            {detalhe}
          </p>
        )}
      </div>
    </div>
  );
};
