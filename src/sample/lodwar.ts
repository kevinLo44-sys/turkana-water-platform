import { enumerateDates } from '../domain/dates';
import { lineLengthMetres } from '../domain/geo';
import { pumpStatusId } from '../domain/pumps';
import { senderLast3 } from '../domain/sms';
import type {
  Asset,
  AssetStatus,
  EnergySource,
  Fault,
  LineGeometry,
  MonthlyBalance,
  PaymentLog,
  Permit,
  PointGeometry,
  ProductionLog,
  PumpStatus,
  SmsReport,
  Zone,
} from '../types';

export const SAMPLE_START = '2026-09-01';
export const SAMPLE_END = '2026-12-14';

const STAMP = '2026-12-13T06:00:00.000Z';

export interface SampleData {
  zones: Zone[];
  assets: Asset[];
  faults: Fault[];
  productionLogs: ProductionLog[];
  balances: MonthlyBalance[];
  permits: Permit[];
  pumpStatuses: PumpStatus[];
  smsReports: SmsReport[];
  payments: PaymentLog[];
}

const ZONE_IDS = ['zone-central', 'zone-kanamkemer', 'zone-nakwamekwi', 'zone-napetet'] as const;
const SHARES = [0.34, 0.26, 0.27, 0.13];

function ring(points: Array<[number, number]>): Array<[number, number]> {
  return points;
}

function point(lng: number, lat: number): PointGeometry {
  return { type: 'Point', coordinates: [lng, lat] };
}

function asset(
  id: string,
  type: Asset['type'],
  name: string,
  zoneId: string,
  status: AssetStatus,
  geometry: PointGeometry | LineGeometry,
  attributes: Asset['attributes'],
  notes = '',
): Asset {
  return { id, type, name, zoneId, status, geometry, attributes, notes, updatedAt: STAMP };
}

function pipe(
  id: string,
  name: string,
  zoneId: string,
  status: AssetStatus,
  coordinates: Array<[number, number]>,
  attributes: Asset['attributes'],
  notes = '',
): Asset {
  return asset(
    id,
    'pipe',
    name,
    zoneId,
    status,
    { type: 'LineString', coordinates },
    { ...attributes, lengthM: Math.round(lineLengthMetres(coordinates)) },
    notes,
  );
}

function splitTotal(total: number, shares: number[]): number[] {
  const parts = shares.map((share) => Math.round(total * share));
  parts[parts.length - 1] += total - parts.reduce((sum, part) => sum + part, 0);
  return parts;
}

function monthBalances(month: string, input: number, billed: number): MonthlyBalance[] {
  const inputs = splitTotal(input, SHARES);
  const billedParts = splitTotal(billed, SHARES);
  const rows: MonthlyBalance[] = [
    {
      id: `bal-${month}-system`,
      month,
      zoneId: null,
      systemInputM3: input,
      billedAuthorisedM3: billed,
      notes: 'Sample month, as if copied from the billing summary.',
      updatedAt: STAMP,
    },
  ];
  ZONE_IDS.forEach((zoneId, index) => {
    rows.push({
      id: `bal-${month}-${zoneId}`,
      month,
      zoneId,
      systemInputM3: inputs[index],
      billedAuthorisedM3: billedParts[index],
      notes: 'Illustrative split of the sample month.',
      updatedAt: STAMP,
    });
  });
  return rows;
}

const SOURCES: {
  id: string;
  base: number;
  hours: number;
  level: number | null;
  energy: EnergySource;
  meter: number;
}[] = [
  { id: 'bh-nakwamekwi-1', base: 144, hours: 8, level: 42.5, energy: 'solar', meter: 18240 },
  { id: 'bh-nakwamekwi-2', base: 96, hours: 6, level: null, energy: 'hybrid', meter: 9640 },
  { id: 'bh-kanamkemer', base: 104, hours: 7.5, level: 38, energy: 'grid', meter: 22110 },
  { id: 'bh-napetet', base: 48, hours: 5.5, level: 51, energy: 'diesel', meter: 6402 },
  { id: 'bh-central', base: 160, hours: 8, level: null, energy: 'hybrid', meter: 30550 },
  { id: 'bh-nawoitorong', base: 88, hours: 8, level: 46, energy: 'solar', meter: 11080 },
];

