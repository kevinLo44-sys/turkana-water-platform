import { useRef, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { importAssets, importPermitRows, importProductionLogs, replaceAll } from '../db/actions';
import { clearSampleData, resetSampleData } from '../db/seed';
import { useInstall } from '../hooks/useInstall';
import { useRole } from '../hooks/useRole';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { useTitle } from '../hooks/useTitle';
import { parseBackup, serialiseBackup } from '../io/backup';
import { assetsToCsv, assetsToGeoJSON, importAssetsFromText, zonesToGeoJSON } from '../io/transfer';
import { UTILITY_NAME, UTILITY_SHORT } from '../labels';
import { downloadText, readTextFile } from '../lib/download';
import { formatDateTime } from '../lib/format';
import { createId } from '../lib/id';
import { ASSET_TEMPLATE, PERMIT_TEMPLATE, PRODUCTION_TEMPLATE, importPermitTable, importProductionTable, type RowIssue } from '../io/templates';
import { syncMessage } from '../sync/messages';
import { flushOutbox, retryFailedSync } from '../sync/engine';
import { getSupabaseClient } from '../sync/session';

export function MorePage() {
  const [role] = useRole();
  const sync = useSyncStatus();
  const install = useInstall();
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const zones = useLiveQuery(() => db.zones.toArray(), []);
  const faults = useLiveQuery(() => db.faults.toArray(), []);
  const productionLogs = useLiveQuery(() => db.productionLogs.toArray(), []);
  const balances = useLiveQuery(() => db.balances.toArray(), []);
  const permits = useLiveQuery(() => db.permits.toArray(), []);
  const pumpStatuses = useLiveQuery(() => db.pumpStatuses.toArray(), []);
  const smsReports = useLiveQuery(() => db.smsReports.toArray(), []);
  const payments = useLiveQuery(() => db.payments.toArray(), []);
  const outbox = useLiveQuery(() => db.outbox.toArray(), []);
  const conflicts = useLiveQuery(() => db.conflicts.orderBy('at').reverse().toArray(), []);
  const lastSynced = useLiveQuery(() => db.meta.get('lastFlushAt'), []);
  const assetFile = useRef<HTMLInputElement>(null);
  const backupFile = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [issues, setIssues] = useState<RowIssue[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);
  const productionFile = useRef<HTMLInputElement>(null);
  const permitFile = useRef<HTMLInputElement>(null);
  useTitle('Data tools');

  const ready = assets && zones && faults && productionLogs && balances && permits && pumpStatuses && smsReports && payments;
  const sources = (assets ?? []).filter((asset) => asset.type === 'borehole').map((asset) => ({ id: asset.id, name: asset.name }));

  async function onTable(event: ChangeEvent<HTMLInputElement>, kind: 'production' | 'permits') {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !productionLogs || !permits) return;
    const text = await readTextFile(file);
    if (kind === 'production') {
      const result = importProductionTable(text, sources, productionLogs, new Date().toISOString());
      if (result.accepted.length) await importProductionLogs(result.accepted);
      setIssues(result.issues);
      setMessage(summary(result.accepted.length, result.skippedExamples, result.issues.length, 'readings'));
      return;
    }
    const result = importPermitTable(text, sources, UTILITY_NAME, new Date().toISOString());
    if (result.accepted.length) await importPermitRows(result.accepted);
    setIssues(result.issues);
    setMessage(summary(result.accepted.length, result.skippedExamples, result.issues.length, 'permits'));
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Data tools</h1>
          <p className="muted">{syncMessage(sync.online, sync, sync.mode)}</p>
        </div>
      </div>
      <nav className="link-cards" aria-label="Modules">
        <Link to="/production">Production log</Link>
        <Link to="/balance">Water balance</Link>
        <Link to="/permits">Permits</Link>
        {role === 'manager' ? <Link to="/dashboard">Dashboard</Link> : null}
        {role === 'manager' ? <Link to="/report">Monthly report</Link> : null}
        <Link to="/map">Asset map</Link>
        <Link to="/payments">M-Pesa log</Link>
        {role === 'manager' ? <Link to="/sms">SMS inbox</Link> : null}
        {role === 'manager' ? <Link to="/monitoring">Monitoring</Link> : null}
      </nav>
      {sync.mode === 'remote' ? (
        <section className="card" data-testid="sync-status">
          <h2>Sync</h2>
          <p>Last synced: {lastSynced?.value ? `${formatDateTime(lastSynced.value)} EAT` : 'not yet'}.</p>
          <p>Pending: {(outbox ?? []).filter((item) => item.status === 'pending').length}.</p>
          <p>Errors: {(outbox ?? []).filter((item) => item.status === 'failed').length}{sync.lastError ? ` — ${sync.lastError}` : ''}.</p>
          <div className="row">
            <button type="button" className="btn btn-primary" data-testid="sync-now" onClick={() => void flushOutbox().then(() => setMessage('Sync finished.'))}>
              Sync now
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void getSupabaseClient()?.auth.signOut()}>
              Sign out
            </button>
          </div>
        </section>
      ) : null}
      {sync.mode === 'remote' || (conflicts && conflicts.length > 0) ? (
        <section className="card" data-testid="conflicts">
          <h2>Conflicts</h2>
          <p className="hint">When two devices edit the same record, the later update time is kept. The other edit is listed here and is not sent again.</p>
          <ul className="plain-list">
            {!conflicts || conflicts.length === 0 ? <li className="empty">No conflicts.</li> : null}
            {(conflicts ?? []).slice(0, 12).map((item) => (
              <li key={item.id} className="queue-item">
                <strong>{item.entity}</strong> {item.entityId}
                <span className="muted conflict-detail">This device {formatDateTime(item.localUpdatedAt)} EAT. Server {formatDateTime(item.remoteUpdatedAt)} EAT. {item.message}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="card">
        <h2>This device</h2>
        <p>
          {sync.mode === 'remote'
            ? 'Edits queue on this phone and sync when you have a signal. If the server copy is newer, that copy is kept and the clash is listed above.'
            : 'Changes are stored in this browser and queued for a future server. Nothing is sent anywhere in this pilot.'}
        </p>
        {sync.lastFlushAt ? <p className="muted">Last queue check {formatDateTime(sync.lastFlushAt)} EAT.</p> : null}
        <ul className="plain-list">
          {!outbox ? <li className="empty">Loading changes…</li> : null}
          {outbox && outbox.length === 0 ? <li className="empty">No changes are waiting.</li> : null}
          {(outbox ?? []).slice(0, 12).map((item) => (
            <li key={item.id} className="queue-item">
              <strong>{item.status}</strong> {item.operation} {item.entity}
              {item.lastError ? <span className="error"> {item.lastError}</span> : null}
            </li>
          ))}
        </ul>
        {sync.failed > 0 ? (
          <button type="button" className="btn btn-primary" onClick={() => void retryFailedSync().then(() => setMessage('Tried the failed changes again.'))}>
            Try again
          </button>
        ) : null}
      </section>
      <section className="card">
        <h2>QGIS and backup</h2>
        <p className="hint">GeoJSON is the best exchange with QGIS (EPSG:4326). CSV uses longitude and latitude, or a line as <code>lng lat; lng lat</code>.</p>
        <div className="row">
          <button type="button" className="btn btn-ghost" disabled={!ready} onClick={() => ready && downloadText('turkana-water-assets.geojson', JSON.stringify(assetsToGeoJSON(assets), null, 2), 'application/geo+json')}>
            Export assets GeoJSON
          </button>
          <button type="button" className="btn btn-ghost" disabled={!ready} onClick={() => ready && downloadText('turkana-water-assets.csv', assetsToCsv(assets), 'text/csv')}>
            Export assets CSV
          </button>
          <button type="button" className="btn btn-ghost" disabled={!ready} onClick={() => ready && downloadText('turkana-water-zones.geojson', JSON.stringify(zonesToGeoJSON(zones), null, 2), 'application/geo+json')}>
            Export zones
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => assetFile.current?.click()}>Import assets</button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!ready}
            onClick={() => {
              if (!ready) return;
              downloadText(
                'turkana-water-backup.json',
                serialiseBackup({ zones, assets, faults, productionLogs, balances, permits, pumpStatuses: pumpStatuses ?? [], smsReports: smsReports ?? [], payments: payments ?? [], outbox: outbox ?? [] }),
                'application/json',
              );
            }}
          >
            Download backup
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => backupFile.current?.click()}>Replace from backup</button>
        </div>
        <input
          ref={assetFile}
          hidden
          type="file"
          accept=".geojson,.json,.csv,text/csv,application/json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            void readTextFile(file).then(async (text) => {
              const imported = importAssetsFromText(text, () => createId('asset'));
              if (imported.assets.length) await importAssets(imported.assets);
              setIssues(imported.errors.map((error, index) => ({ row: index + 1, field: 'file', message: error })));
              setMessage(imported.assets.length ? `Imported ${imported.assets.length} assets.` : imported.errors[0] ?? 'Nothing to import.');
            });
          }}
        />
        <input
          ref={backupFile}
          hidden
          type="file"
          accept="application/json,.json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            if (file.size > 20 * 1024 * 1024) {
              setMessage('That backup is larger than 20 MB.');
              return;
            }
            if (!window.confirm('Replace everything stored on this device with this backup?')) return;
            void readTextFile(file)
              .then((text) => replaceAll(parseBackup(text)))
              .then(() => setMessage('Backup restored on this device.'))
              .catch((cause: unknown) => setMessage(cause instanceof Error ? cause.message : 'Could not read that backup.'));
          }}
        />
      </section>
      <section className="card">
        <h2>Bring in utility data</h2>
        <p>Download a template, replace the example row, and import it. Valid rows are saved. Each problem is listed with its row number, and that row is left out.</p>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={() => downloadText('assets-template.csv', ASSET_TEMPLATE, 'text/csv')}>Asset template</button>
          <button type="button" className="btn btn-ghost" onClick={() => downloadText('production-template.csv', PRODUCTION_TEMPLATE, 'text/csv')}>Production template</button>
          <button type="button" className="btn btn-ghost" onClick={() => downloadText('permits-template.csv', PERMIT_TEMPLATE, 'text/csv')}>Permit template</button>
          <button type="button" className="btn btn-ghost" onClick={() => productionFile.current?.click()}>Import production</button>
          <button type="button" className="btn btn-ghost" onClick={() => permitFile.current?.click()}>Import permits</button>
        </div>
        <input ref={productionFile} data-testid="import-production" hidden type="file" accept=".csv,text/csv" onChange={(event) => void onTable(event, 'production')} />
        <input ref={permitFile} hidden type="file" accept=".csv,text/csv" onChange={(event) => void onTable(event, 'permits')} />
        {issues.length > 0 ? (
          <div className="table-wrap">
            <table>
              <caption>Rows that were not imported</caption>
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Field</th>
                  <th>What to fix</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((issue) => (
                  <tr key={`${issue.row}-${issue.field}-${issue.message}`}>
                    <td>{issue.row}</td>
                    <td>{issue.field}</td>
                    <td>{issue.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      <section className="card">
        <h2>Sample data</h2>
        <p>The first load fills this device with a labelled Lodwar sample: boreholes, mains, faults, a production log, three monthly balances and WRA-style permits. You can replace it with an import.</p>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            if (!window.confirm('Replace everything on this device with the Lodwar sample?')) return;
            void resetSampleData().then(() => setMessage('Sample data restored.'));
          }}
        >
          Restore sample data
        </button>
        {confirmClear ? (
          <div className="confirm-clear">
            <p>This deletes the assets, faults, readings, balances and permits on this device. The Lodwar zones stay, so a later import still has a place to land. Take a backup first if you may need these records.</p>
            <div className="row">
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  void clearSampleData().then(() => {
                    setConfirmClear(false);
                    setMessage('Sample records cleared. This device is ready for an import.');
                  });
                }}
              >
                Yes, clear the records
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-danger" onClick={() => setConfirmClear(true)}>
            Clear sample data
          </button>
        )}
      </section>
      <section className="card">
        <h2>Install and offline maps</h2>
        {install.installed ? <p>This app is installed on this device.</p> : null}
        {install.prompt ? (
          <button type="button" className="btn btn-primary" onClick={() => void install.prompt?.()}>
            Install app
          </button>
        ) : (
          <p>On Android, use the browser menu and choose Install app or Add to Home screen. On iPhone, use Share, then Add to Home Screen.</p>
        )}
        <p>On the map, Offline maps downloads the Lodwar service area at zoom 13 to 15 and keeps those tiles on this phone. OpenStreetMap’s public servers are for light use, so the download waits between requests. You can point it at your own tile server. The asset list and forms work with no tiles and no signal.</p>
      </section>
      <section className="card">
        <h2>About this pilot</h2>
        <p>
          Turkana Water Platform is a pilot for utility staff at {UTILITY_NAME} ({UTILITY_SHORT}, formerly LOWASCO) in Lodwar. It is not a public customer app.
        </p>
        <p>The role switch only changes this screen. It is not a login. A shared server, with real accounts, comes later.</p>
        <p>
          The app does not ask for staff names, national ID numbers, customer names or account numbers. Photos are redrawn in the browser so camera location tags are dropped. The fault location is the one you confirm.
        </p>
        <p>
          Kenya’s Data Protection Act 2019 still applies once real utility data is used. Agree the lawful basis, and any processor for a future hosted database, with {UTILITY_SHORT} before loading live records.
        </p>
        <p className="muted">Not in this pilot: customer billing, a live SMS gateway, Safaricom Daraja, laboratory water-quality results, staff accounts, and a shared server.</p>
      </section>
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}

function summary(accepted: number, skipped: number, problems: number, noun: string): string {
  const example = skipped ? ` ${skipped} example ${skipped === 1 ? 'row was' : 'rows were'} skipped.` : '';
  const problem = problems ? ` ${problems} ${problems === 1 ? 'row needs' : 'rows need'} a correction.` : '';
  return `Imported ${accepted} ${noun}.${example}${problem}`;
}
