import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import { Field, Pill } from '../components/ui';
import { db } from '../db/db';
import { removeFault, saveFault } from '../db/actions';
import { lineMidpoint } from '../domain/geo';
import { validateFaultDraft, validateFaultTransition } from '../domain/faults';
import { useRole } from '../hooks/useRole';
import { useTitle } from '../hooks/useTitle';
import { CREWS, FAULT_KIND_LABEL, FAULT_STATUS_LABEL, PRIORITY_LABEL } from '../labels';
import { formatDateTime, zoneName } from '../lib/format';
import { readPosition } from '../lib/geoLocate';
import { createId } from '../lib/id';
import { fileToJpeg } from '../lib/photo';
import type { Fault, FaultKind, FaultPriority, FaultStatus } from '../types';

const PRIORITY_RANK: Record<FaultPriority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const STATUSES: FaultStatus[] = ['open', 'assigned', 'in_progress', 'closed'];
const PRIORITIES: FaultPriority[] = ['critical', 'high', 'medium', 'low'];

function toneForPriority(priority: FaultPriority): 'critical' | 'warning' | 'ok' | 'neutral' {
  if (priority === 'critical') return 'critical';
  if (priority === 'high' || priority === 'medium') return 'warning';
  return 'ok';
}

export function FaultsPage() {
  const faults = useLiveQuery(() => db.faults.toArray(), []);
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const zones = useLiveQuery(() => db.zones.toArray(), []);
  const [role] = useRole();
  const [params, setParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<FaultStatus | 'active'>('active');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [draftAssetId, setDraftAssetId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useTitle('Faults');

  const selectedId = params.get('id');
  const assetPrefill = params.get('asset');

  useEffect(() => {
    if (!assetPrefill || !assets) return;
    setDraftAssetId(assetPrefill);
    setCreating(true);
    const next = new URLSearchParams(params);
    next.delete('asset');
    setParams(next, { replace: true });
  }, [assetPrefill, assets, params, setParams]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (faults ?? [])
      .filter((fault) => (statusFilter === 'active' ? fault.status !== 'closed' : fault.status === statusFilter))
      .filter((fault) => !needle || fault.description.toLowerCase().includes(needle))
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.reportedAt.localeCompare(a.reportedAt));
  }, [faults, query, statusFilter]);

  const selected = faults?.find((fault) => fault.id === selectedId) ?? null;

  function select(id: string | null) {
    const next = new URLSearchParams(params);
    if (id) next.set('id', id);
    else next.delete('id');
    setParams(next, { replace: true });
    if (id) setCreating(false);
  }

  if (!faults || !assets || !zones) return <p className="muted">Loading faults…</p>;

  const prefillAsset = assets.find((asset) => asset.id === draftAssetId) ?? null;

  return (
    <div className="page" data-testid="faults">
      <div className="page-head">
        <div>
          <h1>Faults and work orders</h1>
          <p className="muted">Report a leak, burst or failure. Managers assign a crew and close it out.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setDraftAssetId(null); setCreating(true); select(null); }}>
          Report a fault
        </button>
      </div>
      <div className="filters" role="group" aria-label="Status">
        <button type="button" className={statusFilter === 'active' ? 'chip on' : 'chip'} onClick={() => setStatusFilter('active')}>
          Active
        </button>
        {STATUSES.map((status) => (
          <button key={status} type="button" className={statusFilter === status ? 'chip on' : 'chip'} onClick={() => setStatusFilter(status)}>
            {FAULT_STATUS_LABEL[status]}
          </button>
        ))}
      </div>
      <Field label="Search">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Description" />
      </Field>
      <div className={selected || creating ? 'split' : 'split single'}>
        <ul className={`plain-list ${selected || creating ? 'hide-on-small' : ''}`} data-testid="fault-list">
          {visible.map((fault) => {
            const asset = assets.find((item) => item.id === fault.assetId);
            return (
              <li key={fault.id}>
                <button type="button" className={fault.id === selectedId ? 'list-button selected' : 'list-button'} onClick={() => select(fault.id)}>
                  <strong>{FAULT_KIND_LABEL[fault.kind]}</strong>
                  <span>{fault.description}</span>
                  <span className="pill-row">
                    <Pill tone={toneForPriority(fault.priority)}>{PRIORITY_LABEL[fault.priority]}</Pill>
                    <Pill>{FAULT_STATUS_LABEL[fault.status]}</Pill>
                  </span>
                  <span className="muted">{asset ? asset.name : zoneName(zones, fault.zoneId)} · {formatDateTime(fault.reportedAt)}</span>
                </button>
              </li>
            );
          })}
          {visible.length === 0 ? <li className="empty">No faults in this view.</li> : null}
        </ul>
        <div className={selected || creating ? '' : 'hide-on-small'}>
          {creating ? (
            <FaultForm
              assets={assets}
              prefillId={prefillAsset?.id ?? null}
              busy={busy}
              error={error}
              onCancel={() => setCreating(false)}
              onSave={async (fault) => {
                setBusy(true);
                setError('');
                try {
                  await saveFault(fault);
                  setCreating(false);
                  select(fault.id);
                  setMessage('Fault saved on this device.');
                } catch {
                  setError('Could not save the fault.');
                } finally {
                  setBusy(false);
                }
              }}
            />
          ) : selected ? (
            <FaultDetail
              fault={selected}
              assetName={assets.find((asset) => asset.id === selected.assetId)?.name ?? null}
              zone={zoneName(zones, selected.zoneId)}
              role={role}
              busy={busy}
              error={error}
              onBack={() => select(null)}
              onSave={async (fault) => {
                setBusy(true);
                setError('');
                try {
                  await saveFault(fault);
                  setMessage('Work order updated on this device.');
                } catch {
                  setError('Could not update the work order.');
                } finally {
                  setBusy(false);
                }
              }}
              onDelete={async () => {
                if (!window.confirm('Remove this fault from this device?')) return;
                await removeFault(selected.id);
                select(null);
                setMessage('Fault removed from this device.');
              }}
            />
          ) : (
            <p className="empty">Select a fault, or report a new one.</p>
          )}
        </div>
      </div>
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}