function buildLogs(): ProductionLog[] {
  const dates = enumerateDates(SAMPLE_START, SAMPLE_END);
  const logs: ProductionLog[] = [];
  SOURCES.forEach((source, sourceIndex) => {
    let meter = source.meter;
    dates.forEach((date, index) => {
      const month = date.slice(0, 7);
      const monthFactor = month === '2026-09' ? 0.92 : month === '2026-10' ? 0.96 : month === '2026-11' ? 1 : 1.02;
      const factor = monthFactor * (1 + 0.04 * Math.sin(index * 0.7 + sourceIndex * 1.3));
      const volumeM3 = Math.max(0, Math.round(source.base * factor));
      const pumpHours = Math.round(Math.min(24, source.hours * factor) * 10) / 10;
      meter = Math.round((meter + volumeM3) * 10) / 10;
      const waterLevelM =
        source.level == null ? null : Math.round((source.level + 0.6 * Math.sin(index / 4 + sourceIndex)) * 10) / 10;
      logs.push({
        id: `log-${source.id}-${date}`,
        sourceId: source.id,
        date,
        meterReadingM3: meter,
        volumeM3,
        pumpHours,
        waterLevelM,
        energySource: source.energy,
        notes: source.id === 'bh-central' && date === '2026-12-01' ? 'Restart after the overnight shutdown.' : '',
        updatedAt: `${date}T13:00:00.000Z`,
      });
    });
  });
  return logs;
}

function buildZones(): Zone[] {
  return [
    {
      id: 'zone-central',
      name: 'Lodwar Central',
      polygon: ring([
        [35.588, 3.112],
        [35.608, 3.112],
        [35.608, 3.13],
        [35.588, 3.13],
      ]),
      notes: 'Town centre, market and the central elevated tank.',
    },
    {
      id: 'zone-kanamkemer',
      name: 'Kanamkemer',
      polygon: ring([
        [35.576, 3.09],
        [35.602, 3.09],
        [35.602, 3.112],
        [35.576, 3.112],
      ]),
      notes: 'Southern neighbourhood towards the Turkwel.',
    },
    {
      id: 'zone-nakwamekwi',
      name: 'Nakwamekwi',
      polygon: ring([
        [35.608, 3.13],
        [35.632, 3.13],
        [35.632, 3.155],
        [35.608, 3.155],
      ]),
      notes: 'North-eastern boreholes, including Nawoitorong.',
    },
    {
      id: 'zone-napetet',
      name: 'Napetet',
      polygon: ring([
        [35.56, 3.118],
        [35.588, 3.118],
        [35.588, 3.145],
        [35.56, 3.145],
      ]),
      notes: 'Western supply, diesel borehole and a small elevated tank.',
    },
  ];
}

