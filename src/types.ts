export type AssetType = 'borehole' | 'pipe' | 'valve' | 'meter' | 'tank' | 'pump' | 'hydrant' | 'kiosk' | 'sensor';
export type AssetStatus = 'in_service' | 'intermittent' | 'out_of_service' | 'planned';
export type FaultKind = 'leak' | 'burst' | 'no_supply' | 'low_pressure' | 'water_quality' | 'pump_failure' | 'other';
export type FaultPriority = 'low' | 'medium' | 'high' | 'critical';
export type FaultStatus = 'open' | 'assigned' | 'in_progress' | 'closed';
export type EnergySource = 'solar' | 'grid' | 'diesel' | 'hybrid';
export type Role = 'field' | 'manager';
export type PumpRunStatus = 'running' | 'low_power' | 'off' | 'fault';
export type PumpStatusSource = 'manual' | 'simulated' | 'telemetry';
export type SmsReportStatus = 'pending' | 'approved' | 'merged' | 'rejected';
export type PaymentPurpose = 'water_sales' | 'connection' | 'bill';

/** GeoJSON axis order: longitude, then latitude. */
export type LngLat = [number, number];

export interface PointGeometry {
  type: 'Point';
  coordinates: LngLat;
}

export interface LineGeometry {
  type: 'LineString';
  coordinates: LngLat[];
}

export type AssetGeometry = PointGeometry | LineGeometry;

export interface Zone {
  id: string;
  name: string;
  polygon: LngLat[];
  notes: string;
  updatedAt?: string;
}

export interface AssetEditRecord {
  id: string;
  assetId: string;
  at: string;
  actor: string;
  action: 'create' | 'update' | 'delete' | 'split';
  before: Asset | null;
  after: Asset | null;
}

export interface SyncConflictRecord {
  id: string;
  entity: string;
  entityId: string;
  localUpdatedAt: string;
  remoteUpdatedAt: string;
  message: string;
  at: string;
}

export interface Asset {
  id: string;
  type: AssetType;
  name: string;
  zoneId: string;
  status: AssetStatus;
  geometry: AssetGeometry;
  attributes: Record<string, string | number | null>;
  notes: string;
  updatedAt: string;
}

export interface Fault {
  id: string;
  kind: FaultKind;
  description: string;
  priority: FaultPriority;
  status: FaultStatus;
  assetId: string | null;
  zoneId: string | null;
  latitude: number;
  longitude: number;
  photoDataUrl: string | null;
  crew: string | null;
  reportedAt: string;
  closedAt: string | null;
  closeNotes: string;
  fieldNotes: string;
  updatedAt: string;
}

export interface ProductionLog {
  id: string;
  sourceId: string;
  date: string;
  meterReadingM3: number | null;
  volumeM3: number;
  pumpHours: number | null;
  waterLevelM: number | null;
  energySource: EnergySource;
  notes: string;
  updatedAt: string;
}

export interface MonthlyBalance {
  id: string;
  month: string;
  zoneId: string | null;
  systemInputM3: number;
  billedAuthorisedM3: number;
  notes: string;
  updatedAt: string;
}

export interface Permit {
  id: string;
  sourceId: string;
  permitNumber: string;
  holder: string;
  permittedDailyM3: number;
  issuedDate: string;
  expiryDate: string;
  notes: string;
  updatedAt: string;
}

export interface PumpStatus {
  id: string;
  assetId: string;
  status: PumpRunStatus;
  panelNotes: string;
  hoursRunToday: number | null;
  lastCheckedBy: string;
  lastCheckedAt: string | null;
  statusSince: string;
  source: PumpStatusSource;
  notes: string;
  updatedAt: string;
}

export interface SmsReport {
  id: string;
  reference: string;
  body: string;
  keyword: FaultKind | null;
  locationText: string;
  zoneId: string | null;
  assetId: string | null;
  latitude: number;
  longitude: number;
  senderHash: string;
  senderLast3: string;
  receivedAt: string;
  status: SmsReportStatus;
  faultId: string | null;
  reviewNotes: string;
  updatedAt: string;
}

export interface PaymentLog {
  id: string;
  assetId: string | null;
  zoneId: string | null;
  mpesaCode: string;
  amountKes: number;
  paidOn: string;
  purpose: PaymentPurpose;
  notes: string;
  updatedAt: string;
}

export interface MetaRow {
  key: string;
  value: string;
}
