import type { Asset, Fault, MonthlyBalance, PaymentLog, Permit, ProductionLog, PumpStatus, SmsReport, Zone } from '../types';
import type { RemoteRow } from './remote';

export function zoneToRow(zone: Zone): Record<string, unknown> {
  return { id: zone.id, name: zone.name, polygon: zone.polygon, notes: zone.notes, updated_at: zone.updatedAt };
}

export function assetToRow(asset: Asset): Record<string, unknown> {
  return {
    id: asset.id,
    type: asset.type,
    name: asset.name,
    zone_id: asset.zoneId,
    status: asset.status,
    geometry: asset.geometry,
    attributes: asset.attributes,
    notes: asset.notes,
    updated_at: asset.updatedAt,
  };
}

export function faultToRow(fault: Fault, photoPath: string | null): Record<string, unknown> {
  return {
    id: fault.id,
    kind: fault.kind,
    description: fault.description,
    priority: fault.priority,
    status: fault.status,
    asset_id: fault.assetId,
    zone_id: fault.zoneId,
    latitude: fault.latitude,
    longitude: fault.longitude,
    photo_path: photoPath,
    crew: fault.crew,
    reported_at: fault.reportedAt,
    closed_at: fault.closedAt,
    close_notes: fault.closeNotes,
    field_notes: fault.fieldNotes,
    updated_at: fault.updatedAt,
  };
}

export function productionToRow(log: ProductionLog): Record<string, unknown> {
  return {
    id: log.id,
    source_id: log.sourceId,
    log_date: log.date,
    meter_reading_m3: log.meterReadingM3,
    volume_m3: log.volumeM3,
    pump_hours: log.pumpHours,
    water_level_m: log.waterLevelM,
    energy_source: log.energySource,
    notes: log.notes,
    updated_at: log.updatedAt,
  };
}

export function balanceToRow(row: MonthlyBalance): Record<string, unknown> {
  return {
    id: row.id,
    month: row.month,
    zone_id: row.zoneId,
    system_input_m3: row.systemInputM3,
    billed_authorised_m3: row.billedAuthorisedM3,
    notes: row.notes,
    updated_at: row.updatedAt,
  };
}

export function permitToRow(permit: Permit): Record<string, unknown> {
  return {
    id: permit.id,
    source_id: permit.sourceId,
    permit_number: permit.permitNumber,
    holder: permit.holder,
    permitted_daily_m3: permit.permittedDailyM3,
    issued_date: permit.issuedDate,
    expiry_date: permit.expiryDate,
    notes: permit.notes,
    updated_at: permit.updatedAt,
  };
}

export function pumpStatusToRow(row: PumpStatus): Record<string, unknown> {
  return {
    id: row.id,
    asset_id: row.assetId,
    status: row.status,
    panel_notes: row.panelNotes,
    hours_run_today: row.hoursRunToday,
    last_checked_by: row.lastCheckedBy,
    last_checked_at: row.lastCheckedAt,
    status_since: row.statusSince,
    source: row.source,
    notes: row.notes,
    updated_at: row.updatedAt,
  };
}

export function smsReportToRow(row: SmsReport): Record<string, unknown> {
  return {
    id: row.id,
    reference: row.reference,
    body: row.body,
    keyword: row.keyword,
    location_text: row.locationText,
    zone_id: row.zoneId,
    asset_id: row.assetId,
    latitude: row.latitude,
    longitude: row.longitude,
    sender_hash: row.senderHash,
    sender_last3: row.senderLast3,
    received_at: row.receivedAt,
    status: row.status,
    fault_id: row.faultId,
    review_notes: row.reviewNotes,
    updated_at: row.updatedAt,
  };
}

export function paymentToRow(row: PaymentLog): Record<string, unknown> {
  return {
    id: row.id,
    asset_id: row.assetId,
    zone_id: row.zoneId,
    mpesa_code: row.mpesaCode,
    amount_kes: row.amountKes,
    paid_on: row.paidOn,
    purpose: row.purpose,
    notes: row.notes,
    updated_at: row.updatedAt,
  };
}

