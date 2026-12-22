import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, Navigate } from 'react-router-dom';
import { db } from '../db/db';
import { saveFault } from '../db/actions';
import { useRole } from '../hooks/useRole';
import { useTitle } from '../hooks/useTitle';
import { createId } from '../lib/id';
import { formatDateTime, formatDuration } from '../lib/format';
import type { AlarmState } from '../domain/alarms';
import type { Fault } from '../types';
import { countPumpStatuses, downPumps, hoursDown, PUMP_STATUS_LABEL, pumpStatusFromReading } from '../domain/pumps';
import { importTelemetryCsv, TELEMETRY_TEMPLATE } from '../telemetry/csv';
import { useTelemetry, type SensorView } from '../telemetry/useTelemetry';
import { downloadText, readTextFile } from '../lib/download';

const STATE_LABEL: Record<AlarmState, string> = {
  ok: 'Normal',
  low: 'Low',
  high: 'High',
  critical: 'Critical',
  stale: 'Stale',
};

export function MonitoringPage() {
  const [role] = useRole();
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const pumpStatuses = useLiveQuery(() => db.pumpStatuses.toArray(), []);
  const { ready, views, readings } = useTelemetry(assets);
  const [hours, setHours] = useState<24 | 168 | 720>(24);
  const [message, setMessage] = useState('');
  useTitle('Monitoring');
  if (role !== 'manager') return <Navigate to="/map" replace />;
  if (!ready || !assets || !pumpStatuses) return <p className="muted">Loading simulated monitoring…</p>;

  const alarms = views.filter((view) => view.state !== 'ok');
  const active = alarms.filter((view) => !view.acknowledged);

  return (
    <div className="page" data-testid="monitoring">
      <div className="page-head">
        <div>
          <h1>Monitoring</h1>
          <p className="banner">Simulated sample data for Lodwar. These are not live sensor readings.</p>
        </div>
      </div>
      <div className="stat-grid">
        <article className="stat"><p>Active alarms</p><strong>{active.length}</strong></article>
        <article className="stat"><p>Acknowledged</p><strong>{alarms.length - active.length}</strong></article>
        <article className="stat"><p>Sensors</p><strong>{views.length}</strong></article>
      </div>
      <PumpsPanel assets={assets} rows={pumpStatuses.filter((row) => assets.find((asset) => asset.id === row.assetId)?.type === 'pump')} views={views} />
      <section className="card" data-testid="live-sensors">
        <h2>Live sensors</h2>
        <div className="sensor-grid">
          {views.map((view) => (
            <article key={view.sensor.id} className={`sensor-tile state-${view.state}`}>
              <p>{view.sensor.name}</p>
              <strong>{sensorDisplay(view)}</strong>
              <span>{STATE_LABEL[view.state]}</span>
            </article>
          ))}
        </div>
      </section>
      <div className="row" role="group" aria-label="Trend range">
        {([[24, '24 hours'], [168, '7 days'], [720, '30 days']] as const).map(([value, label]) => (
          <button key={value} type="button" className={hours === value ? 'btn btn-primary btn-small' : 'btn btn-ghost btn-small'} onClick={() => setHours(value)}>{label}</button>
        ))}
      </div>
      <section className="card" data-testid="alarm-list">
        <h2>Alarms</h2>
        <ul className="plain-list">
          {alarms.length === 0 ? <li className="empty">No alarms in the simulated sample.</li> : null}
          {alarms.map((view) => (
            <li key={view.sensor.id} className="queue-item">
              <strong>{view.sensor.name}</strong>
              <span className="muted"> {STATE_LABEL[view.state]} · {view.latest ? `${view.latest.value} ${view.latest.unit}` : 'no reading'} · last seen {view.latest ? formatDateTime(view.latest.at) : 'never'} EAT</span>
              <div className="row">
                <button type="button" className="btn btn-ghost btn-small" aria-label={`Acknowledge ${view.sensor.name}`} onClick={() => void db.alarmAcks.put({ id: view.sensor.id, acknowledgedAt: new Date().toISOString(), faultId: view.faultId })}>
                  {view.acknowledged ? 'Acknowledged' : 'Acknowledge'}
                </button>
                <button type="button" className="btn btn-primary btn-small" aria-label={`Work order for ${view.sensor.name}`} onClick={() => void makeWorkOrder(view, assets).then(() => setMessage('Work order opened from the alarm.'))}>
                  Make a work order
                </button>
              </div>
            </li>
          ))}
        </ul>
        {message ? <p className="hint" role="status">{message}</p> : null}
      </section>
      <section className="card">
        <h2>Sensors</h2>
        <div className="layout-2">
          {views.map((view) => (
            <SensorCard key={view.sensor.id} view={view} readings={readings.filter((reading) => reading.sensorId === view.sensor.id)} hours={hours} />
          ))}
        </div>
      </section>
      <section className="card">
        <h2>Bring in logger readings</h2>
        <p className="hint">CSV columns: sensor_id, timestamp, value, unit. Imported rows stay on this device and queue for the server when one is configured.</p>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={() => downloadText('telemetry-template.csv', TELEMETRY_TEMPLATE, 'text/csv')}>Download template</button>
          <label className="btn btn-ghost">
            Import CSV
            <input hidden type="file" accept=".csv,text/csv" data-testid="import-telemetry" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              void readTextFile(file).then(async (text) => {
                const result = importTelemetryCsv(text);
                if (result.readings.length) {
                  await db.readings.bulkPut(result.readings.map((reading) => ({
                    id: `${reading.sensorId}-${reading.at}`,
                    sensorId: reading.sensorId,
                    at: reading.at,
                    value: reading.value,
                    unit: reading.unit,
                    source: 'csv' as const,
                  })));
                }
                setMessage(result.issues.length ? `Imported ${result.readings.length}. ${result.issues.length} rows skipped.` : `Imported ${result.readings.length} readings.`);
              });
            }} />
          </label>
        </div>
        <p><Link to="/map">Show sensors on the map</Link></p>
      </section>
    </div>
  );
}

