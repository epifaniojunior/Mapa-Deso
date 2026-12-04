import React from 'react';
import { MapBaseLayer } from '../types/map';

interface MapLayerSwitcherProps {
  value: MapBaseLayer;
  onChange: (layer: MapBaseLayer) => void;
}

const LAYER_OPTIONS: {
  id: MapBaseLayer;
  label: string;
  description: string;
}[] = [
  {
    id: 'clean',
    label: 'Padrão',
    description: 'Mapa vetorial limpo dos municípios',
  },
  {
    id: 'streets',
    label: 'Ruas',
    description: 'Mapa com ruas, rodovias e bairros (OpenStreetMap)',
  },
  {
    id: 'satellite',
    label: 'Satélite',
    description: 'Imagens de satélite com rodovias e localidades',
  },
];

const LayerMiniPreview: React.FC<{ id: MapBaseLayer }> = ({ id }) => {
  if (id === 'clean') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        className="rounded-[3px] border border-slate-300 shrink-0 bg-slate-50"
        aria-hidden="true"
      >
        <path
          d="M2 5 L8 2 L15 6 L13 14 L5 15 Z"
          fill="#FFFFFF"
          stroke="#475569"
          strokeWidth="1.2"
        />
        <circle cx="9" cy="8.5" r="2.2" fill="#2585D8" />
      </svg>
    );
  }

  if (id === 'streets') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        className="rounded-[3px] border border-slate-300 shrink-0 bg-[#F2EFE9]"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="18" height="18" fill="#EFECE4" />
        <rect x="2" y="2" width="5" height="5" rx="0.6" fill="#CBE6A3" />
        <rect x="11" y="10" width="5" height="6" rx="0.6" fill="#D4E8F7" />
        <path d="M0 10 L18 5" stroke="#FBBF24" strokeWidth="2.2" />
        <path d="M7 0 L10 18" stroke="#FFFFFF" strokeWidth="2" />
        <path d="M0 10 L18 5" stroke="#FFFFFF" strokeWidth="0.9" />
      </svg>
    );
  }

  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      className="rounded-[3px] border border-slate-600 shrink-0 bg-[#1B3328]"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="18" height="18" fill="#223D2F" />
      <path d="M0 13 Q6 9 11 12 T18 9 L18 18 L0 18 Z" fill="#1A3C54" />
      <path d="M2 4 Q7 2 10 6 T16 5" stroke="#64748B" strokeWidth="1" fill="none" />
      <path d="M0 9 L18 7" stroke="#E2E8F0" strokeOpacity="0.65" strokeWidth="0.9" />
    </svg>
  );
};

export const MapLayerSwitcher: React.FC<MapLayerSwitcherProps> = ({
  value,
  onChange,
}) => {
  return (
    <div
      role="group"
      aria-label="Camada de visualização do mapa"
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="flex items-center gap-1 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-md p-1 shadow-xs"
    >
      {LAYER_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            title={opt.description}
            aria-pressed={active}
            aria-label={opt.label}
            className={`inline-flex items-center gap-1.5 h-11 sm:h-8 px-2.5 sm:px-2 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              active
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <LayerMiniPreview id={opt.id} />
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
