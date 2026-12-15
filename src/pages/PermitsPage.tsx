import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { removePermit, savePermit } from '../db/actions';
import { nairobiToday } from '../domain/dates';
import { assessPermit, type AlertLevel } from '../domain/permitAlerts';
import { parseISODate } from '../domain/dates';
import { preferredMonth, volumeInMonth } from '../domain/waterBalance';
import { useRole } from '../hooks/useRole';
import { useTitle } from '../hooks/useTitle';
import { UTILITY_NAME } from '../labels';
import { formatDate, formatM3, formatNumber, formatPercent } from '../lib/format';
import { createId } from '../lib/id';
import type { Permit } from '../types';

const LEVEL_ORDER: Record<AlertLevel, number> = { critical: 0, warning: 1, ok: 2 };

export function PermitsPage() {
  const permits = useLiveQuery(() => db.permits.toArray(), []);
  const logs = useLiveQuery(() => db.productionLogs.toArray(), []);
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const [role] = useRole();
  const [editing, setEditing] = useState<Permit | 'new' | null>(null);
  const [message, setMessage] = useState('');
  useTitle('Permits');

  const today = nairobiToday();
  const month = useMemo(() => preferredMonth((logs ?? []).map((log) => log.date), today), [logs, today]);
  const cards = useMemo(() => {
    if (!permits || !logs) return [];
    return permits
      .map((permit) => {
        const abstracted = volumeInMonth(logs, month, new Set([permit.sourceId]));
        return { permit, assessment: assessPermit(permit, abstracted, month, today) };
      })
      .sort((a, b) => LEVEL_ORDER[a.assessment.overall] - LEVEL_ORDER[b.assessment.overall] || a.permit.expiryDate.localeCompare(b.permit.expiryDate));
  }, [permits, logs, month, today]);

  if (!permits || !logs || !assets) return <p className="muted">Loading permits…</p>;
  const sources = assets.filter((asset) => asset.type === 'borehole');
  const nameOf = (id: string) => assets.find((asset) => asset.id === id)?.name ?? 'Unknown source';

  return (
    <div className="page" data-testid="permits">
      <div className="page-head">
        <div>
          <h1>Abstraction permits</h1>
          <p className="muted">Water Resources Authority permits for {formatMonthLabel(month)}. Warnings appear near expiry, or when abstraction nears the permitted volume.</p>
        </div>
        {role === 'manager' ? (
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>Add permit</button>
        ) : (
          <p className="hint">A manager keeps the permit register.</p>
        )}
      </div>
      {editing ? (
        <PermitForm
          permit={editing === 'new' ? null : editing}
          sources={sources}
          onCancel={() => setEditing(null)}
          onSave={async (permit) => {
            await savePermit(permit);
            setEditing(null);
            setMessage('Permit saved on this device.');
          }}
        />
      ) : null}
      <ul className="stack" data-testid="permit-list">
        {cards.map(({ permit, assessment }) => {
          const ratio = assessment.volume.ratioToDate ?? assessment.volume.ratioMonth;
          const width = ratio == null ? 0 : Math.min(100, Math.round(ratio * 100));
          return (
            <li key={permit.id} className={`card alert ${assessment.overall}`}>
              <div className="sheet-head">
                <h2>{permit.permitNumber}</h2>
                <span className={`pill ${assessment.overall}`}>{assessment.overall === 'ok' ? 'In date' : assessment.overall === 'warning' ? 'Warning' : 'Action needed'}</span>
              </div>
              <p>{nameOf(permit.sourceId)} · {formatNumber(permit.permittedDailyM3, 0)} m³/day · expires {formatDate(permit.expiryDate)}</p>
              <div className="meter" aria-hidden="true"><span style={{ width: `${width}%` }} /></div>
              <p className="hint">
                Abstracted {formatM3(assessment.volume.abstractedM3)}
                {assessment.volume.allowedToDateM3 != null ? ` of ${formatM3(assessment.volume.allowedToDateM3)} allowed to date` : ''}
                {ratio != null ? ` (${formatPercent(ratio * 100)})` : ''}.
              </p>
              {assessment.messages.map((item) => <p key={item}>{item}</p>)}
              {permit.notes ? <p className="muted">{permit.notes}</p> : null}
              {role === 'manager' ? (
                <div className="row">
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(permit)}>Edit</button>
                  <button
                    type="button"
                    className="btn btn-danger btn-small"
                    onClick={() => {
                      if (!window.confirm(`Remove permit ${permit.permitNumber} from this device?`)) return;
                      void removePermit(permit.id).then(() => setMessage('Permit removed from this device.'));
                    }}
                  >
                    Delete
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {cards.length === 0 ? <p className="empty">No permits on this device yet.</p> : null}
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}

function formatMonthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  if (!year || !mon) return month;
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, mon - 1, 1)));
}

function PermitForm({
  permit,
  sources,
  onCancel,
  onSave,
}: {
  permit: Permit | null;
  sources: { id: string; name: string }[];
  onCancel: () => void;
  onSave: (permit: Permit) => Promise<void>;
}) {
  const [sourceId, setSourceId] = useState(permit?.sourceId ?? sources[0]?.id ?? '');
  const [permitNumber, setPermitNumber] = useState(permit?.permitNumber ?? '');
  const [holder, setHolder] = useState(permit?.holder ?? UTILITY_NAME);
  const [daily, setDaily] = useState(permit ? String(permit.permittedDailyM3) : '');
  const [issued, setIssued] = useState(permit?.issuedDate ?? '');
  const [expiry, setExpiry] = useState(permit?.expiryDate ?? '');
  const [notes, setNotes] = useState(permit?.notes ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="card"
      onSubmit={(event) => {
        event.preventDefault();
        const permittedDailyM3 = Number(daily);
        if (!permitNumber.trim()) return setError('Enter the permit number.');
        if (!sourceId) return setError('Choose a borehole.');
        if (!Number.isFinite(permittedDailyM3) || permittedDailyM3 <= 0) return setError('Enter the permitted volume per day.');
        if (!parseISODate(issued) || !parseISODate(expiry)) return setError('Enter the issued and expiry dates.');
        if (expiry < issued) return setError('The expiry date is before the issued date.');
        setBusy(true);
        void onSave({
          id: permit?.id ?? createId('permit'),
          sourceId,
          permitNumber: permitNumber.trim(),
          holder: holder.trim() || UTILITY_NAME,
          permittedDailyM3,
          issuedDate: issued,
          expiryDate: expiry,
          notes: notes.trim(),
          updatedAt: new Date().toISOString(),
        })
          .catch(() => setError('Could not save the permit.'))
          .finally(() => setBusy(false));
      }}
    >
      <h2>{permit ? 'Edit permit' : 'New permit'}</h2>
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
          <span>Permit number</span>
          <input value={permitNumber} onChange={(event) => setPermitNumber(event.target.value)} />
        </label>
        <label className="field wide">
          <span>Holder</span>
          <input value={holder} onChange={(event) => setHolder(event.target.value)} />
        </label>
        <label className="field">
          <span>Permitted volume (m³/day)</span>
          <input inputMode="decimal" value={daily} onChange={(event) => setDaily(event.target.value)} />
        </label>
        <label className="field">
          <span>Issued</span>
          <input type="date" value={issued} onChange={(event) => setIssued(event.target.value)} />
        </label>
        <label className="field">
          <span>Expiry</span>
          <input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} />
        </label>
        <label className="field wide">
          <span>Notes</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={busy}>Save permit</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
