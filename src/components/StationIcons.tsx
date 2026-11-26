import React from 'react';
import { POINT_TYPE_CONFIG, PointType } from '../types/map';

interface QuadrantSummaryIconProps {
  cx: number;
  cy: number;
  r?: number;
  counts: Record<PointType, number>;
  highlightAll?: boolean;
  isHovered?: boolean;
  activeFilter?: PointType | null;
}

/**
 * Page 1 / Page 4 PDF summary circle divided into 4 quadrants:
 * - Top-Left: ETA (#8D70C8)
 * - Top-Right: UD (#2585D8)
 * - Bottom-Left: Captação Superficial (#D69B37)
 * - Bottom-Right: Captação Subterrânea (#159B78)
 */
export const QuadrantSummaryIcon: React.FC<QuadrantSummaryIconProps> = ({
  cx,
  cy,
  r = 11.5,
  counts,
  highlightAll = false,
  isHovered = false,
  activeFilter = null,
}) => {
  const radius = isHovered ? r * 1.22 : r;

  const qOpacity = (type: PointType) => {
    if (activeFilter && activeFilter !== type) {
      return counts[type] > 0 ? 0.25 : 0.08;
    }
    if (highlightAll) return 1;
    return counts[type] > 0 ? 1 : 0.16;
  };

  const textOpacity = (type: PointType) => {
    if (activeFilter && activeFilter !== type) return 0.3;
    return counts[type] > 0 ? 1 : 0.85;
  };

  const fontSizeFor = (val: number) =>
    val >= 10 ? radius * 0.45 : radius * 0.54;

  const qx = radius * 0.44;
  const qy = radius * 0.44;
  const strokeW = Math.max(0.35, radius * 0.08);

  return (
    <g
      transform={`translate(${cx}, ${cy})`}
      className="pointer-events-none transition-transform duration-150"
    >
      {/* White halo for legibility over municipal borders */}
      <circle r={radius + 1.4} fill="#ffffff" fillOpacity={0.94} />

      {/* Top-Left: ETA */}
      <path
        d={`M 0 0 L ${-radius} 0 A ${radius} ${radius} 0 0 1 0 ${-radius} Z`}
        fill={POINT_TYPE_CONFIG.ETA.page1Color}
        fillOpacity={qOpacity('ETA')}
      />
      {/* Top-Right: UD */}
      <path
        d={`M 0 0 L 0 ${-radius} A ${radius} ${radius} 0 0 1 ${radius} 0 Z`}
        fill={POINT_TYPE_CONFIG.UD.page1Color}
        fillOpacity={qOpacity('UD')}
      />
      {/* Bottom-Left: Captação Superficial */}
      <path
        d={`M 0 0 L 0 ${radius} A ${radius} ${radius} 0 0 1 ${-radius} 0 Z`}
        fill={POINT_TYPE_CONFIG.CAPTACAO_SUPERFICIAL.page1Color}
        fillOpacity={qOpacity('CAPTACAO_SUPERFICIAL')}
      />
      {/* Bottom-Right: Captação Subterrânea */}
      <path
        d={`M 0 0 L ${radius} 0 A ${radius} ${radius} 0 0 1 0 ${radius} Z`}
        fill={POINT_TYPE_CONFIG.CAPTACAO_SUBTERRANEA.page1Color}
        fillOpacity={qOpacity('CAPTACAO_SUBTERRANEA')}
      />

      {/* Hairline crosshairs & outer ring */}
      <line
        x1={-radius}
        y1={0}
        x2={radius}
        y2={0}
        stroke="#1e293b"
        strokeWidth={0.7}
      />
      <line
        x1={0}
        y1={-radius}
        x2={0}
        y2={radius}
        stroke="#1e293b"
        strokeWidth={0.7}
      />
      <circle
        r={radius}
        fill="none"
        stroke={isHovered ? '#0f172a' : '#334155'}
        strokeWidth={isHovered ? 1.4 : 0.85}
      />

      {/* White numeric counts inside each quadrant (PDF Page 1 style) */}
      <g
        fill="#ffffff"
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="central"
        className="select-none tabular-nums"
        style={{
          fontFamily: 'var(--font-sans)',
          paintOrder: 'stroke',
          stroke: 'rgba(15, 23, 42, 0.38)',
          strokeWidth: `${strokeW}px`,
          strokeLinejoin: 'round',
        }}
      >
        <text
          x={-qx}
          y={-qy}
          fontSize={fontSizeFor(counts.ETA)}
          fillOpacity={textOpacity('ETA')}
        >
          {counts.ETA}
        </text>
        <text
          x={qx}
          y={-qy}
          fontSize={fontSizeFor(counts.UD)}
          fillOpacity={textOpacity('UD')}
        >
          {counts.UD}
        </text>
        <text
          x={-qx}
          y={qy}
          fontSize={fontSizeFor(counts.CAPTACAO_SUPERFICIAL)}
          fillOpacity={textOpacity('CAPTACAO_SUPERFICIAL')}
        >
          {counts.CAPTACAO_SUPERFICIAL}
        </text>
        <text
          x={qx}
          y={qy}
          fontSize={fontSizeFor(counts.CAPTACAO_SUBTERRANEA)}
          fillOpacity={textOpacity('CAPTACAO_SUBTERRANEA')}
        >
          {counts.CAPTACAO_SUBTERRANEA}
        </text>
      </g>
    </g>
  );
};

