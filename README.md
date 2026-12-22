# Turkana Water Platform

Pilot tools for staff at Turkana Urban Water and Sewerage Company (TUWASCO, formerly LOWASCO) in Lodwar. Field staff keep an asset map, report faults and log borehole production on a phone that often has no signal. Managers see work orders, a simple monthly water balance, abstraction permits and a dashboard.

This is a pilot, not a live utility system. A fresh install is filled with **sample data around Lodwar**. It is labelled in the app and it is not a TUWASCO operational record.

Residents are not users. The role switch is a local display choice (field staff or manager), not a login. The header also switches the field screens between English and Kiswahili. English is the default. The Kiswahili strings are a first draft and need to be checked by a native speaker at TUWASCO before they are treated as the wording the utility will use.

## What the pilot does

1. **Asset and water-source map.** Pipes, valves, meters, tanks, pumps and boreholes on OpenStreetMap, with layer toggles, a detail panel, GPS or map-tap capture, and GeoJSON/CSV import and export for QGIS.
2. **Faults and work orders.** A report with location, photo, priority and an optional asset. Status runs open → assigned → in progress → closed. Managers assign a crew and close out with notes.
3. **Daily production log.** Per borehole: meter reading, volume abstracted, pump hours, water level when it is known, and energy source (solar, grid, diesel or hybrid).
4. **Monthly water balance.** System input against billed/authorised consumption, for the whole system or a zone. Non-revenue water is the difference, in cubic metres and as a percentage. This is a simplified IWA balance, not the full loss table.
5. **Permit register.** A Water Resources Authority-style permit per source: permitted m³/day, expiry, and warnings when abstraction nears the permitted rate or a permit is near expiry (90 days) or very near expiry (30 days).
6. **Manager dashboard.** Active faults by status and priority, average time to close, production trend, NRW and permit alerts.
7. **Monthly report.** A print-to-PDF summary for one month: production, the water balance, fault KPIs and permit status, with the WASREB indicators this pilot can actually fill. CSV export of the tables behind it.
8. **Solar pump status.** Each borehole and pump has a hand-entered status (`running`, `low_power`, `off`, `fault`) with optional panel notes and hours run today. Field staff can update it offline. The map colours the pump marker, and Monitoring has a compact Pumps panel. Sample statuses are labelled simulated. A later telemetry feed can use the existing `pump_status` reading type.
9. **SMS fault reporting.** A manager inbox for short texts such as `LEAK NAPETET` or `HAKUNA MAJI KANAMKEMER`. The in-app simulator runs the whole flow without a gateway. See [docs/SMS.md](docs/SMS.md).
10. **M-Pesa reference log.** Staff type a 10-character confirmation code, amount, date and purpose at a kiosk. Managers see daily and monthly totals and a CSV export. There is no Safaricom Daraja connection yet. See [docs/PAYMENTS.md](docs/PAYMENTS.md).

The sample November 2026 balance is 18,600 m³ in and 8,928 m³ authorised, which is **52% NRW**, in the same region as the WASREB 2024/25 figure for this utility. That match is deliberate and still sample data.

## Run it

Node.js 20 or newer.

```bash
npm install
npm test
npm run dev
```

Open the URL Vite prints. The app stores everything in this browser (IndexedDB). Use a current Chrome, Edge or Firefox. On a phone, install it from the browser menu (Add to Home screen / Install app).

```bash
npm run build
npm run preview
```

`npm test` runs the Vitest suite: water balance, permit alerts, the sync queue, fault close-out rules, production checks, GeoJSON/CSV round-trip, tile counts, table import, the monthly report and the Kiswahili catalogue. `npm run lint` is the same check the CI workflow runs.

`npm run test:e2e` runs the Playwright flows (offline fault, a production reading, a CSV import with one bad row, and the monthly report). The first time, install the browser with `npx playwright install chromium`. CI does this on its own.

A short demo script for the utility is in [docs/PILOT_GUIDE.md](docs/PILOT_GUIDE.md).

## Offline and install

