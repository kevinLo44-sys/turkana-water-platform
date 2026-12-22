import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Field } from '../components/ui';
import { db } from '../db/db';
import { savePayment } from '../db/actions';
import { nairobiMonth, nairobiToday } from '../domain/dates';
import { duplicateMpesaCode, formatKes, PAYMENT_PURPOSE_LABEL, paymentTotals, validatePayment } from '../domain/payments';
import { useRole } from '../hooks/useRole';
import { useTitle } from '../hooks/useTitle';
import { toCsv } from '../io/csv';
import { downloadText } from '../lib/download';
import { formatDate, parseOptionalNumber, zoneName } from '../lib/format';
import { createId } from '../lib/id';
import type { PaymentLog, PaymentPurpose } from '../types';

const PURPOSES: PaymentPurpose[] = ['water_sales', 'connection', 'bill'];

export function PaymentsPage() {
  const [role] = useRole();
  const payments = useLiveQuery(() => db.payments.toArray(), []);
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const zones = useLiveQuery(() => db.zones.toArray(), []);
  const [assetId, setAssetId] = useState('');
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(nairobiToday());
  const [purpose, setPurpose] = useState<PaymentPurpose>('water_sales');
  const [notes, setNotes] = useState('');
  const [period, setPeriod] = useState<'day' | 'month'>('day');
  const [on, setOn] = useState(nairobiToday());
  const [groupBy, setGroupBy] = useState<'kiosk' | 'zone'>('kiosk');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useTitle('M-Pesa log');

  const kiosks = useMemo(
    () => (assets ?? []).filter((asset) => asset.type === 'kiosk' || asset.type === 'hydrant').sort((a, b) => a.name.localeCompare(b.name, 'en-GB')),
    [assets],
  );

  if (!payments || !assets || !zones) return <p className="muted">Loading the payment log…</p>;

  const nameOf = (id: string | null) => assets.find((asset) => asset.id === id)?.name ?? 'Unassigned';
  const totals = paymentTotals(payments, {
    period,
    on: period === 'day' ? on : on.slice(0, 7),
    groupBy,
    labelOf: (id) => (groupBy === 'zone' ? zoneName(zones, id) : nameOf(id)),
  });
  const visible = payments
    .filter((row) => (period === 'day' ? row.paidOn === on.slice(0, 10) : row.paidOn.startsWith(on.slice(0, 7))))
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || a.mpesaCode.localeCompare(b.mpesaCode));
  const duplicate = code.trim() ? duplicateMpesaCode(payments, code) : null;

  async function onSave() {
    const amountKes = parseOptionalNumber(amount);
    const kiosk = kiosks.find((asset) => asset.id === assetId) ?? null;
    const check = validatePayment({
      mpesaCode: code,
      amountKes: amountKes ?? Number.NaN,
      paidOn,
      purpose,
      assetId: kiosk?.id ?? null,
    }, payments ?? []);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    const row: PaymentLog = {
      id: createId('pay'),
      assetId: kiosk!.id,
      zoneId: kiosk!.zoneId,
      mpesaCode: check.code,
      amountKes: amountKes!,
      paidOn,
      purpose,
      notes: notes.trim() || 'Logged on this device. Sample only — no customer name.',
      updatedAt: new Date().toISOString(),
    };
    await savePayment(row);
    setCode('');
    setAmount('');
    setNotes('');
    setError('');
    setMessage(`Saved ${row.mpesaCode} on this device.`);
  }

  function exportCsv() {
    const csv = toCsv(
      ['paidOn', 'mpesaCode', 'amountKes', 'purpose', 'kiosk', 'zone', 'notes'],
      visible.map((row) => [row.paidOn, row.mpesaCode, row.amountKes, row.purpose, nameOf(row.assetId), zoneName(zones ?? [], row.zoneId), row.notes]),
    );
    downloadText(`mpesa-${period}-${on}.csv`, csv, 'text/csv');
  }

  function exportTotals() {
    const csv = toCsv(
      ['group', 'count', 'amountKes'],
      totals.map((row) => [row.label, row.count, row.amountKes]),
    );
    downloadText(`mpesa-totals-${period}-${on}.csv`, csv, 'text/csv');
  }

  return (
    <div className="page" data-testid="payments">
      <div className="page-head">
        <div>
          <h1>M-Pesa reference log</h1>
          <p className="muted">Type the confirmation code from the customer’s phone. This pilot does not connect to Safaricom Daraja, and it does not store customer names or account numbers.</p>
        </div>
      </div>
      <p className="banner">Sample payment references only. Codes such as SMPL000001 are not live M-Pesa transactions.</p>
      <section className="card" data-testid="payment-form">
        <h2>Log a payment</h2>
        <div className="form-grid">
          <Field label="Kiosk or water point">
            <select value={assetId} onChange={(event) => setAssetId(event.target.value)} data-testid="payment-kiosk">
              <option value="">Choose a kiosk</option>
              {kiosks.map((kiosk) => (
                <option key={kiosk.id} value={kiosk.id}>{kiosk.name}</option>
              ))}
            </select>
          </Field>
          <Field label="M-Pesa code" hint="10 letters or digits, for example SMPL000099." error={duplicate ? `Already logged as ${duplicate.mpesaCode}.` : undefined}>
            <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} data-testid="payment-code" autoCapitalize="characters" />
          </Field>
          <Field label="Amount (KES)">
            <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} data-testid="payment-amount" />
          </Field>
          <Field label="Date">
            <input type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} data-testid="payment-date" />
          </Field>
          <Field label="Purpose">
            <select value={purpose} onChange={(event) => setPurpose(event.target.value as PaymentPurpose)} data-testid="payment-purpose">
              {PURPOSES.map((value) => (
                <option key={value} value={value}>{PAYMENT_PURPOSE_LABEL[value]}</option>
              ))}
            </select>
          </Field>
          <Field label="Notes" wide>
            <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional. No customer name." />
          </Field>
        </div>
        {error ? <p className="error">{error}</p> : null}
        <button type="button" className="btn btn-primary" data-testid="payment-save" onClick={() => void onSave()}>Save payment</button>
      </section>
      {role === 'manager' ? (
        <section className="card" data-testid="payment-totals">
          <h2>Daily and monthly totals</h2>
          <div className="form-grid">
            <Field label="Period">
              <select value={period} onChange={(event) => {
                const next = event.target.value as 'day' | 'month';
                setPeriod(next);
                setOn(next === 'day' ? nairobiToday() : nairobiMonth());
              }}>
                <option value="day">Day</option>
                <option value="month">Month</option>
              </select>
            </Field>
            <Field label={period === 'day' ? 'Date' : 'Month'}>
              <input type={period === 'day' ? 'date' : 'month'} value={period === 'day' ? on.slice(0, 10) : on.slice(0, 7)} onChange={(event) => setOn(event.target.value)} data-testid="payment-period" />
            </Field>
            <Field label="Group by">
              <select value={groupBy} onChange={(event) => setGroupBy(event.target.value as 'kiosk' | 'zone')}>
                <option value="kiosk">Kiosk</option>
                <option value="zone">Zone</option>
              </select>
            </Field>
          </div>
          <div className="table-wrap">
            <table>
              <caption>Totals for {period === 'day' ? formatDate(on.slice(0, 10)) : on.slice(0, 7)}</caption>
              <thead>
                <tr><th>Place</th><th className="num">Payments</th><th className="num">Amount</th></tr>
              </thead>
              <tbody>
                {totals.length === 0 ? <tr><td colSpan={3} className="empty">No payments in this period.</td></tr> : null}
                {totals.map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className="num">{row.count}</td>
                    <td className="num">{formatKes(row.amountKes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button type="button" className="btn btn-ghost" onClick={exportCsv}>Export payments CSV</button>
            <button type="button" className="btn btn-ghost" data-testid="payment-export-totals" onClick={exportTotals}>Export totals CSV</button>
          </div>
        </section>
      ) : (
        <p className="hint">Managers see daily and monthly totals and the CSV export.</p>
      )}
      <section className="card">
        <h2>Logged references</h2>
        <ul className="plain-list">
          {visible.length === 0 ? <li className="empty">No payments in this period.</li> : null}
          {visible.map((row) => (
            <li key={row.id} className="queue-item">
              <strong>{row.mpesaCode}</strong>
              <span className="muted"> {formatKes(row.amountKes)} · {PAYMENT_PURPOSE_LABEL[row.purpose]} · {nameOf(row.assetId)} · {formatDate(row.paidOn)}</span>
            </li>
          ))}
        </ul>
      </section>
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}
