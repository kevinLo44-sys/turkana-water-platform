# Telemetry and monitoring

The Monitoring screen is for managers. It is **simulated sample data** for the labelled Lodwar network. It is not a live SCADA or logger feed. The page says so, and so does the dashboard card.

## What the sample shows

- A normal operating day. Most sensors stay in their normal band. The sample alarms are the central tank held low, the Kanamkemer pressure drop during 14:00–15:00 EAT, and the Napetet pressure sensor that last reported eight hours ago.
- Flow at the central borehole, in cubic metres per hour, with a morning and evening rise.
- Pressure at the Kanamkemer inlet. During the 14:00 hour in East Africa Time the sample pressure drops, standing in for the example burst.
- Pump on or off, borehole water level, chlorine residual at Napetet, and whether the Napetet generator is running.
- A separate **Pumps** panel shows hand-entered or simulated pump status (`running`, `low_power`, `off`, `fault`). Field staff update that status on the map. A later `TelemetryAdapter` pull of `pump_status` readings can feed the same records: 1 maps to running, a fraction to low power, 0 to off.
- One pressure sensor at Napetet that stopped reporting. It shows as stale.

Thresholds are low, high and critical. An alarm can be acknowledged, and **Make a work order** opens a fault for that asset. Trends cover 24 hours, 7 days and 30 days. On the map, an asset with a sensor is coloured by its state, and the label shows the latest simulated value.

Recent readings are cached in the phone’s database, so the screen still opens with no signal.

## How a real reading would arrive later

Nothing here accepts a live feed until TUWASCO has a processing agreement under Kenya’s Data Protection Act 2019. The seam is `TelemetryAdapter` in `src/telemetry/types.ts`: `pull` since a cursor, and `push` of `{ sensorId, at, value, unit }`.

Three ways in, when that agreement exists:

1. **CSV.** Data tools on the Monitoring page import `sensor_id,timestamp,value,unit`. A template is on that page. Loggers and many SCADA historians can export that shape. MQTT is not spoken by the phone. A small gateway beside the logger can subscribe to MQTT and write the same CSV, or call the HTTP path below.
2. **Supabase table.** Migration `supabase/migrations/20261215143000_network_telemetry.sql` creates `telemetry_readings`. Managers may insert. Field staff and anonymous users may not. The phone can cache what it pulls.
3. **HTTP from a logger or gateway.** `supabase/functions/ingest-reading` checks an `x-device-key` header against the `DEVICE_KEYS` secret, then inserts with the service role. The service role stays on the server. A gateway posts:

```bash
curl -X POST "$SUPABASE_URL/functions/v1/ingest-reading" \
  -H "x-device-key: sample-logger-key" \
  -H "content-type: application/json" \
  -d '{"sensor_id":"sensor-tank-central","timestamp":"2026-12-15T06:00:00Z","value":18,"unit":"%"}'
```

Do not put a real device key, a staff name, or a customer identifier in that payload.

## Network edits

Managers use **Edit network** on the map. Field staff do not see it. They can still report a fault.

Edits are saved on the phone and queued like any other asset change. Pipe ends snap to a nearby node. A pipe can be split where you tap. Undo restores the previous geometry. Each change keeps who (the manager role, or the signed-in sample account id), when, and the before and after. The `asset_edits` table is manager-write only.

GeoJSON export and import are unchanged, so QGIS still uses longitude then latitude.