- Edits are written to IndexedDB immediately.
- Each edit is also placed in an outbox. While the browser is offline the outbox stays pending. When the device is online again, the local sync adapter accepts the batch onto the device (status “held”) so a future server can send it.
- The shell shows Offline, Queued, Sync failed or On device.
- Map tiles for the Lodwar service area (zoom 13–15) can be downloaded from the map screen before you go out. The screen shows how many tiles that is and a rough size. The app waits 250 ms between requests. OpenStreetMap’s public tile servers are for light browsing, not a full county extract, so the area stays small. Paste another `https` tile address (it must contain `{z}`, `{x}` and `{y}`) if you have a server you are allowed to cache. Saved tiles are served from this device when the network tile request fails.
- The asset list, forms and GPS still work with no tiles. GPS does not need a data connection.
- The production build is a PWA (`manifest` plus a service worker). The map screen is loaded only when you open it, so the first download on a low-end phone is smaller. Dev mode leaves the service worker off so refresh stays simple.

## Deploy on GitHub Pages

`.github/workflows/ci.yml` runs lint, unit tests, the production build and the Playwright end-to-end tests on every push and pull request.

The workflow in `.github/workflows/pages.yml` runs the tests, builds `dist`, and deploys with GitHub Actions when `main` is updated.

1. In the repository, open Settings → Pages and set the source to **GitHub Actions**.
2. Merge to `main`, or run the “Deploy GitHub Pages” workflow by hand.
3. The site is served at `https://<user>.github.io/turkana-water-platform/`.

Routes use a hash (`/#/map`), and asset URLs are relative, so the same build works at the project-site path and under `npm run preview`. With no Supabase variables, data stays in each visitor’s browser. [docs/BACKEND.md](docs/BACKEND.md) is how to point a build at the sample project.

## Architecture

```text
React screens
    → Dexie (IndexedDB)     assets, faults, production, balances, permits, zones
    → outbox                one pending operation per record, coalesced
    → SyncAdapter           on-device, or Supabase when env vars are set
```

Screens talk to small save/delete functions. Those functions update IndexedDB and the outbox inside one transaction, then ask the adapter to flush if the browser is online. Domain rules (NRW, permit warnings, fault close-out, meter differences) are plain functions with no browser APIs, which is what the tests call.

### Server, still optional

