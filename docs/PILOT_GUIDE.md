# Pilot guide for a TUWASCO demonstration

This note is for Kevin to use when showing the Turkana Water Platform to colleagues at Turkana Urban Water and Sewerage Company (TUWASCO, formerly LOWASCO) in Lodwar. The app on a fresh install is **sample data**. Say that at the start and point at the banner. It is not a live operational record.

The audience is utility staff: field teams and managers. It is not an app for residents.

## Install it on an Android phone

Chrome on Android is the browser to use.

1. Open the pilot address. After the site is published, that is `https://kevinlo44-sys.github.io/turkana-water-platform/`. Until GitHub Pages is switched on, run `npm run dev` on a laptop and open the Network address Vite prints, with the phone on the same Wi-Fi.
2. Wait until the map or the home screen appears and the banner says the data is a Lodwar sample.
3. Open the Chrome menu (the three dots) and choose **Install app** or **Add to Home screen**.
4. Open Turkana Water from the home screen. It then runs full screen, and the phone keeps what you type even when the signal drops.
5. Optional, before leaving the office: on the map, open **Offline maps** and download the Lodwar area. It is about 132 map tiles and roughly 2.3 MB. Do this on Wi-Fi. The public OpenStreetMap servers are for light use, so the download is limited to the town and waits between requests.

On an iPhone the path is Share, then Add to Home Screen. There is no install prompt.

The language switch in the header is **EN** or **SW**. Kiswahili covers the field screens (navigation, fault reporting, the production log, and the common buttons). Those translations still need a native speaker at TUWASCO to check them before they are treated as final.

## Five-minute demo

Stay in English unless the room asks for Kiswahili. Keep the phone in portrait.

**0:00 — What this is.** Open the app. Read the banner out loud: sample data for Lodwar, not live TUWASCO records. If a second banner is showing, the phone is signed into the sample server, and that server holds the same sample only. Do not type a real fault or a real reading. Switch **Field** and **Manager** once. Explain that this only changes the layout on this phone. It is not the account. With no server configured, no staff names are stored. Sign-in, when it appears, is an email account for the sample project. See [BACKEND.md](BACKEND.md).

**0:40 — Map.** As Field, open **Map**. The boreholes, tanks, valves and pipes sit on Lodwar. Tap **Kanamkemer BH1** and show the depth and the zone. Mention **List** for when the map picture will not load, and **Offline maps** if you already downloaded tiles. Mention that a new asset can be placed with GPS or by tapping the map, and that GeoJSON and CSV go to and from QGIS.

**1:30 — Faults.** Open **Faults**. Show the open burst on the Kanamkemer rising main. Open it and point at priority, the linked pipe, and the place for a photo. Say that a report can be written with no signal: it stays on the phone and is queued until the network returns. Managers assign a crew (a team label, not a person’s name) and close the job with a note.

**2:20 — Production log.** Open **Log**. Show December’s abstracted volume and the mean pump hours, which stand in for hours of supply. Open one row: meter reading, volume, pump hours, water level if it was dipped, and energy source (solar, grid, diesel or hybrid).

**3:10 — Water balance.** Switch to **Manager**. Open **Water balance** and choose November 2026, whole system. The sample is 18,600 m³ in and 8,928 m³ billed or authorised, which is **52% non-revenue water**. Say this is a simplified balance, not the full IWA table, and that the 52% is the sample chosen to sit near the WASREB 2024/25 figure. It is not a live return.

**3:50 — Permits.** Open **Permits**. Show Napetet as expired, and Nawoitorong as above its permitted daily rate. Warnings also appear when a permit is inside 90 days of expiry, or when abstraction reaches 80% of the permitted rate.

**4:30 — Dashboard, then stop.** Open **Home** (the dashboard). Active faults, average time to close, the November NRW figure, the production bars, and the permit alerts are on one screen. The monitoring card is simulated sensor data, not a live feed. If there is a spare minute, open **Monitoring** and show the central tank alarm and the **Pumps** panel (Nakwamekwi BH2 is faulty, Napetet is off). Then **Monthly report** for November 2026 and Print or save PDF. Drinking-water quality and the metering ratio are marked “not recorded” on purpose.

