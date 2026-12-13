import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { importAssets, replaceAll } from '../db/actions';
import { resetSampleData } from '../db/seed';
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
import { syncMessage } from '../sync/messages';
import { retryFailedSync } from '../sync/engine';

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
  const outbox = useLiveQuery(() => db.outbox.toArray(), []);
  const assetFile = useRef<HTMLInputElement>(null);
  const backupFile = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  useTitle('Data tools');

  const ready = assets && zones && faults && productionLogs && balances && permits;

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
        <Link to="/map">Asset map</Link>
      </nav>
      <section className="card">
        <h2>This device</h2>
        <p>Changes are stored in this browser and queued for a future server. Nothing is sent anywhere in this pilot.</p>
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
                serialiseBackup({ zones, assets, faults, productionLogs, balances, permits }),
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
        <p>Map tiles come from OpenStreetMap. After you view an area while online, those tiles stay in the app cache for the next visit. Retina tiles are off, to keep mobile data down. The asset list and forms work with no tiles and no signal.</p>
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
        <p className="muted">Not in this pilot: customer billing, laboratory water-quality results, staff accounts, and a shared server.</p>
      </section>
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}
