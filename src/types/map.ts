export type PointType =
  | 'ETA'
  | 'UD'
  | 'CAPTACAO_SUPERFICIAL'
  | 'CAPTACAO_SUBTERRANEA';

export type OperationalStatus =
  | 'Em Operação'
  | 'Em Manutenção'
  | 'Em Ampliação'
  | 'Desativada';

export type AppMode = 'view' | 'edit';

export type MapBaseLayer = 'clean' | 'streets' | 'satellite';

export interface CustomField {
  id: string;
  label: string;
  value: string;
}

export interface WaterPoint {
  id: string;
  officialId?: string;
  municipalityId: string;
  type: PointType;
  name: string;
  code: string;
  lon: number;
  lat: number;
  estex?: number;
  nortey?: number;
  regional?: string;
  status: OperationalStatus;
  flowRate: string;
  populationServed: string;
  waterSource: string;
  treatmentProcess: string;
  operator: string;
  address: string;
  notes: string;
  customFields: CustomField[];
}

export interface Municipality {
  id: string;
  name: string;
  microrregiao: string;
  mesorregiao: string;
  centroid: [number, number];
  sede: [number, number];
  polygons: number[][][][];
  notes: string;
}

export interface SergipeDataset {
  version: string;
  projection: string;
  municipalities: Municipality[];
  points: WaterPoint[];
}

export interface PointTypeConfig {
  type: PointType;
  shortLabel: string;
  legendLabel: string;
  detailLabel: string;
  page1Color: string;
  markerAccent: string;
  defaultProcess: string;
  defaultSource: string;
}

export const POINT_TYPE_CONFIG: Record<PointType, PointTypeConfig> = {
  ETA: {
    type: 'ETA',
    shortLabel: 'ETA',
    legendLabel: 'Estações de Tratamento de Água - ETA',
    detailLabel: 'Estação de Tratamento de Água (Processo Completo)',
    page1Color: '#8D70C8',
    markerAccent: '#7C3AED',
    defaultProcess: 'Ciclo Completo (Coagulação, Floculação, Decantação, Filtração e Desinfecção)',
    defaultSource: 'Manancial Superficial / Adutora',
  },
  UD: {
    type: 'UD',
    shortLabel: 'UD',
    legendLabel: 'Unidades de Desinfecção - UD',
    detailLabel: 'Unidade de Tratamento Simplificado (Desinfecção)',
    page1Color: '#2585D8',
    markerAccent: '#D97706',
    defaultProcess: 'Desinfecção por Cloração / Tratamento Simplificado',
    defaultSource: 'Captação Local / Poço / Adutora',
  },
  CAPTACAO_SUPERFICIAL: {
    type: 'CAPTACAO_SUPERFICIAL',
    shortLabel: 'Captação Superficial',
    legendLabel: 'Estações de Captação de Água Superficial',
    detailLabel: 'Estação de Captação de Água Superficial',
    page1Color: '#D69B37',
    markerAccent: '#0284C7',
    defaultProcess: 'Captação e Elevatória de Água Bruta (ECP)',
    defaultSource: 'Manancial Superficial (Rio / Barragem)',
  },
  CAPTACAO_SUBTERRANEA: {
    type: 'CAPTACAO_SUBTERRANEA',
    shortLabel: 'Captação Subterrânea',
    legendLabel: 'Estações de Captação de Água Subterrânea',
    detailLabel: 'Captação Subterrânea (Poço)',
    page1Color: '#159B78',
    markerAccent: '#EA580C',
    defaultProcess: 'Bombeamento Submerso / Extração Subterrânea',
    defaultSource: 'Aquífero Subterrâneo',
  },
};

export const POINT_TYPE_ORDER: PointType[] = [
  'ETA',
  'UD',
  'CAPTACAO_SUPERFICIAL',
  'CAPTACAO_SUBTERRANEA',
];

export const OPERATIONAL_STATUSES: OperationalStatus[] = [
  'Em Operação',
  'Em Manutenção',
  'Em Ampliação',
  'Desativada',
];