function buildAssets(): Asset[] {
  return [
    asset('bh-central', 'borehole', 'Lodwar Central BH', 'zone-central', 'in_service', point(35.5992, 3.119), {
      depthM: 61,
      testedYieldM3h: 22,
      energySource: 'hybrid',
      commissionedYear: 2019,
    }, 'Main town borehole. Sample only.'),
    asset('pump-central', 'pump', 'Lodwar Central pump', 'zone-central', 'in_service', point(35.6002, 3.1194), {
      dutyKw: 18.5,
      energySource: 'hybrid',
    }),
    asset('tank-central', 'tank', 'Central elevated tank', 'zone-central', 'in_service', point(35.594, 3.1215), {
      capacityM3: 250,
      tankType: 'elevated',
    }),
    asset('meter-central', 'meter', 'Central production meter', 'zone-central', 'in_service', point(35.5984, 3.1186), {
      serialNumber: 'M-SAMPLE-1001',
      diameterMm: 150,
      meterKind: 'production',
    }),
    asset('valve-central-1', 'valve', 'Central ring sluice', 'zone-central', 'in_service', point(35.596, 3.117), {
      valveType: 'sluice',
      diameterMm: 150,
    }, 'Packing has been weeping. See the open leak.'),
    asset('valve-central-2', 'valve', 'Central air valve', 'zone-central', 'in_service', point(35.6025, 3.122), {
      valveType: 'air',
      diameterMm: 100,
    }),
    asset('bh-kanamkemer', 'borehole', 'Kanamkemer BH1', 'zone-kanamkemer', 'in_service', point(35.589, 3.1015), {
      depthM: 68,
      testedYieldM3h: 15,
      energySource: 'grid',
      commissionedYear: 2014,
    }),
    asset('pump-kanamkemer', 'pump', 'Kanamkemer pump', 'zone-kanamkemer', 'in_service', point(35.5901, 3.1018), {
      dutyKw: 11,
      energySource: 'grid',
    }),
    asset('tank-kanamkemer', 'tank', 'Kanamkemer ground tank', 'zone-kanamkemer', 'in_service', point(35.5845, 3.098), {
      capacityM3: 120,
      tankType: 'ground',
    }),
    asset('meter-kanamkemer', 'meter', 'Kanamkemer zonal meter', 'zone-kanamkemer', 'in_service', point(35.5905, 3.103), {
      serialNumber: 'M-SAMPLE-1002',
      diameterMm: 100,
      meterKind: 'zonal',
    }),
    asset('valve-kanamkemer', 'valve', 'Kanamkemer sluice', 'zone-kanamkemer', 'in_service', point(35.592, 3.106), {
      valveType: 'sluice',
      diameterMm: 150,
    }),
    asset('bh-nakwamekwi-1', 'borehole', 'Nakwamekwi BH1', 'zone-nakwamekwi', 'in_service', point(35.612, 3.142), {
      depthM: 86,
      testedYieldM3h: 18,
      energySource: 'solar',
      commissionedYear: 2016,
    }),
    asset('pump-nakwamekwi-1', 'pump', 'Nakwamekwi BH1 pump', 'zone-nakwamekwi', 'in_service', point(35.6131, 3.1423), {
      dutyKw: 15,
      energySource: 'solar',
    }),
    asset('bh-nakwamekwi-2', 'borehole', 'Nakwamekwi BH2', 'zone-nakwamekwi', 'intermittent', point(35.6185, 3.1385), {
      depthM: 74,
      testedYieldM3h: 12,
      energySource: 'hybrid',
      commissionedYear: 2018,
    }, 'Pump is out of service. The borehole itself is still available.'),
    asset('pump-nakwamekwi-2', 'pump', 'Nakwamekwi BH2 pump', 'zone-nakwamekwi', 'out_of_service', point(35.6196, 3.1388), {
      dutyKw: 7.5,
      energySource: 'hybrid',
    }, 'Tripped and will not hold. See the pump-failure fault.'),
    asset('bh-nawoitorong', 'borehole', 'Nawoitorong BH', 'zone-nakwamekwi', 'in_service', point(35.624, 3.134), {
      depthM: 80,
      testedYieldM3h: 11,
      energySource: 'solar',
      commissionedYear: 2021,
    }, 'Sample abstraction is above the permitted daily rate.'),
    asset('pump-nawoitorong', 'pump', 'Nawoitorong pump', 'zone-nakwamekwi', 'in_service', point(35.6251, 3.1343), {
      dutyKw: 7.5,
      energySource: 'solar',
    }),
    asset('tank-nakwamekwi', 'tank', 'Nakwamekwi ground tank', 'zone-nakwamekwi', 'in_service', point(35.61, 3.14), {
      capacityM3: 180,
      tankType: 'ground',
    }),
    asset('meter-nakwamekwi', 'meter', 'Nakwamekwi production meter', 'zone-nakwamekwi', 'in_service', point(35.6095, 3.1372), {
      serialNumber: 'M-SAMPLE-1003',
      diameterMm: 150,
      meterKind: 'production',
    }),
    asset('valve-nakwamekwi', 'valve', 'Nakwamekwi sluice', 'zone-nakwamekwi', 'in_service', point(35.6092, 3.1362), {
      valveType: 'sluice',
      diameterMm: 200,
    }),
    asset('bh-napetet', 'borehole', 'Napetet BH1', 'zone-napetet', 'in_service', point(35.574, 3.131), {
      depthM: 92,
      testedYieldM3h: 8,
      energySource: 'diesel',
      commissionedYear: 2012,
    }, 'Sample permit for this borehole has expired.'),
    asset('pump-napetet', 'pump', 'Napetet pump', 'zone-napetet', 'in_service', point(35.5751, 3.1313), {
      dutyKw: 5.5,
      energySource: 'diesel',
    }),
    asset('tank-napetet', 'tank', 'Napetet elevated tank', 'zone-napetet', 'in_service', point(35.578, 3.128), {
      capacityM3: 50,
      tankType: 'elevated',
    }),
    asset('meter-napetet', 'meter', 'Napetet zonal meter', 'zone-napetet', 'in_service', point(35.58, 3.126), {
      serialNumber: 'M-SAMPLE-1004',
      diameterMm: 80,
      meterKind: 'zonal',
    }),
    asset('valve-napetet', 'valve', 'Napetet washout', 'zone-napetet', 'intermittent', point(35.582, 3.1245), {
      valveType: 'washout',
      diameterMm: 100,
    }),
    asset('kiosk-central', 'kiosk', 'Lodwar Central kiosk', 'zone-central', 'in_service', point(35.5972, 3.1182), {
      commissionedYear: 2020,
    }, 'Sample water point. No customer names are stored.'),
    asset('kiosk-kanamkemer', 'kiosk', 'Kanamkemer kiosk', 'zone-kanamkemer', 'in_service', point(35.5868, 3.1042), {
      commissionedYear: 2019,
    }, 'Sample water point. No customer names are stored.'),
    asset('kiosk-nakwamekwi', 'kiosk', 'Nakwamekwi kiosk', 'zone-nakwamekwi', 'in_service', point(35.6112, 3.1394), {
      commissionedYear: 2021,
    }, 'Sample water point. No customer names are stored.'),
    asset('kiosk-napetet', 'kiosk', 'Napetet kiosk', 'zone-napetet', 'in_service', point(35.5774, 3.1292), {
      commissionedYear: 2018,
    }, 'Sample water point. No customer names are stored.'),
    pipe('pipe-central', 'Central distribution ring', 'zone-central', 'in_service', [
      [35.594, 3.1215],
      [35.596, 3.117],
      [35.6025, 3.122],
      [35.5992, 3.119],
      [35.594, 3.1215],
    ], { material: 'uPVC', diameterMm: 160 }),
    pipe('pipe-kanamkemer', 'Kanamkemer rising main', 'zone-kanamkemer', 'in_service', [
      [35.589, 3.1015],
      [35.5845, 3.098],
      [35.592, 3.106],
      [35.596, 3.112],
      [35.596, 3.117],
    ], { material: 'uPVC', diameterMm: 160 }, 'Burst reported near the sluice on 12 Dec 2026.'),
    pipe('pipe-nakwamekwi', 'Nakwamekwi transmission', 'zone-nakwamekwi', 'in_service', [
      [35.612, 3.142],
      [35.61, 3.14],
      [35.6092, 3.1362],
      [35.604, 3.128],
      [35.5992, 3.1215],
    ], { material: 'HDPE', diameterMm: 200 }),
    pipe('pipe-nakwamekwi-2', 'Nakwamekwi BH2 link', 'zone-nakwamekwi', 'intermittent', [
      [35.6185, 3.1385],
      [35.61, 3.14],
    ], { material: 'HDPE', diameterMm: 110 }),
    pipe('pipe-nawoitorong', 'Nawoitorong link', 'zone-nakwamekwi', 'in_service', [
      [35.624, 3.134],
      [35.616, 3.136],
      [35.61, 3.14],
    ], { material: 'HDPE', diameterMm: 110 }),
    pipe('pipe-napetet', 'Napetet rising main', 'zone-napetet', 'in_service', [
      [35.574, 3.131],
      [35.578, 3.128],
      [35.582, 3.1245],
      [35.588, 3.1215],
      [35.594, 3.1215],
    ], { material: 'HDPE', diameterMm: 110 }),
  ];
}

