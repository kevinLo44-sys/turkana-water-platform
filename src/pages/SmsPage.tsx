import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Field, Pill } from '../components/ui';
import { db } from '../db/db';
import { saveFault, saveSmsReport } from '../db/actions';
import {
  hashSender,
  makeSmsReference,
  matchSmsPlace,
  parseSmsBody,
  priorityForKind,
  senderLast3,
  smsReply,
} from '../domain/sms';
import { useRole } from '../hooks/useRole';
import { useTitle } from '../hooks/useTitle';
import { FAULT_KIND_LABEL } from '../labels';
import { formatDateTime, zoneName } from '../lib/format';
import { createId } from '../lib/id';
import type { Fault, SmsReport } from '../types';

export function SmsPage() {
  const [role] = useRole();
  const reports = useLiveQuery(() => db.smsReports.toArray(), []);
  const faults = useLiveQuery(() => db.faults.toArray(), []);
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const zones = useLiveQuery(() => db.zones.toArray(), []);
  const [params, setParams] = useSearchParams();
  const [from, setFrom] = useState('254700000333');
  const [text, setText] = useState('LEAK NAPETET');
  const [mergeId, setMergeId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useTitle('SMS inbox');

  const selectedId = params.get('id');
  const pending = useMemo(
    () => (reports ?? []).filter((row) => row.status === 'pending').sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
    [reports],
  );
  const selected = reports?.find((row) => row.id === selectedId) ?? pending[0] ?? null;
  const activeFaults = (faults ?? []).filter((fault) => fault.status !== 'closed');

  if (role !== 'manager') return <Navigate to="/map" replace />;
  if (!reports || !faults || !assets || !zones) return <p className="muted">Loading the SMS inbox…</p>;

  function select(id: string | null) {
    const next = new URLSearchParams(params);
    if (id) next.set('id', id);
    else next.delete('id');
    setParams(next, { replace: true });
  }

  async function simulate() {
    setError('');
    const body = text.trim();
    if (!body) {
      setError('Type a short message, for example LEAK NAPETET.');
      return;
    }
    const parsed = parseSmsBody(body);
    const place = matchSmsPlace(parsed.locationText, zones ?? [], assets ?? []);
    const now = new Date().toISOString();
    const reference = makeSmsReference(`${from}-${body}-${now}`);
    const report: SmsReport = {
      id: createId('sms'),
      reference,
      body,
      keyword: parsed.keyword,
      locationText: parsed.locationText,
      zoneId: place.zoneId,
      assetId: place.assetId,
      latitude: place.latitude,
      longitude: place.longitude,
      senderHash: await hashSender(from),
      senderLast3: senderLast3(from),
      receivedAt: now,
      status: 'pending',
      faultId: null,
      reviewNotes: 'Simulated inbound SMS. No live gateway was used.',
      updatedAt: now,
    };
    await saveSmsReport(report);
    select(report.id);
    setMessage(`${smsReply(reference)} Sender shown as ···${report.senderLast3}.`);
  }

  async function approve(report: SmsReport) {
    const now = new Date().toISOString();
    const fault: Fault = {
      id: createId('fault'),
      kind: report.keyword ?? 'other',
      description: `SMS ${report.reference}: ${report.body}`,
      priority: priorityForKind(report.keyword),
      status: 'open',
      assetId: report.assetId,
      zoneId: report.zoneId,
      latitude: report.latitude,
      longitude: report.longitude,
      photoDataUrl: null,
      crew: null,
      reportedAt: report.receivedAt,
      closedAt: null,
      closeNotes: '',
      fieldNotes: `Opened from SMS ${report.reference}. Sender ···${report.senderLast3}. Sample inbox.`,
      updatedAt: now,
    };
    await saveFault(fault);
    await saveSmsReport({ ...report, status: 'approved', faultId: fault.id, updatedAt: now });
    setMessage(`Approved ${report.reference} as an open fault.`);
  }

  async function merge(report: SmsReport) {
    if (!mergeId) {
      setError('Choose the existing fault to merge into.');
      return;
    }
    const now = new Date().toISOString();
    await saveSmsReport({ ...report, status: 'merged', faultId: mergeId, updatedAt: now, reviewNotes: `Merged into ${mergeId}.` });
    setMessage(`Merged ${report.reference} into the existing fault.`);
  }

  async function reject(report: SmsReport) {
    const now = new Date().toISOString();
    await saveSmsReport({ ...report, status: 'rejected', updatedAt: now, reviewNotes: 'Rejected by a manager. Sample inbox.' });
    setMessage(`Rejected ${report.reference}.`);
  }

  return (
    <div className="page" data-testid="sms-inbox">
      <div className="page-head">
        <div>
          <h1>SMS inbox</h1>
          <p className="muted">Pending texts from basic phones. Sample data only. Managers see the last three digits of the sender, never the full number.</p>
        </div>
      </div>
      <p className="banner">Simulated and sample SMS reports. Not live TUWASCO messages.</p>
      <section className="card" data-testid="sms-simulator">
        <h2>Local SMS simulator</h2>
        <p className="hint">Use this when there is no Africa’s Talking account. The same keyword and place matching runs as the inbound webhook.</p>
        <div className="form-grid">
          <Field label="Sample sender number" hint="Stored hashed. Only the last three digits are shown.">
            <input value={from} onChange={(event) => setFrom(event.target.value)} inputMode="tel" data-testid="sms-from" />
          </Field>
          <Field label="Message" wide>
            <input value={text} onChange={(event) => setText(event.target.value)} data-testid="sms-text" placeholder="LEAK NAPETET or HAKUNA MAJI KANAMKEMER" />
          </Field>
        </div>
        <button type="button" className="btn btn-primary" data-testid="sms-simulate" onClick={() => void simulate()}>
          Receive sample SMS
        </button>
      </section>
      <div className="split">
        <section className="card">
          <h2>Pending review</h2>
          <ul className="plain-list">
            {pending.length === 0 ? <li className="empty">No pending SMS reports.</li> : null}
            {pending.map((report) => (
              <li key={report.id}>
                <button type="button" className={selected?.id === report.id ? 'list-button selected' : 'list-button'} onClick={() => select(report.id)}>
                  <strong>{report.reference}</strong>
                  <span>{report.body}</span>
                  <span className="muted">···{report.senderLast3} · {formatDateTime(report.receivedAt)} EAT</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="card" data-testid="sms-review">
          {selected ? (
            <>
              <h2>{selected.reference}</h2>
              <p className="pill-row">
                <Pill tone="warning">{selected.status}</Pill>
                {selected.keyword ? <Pill>{FAULT_KIND_LABEL[selected.keyword]}</Pill> : <Pill>Unparsed keyword</Pill>}
              </p>
              <p>{selected.body}</p>
              <dl className="facts">
                <div><dt>Sender</dt><dd>···{selected.senderLast3}</dd></div>
                <div><dt>Place</dt><dd>{selected.locationText || '—'} · {zoneName(zones, selected.zoneId)}</dd></div>
                <div><dt>Received</dt><dd>{formatDateTime(selected.receivedAt)} EAT</dd></div>
              </dl>
              <p><Link to={`/map`}>Show pending reports on the map</Link></p>
              {selected.status === 'pending' ? (
                <>
                  <div className="row">
                    <button type="button" className="btn btn-primary" data-testid="sms-approve" onClick={() => void approve(selected)}>Approve as fault</button>
                    <button type="button" className="btn btn-danger" data-testid="sms-reject" onClick={() => void reject(selected)}>Reject</button>
                  </div>
                  <Field label="Merge into an existing fault">
                    <select value={mergeId} onChange={(event) => setMergeId(event.target.value)} data-testid="sms-merge-target">
                      <option value="">Choose a fault</option>
                      {activeFaults.map((fault) => (
                        <option key={fault.id} value={fault.id}>{fault.description.slice(0, 80)}</option>
                      ))}
                    </select>
                  </Field>
                  <button type="button" className="btn btn-ghost" data-testid="sms-merge" onClick={() => void merge(selected)}>Merge into selected fault</button>
                </>
              ) : (
                <p className="hint">This report is {selected.status}.</p>
              )}
            </>
          ) : (
            <p className="empty">Select a pending SMS, or simulate one above.</p>
          )}
        </section>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}