**If you have another two minutes — pumps, SMS, M-Pesa.** Stay as Field, open **Map**, tap **Nakwamekwi BH1 pump**, and change the pump status. The marker colour follows running (green), low power (amber), off (grey) or fault (red). Switch to Manager, open **SMS inbox**, and use the simulator to receive `VUJA NAPETET`. Approve it. Then open **M-Pesa**, log `SMPL000099` at Lodwar Central kiosk, and show the daily totals. Say that none of this is a live inverter, a live short code, or a Safaricom Daraja connection. See [SMS.md](SMS.md) and [PAYMENTS.md](PAYMENTS.md).

**If you are showing the network editor:** stay as Manager, open **Map**, and press **Edit network**. Draw or type a short pipe, add a valve, and say the change stays on the phone and can be undone. Switch back to Field and show that those tools are gone. Field staff can still report a fault.

Close by saying the next step is their own data, not more sample boreholes.

## What TUWASCO would need to hand over

Do this only after the utility has agreed to load real records onto a staff phone. Use **Data tools**.

1. Download the three templates: assets, production, permits. Each file has an `EXAMPLE` row. Delete that row and put in real rows. The importer skips any row whose id is still `EXAMPLE`.
2. **Assets.** One row per borehole, pipe, valve, meter, tank or pump. Points need longitude and latitude in WGS84 (the same as a phone GPS). Pipes can use `lineCoordinates` as `longitude latitude; longitude latitude`. Zone ids already on the phone are `zone-central`, `zone-kanamkemer`, `zone-nakwamekwi` and `zone-napetet`. A missing zone is filed under Lodwar Central. GeoJSON from QGIS is the better path for pipes.
3. **Production readings.** One row per borehole per day: which borehole (its id or its exact name), the date as `YYYY-MM-DD`, the volume abstracted in cubic metres, and if you have them the meter reading, pump hours, water level and energy source (`solar`, `grid`, `diesel` or `hybrid`).
4. **Permits.** One row per Water Resources Authority abstraction permit: borehole, permit number, holder (the utility, not a person), permitted cubic metres per day, issued date and expiry date.
5. **Monthly balance.** This is typed on the Water balance screen, not in a CSV: system input and billed or authorised consumption for the month, for the whole town or for a zone. That is what produces the NRW percentage.
6. Import the files from Data tools. Valid rows are saved. Any bad row is listed with its row number and what to fix, and that row is left out. Take a **Download backup** first. The backup is one JSON file of everything on that phone, including the queue. **Replace from backup** puts it back.
7. **Clear sample data** removes the sample assets, faults, readings, balances and permits after a second confirmation. The four zone names stay, so the import still has somewhere to land. Do this before the first real import, on a phone that does not still need the sample for the demo.

Do not put customer names, account numbers, national ID numbers or staff names in these files. Meter serials are asset numbers. Crews are team labels such as “Network crew A”.

## Data protection

- With no Supabase settings, the pilot stores data on the phone and does not send records to a server. If the second banner is visible, the phone is syncing the Lodwar sample to the sample project and still must not receive real records.
- It does not ask for personal data. Photos are redrawn on the phone so the camera’s location tag is dropped. The fault location is the one the user confirms.
- The Field / Manager switch is not an account. Anyone who can open the phone can change it. A Supabase sign-in, when configured, is the account. Field staff can edit their own faults and readings, can add or update pump status, and can log M-Pesa references. Managers can edit the rest, including the SMS inbox.
- SMS reports keep a hash of the sender and the last three digits only. Do not write a full phone number into a fault note.
- Kenya’s Data Protection Act 2019 still applies once real utility data is on the device or on a server. TUWASCO is the organisation that decides the lawful basis.
- Do not load real records until there is a data processing agreement and a chosen region. [BACKEND.md](BACKEND.md) covers the free project, the secrets, and the option to self-host later. Do not turn a live database on in the room.
- Before a demo with real records, agree who may see the phone and how the backup file will be stored. A backup is a full copy of the operational data.

## If something looks wrong in the room

- The map picture needs a signal the first time, unless Lodwar tiles were downloaded earlier. The list of assets still works.
- “On device” means the change is saved on this phone. It does not mean head office can see it.
- To put the sample back after a trial import, use **Restore sample data** on Data tools.