function buildFaults(): Fault[] {
  return [
    {
      id: 'fault-burst-kanamkemer',
      kind: 'burst',
      description: 'Burst on the Kanamkemer rising main near the sluice. Water on the surface. The main is isolated.',
      priority: 'critical',
      status: 'open',
      assetId: 'pipe-kanamkemer',
      zoneId: 'zone-kanamkemer',
      latitude: 3.106,
      longitude: 35.592,
      photoDataUrl: null,
      crew: null,
      reportedAt: '2026-12-12T06:40:00+03:00',
      closedAt: null,
      closeNotes: '',
      fieldNotes: '',
      updatedAt: '2026-12-12T06:40:00+03:00',
    },
    {
      id: 'fault-leak-central',
      kind: 'leak',
      description: 'Seep at the sluice valve packing on the central ring. Small but steady.',
      priority: 'high',
      status: 'assigned',
      assetId: 'valve-central-1',
      zoneId: 'zone-central',
      latitude: 3.117,
      longitude: 35.596,
      photoDataUrl: null,
      crew: 'Network crew A',
      reportedAt: '2026-12-11T15:05:00+03:00',
      closedAt: null,
      closeNotes: '',
      fieldNotes: '',
      updatedAt: '2026-12-11T16:00:00+03:00',
    },
    {
      id: 'fault-pump-nak-2',
      kind: 'pump_failure',
      description: 'Nakwamekwi BH2 pump tripped and will not hold. The borehole is out of supply.',
      priority: 'high',
      status: 'in_progress',
      assetId: 'pump-nakwamekwi-2',
      zoneId: 'zone-nakwamekwi',
      latitude: 3.1388,
      longitude: 35.6196,
      photoDataUrl: null,
      crew: 'Electro-mechanical crew',
      reportedAt: '2026-12-10T08:30:00+03:00',
      closedAt: null,
      closeNotes: '',
      fieldNotes: 'Motor checked. Waiting on a replacement contactor, which is not on the store shelf.',
      updatedAt: '2026-12-10T11:00:00+03:00',
    },
    {
      id: 'fault-pressure-napetet',
      kind: 'low_pressure',
      description: 'Low pressure at the Napetet tank outlet through the afternoon. The tank level was low.',
      priority: 'medium',
      status: 'open',
      assetId: 'tank-napetet',
      zoneId: 'zone-napetet',
      latitude: 3.128,
      longitude: 35.578,
      photoDataUrl: null,
      crew: null,
      reportedAt: '2026-12-09T16:10:00+03:00',
      closedAt: null,
      closeNotes: '',
      fieldNotes: '',
      updatedAt: '2026-12-09T16:10:00+03:00',
    },
    {
      id: 'fault-central-airlock',
      kind: 'no_supply',
      description: 'No supply from Lodwar Central BH after an overnight shutdown. Airlock suspected.',
      priority: 'medium',
      status: 'closed',
      assetId: 'bh-central',
      zoneId: 'zone-central',
      latitude: 3.119,
      longitude: 35.5992,
      photoDataUrl: null,
      crew: 'Production crew',
      reportedAt: '2026-12-01T09:10:00+03:00',
      closedAt: '2026-12-02T14:00:00+03:00',
      closeNotes: 'Airlock cleared and the line flushed. Supply restored by 14:00.',
      fieldNotes: '',
      updatedAt: '2026-12-02T14:00:00+03:00',
    },
    {
      id: 'fault-napetet-coupling',
      kind: 'leak',
      description: 'Weep on a coupling on the Napetet rising main.',
      priority: 'low',
      status: 'closed',
      assetId: 'pipe-napetet',
      zoneId: 'zone-napetet',
      latitude: 3.1245,
      longitude: 35.582,
      photoDataUrl: null,
      crew: 'Network crew B',
      reportedAt: '2026-11-20T11:00:00+03:00',
      closedAt: '2026-11-22T16:30:00+03:00',
      closeNotes: 'Coupling replaced and the excavation backfilled.',
      fieldNotes: '',
      updatedAt: '2026-11-22T16:30:00+03:00',
    },
    {
      id: 'fault-chlorine',
      kind: 'water_quality',
      description: 'Chlorine residual at the central tank was below the usual target after a long shutdown.',
      priority: 'high',
      status: 'closed',
      assetId: 'tank-central',
      zoneId: 'zone-central',
      latitude: 3.1215,
      longitude: 35.594,
      photoDataUrl: null,
      crew: 'Production crew',
      reportedAt: '2026-11-05T08:20:00+03:00',
      closedAt: '2026-11-06T15:00:00+03:00',
      closeNotes: 'Shock dose applied. Residual checked and back within the usual band. Sample note only, not a laboratory record.',
      fieldNotes: '',
      updatedAt: '2026-11-06T15:00:00+03:00',
    },
    {
      id: 'fault-nak-joint',
      kind: 'burst',
      description: 'Joint failure on the Nakwamekwi transmission main. The section was isolated.',
      priority: 'critical',
      status: 'closed',
      assetId: 'pipe-nakwamekwi',
      zoneId: 'zone-nakwamekwi',
      latitude: 3.1362,
      longitude: 35.6092,
      photoDataUrl: null,
      crew: 'Network crew A',
      reportedAt: '2026-10-15T08:00:00+03:00',
      closedAt: '2026-10-15T18:30:00+03:00',
      closeNotes: 'Repair clamp fitted, line recharged and the area backfilled.',
      fieldNotes: '',
      updatedAt: '2026-10-15T18:30:00+03:00',
    },
  ];
}

