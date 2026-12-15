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
import { useLocale } from '../i18n/useLocale';
import type { MessageKey } from '../i18n/messages';
import { CREWS, FAULT_KIND_LABEL } from '../labels';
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
  const { t } = useLocale();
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

  if (!faults || !assets || !zones) return <p className="muted">{t('faults.loading')}</p>;

  const prefillAsset = assets.find((asset) => asset.id === draftAssetId) ?? null;

  return (
    <div className="page" data-testid="faults">
      <div className="page-head">
        <div>
          <h1>{t('faults.title')}</h1>
          <p className="muted">{t('faults.lead')}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setDraftAssetId(null); setCreating(true); select(null); }}>
          {t('faults.report')}
        </button>
      </div>
      <div className="filters" role="group" aria-label={t('faults.status')}>
        <button type="button" className={statusFilter === 'active' ? 'chip on' : 'chip'} onClick={() => setStatusFilter('active')}>
          {t('faults.active')}
        </button>
        {STATUSES.map((status) => (
          <button key={status} type="button" className={statusFilter === status ? 'chip on' : 'chip'} onClick={() => setStatusFilter(status)}>
            {t(`status.${status}` as MessageKey)}
          </button>
        ))}
      </div>
      <Field label={t('action.search')}>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('faults.searchPlaceholder')} />
      </Field>
      <div className={selected || creating ? 'split' : 'split single'}>
        <ul className={`plain-list ${selected || creating ? 'hide-on-small' : ''}`} data-testid="fault-list">
          {visible.map((fault) => {
            const asset = assets.find((item) => item.id === fault.assetId);
            return (
              <li key={fault.id}>
                <button type="button" className={fault.id === selectedId ? 'list-button selected' : 'list-button'} onClick={() => select(fault.id)}>
                  <strong>{t(`kind.${fault.kind}` as MessageKey)}</strong>
                  <span>{fault.description}</span>
                  <span className="pill-row">
                    <Pill tone={toneForPriority(fault.priority)}>{t(`priority.${fault.priority}` as MessageKey)}</Pill>
                    <Pill>{t(`status.${fault.status}` as MessageKey)}</Pill>
                  </span>
                  <span className="muted">{asset ? asset.name : zoneName(zones, fault.zoneId)} · {formatDateTime(fault.reportedAt)}</span>
                </button>
              </li>
            );
          })}
          {visible.length === 0 ? <li className="empty">{t('faults.empty')}</li> : null}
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
            <p className="empty">{t('faults.pick')}</p>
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
  const { t } = useLocale();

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
      <h2>{t('faults.report')}</h2>
      <div className="form-grid">
        <Field label={t('faults.kind')}>
          <select value={kind} onChange={(event) => setKind(event.target.value as FaultKind)}>
            {(Object.keys(FAULT_KIND_LABEL) as FaultKind[]).map((item) => (
              <option key={item} value={item}>{t(`kind.${item}` as MessageKey)}</option>
            ))}
          </select>
        </Field>
        <Field label={t('faults.priority')}>
          <select value={priority} onChange={(event) => setPriority(event.target.value as FaultPriority)}>
            {PRIORITIES.map((item) => (
              <option key={item} value={item}>{t(`priority.${item}` as MessageKey)}</option>
            ))}
          </select>
        </Field>
        <Field label={t('faults.asset')} wide>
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
            <option value="">{t('faults.none')}</option>
            {assetList.map((asset) => (
              <option key={asset.id} value={asset.id}>{asset.name}</option>
            ))}
          </select>
        </Field>
        <Field label={t('faults.what')} wide>
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} required />
        </Field>
        <Field label={t('faults.latitude')}>
          <input inputMode="decimal" value={latitude} onChange={(event) => setLatitude(event.target.value)} />
        </Field>
        <Field label={t('faults.longitude')}>
          <input inputMode="decimal" value={longitude} onChange={(event) => setLongitude(event.target.value)} />
        </Field>
      </div>
      <div className="row">
        <button type="button" className="btn btn-ghost" onClick={() => void locate()}>{t('action.gps')}</button>
        <label className="btn btn-ghost">
          {t('faults.photo')}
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
      {photo ? <img className="photo" alt={t('faults.photoAlt')} src={photo} /> : null}
      <p className="hint">{t('faults.photoHint')}</p>
      {localError || error ? <p className="error">{localError || error}</p> : null}
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={busy}>{t('faults.save')}</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel}>{t('action.cancel')}</button>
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
  const { t } = useLocale();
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
        <h2>{t(`kind.${fault.kind}` as MessageKey)}</h2>
        <button type="button" className="btn btn-ghost btn-small hide-on-wide" onClick={onBack}>
          {t('action.back')}
        </button>
      </div>
      <p className="pill-row">
        <Pill tone={toneForPriority(fault.priority)}>{t(`priority.${fault.priority}` as MessageKey)}</Pill>
        <Pill tone={fault.status === 'closed' ? 'ok' : 'info'}>{t(`status.${fault.status}` as MessageKey)}</Pill>
      </p>
      <p className="muted">Reported {formatDateTime(fault.reportedAt)} EAT · {assetName ?? zone}</p>
      <p className="muted">
        {fault.latitude.toFixed(5)}, {fault.longitude.toFixed(5)}
      </p>
      {fault.photoDataUrl?.startsWith('data:image/jpeg') ? (
        <img className="photo" alt="Photo attached to this fault" src={fault.photoDataUrl} />
      ) : null}
      <div className="form-grid">
        <Field label={t('faults.description')} wide>
          <textarea value={description} disabled={locked} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field label={t('faults.priority')}>
          <select value={priority} disabled={locked} onChange={(event) => setPriority(event.target.value as FaultPriority)}>
            {PRIORITIES.map((item) => (
              <option key={item} value={item}>{t(`priority.${item}` as MessageKey)}</option>
            ))}
          </select>
        </Field>
        {role === 'manager' ? (
          <Field label={t('faults.status')}>
            <select value={status} onChange={(event) => setStatus(event.target.value as FaultStatus)}>
              {STATUSES.map((item) => (
                <option key={item} value={item}>{t(`status.${item}` as MessageKey)}</option>
              ))}
            </select>
          </Field>
        ) : null}
        {role === 'manager' ? (
          <Field label={t('faults.crew')} hint={t('faults.crewHint')}>
            <select value={crew} onChange={(event) => setCrew(event.target.value)}>
              <option value="">{t('faults.unassigned')}</option>
              {CREWS.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="wide">{t('faults.crewLabel')}: {fault.crew ?? t('faults.unassigned')}</p>
        )}
        <Field label={t('faults.fieldNotes')} wide>
          <textarea value={fieldNotes} disabled={locked} onChange={(event) => setFieldNotes(event.target.value)} />
        </Field>
        {role === 'manager' ? (
          <Field label={t('faults.closeNotes')} wide hint={t('faults.closeHint')}>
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
            {t('faults.start')}
          </button>
        ) : null}
        {!locked ? (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => commit(role === 'manager' ? status : fault.status === 'in_progress' ? 'in_progress' : fault.status)}>
            {t('action.save')}
          </button>
        ) : null}
        {role === 'manager' ? (
          <button type="button" className="btn btn-danger" onClick={() => void onDelete()}>
            {t('action.delete')}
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