function PumpsPanel({
  assets,
  rows,
  views,
}: {
  assets: Array<{ id: string; name: string }>;
  rows: Array<{ assetId: string; status: keyof typeof PUMP_STATUS_LABEL; statusSince: string; source: string; hoursRunToday: number | null }>;
  views: SensorView[];
}) {
  const counts = countPumpStatuses(rows as Parameters<typeof countPumpStatuses>[0]);
  const down = downPumps(rows as Parameters<typeof downPumps>[0]);
  const nameOf = (id: string) => assets.find((asset) => asset.id === id)?.name ?? id;
  const telemetry = views.filter((view) => view.sensor.kind === 'pump_status');
  return (
    <section className="card" data-testid="pumps-panel">
      <h2>Pumps</h2>
      <p className="hint">Hand-entered and simulated sample statuses. A later telemetry feed can update the same records from a <code>pump_status</code> reading.</p>
      <div className="stat-grid">
        {(Object.keys(counts) as Array<keyof typeof counts>).map((status) => (
          <article key={status} className="stat">
            <p className="stat-label">{PUMP_STATUS_LABEL[status]}</p>
            <p className="stat-value">{counts[status]}</p>
          </article>
        ))}
      </div>
      <h3>Off or faulty, longest down first</h3>
      <ul className="plain-list">
        {down.length === 0 ? <li className="empty">No pumps are off or faulty.</li> : null}
        {down.map((row) => (
          <li key={row.assetId} className="queue-item">
            <strong>{nameOf(row.assetId)}</strong>
            <span className="muted"> {PUMP_STATUS_LABEL[row.status]} · down {formatDuration(hoursDown(row.statusSince))} · {row.source === 'simulated' ? 'simulated sample' : row.source}</span>
          </li>
        ))}
      </ul>
      {telemetry.length ? (
        <p className="hint">
          TelemetryAdapter pump_status:{' '}
          {telemetry.map((view) => `${view.sensor.name} ${view.latest ? PUMP_STATUS_LABEL[pumpStatusFromReading(view.latest.value)] : 'no reading'}`).join(' · ')}
          . Simulated sample.
        </p>
      ) : null}
    </section>
  );
}