function buildPermits(): Permit[] {
  const holder = 'Turkana Urban Water and Sewerage Company';
  return [
    {
      id: 'permit-bh-central',
      sourceId: 'bh-central',
      permitNumber: 'WRA/TUR/SAMPLE/0018',
      holder,
      permittedDailyM3: 220,
      issuedDate: '2024-08-01',
      expiryDate: '2028-08-31',
      notes: 'Sample permit for the central borehole.',
      updatedAt: STAMP,
    },
    {
      id: 'permit-bh-kanamkemer',
      sourceId: 'bh-kanamkemer',
      permitNumber: 'WRA/TUR/SAMPLE/0022',
      holder,
      permittedDailyM3: 120,
      issuedDate: '2024-03-15',
      expiryDate: '2028-06-30',
      notes: 'Sample abstraction is nearing the permitted daily rate.',
      updatedAt: STAMP,
    },
    {
      id: 'permit-bh-nakwamekwi-1',
      sourceId: 'bh-nakwamekwi-1',
      permitNumber: 'WRA/TUR/SAMPLE/0031',
      holder,
      permittedDailyM3: 200,
      issuedDate: '2025-01-20',
      expiryDate: '2028-01-31',
      notes: 'Sample permit with headroom.',
      updatedAt: STAMP,
    },
    {
      id: 'permit-bh-nakwamekwi-2',
      sourceId: 'bh-nakwamekwi-2',
      permitNumber: 'WRA/TUR/SAMPLE/0032',
      holder,
      permittedDailyM3: 140,
      issuedDate: '2025-01-20',
      expiryDate: '2027-02-20',
      notes: 'Sample permit nearing expiry.',
      updatedAt: STAMP,
    },
    {
      id: 'permit-bh-napetet',
      sourceId: 'bh-napetet',
      permitNumber: 'WRA/TUR/SAMPLE/0044',
      holder,
      permittedDailyM3: 80,
      issuedDate: '2022-11-01',
      expiryDate: '2026-10-31',
      notes: 'Sample permit. Renewal papers are not in this set.',
      updatedAt: STAMP,
    },
    {
      id: 'permit-bh-nawoitorong',
      sourceId: 'bh-nawoitorong',
      permitNumber: 'WRA/TUR/SAMPLE/0050',
      holder,
      permittedDailyM3: 70,
      issuedDate: '2025-04-01',
      expiryDate: '2028-04-30',
      notes: 'Sample abstraction is above the permitted daily rate.',
      updatedAt: STAMP,
    },
  ];
}

