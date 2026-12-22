import { useState } from 'react';
import { Field } from './ui';
import { savePumpStatus } from '../db/actions';
import { nextStatusSince, PUMP_STATUS_LABEL, pumpStatusId, validatePumpStatus } from '../domain/pumps';
import { CREWS } from '../labels';
import { parseOptionalNumber } from '../lib/format';
import type { Asset, PumpRunStatus, PumpStatus } from '../types';

const STATUSES: PumpRunStatus[] = ['running', 'low_power', 'off', 'fault'];

export function PumpStatusForm({
  asset,
  current,
  onSaved,
}: {
  asset: Asset;
  current: PumpStatus | null;
  onSaved: (message: string) => void;
}) {
  const [status, setStatus] = useState<PumpRunStatus>(current?.status ?? 'running');
  const [panelNotes, setPanelNotes] = useState(current?.panelNotes ?? '');
  const [hours, setHours] = useState(current?.hoursRunToday == null ? '' : String(current.hoursRunToday));
  const [checkedBy, setCheckedBy] = useState(current?.lastCheckedBy || CREWS[2]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSave() {
    const hoursRunToday = hours.trim() ? parseOptionalNumber(hours) : null;
    if (hoursRunToday != null && Number.isNaN(hoursRunToday)) {
      setError('Enter hours as a number, or leave the box empty.');
      return;
    }
    const check = validatePumpStatus({ status, hoursRunToday, lastCheckedBy: checkedBy });
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setBusy(true);
    setError('');
    const now = new Date().toISOString();
    const row: PumpStatus = {
      id: current?.id ?? pumpStatusId(asset.id),
      assetId: asset.id,
      status,
      panelNotes: panelNotes.trim(),
      hoursRunToday,
      lastCheckedBy: checkedBy.trim() || 'Production crew',
      lastCheckedAt: now,
      statusSince: nextStatusSince(current, status, now),
      source: 'manual',
      notes: current?.notes?.includes('Simulated') ? 'Updated by hand on this device. Sample network.' : (current?.notes ?? ''),
      updatedAt: now,
    };
    try {
      await savePumpStatus(row);
      onSaved('Pump status saved on this device.');
    } catch {
      setError('Could not save the pump status.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="pump-form"
      data-testid="pump-status-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave();
      }}
    >
      <h3>Pump status</h3>
      <p className="hint">Hand entry for a solar, grid, diesel or hybrid set. Works with no signal. Crew label only — do not type a person’s name.</p>
      {current?.source === 'simulated' ? <p className="banner">Simulated sample status, not a live inverter reading.</p> : null}
      <div className="form-grid">
        <Field label="Status">
          <select value={status} onChange={(event) => setStatus(event.target.value as PumpRunStatus)} data-testid="pump-status-select">
            {STATUSES.map((value) => (
              <option key={value} value={value}>{PUMP_STATUS_LABEL[value]}</option>
            ))}
          </select>
        </Field>
        <Field label="Hours run today">
          <input inputMode="decimal" value={hours} onChange={(event) => setHours(event.target.value)} placeholder="Optional" />
        </Field>
        <Field label="Last checked by" hint="Team label, not a staff name.">
          <select value={checkedBy} onChange={(event) => setCheckedBy(event.target.value)}>
            {CREWS.map((crew) => (
              <option key={crew} value={crew}>{crew}</option>
            ))}
          </select>
        </Field>
        <Field label="Panel or inverter notes" wide>
          <textarea value={panelNotes} onChange={(event) => setPanelNotes(event.target.value)} placeholder="Cloud, dust, trip, fuel…" />
        </Field>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <button className="btn btn-primary" type="submit" disabled={busy}>Save pump status</button>
    </form>
  );
}
