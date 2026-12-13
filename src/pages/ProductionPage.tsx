import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { removeProduction, saveProduction } from '../db/actions';
import { nairobiMonth, nairobiToday } from '../domain/dates';
import { duplicateLogId, validateProduction, volumeFromMeter } from '../domain/production';
import { useTitle } from '../hooks/useTitle';
import { ENERGY_LABEL } from '../labels';
import { formatDate, formatHours, formatM3, formatNumber, parseOptionalNumber } from '../lib/format';
import type { EnergySource, ProductionLog } from '../types';

export function ProductionPage() {
  const logs = useLiveQuery(() => db.productionLogs.toArray(), []);
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const [month, setMonth] = useState(nairobiMonth());
  const [sourceId, setSourceId] = useState('all');
  const [editing, setEditing] = useState<ProductionLog | null>(null);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState('');
  useTitle('Production');

  const sources = useMemo(() => (assets ?? []).filter((asset) => asset.type === 'borehole').sort((a, b) => a.name.localeCompare(b.name, 'en-GB')), [assets]);
  const visible = useMemo(() => {
    return (logs ?? [])
      .filter((log) => log.date.startsWith(`${month}-`))
      .filter((log) => sourceId === 'all' || log.sourceId === sourceId)
      .sort((a, b) => b.date.localeCompare(a.date) || a.sourceId.localeCompare(b.sourceId));
  }, [logs, month, sourceId]);
  const monthTotal = visible.reduce((sum, log) => sum + log.volumeM3, 0);
  const hours = visible.map((log) => log.pumpHours).filter((value): value is number => value != null);
  const meanHours = hours.length ? hours.reduce((sum, value) => sum + value, 0) / hours.length : null;

  if (!logs || !assets) return <p className="muted">Loading the production log…</p>;

  const nameOf = (id: string) => assets.find((asset) => asset.id === id)?.name ?? 'Unknown source';

  return (
    <div className="page" data-testid="production">
      <div className="page-head">
        <div>
          <h1>Production log</h1>
          <p className="muted">Daily abstraction for each borehole. Pump hours stand in for hours of supply.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setCreating(true); setEditing(null); }}>
          Add reading
        </button>
      </div>
      <div className="stat-grid">
        <article className="stat">
          <p className="stat-label">Abstracted this view</p>
          <p className="stat-value">{formatM3(monthTotal)}</p>
        </article>
        <article className="stat">
          <p className="stat-label">Mean pump hours</p>
          <p className="stat-value">{meanHours == null ? '—' : formatNumber(meanHours, 1)}</p>
          <p className="stat-detail">Hours in the readings shown</p>
        </article>
      </div>
      <div className="form-grid">
        <label className="field">
          <span>Month</span>
          <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <label className="field">
          <span>Source</span>
          <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
            <option value="all">All boreholes</option>
            {sources.map((source) => (
              <option key={source.id} value={source.id}>{source.name}</option>
            ))}
          </select>
        </label>
      </div>
      {creating || editing ? (
        <ReadingForm
          log={editing}
          sources={sources}
          logs={logs}
          defaultSource={sourceId === 'all' ? sources[0]?.id ?? '' : sourceId}
          onCancel={() => { setCreating(false); setEditing(null); }}
          onSave={async (log) => {
            await saveProduction(log);
            setCreating(false);
            setEditing(null);
            setMessage('Reading saved on this device.');
          }}
        />
      ) : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Source</th>
              <th className="num">Volume</th>
              <th className="num">Hours</th>
              <th>Energy</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((log) => (
              <tr key={log.id}>
                <td>{formatDate(log.date)}</td>
                <td>{nameOf(log.sourceId)}</td>
                <td className="num">{formatM3(log.volumeM3)}</td>
                <td className="num">{formatHours(log.pumpHours)}</td>
                <td>{ENERGY_LABEL[log.energySource]}</td>
                <td>
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => { setEditing(log); setCreating(false); }}>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {visible.length === 0 ? <p className="empty">No readings for this month.</p> : null}
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}

function ReadingForm({
  log,
  sources,
  logs,
  defaultSource,
  onCancel,
  onSave,
}: {
  log: ProductionLog | null;
  sources: { id: string; name: string }[];
  logs: ProductionLog[];
  defaultSource: string;
  onCancel: () => void;
  onSave: (log: ProductionLog) => Promise<void>;
}) {
  const [sourceId, setSourceId] = useState(log?.sourceId ?? defaultSource);
  const [date, setDate] = useState(log?.date ?? nairobiToday());
  const [meter, setMeter] = useState(log?.meterReadingM3 == null ? '' : String(log.meterReadingM3));
  const [volume, setVolume] = useState(log ? String(log.volumeM3) : '');
  const [hours, setHours] = useState(log?.pumpHours == null ? '' : String(log.pumpHours));
  const [level, setLevel] = useState(log?.waterLevelM == null ? '' : String(log.waterLevelM));
  const [energy, setEnergy] = useState<EnergySource>(log?.energySource ?? 'solar');
  const [notes, setNotes] = useState(log?.notes ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const previous = logs
    .filter((item) => item.sourceId === sourceId && item.date < date && item.meterReadingM3 != null && item.id !== log?.id)
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  function fillFromMeter() {
    const current = parseOptionalNumber(meter);
    const diff = volumeFromMeter(previous?.meterReadingM3 ?? null, current);
    if (diff == null) {
      setError('Enter a meter reading higher than the previous one, or type the volume yourself.');
      return;
    }
    setVolume(String(diff));
    setError('');
  }

  return (
    <form
      className="card"
      onSubmit={(event) => {
        event.preventDefault();
        const volumeM3 = Number(volume);
        const pumpHours = parseOptionalNumber(hours);
        const meterReadingM3 = parseOptionalNumber(meter);
        const waterLevelM = parseOptionalNumber(level);
        if (pumpHours != null && Number.isNaN(pumpHours)) return setError('Pump hours must be a number.');
        if (meterReadingM3 != null && Number.isNaN(meterReadingM3)) return setError('The meter reading must be a number.');
        if (waterLevelM != null && Number.isNaN(waterLevelM)) return setError('Water level must be a number.');
        const check = validateProduction({ date, volumeM3, pumpHours, meterReadingM3, waterLevelM });
        if (!check.ok) return setError(check.message);
        const duplicate = duplicateLogId(logs, { id: log?.id ?? null, sourceId, date });
        if (duplicate) return setError('This source already has a reading on that date. Edit that row instead.');
        if (!sourceId) return setError('Choose a borehole.');
        const next: ProductionLog = {
          id: log?.id ?? `log-${sourceId}-${date}`,
          sourceId,
          date,
          meterReadingM3,
          volumeM3,
          pumpHours,
          waterLevelM,
          energySource: energy,
          notes: notes.trim(),
          updatedAt: new Date().toISOString(),
        };
        setBusy(true);
        void onSave(next)
          .catch(() => setError('Could not save the reading.'))
          .finally(() => setBusy(false));
      }}
    >
      <h2>{log ? 'Edit reading' : 'New reading'}</h2>
      <div className="form-grid">
        <label className="field">
          <span>Borehole</span>
          <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
            {sources.map((source) => (
              <option key={source.id} value={source.id}>{source.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
        </label>
        <label className="field">
          <span>Meter reading (m³)</span>
          <input inputMode="decimal" value={meter} onChange={(event) => setMeter(event.target.value)} />
        </label>
        <label className="field">
          <span>Volume abstracted (m³)</span>
          <input inputMode="decimal" value={volume} onChange={(event) => setVolume(event.target.value)} required />
        </label>
        <label className="field">
          <span>Pump hours</span>
          <input inputMode="decimal" value={hours} onChange={(event) => setHours(event.target.value)} />
        </label>
        <label className="field">
          <span>Water level (m)</span>
          <input inputMode="decimal" value={level} onChange={(event) => setLevel(event.target.value)} placeholder="Leave blank if there is no dip reading" />
        </label>
        <label className="field">
          <span>Energy source</span>
          <select value={energy} onChange={(event) => setEnergy(event.target.value as EnergySource)}>
            {(Object.keys(ENERGY_LABEL) as EnergySource[]).map((item) => (
              <option key={item} value={item}>{ENERGY_LABEL[item]}</option>
            ))}
          </select>
        </label>
        <label className="field wide">
          <span>Notes</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
      </div>
      <p className="hint">
        {previous?.meterReadingM3 != null
          ? `Previous reading on ${formatDate(previous.date)} was ${formatM3(previous.meterReadingM3)}.`
          : 'No earlier meter reading for this borehole.'}
      </p>
      <div className="row">
        <button type="button" className="btn btn-ghost" onClick={fillFromMeter}>Use meter difference</button>
        <button className="btn btn-primary" type="submit" disabled={busy}>Save reading</button>
        {log ? (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              if (!window.confirm('Remove this reading from this device?')) return;
              void removeProduction(log.id).then(onCancel);
            }}
          >
            Delete
          </button>
        ) : null}
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
      {error ? <p className="error">{error}</p> : null}
    </form>
  );
}