function pumpStatus(
  assetId: string,
  status: PumpStatus['status'],
  hoursRunToday: number | null,
  statusSince: string,
  panelNotes: string,
  lastCheckedAt: string,
): PumpStatus {
  return {
    id: pumpStatusId(assetId),
    assetId,
    status,
    panelNotes,
    hoursRunToday,
    lastCheckedBy: 'Production crew',
    lastCheckedAt,
    statusSince,
    source: 'simulated',
    notes: 'Simulated sample pump status, not a live inverter reading.',
    updatedAt: lastCheckedAt,
  };
}

function buildPumpStatuses(): PumpStatus[] {
  return [
    pumpStatus('pump-central', 'running', 7.5, '2026-12-14T04:00:00.000Z', 'Hybrid set on solar while the sun is up.', '2026-12-14T07:10:00.000Z'),
    pumpStatus('bh-central', 'running', 7.5, '2026-12-14T04:00:00.000Z', 'Same sample status as the central pump.', '2026-12-14T07:10:00.000Z'),
    pumpStatus('pump-kanamkemer', 'running', 6.0, '2026-12-14T05:00:00.000Z', 'Grid supply holding.', '2026-12-14T07:20:00.000Z'),
    pumpStatus('bh-kanamkemer', 'running', 6.0, '2026-12-14T05:00:00.000Z', 'Grid borehole. Simulated sample.', '2026-12-14T07:20:00.000Z'),
    pumpStatus('pump-nakwamekwi-1', 'running', 8.0, '2026-12-14T04:30:00.000Z', 'Solar array clear. Inverter normal.', '2026-12-14T08:00:00.000Z'),
    pumpStatus('bh-nakwamekwi-1', 'running', 8.0, '2026-12-14T04:30:00.000Z', 'Solar borehole. Simulated sample.', '2026-12-14T08:00:00.000Z'),
    pumpStatus('pump-nakwamekwi-2', 'fault', 0, '2026-12-10T08:30:00.000Z', 'Contactor will not hold. Waiting on the store.', '2026-12-13T09:00:00.000Z'),
    pumpStatus('bh-nakwamekwi-2', 'fault', 0, '2026-12-10T08:30:00.000Z', 'Pump fault. Borehole itself is available.', '2026-12-13T09:00:00.000Z'),
    pumpStatus('pump-nawoitorong', 'low_power', 3.5, '2026-12-14T09:40:00.000Z', 'Panel output dropped under cloud. Pump still turning slowly.', '2026-12-14T10:05:00.000Z'),
    pumpStatus('bh-nawoitorong', 'low_power', 3.5, '2026-12-14T09:40:00.000Z', 'Solar borehole on low power. Simulated sample.', '2026-12-14T10:05:00.000Z'),
    pumpStatus('pump-napetet', 'off', 0, '2026-12-13T16:00:00.000Z', 'Diesel set shut down overnight. Fuel drum not yet checked.', '2026-12-14T06:40:00.000Z'),
    pumpStatus('bh-napetet', 'off', 0, '2026-12-13T16:00:00.000Z', 'Diesel borehole off. Simulated sample.', '2026-12-14T06:40:00.000Z'),
  ];
}