interface StationMarkerIconProps {
  type: PointType;
  size?: number;
  selected?: boolean;
  className?: string;
}

/**
 * Custom point icons faithful to PDF Pages 2 and 3:
 * - ETA: 4-cell treatment plant grid (cyan, red, orange-red, cyan)
 * - UD: Amber/gold diamond with inner dot
 * - CAPTACAO_SUPERFICIAL: Cyan intake funnel with dark flow bar & node
 * - CAPTACAO_SUBTERRANEA: Orange vertical well column (Poço)
 */
export const StationMarkerIcon: React.FC<StationMarkerIconProps> = ({
  type,
  size = 24,
  selected = false,
  className = '',
}) => {
  if (type === 'ETA') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        className={className}
        aria-hidden="true"
      >
        {selected && (
          <rect
            x={1.5}
            y={1.5}
            width={25}
            height={25}
            rx={4}
            fill="none"
            stroke="#7C3AED"
            strokeWidth={2.2}
          />
        )}
        <rect
          x={4}
          y={4}
          width={20}
          height={20}
          rx={2}
          fill="#ffffff"
          stroke="#0f172a"
          strokeWidth={1.6}
        />
        <rect x={5.5} y={5.5} width={8.2} height={8.2} fill="#06B6D4" />
        <rect x={14.3} y={5.5} width={8.2} height={8.2} fill="#DC2626" />
        <rect x={5.5} y={14.3} width={8.2} height={8.2} fill="#EA580C" />
        <rect x={14.3} y={14.3} width={8.2} height={8.2} fill="#06B6D4" />
        <line x1={14} y1={4} x2={14} y2={24} stroke="#0f172a" strokeWidth={1.2} />
        <line x1={4} y1={14} x2={24} y2={14} stroke="#0f172a" strokeWidth={1.2} />
      </svg>
    );
  }

  if (type === 'UD') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        className={className}
        aria-hidden="true"
      >
        {selected && (
          <polygon
            points="14,1 27,14 14,27 1,14"
            fill="none"
            stroke="#2585D8"
            strokeWidth={2}
          />
        )}
        <polygon
          points="14,3.5 24.5,14 14,24.5 3.5,14"
          fill="#F59E0B"
          stroke="#1E293B"
          strokeWidth={1.5}
        />
        <circle cx={14} cy={14} r={3.6} fill="#FFFBEB" stroke="#1E293B" strokeWidth={1.2} />
      </svg>
    );
  }

  if (type === 'CAPTACAO_SUPERFICIAL') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        className={className}
        aria-hidden="true"
      >
        {selected && (
          <circle
            cx={14}
            cy={14}
            r={12.5}
            fill="none"
            stroke="#0284C7"
            strokeWidth={2}
          />
        )}
        <polygon
          points="6,10 22,10 18.5,18 9.5,18"
          fill="#00D2FF"
          stroke="#0F172A"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
        <line
          x1={7.5}
          y1={7.2}
          x2={20.5}
          y2={7.2}
          stroke="#0F172A"
          strokeWidth={2.2}
          strokeLinecap="round"
        />
        <line
          x1={14}
          y1={4.5}
          x2={14}
          y2={13}
          stroke="#0F172A"
          strokeWidth={1.8}
          strokeLinecap="round"
        />
        <circle cx={14} cy={18.5} r={3.2} fill="#0F172A" stroke="#ffffff" strokeWidth={1} />
      </svg>
    );
  }

  // CAPTACAO_SUBTERRANEA (Poço)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      className={className}
      aria-hidden="true"
    >
      {selected && (
        <rect
          x={5}
          y={1.5}
          width={18}
          height={25}
          rx={4}
          fill="none"
          stroke="#159B78"
          strokeWidth={2}
        />
      )}
      <rect
        x={9.5}
        y={4}
        width={9}
        height={20}
        rx={1.8}
        fill="#FF6B00"
        stroke="#0F172A"
        strokeWidth={1.5}
      />
      <rect x={8} y={4} width={12} height={3.5} rx={1} fill="#EA580C" stroke="#0F172A" strokeWidth={1.2} />
      <line x1={14} y1={7.5} x2={14} y2={23.5} stroke="#FFF7ED" strokeWidth={1.6} />
      <circle cx={14} cy={19.5} r={2} fill="#0F172A" />
    </svg>
  );
};

export const LegendColorSwatch: React.FC<{ type: PointType }> = ({ type }) => {
  const color = POINT_TYPE_CONFIG[type].page1Color;
  return (
    <span
      className="inline-block w-3.5 h-3.5 rounded-[2px] border border-slate-700/80 shrink-0"
      style={{ backgroundColor: color }}
      aria-hidden="true"
    />
  );
};