function SensorCard({ view, readings, hours }: { view: SensorView; readings: Array<{ at: string; value: number }>; hours: number }) {
  const cutoff = Date.now() - hours * 3_600_000;
  const series = useMemo(() => readings.filter((reading) => Date.parse(reading.at) >= cutoff).sort((a, b) => a.at.localeCompare(b.at)), [readings, cutoff]);
  const display = sensorDisplay(view);
  return (
    <article className="card" data-testid={`sensor-${view.sensor.id}`}>
      <h3>{view.sensor.name}</h3>
      <p className="muted">{STATE_LABEL[view.state]} · simulated sample</p>
      <p className="stat-value">{display}</p>
      {view.sensor.kind === 'tank_level' && view.latest ? <div className="gauge" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, view.latest.value))}%` }} /></div> : null}
      <Sparkline points={series.map((point) => point.value)} />
      <p className="hint">Last seen {view.latest ? `${formatDateTime(view.latest.at)} EAT` : 'never'}.</p>
      {view.sensor.id === 'sensor-pressure-kanamkemer' ? <p className="hint">The example burst is the 14:00–15:00 EAT hour. Outside that hour this sensor stays in its normal band.</p> : null}
    </article>
  );
}

function sensorDisplay(view: SensorView): string {
  if (!view.latest) return '—';
  if (view.sensor.kind === 'pump_status') return view.latest.value ? 'On' : 'Off';
  if (view.sensor.kind === 'power') return view.latest.value ? 'Generator' : 'On grid';
  return `${view.latest.value} ${view.latest.unit}`;
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return <p className="hint">Not enough points for this range.</p>;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const path = points.map((value, index) => {
    const x = (index / (points.length - 1)) * 160;
    const y = 36 - ((value - min) / span) * 32;
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg viewBox="0 0 160 40" className="spark" role="img" aria-label="Trend">
      <path d={path} fill="none" stroke="#0f5c58" strokeWidth="2" />
    </svg>
  );
}

async function makeWorkOrder(view: SensorView, assets: Array<{ id: string; geometry: { type: string; coordinates: unknown } }>): Promise<void> {
  const asset = assets.find((item) => item.id === view.sensor.assetId);
  const point = asset && asset.geometry.type === 'Point' ? (asset.geometry.coordinates as [number, number]) : [35.597, 3.119];
  const line = asset && asset.geometry.type === 'LineString' ? (asset.geometry.coordinates as [number, number][])[0] : null;
  const longitude = line ? line[0] : point[0];
  const latitude = line ? line[1] : point[1];
  const fault: Fault = {
    id: createId('fault'),
    kind: view.sensor.kind === 'tank_level' ? 'no_supply' : view.sensor.kind === 'pressure' ? 'low_pressure' : 'other',
    description: `${view.sensor.name} alarm (${view.state}). Simulated sample, not a live call-out.`,
    priority: view.state === 'critical' ? 'high' : 'medium',
    status: 'open',
    assetId: view.sensor.assetId,
    zoneId: null,
    latitude,
    longitude,
    photoDataUrl: null,
    crew: null,
    reportedAt: new Date().toISOString(),
    closedAt: null,
    closeNotes: '',
    fieldNotes: 'Opened from the simulated monitoring alarm.',
    updatedAt: new Date().toISOString(),
  };
  await saveFault(fault);
  await db.alarmAcks.put({ id: view.sensor.id, acknowledgedAt: new Date().toISOString(), faultId: fault.id });
}