function buildSmsReports(): SmsReport[] {
  return [
    {
      id: 'sms-sample-napetet',
      reference: 'SMS-SAMP01',
      body: 'LEAK NAPETET',
      keyword: 'leak',
      locationText: 'napetet',
      zoneId: 'zone-napetet',
      assetId: null,
      latitude: 3.1315,
      longitude: 35.574,
      senderHash: 'sample-sms-hash-not-a-real-number-111',
      senderLast3: senderLast3('254700000111'),
      receivedAt: '2026-12-14T06:12:00.000Z',
      status: 'pending',
      faultId: null,
      reviewNotes: '',
      updatedAt: '2026-12-14T06:12:00.000Z',
    },
    {
      id: 'sms-sample-kanamkemer',
      reference: 'SMS-SAMP02',
      body: 'HAKUNA MAJI KANAMKEMER near school',
      keyword: 'no_supply',
      locationText: 'kanamkemer near school',
      zoneId: 'zone-kanamkemer',
      assetId: null,
      latitude: 3.101,
      longitude: 35.589,
      senderHash: 'sample-sms-hash-not-a-real-number-222',
      senderLast3: senderLast3('254700000222'),
      receivedAt: '2026-12-14T07:40:00.000Z',
      status: 'pending',
      faultId: null,
      reviewNotes: '',
      updatedAt: '2026-12-14T07:40:00.000Z',
    },
  ];
}