[Supabase](https://supabase.com) is wired up behind the same `SyncAdapter` seam (`src/sync/supabaseAdapter.ts`). Postgres holds the rows, Auth signs staff in, row level security splits managers from field staff, and fault photos go to Storage. The phone still queues edits when there is no signal, then pushes and pulls. The later `updated_at` wins, and the losing edit is listed on Data tools.

- Lodwar connectivity is patchy, so the phone must keep the latest edit even when nothing can be sent.
- TUWASCO does not yet have a data-processing arrangement. Kenya’s Data Protection Act 2019 limits cross-border transfer. Operational records should not be sent to a processor until the utility has agreed the role, the region and the contract.
- The pilot has no live extract. The optional server is loaded with that same sample, and the app says so.

Nothing calls the server unless both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set. Empty values keep `LocalOnlyAdapter`, which marks a flushed batch as held on the device. [docs/BACKEND.md](docs/BACKEND.md) is Kevin’s setup guide: create the free project, run the migrations and sample seed, and set the two GitHub secrets.

Do not point this at real TUWASCO records yet. Kenya’s Data Protection Act 2019 limits cross-border transfer, and there is no processing agreement. The seed is the labelled Lodwar sample only. A later self-hosted Supabase on a TUWASCO server can use the same migrations.

### Data model

| Record | Main fields |
| --- | --- |
| Zone | name, polygon (longitude, latitude) |
| Asset | type, zone, status, GeoJSON point or line, attributes |
| Fault | kind, priority, status, crew label, coordinates, optional JPEG, close-out notes |
| Production log | borehole, date, meter reading, volume m³, pump hours, water level, energy |
| Monthly balance | `YYYY-MM`, zone or whole system, system input m³, billed/authorised m³ |
| Permit | source, permit number, holder, m³/day, issued, expiry |
| Pump status | borehole or pump, `running` \| `low_power` \| `off` \| `fault`, panel notes, hours today, last checked |
| SMS report | reference, body, keyword, place, sender hash, last 3 digits, `pending` \| `approved` \| `merged` \| `rejected` |
| Payment | kiosk, M-Pesa code, amount KES, date, purpose |
| Outbox | entity, operation, payload, revision, status `pending` \| `held` \| `failed` |

Identifiers are strings. Times are ISO-8601. Production dates and permit dates are `YYYY-MM-DD`. Coordinates are WGS84 in GeoJSON order: longitude, then latitude.

NRW m³ = system input − billed/authorised consumption.  
NRW % = that difference ÷ system input × 100.  
If a whole-system row exists for a month, it is the headline. Otherwise the zones are summed. Zone rows are not added on top of the system row.

A permit’s monthly allowance is permitted m³/day × days in the month. The rate check uses permitted m³/day × days elapsed. At or above 80% is a warning. At or above 100% is critical. Expiry: under 90 days is a warning, under 30 days or already expired is critical.

Crews are team labels (`Network crew A`, `Production crew`). The app does not collect staff names, national ID numbers, customer names or account numbers. Fault photos are redrawn to JPEG in the browser, which drops the camera’s location tag. The stored point is the one the user confirms.

### QGIS

Export **GeoJSON** (EPSG:4326) from the map tools or Data tools, and add it in QGIS with Layer → Add layer → Add vector layer. CSV is the fallback: `longitude` and `latitude` for points, and `lineCoordinates` as `lng lat; lng lat` for pipes. A backup JSON file replaces the whole on-device database; it is not a map layer.

Imported features update an asset when the id matches, and add it otherwise. Unknown zone ids are kept. A missing zone becomes Lodwar Central (`zone-central`).

### Bringing in real records

Data tools has CSV templates for assets, production readings and permits. Each template starts with an `EXAMPLE` row, which the importer skips. Other rows are checked before they are saved: dates must be `YYYY-MM-DD`, volumes cannot be negative, a borehole must match an id or a unique name already on the device, and a permit cannot expire before it was issued. Valid rows are stored. Each rejected row is listed with its row number, the field, and what to fix.

**Clear sample data** deletes assets, faults, readings, balances and permits after a second confirmation. The four Lodwar zones stay. **Download backup** writes the whole device database (including the sync queue) to one JSON file, and **Replace from backup** puts that file back.

### Monthly report

Managers open Monthly report, pick a month, and use Print or save PDF. The page is laid out for paper: non-revenue water, mean pump hours as the stand-in for hours of supply, fault counts and close-out time, and permit warnings. Drinking-water quality and the metering ratio are shown as not recorded, so a WASREB figure from another year is not copied in by mistake. Export CSV tables downloads the production, balance, fault and permit rows for that month.

## Roadmap

Done in this pilot: on-device editing, a bounded Lodwar tile download, CSV templates with a row-by-row import report, backup and clear, a printable monthly summary, and an optional Supabase sync for the Lodwar sample (sign-in, row level security, photo upload, last-write-wins).

Still ahead:

- A TUWASCO processing decision before any real records go to a hosted database. Until then the sample project stays sample-only. Self-hosting on a utility server remains the on-premises option.
- Billing import so the balance can split unbilled authorised use and apparent losses (full IWA), and so collection efficiency can be reported.
- Zone/DMA meters, a true hours-of-supply log, and laboratory water-quality results. The 33% compliance figure is context only.
- A native-speaker review of the Kiswahili field-screen draft, then any wording TUWASCO wants changed. Manager screens beyond the shared navigation stay in English for now.
- A proper extract from TUWASCO GIS, using the templates above, replacing the Lodwar sample.

## Sample contents

Zones: Lodwar Central, Kanamkemer, Nakwamekwi, Napetet.  
Six boreholes (Nakwamekwi 1 and 2, Kanamkemer, Napetet, Lodwar Central, Nawoitorong), with pumps, tanks, meters, valves and the mains that join them.  
Production from 1 September 2026 through 14 December 2026.  
Balances for September, October and November 2026. December is left open so a manager can enter it.  
Permits include one expired permit (Napetet), one nearing expiry, one over the daily rate (Nawoitorong) and one nearing the daily rate (Kanamkemer).

Restore the sample from Data tools if an import or a trial edit needs to be thrown away.
