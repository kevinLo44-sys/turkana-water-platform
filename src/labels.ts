import type { AssetStatus, AssetType, EnergySource, FaultKind, FaultPriority, FaultStatus } from './types';

export const UTILITY_NAME = 'Turkana Urban Water and Sewerage Company';
export const UTILITY_SHORT = 'TUWASCO';

export const CREWS = [
  'Network crew A',
  'Network crew B',
  'Production crew',
  'Electro-mechanical crew',
] as const;

export const ASSET_TYPE_LABEL: Record<AssetType, string> = {
  borehole: 'Borehole',
  pipe: 'Pipe',
  valve: 'Valve',
  meter: 'Meter',
  tank: 'Tank',
  pump: 'Pump station',
  hydrant: 'Hydrant',
  kiosk: 'Kiosk',
  sensor: 'Sensor',
};

export const ASSET_STATUS_LABEL: Record<AssetStatus, string> = {
  in_service: 'In service',
  intermittent: 'Intermittent',
  out_of_service: 'Out of service',
  planned: 'Planned',
};

export const FAULT_KIND_LABEL: Record<FaultKind, string> = {
  leak: 'Leak',
  burst: 'Burst',
  no_supply: 'No supply',
  low_pressure: 'Low pressure',
  water_quality: 'Water quality',
  pump_failure: 'Pump failure',
  other: 'Other',
};

export const PRIORITY_LABEL: Record<FaultPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const FAULT_STATUS_LABEL: Record<FaultStatus, string> = {
  open: 'Open',
  assigned: 'Assigned',
  in_progress: 'In progress',
  closed: 'Closed',
};

export { PUMP_STATUS_COLOUR, PUMP_STATUS_LABEL } from './domain/pumps';
export { PAYMENT_PURPOSE_LABEL } from './domain/payments';

export const ENERGY_LABEL: Record<EnergySource, string> = {
  solar: 'Solar',
  grid: 'Grid',
  diesel: 'Diesel',
  hybrid: 'Hybrid',
};

export const ATTRIBUTE_LABELS: Record<string, string> = {
  depthM: 'Depth',
  testedYieldM3h: 'Tested yield',
  energySource: 'Energy source',
  commissionedYear: 'Commissioned',
  material: 'Material',
  diameterMm: 'Diameter',
  valveType: 'Valve type',
  serialNumber: 'Serial',
  meterKind: 'Kind',
  capacityM3: 'Capacity',
  tankType: 'Tank type',
  dutyKw: 'Duty',
  lengthM: 'Length',
};

export interface AttributeField {
  key: string;
  label: string;
  numeric?: boolean;
  placeholder?: string;
}

export const ATTRIBUTE_FIELDS: Record<AssetType, AttributeField[]> = {
  borehole: [
    { key: 'depthM', label: 'Depth (m)', numeric: true },
    { key: 'testedYieldM3h', label: 'Tested yield (m³/h)', numeric: true },
    { key: 'energySource', label: 'Usual energy source', placeholder: 'solar, grid, diesel or hybrid' },
    { key: 'commissionedYear', label: 'Year commissioned', numeric: true },
  ],
  pipe: [
    { key: 'material', label: 'Material', placeholder: 'HDPE, uPVC or GI' },
    { key: 'diameterMm', label: 'Diameter (mm)', numeric: true },
    { key: 'commissionedYear', label: 'Year installed', numeric: true },
  ],
  valve: [
    { key: 'valveType', label: 'Valve type', placeholder: 'sluice, air or washout' },
    { key: 'diameterMm', label: 'Diameter (mm)', numeric: true },
  ],
  meter: [
    { key: 'serialNumber', label: 'Meter serial', placeholder: 'Asset serial, not a customer account' },
    { key: 'diameterMm', label: 'Diameter (mm)', numeric: true },
    { key: 'meterKind', label: 'Kind', placeholder: 'production or zonal' },
  ],
  tank: [
    { key: 'capacityM3', label: 'Capacity (m³)', numeric: true },
    { key: 'tankType', label: 'Tank type', placeholder: 'elevated or ground' },
  ],
  pump: [
    { key: 'dutyKw', label: 'Duty (kW)', numeric: true },
    { key: 'energySource', label: 'Energy source', placeholder: 'solar, grid, diesel or hybrid' },
    { key: 'commissionedYear', label: 'Year installed', numeric: true },
  ],
  hydrant: [
    { key: 'diameterMm', label: 'Diameter (mm)', numeric: true },
  ],
  kiosk: [
    { key: 'commissionedYear', label: 'Year installed', numeric: true },
  ],
  sensor: [
    { key: 'meterKind', label: 'Measures', placeholder: 'level, flow, pressure' },
  ],
};

export const ASSET_COLOUR: Record<AssetType, string> = {
  borehole: '#0f5c58',
  pump: '#1d4e89',
  tank: '#0b6e8a',
  valve: '#8a5a00',
  meter: '#5c4d7a',
  pipe: '#b85a24',
  hydrant: '#9a3412',
  kiosk: '#3f6212',
  sensor: '#7c3aed',
};