function payment(
  id: string,
  assetId: string,
  zoneId: string,
  mpesaCode: string,
  amountKes: number,
  paidOn: string,
  purpose: PaymentLog['purpose'],
): PaymentLog {
  return {
    id,
    assetId,
    zoneId,
    mpesaCode,
    amountKes,
    paidOn,
    purpose,
    notes: 'Sample M-Pesa reference. Not a live Safaricom transaction.',
    updatedAt: `${paidOn}T10:00:00.000Z`,
  };
}

function buildPayments(): PaymentLog[] {
  return [
    payment('pay-sample-1', 'kiosk-central', 'zone-central', 'SMPL000001', 50, '2026-12-14', 'water_sales'),
    payment('pay-sample-2', 'kiosk-central', 'zone-central', 'SMPL000002', 1500, '2026-12-14', 'bill'),
    payment('pay-sample-3', 'kiosk-kanamkemer', 'zone-kanamkemer', 'SMPL000003', 40, '2026-12-14', 'water_sales'),
    payment('pay-sample-4', 'kiosk-napetet', 'zone-napetet', 'SMPL000004', 2500, '2026-12-13', 'connection'),
    payment('pay-sample-5', 'kiosk-nakwamekwi', 'zone-nakwamekwi', 'SMPL000005', 80, '2026-12-13', 'water_sales'),
    payment('pay-sample-6', 'kiosk-central', 'zone-central', 'SMPL000006', 60, '2026-11-28', 'water_sales'),
    payment('pay-sample-7', 'kiosk-kanamkemer', 'zone-kanamkemer', 'SMPL000007', 900, '2026-11-20', 'bill'),
  ];
}

export function buildSampleData(): SampleData {
  return {
    zones: buildZones(),
    assets: buildAssets(),
    faults: buildFaults(),
    productionLogs: buildLogs(),
    balances: [
      ...monthBalances('2026-09', 17200, 7912),
      ...monthBalances('2026-10', 17900, 8413),
      ...monthBalances('2026-11', 18600, 8928),
    ],
    permits: buildPermits(),
    pumpStatuses: buildPumpStatuses(),
    smsReports: buildSmsReports(),
    payments: buildPayments(),
  };
}