export function rowToZone(row: RemoteRow): Zone {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    polygon: (row.polygon as Zone['polygon']) ?? [],
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function rowToAsset(row: RemoteRow): Asset {
  return {
    id: String(row.id),
    type: row.type as Asset['type'],
    name: String(row.name ?? ''),
    zoneId: String(row.zone_id ?? ''),
    status: row.status as Asset['status'],
    geometry: row.geometry as Asset['geometry'],
    attributes: (row.attributes as Asset['attributes']) ?? {},
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function rowToFault(row: RemoteRow, photoDataUrl: string | null): Fault {
  return {
    id: String(row.id),
    kind: row.kind as Fault['kind'],
    description: String(row.description ?? ''),
    priority: row.priority as Fault['priority'],
    status: row.status as Fault['status'],
    assetId: row.asset_id ? String(row.asset_id) : null,
    zoneId: row.zone_id ? String(row.zone_id) : null,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    photoDataUrl,
    crew: row.crew ? String(row.crew) : null,
    reportedAt: String(row.reported_at),
    closedAt: row.closed_at ? String(row.closed_at) : null,
    closeNotes: String(row.close_notes ?? ''),
    fieldNotes: String(row.field_notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function rowToProduction(row: RemoteRow): ProductionLog {
  return {
    id: String(row.id),
    sourceId: String(row.source_id),
    date: String(row.log_date).slice(0, 10),
    meterReadingM3: row.meter_reading_m3 == null ? null : Number(row.meter_reading_m3),
    volumeM3: Number(row.volume_m3),
    pumpHours: row.pump_hours == null ? null : Number(row.pump_hours),
    waterLevelM: row.water_level_m == null ? null : Number(row.water_level_m),
    energySource: row.energy_source as ProductionLog['energySource'],
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function rowToBalance(row: RemoteRow): MonthlyBalance {
  return {
    id: String(row.id),
    month: String(row.month),
    zoneId: row.zone_id ? String(row.zone_id) : null,
    systemInputM3: Number(row.system_input_m3),
    billedAuthorisedM3: Number(row.billed_authorised_m3),
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function rowToPermit(row: RemoteRow): Permit {
  return {
    id: String(row.id),
    sourceId: String(row.source_id),
    permitNumber: String(row.permit_number),
    holder: String(row.holder ?? ''),
    permittedDailyM3: Number(row.permitted_daily_m3),
    issuedDate: String(row.issued_date).slice(0, 10),
    expiryDate: String(row.expiry_date).slice(0, 10),
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function rowToPumpStatus(row: RemoteRow): PumpStatus {
  return {
    id: String(row.id),
    assetId: String(row.asset_id),
    status: row.status as PumpStatus['status'],
    panelNotes: String(row.panel_notes ?? ''),
    hoursRunToday: row.hours_run_today == null ? null : Number(row.hours_run_today),
    lastCheckedBy: String(row.last_checked_by ?? ''),
    lastCheckedAt: row.last_checked_at ? String(row.last_checked_at) : null,
    statusSince: String(row.status_since ?? row.updated_at),
    source: (row.source as PumpStatus['source']) ?? 'manual',
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function rowToSmsReport(row: RemoteRow): SmsReport {
  return {
    id: String(row.id),
    reference: String(row.reference ?? ''),
    body: String(row.body ?? ''),
    keyword: row.keyword ? (row.keyword as SmsReport['keyword']) : null,
    locationText: String(row.location_text ?? ''),
    zoneId: row.zone_id ? String(row.zone_id) : null,
    assetId: row.asset_id ? String(row.asset_id) : null,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    senderHash: String(row.sender_hash ?? ''),
    senderLast3: String(row.sender_last3 ?? ''),
    receivedAt: String(row.received_at),
    status: row.status as SmsReport['status'],
    faultId: row.fault_id ? String(row.fault_id) : null,
    reviewNotes: String(row.review_notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function rowToPayment(row: RemoteRow): PaymentLog {
  return {
    id: String(row.id),
    assetId: row.asset_id ? String(row.asset_id) : null,
    zoneId: row.zone_id ? String(row.zone_id) : null,
    mpesaCode: String(row.mpesa_code ?? ''),
    amountKes: Number(row.amount_kes),
    paidOn: String(row.paid_on).slice(0, 10),
    purpose: row.purpose as PaymentLog['purpose'],
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}
