import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { saveBalance } from '../db/actions';
import { computeWaterBalance, summariseMonth, volumeInMonth } from '../domain/waterBalance';
import { useRole } from '../hooks/useRole';
import { useTitle } from '../hooks/useTitle';
import { formatM3, formatMonth, formatPercent, zoneName } from '../lib/format';

export function BalancePage() {
  const balances = useLiveQuery(() => db.balances.toArray(), []);
  const logs = useLiveQuery(() => db.productionLogs.toArray(), []);
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const zones = useLiveQuery(() => db.zones.toArray(), []);
  const [role] = useRole();
  const [month, setMonth] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [systemInput, setSystemInput] = useState('');
  const [billed, setBilled] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useTitle('Water balance');

  useEffect(() => {
    if (month || !balances?.length) return;
    const latest = balances.filter((row) => row.zoneId === null).map((row) => row.month).sort().at(-1);
    if (latest) setMonth(latest);
  }, [balances, month]);

  useEffect(() => {
    if (!balances || !month) return;
    const zoneKey = zoneId || null;
    const row = balances.find((item) => item.month === month && item.zoneId === zoneKey);
    setSystemInput(row ? String(row.systemInputM3) : '');
    setBilled(row ? String(row.billedAuthorisedM3) : '');
    setNotes(row?.notes ?? '');
  }, [balances, month, zoneId]);

  const summary = useMemo(() => (balances && month ? summariseMonth(balances, month) : null), [balances, month]);
  const inputNumber = systemInput.trim() === '' ? null : Number(systemInput);
  const billedNumber = billed.trim() === '' ? null : Number(billed);
  const live = inputNumber != null && billedNumber != null ? computeWaterBalance(inputNumber, billedNumber) : null;
  const manager = role === 'manager';

  if (!balances || !logs || !assets || !zones) return <p className="muted">Loading the water balance…</p>;

  const months = [...new Set(balances.map((row) => row.month))].sort().reverse();

  function suggest() {
    if (!assets || !logs || !month) return;
    const ids = zoneId
      ? new Set(assets.filter((asset) => asset.type === 'borehole' && asset.zoneId === zoneId).map((asset) => asset.id))
      : null;
    setSystemInput(String(Math.round(volumeInMonth(logs, month, ids))));
  }

  return (
    <div className="page" data-testid="balance">
      <div className="page-head">
        <div>
          <h1>Monthly water balance</h1>
          <p className="muted">A simplified balance: system input minus billed or other authorised consumption. This is not a full IWA table.</p>
        </div>
      </div>
      <div className="form-grid">
        <label className="field">
          <span>Month</span>
          <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <label className="field">
          <span>Zone</span>
          <select value={zoneId} onChange={(event) => setZoneId(event.target.value)}>
            <option value="">Whole system</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>{zone.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>System input (m³)</span>
          <input inputMode="decimal" value={systemInput} disabled={!manager} onChange={(event) => setSystemInput(event.target.value)} />
        </label>
        <label className="field">
          <span>Billed / authorised consumption (m³)</span>
          <input inputMode="decimal" value={billed} disabled={!manager} onChange={(event) => setBilled(event.target.value)} />
        </label>
        <label className="field wide">
          <span>Notes</span>
          <textarea value={notes} disabled={!manager} onChange={(event) => setNotes(event.target.value)} />
        </label>
      </div>
      {manager ? (
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={suggest}>Use production as system input</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !month}
            onClick={() => {
              if (inputNumber == null || billedNumber == null || !live) {
                setError('Enter both volumes.');
                return;
              }
              if (!live.ok) {
                setError(live.warnings[0] ?? 'Check the volumes.');
                return;
              }
              setBusy(true);
              setError('');
              const zoneKey = zoneId || null;
              void saveBalance({
                id: `bal-${month}-${zoneKey ?? 'system'}`,
                month,
                zoneId: zoneKey,
                systemInputM3: inputNumber,
                billedAuthorisedM3: billedNumber,
                notes: notes.trim(),
                updatedAt: new Date().toISOString(),
              })
                .then(() => setMessage('Balance saved on this device.'))
                .catch(() => setError('Could not save the balance.'))
                .finally(() => setBusy(false));
            }}
          >
            Save balance
          </button>
        </div>
      ) : (
        <p className="hint">Field staff can read the balance. A manager enters the monthly figures.</p>
      )}
      {live ? (
        <div className="result" data-testid="nrw-result">
          <p className="stat-label">Non-revenue water</p>
          <p className="stat-value">{formatPercent(live.nrwPercent)}</p>
          <p>{formatM3(live.nrwM3)} of {formatM3(live.systemInputM3)} system input.</p>
          <p className="hint">NRW = system input − billed/authorised consumption. NRW % = NRW ÷ system input × 100.</p>
          {live.warnings.map((warning) => (
            <p key={warning} className="hint">{warning}</p>
          ))}
        </div>
      ) : (
        <p className="empty">Enter both volumes to see NRW.</p>
      )}
      {error ? <p className="error">{error}</p> : null}
      {summary && summary.zones.length > 0 ? (
        <section>
          <h2>Zones for {formatMonth(month)}</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Zone</th>
                  <th className="num">System input</th>
                  <th className="num">Authorised</th>
                  <th className="num">NRW</th>
                </tr>
              </thead>
              <tbody>
                {summary.zones.map((zone) => (
                  <tr key={zone.zoneId}>
                    <td>{zoneName(zones, zone.zoneId)}</td>
                    <td className="num">{formatM3(zone.result.systemInputM3)}</td>
                    <td className="num">{formatM3(zone.result.billedAuthorisedM3)}</td>
                    <td className="num">{formatPercent(zone.result.nrwPercent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {summary.headlineSource === 'system' && summary.zoneSum?.ok && summary.system?.ok && Math.abs(summary.zoneSum.systemInputM3 - summary.system.systemInputM3) > 1 ? (
            <p className="hint">Zone rows do not add up to the whole-system figures. The headline uses the whole-system entry.</p>
          ) : null}
        </section>
      ) : null}
      <section>
        <h2>Saved months</h2>
        <ul className="plain-list">
          {months.map((item) => {
            const row = summariseMonth(balances, item);
            return (
              <li key={item}>
                <button type="button" className="list-button" onClick={() => { setMonth(item); setZoneId(''); }}>
                  <strong>{formatMonth(item)}</strong>
                  <span>NRW {formatPercent(row.headline?.nrwPercent ?? null)} · {row.headline ? formatM3(row.headline.nrwM3) : '—'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}