function FaultForm({
  assets,
  prefillId,
  busy,
  error,
  onCancel,
  onSave,
}: {
  assets: { id: string; name: string; zoneId: string; geometry: { type: string; coordinates: unknown } }[];
  prefillId: string | null;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onSave: (fault: Fault) => Promise<void>;
}) {
  const assetList = assets as import('../types').Asset[];
  const initial = assetList.find((asset) => asset.id === prefillId) ?? null;
  const initialPoint = pointOf(initial);
  const [kind, setKind] = useState<FaultKind>('leak');
  const [priority, setPriority] = useState<FaultPriority>('medium');
  const [description, setDescription] = useState('');
  const [assetId, setAssetId] = useState(prefillId ?? '');
  const [latitude, setLatitude] = useState(initialPoint ? String(initialPoint[1]) : '');
  const [longitude, setLongitude] = useState(initialPoint ? String(initialPoint[0]) : '');
  const [photo, setPhoto] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');

  async function locate() {
    try {
      const position = await readPosition();
      setLatitude(position.latitude.toFixed(6));
      setLongitude(position.longitude.toFixed(6));
      setLocalError('');
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : 'Location was not available.');
    }
  }

  return (
    <form
      className="card"
      onSubmit={(event) => {
        event.preventDefault();
        const lat = Number(latitude);
        const lng = Number(longitude);
        const check = validateFaultDraft({ description, latitude: lat, longitude: lng });
        if (!check.ok) {
          setLocalError(check.message);
          return;
        }
        const asset = assetList.find((item) => item.id === assetId) ?? null;
        const fault: Fault = {
          id: createId('fault'),
          kind,
          description: description.trim(),
          priority,
          status: 'open',
          assetId: asset?.id ?? null,
          zoneId: asset?.zoneId ?? null,
          latitude: lat,
          longitude: lng,
          photoDataUrl: photo,
          crew: null,
          reportedAt: new Date().toISOString(),
          closedAt: null,
          closeNotes: '',
          fieldNotes: '',
          updatedAt: new Date().toISOString(),
        };
        void onSave(fault);
      }}
    >
      <h2>Report a fault</h2>
      <div className="form-grid">
        <Field label="Kind">
          <select value={kind} onChange={(event) => setKind(event.target.value as FaultKind)}>
            {(Object.keys(FAULT_KIND_LABEL) as FaultKind[]).map((item) => (
              <option key={item} value={item}>{FAULT_KIND_LABEL[item]}</option>
            ))}
          </select>
        </Field>
        <Field label="Priority">
          <select value={priority} onChange={(event) => setPriority(event.target.value as FaultPriority)}>
            {PRIORITIES.map((item) => (
              <option key={item} value={item}>{PRIORITY_LABEL[item]}</option>
            ))}
          </select>
        </Field>
        <Field label="Linked asset" wide>
          <select
            value={assetId}
            onChange={(event) => {
              const id = event.target.value;
              setAssetId(id);
              const point = pointOf(assetList.find((asset) => asset.id === id) ?? null);
              if (point) {
                setLatitude(point[1].toFixed(6));
                setLongitude(point[0].toFixed(6));
              }
            }}
          >
            <option value="">None</option>
            {assetList.map((asset) => (
              <option key={asset.id} value={asset.id}>{asset.name}</option>
            ))}
          </select>
        </Field>
        <Field label="What is wrong?" wide>
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} required />
        </Field>
        <Field label="Latitude">
          <input inputMode="decimal" value={latitude} onChange={(event) => setLatitude(event.target.value)} />
        </Field>
        <Field label="Longitude">
          <input inputMode="decimal" value={longitude} onChange={(event) => setLongitude(event.target.value)} />
        </Field>
      </div>
      <div className="row">
        <button type="button" className="btn btn-ghost" onClick={() => void locate()}>Use GPS</button>
        <label className="btn btn-ghost">
          Add photo
          <input
            hidden
            type="file"
            accept="image/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              void fileToJpeg(file).then(setPhoto).catch((cause: unknown) => {
                setLocalError(cause instanceof Error ? cause.message : 'Could not read that photo.');
              });
            }}
          />
        </label>
      </div>
      {photo ? <img className="photo" alt="Fault photo, saved without camera location tags" src={photo} /> : null}
      <p className="hint">Photos are re-saved on this phone so the camera’s location tag is not kept. The fault location is the one you confirm.</p>
      {localError || error ? <p className="error">{localError || error}</p> : null}
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={busy}>Save fault</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function FaultDetail({
  fault,
  assetName,
  zone,
  role,
  busy,
  error,
  onBack,
  onSave,
  onDelete,
}: {
  fault: Fault;
  assetName: string | null;
  zone: string;
  role: 'field' | 'manager';
  busy: boolean;
  error: string;
  onBack: () => void;
  onSave: (fault: Fault) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [status, setStatus] = useState(fault.status);
  const [crew, setCrew] = useState(fault.crew ?? '');
  const [closeNotes, setCloseNotes] = useState(fault.closeNotes);
  const [fieldNotes, setFieldNotes] = useState(fault.fieldNotes);
  const [description, setDescription] = useState(fault.description);
  const [priority, setPriority] = useState(fault.priority);
  const [localError, setLocalError] = useState('');
  const locked = role === 'field' && fault.status === 'closed';

  useEffect(() => {
    setStatus(fault.status);
    setCrew(fault.crew ?? '');
    setCloseNotes(fault.closeNotes);
    setFieldNotes(fault.fieldNotes);
    setDescription(fault.description);
    setPriority(fault.priority);
  }, [fault]);

  function commit(nextStatus: FaultStatus) {
    const transition = validateFaultTransition({
      role,
      status: nextStatus,
      crew: crew || null,
      closeNotes,
    });
    if (!transition.ok) {
      setLocalError(transition.message);
      return;
    }
    const check = validateFaultDraft({ description, latitude: fault.latitude, longitude: fault.longitude });
    if (!check.ok) {
      setLocalError(check.message);
      return;
    }
    setLocalError('');
    void onSave({
      ...fault,
      description: description.trim(),
      priority,
      status: nextStatus,
      crew: crew || null,
      closeNotes: closeNotes.trim(),
      fieldNotes: fieldNotes.trim(),
      closedAt: nextStatus === 'closed' ? fault.closedAt ?? new Date().toISOString() : null,
      updatedAt: new Date().toISOString(),
    });
  }

  return (
    <article className="card">
      <div className="sheet-head">
        <h2>{FAULT_KIND_LABEL[fault.kind]}</h2>
        <button type="button" className="btn btn-ghost btn-small hide-on-wide" onClick={onBack}>
          Back
        </button>
      </div>
      <p className="pill-row">
        <Pill tone={toneForPriority(fault.priority)}>{PRIORITY_LABEL[fault.priority]}</Pill>
        <Pill tone={fault.status === 'closed' ? 'ok' : 'info'}>{FAULT_STATUS_LABEL[fault.status]}</Pill>
      </p>
      <p className="muted">Reported {formatDateTime(fault.reportedAt)} EAT · {assetName ?? zone}</p>
      <p className="muted">
        {fault.latitude.toFixed(5)}, {fault.longitude.toFixed(5)}
      </p>
      {fault.photoDataUrl?.startsWith('data:image/jpeg') ? (
        <img className="photo" alt="Photo attached to this fault" src={fault.photoDataUrl} />
      ) : null}
      <div className="form-grid">
        <Field label="Description" wide>
          <textarea value={description} disabled={locked} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field label="Priority">
          <select value={priority} disabled={locked} onChange={(event) => setPriority(event.target.value as FaultPriority)}>
            {PRIORITIES.map((item) => (
              <option key={item} value={item}>{PRIORITY_LABEL[item]}</option>
            ))}
          </select>
        </Field>
        {role === 'manager' ? (
          <Field label="Status">
            <select value={status} onChange={(event) => setStatus(event.target.value as FaultStatus)}>
              {STATUSES.map((item) => (
                <option key={item} value={item}>{FAULT_STATUS_LABEL[item]}</option>
              ))}
            </select>
          </Field>
        ) : null}
        {role === 'manager' ? (
          <Field label="Crew" hint="Team label only. Do not enter a person’s name.">
            <select value={crew} onChange={(event) => setCrew(event.target.value)}>
              <option value="">Unassigned</option>
              {CREWS.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="wide">Crew: {fault.crew ?? 'Not assigned yet'}</p>
        )}
        <Field label="Field notes" wide>
          <textarea value={fieldNotes} disabled={locked} onChange={(event) => setFieldNotes(event.target.value)} />
        </Field>
        {role === 'manager' ? (
          <Field label="Close-out notes" wide hint="Required when you close the fault.">
            <textarea value={closeNotes} onChange={(event) => setCloseNotes(event.target.value)} />
          </Field>
        ) : fault.closeNotes ? (
          <p className="wide">Close-out: {fault.closeNotes}</p>
        ) : null}
      </div>
      {fault.closedAt ? <p className="muted">Closed {formatDateTime(fault.closedAt)} EAT</p> : null}
      {localError || error ? <p className="error">{localError || error}</p> : null}
      <div className="row">
        {role === 'field' && fault.status !== 'closed' && fault.status !== 'in_progress' ? (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => commit('in_progress')}>
            Start work
          </button>
        ) : null}
        {!locked ? (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => commit(role === 'manager' ? status : fault.status === 'in_progress' ? 'in_progress' : fault.status)}>
            Save
          </button>
        ) : null}
        {role === 'manager' ? (
          <button type="button" className="btn btn-danger" onClick={() => void onDelete()}>
            Delete
          </button>
        ) : null}
      </div>
    </article>
  );
}

function pointOf(asset: { geometry: { type: string; coordinates: unknown } } | null): [number, number] | null {
  if (!asset) return null;
  if (asset.geometry.type === 'Point' && Array.isArray(asset.geometry.coordinates)) {
    const [lng, lat] = asset.geometry.coordinates as number[];
    return [lng, lat];
  }
  if (asset.geometry.type === 'LineString' && Array.isArray(asset.geometry.coordinates)) {
    return lineMidpoint(asset.geometry.coordinates as [number, number][]);
  }
  return null;
}
