// Sample-only ingest. Deploy with: supabase functions deploy ingest-reading
// The device key is compared in the function. The service role is never sent to a logger.
// Set DEVICE_KEYS to a comma-separated list of sample keys, for example "sample-logger-key".

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Use POST', { status: 405 });
  const provided = request.headers.get('x-device-key') ?? '';
  const allowed = (Deno.env.get('DEVICE_KEYS') ?? '').split(',').map((key) => key.trim()).filter(Boolean);
  if (!provided || !allowed.includes(provided)) return new Response('Unknown device key', { status: 401 });
  const body = await request.json() as { sensor_id?: string; timestamp?: string; value?: number; unit?: string };
  if (!body.sensor_id || !body.timestamp || typeof body.value !== 'number' || !body.unit) {
    return new Response('Send sensor_id, timestamp, value and unit', { status: 400 });
  }
  const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/telemetry_readings`, {
    method: 'POST',
    headers: {
      apikey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''}`,
      'content-type': 'application/json',
      prefer: 'return=minimal',
    },
    body: JSON.stringify({
      id: `${body.sensor_id}-${body.timestamp}`,
      sensor_id: body.sensor_id,
      recorded_at: body.timestamp,
      value: body.value,
      unit: body.unit,
    }),
  });
  return new Response(response.ok ? 'stored' : 'rejected', { status: response.ok ? 201 : 502 });
});
