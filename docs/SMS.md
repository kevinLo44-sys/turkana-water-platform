# SMS fault reporting

This note is for Kevin. Residents with a basic phone can text a short fault report to a utility number. The message lands as a **pending** report for a manager to approve, merge or reject. The Lodwar sample can be demonstrated with the in-app simulator. No live SMS gateway is required for that demo.

This repository holds **sample data only**. Do not point a live short code at real TUWASCO traffic until the utility has a lawful basis and a processing agreement under Kenya’s Data Protection Act 2019.

## What a text looks like

Examples the parser understands:

- `LEAK NAPETET`
- `NO WATER KANAMKEMER near school`
- `VUJA NAPETET` (Kiswahili for leak)
- `HAKUNA MAJI KANAMKEMER` (Kiswahili for no water)

The first words are the keyword. The rest is matched, case-insensitively and with a little spelling slack, against zone and asset names already on the sample map. The report is stored as pending, with a reference such as `SMS-SAMP01`. The sender’s phone number is **not** stored in full. Managers see only the last three digits. The rest is a SHA-256 hash.

## Demo without a gateway

1. Open the app as Manager.
2. Open **SMS inbox** (sidebar, or Data tools on a phone).
3. In **Local SMS simulator**, leave the sample number `254700000333` and send `VUJA NAPETET`.
4. The pending report appears in the inbox and as a marker on the map.
5. Approve it into an open fault, merge it into an existing fault, or reject it.

The same parser can be run from a laptop:

```bash
npx tsx scripts/simulate-sms.ts "HAKUNA MAJI KANAMKEMER" 254700000222
```

That script prints the keyword, the matched place, the last three digits and the hash. It does not send an SMS.

## Africa’s Talking setup (later)

Do this only after TUWASCO has agreed the short code, the processor and the region.

1. Create an Africa’s Talking account and an SMS application. Use the sandbox while you are still on sample data.
2. Deploy the Edge Function: `supabase functions deploy inbound-sms`.
3. Set function secrets in the Supabase dashboard. Do not commit them:
   - `SMS_WEBHOOK_SECRET` — a long random string
   - `SMS_HASH_SALT` — a second random string, used only to hash sender numbers
4. In Africa’s Talking, set the inbound SMS callback URL to:

   `https://YOUR_PROJECT.supabase.co/functions/v1/inbound-sms?secret=YOUR_SMS_WEBHOOK_SECRET`

   Or send the same value in an `x-sms-secret` header if the gateway allows custom headers.
5. Africa’s Talking posts `application/x-www-form-urlencoded` fields: `from`, `to`, `text`, `date`, `id`, `linkId`. The function reads that shape first.
6. Any other gateway can POST JSON instead: `{ "from": "+2547…", "text": "LEAK NAPETET", "id": "optional-id" }`.
7. The function returns JSON `{ "reference", "reply", "senderLast3" }`. Sending that reply text back to the handset is a separate outbound SMS call, using the provider’s API and credentials. This pilot does not send outbound SMS.

A request with a missing or wrong secret is rejected. Anonymous browsers cannot read `sms_reports`. Managers review them after signing in.

## Costs to check with the provider

Do not treat any figure in a slide or a chat as current. Ask Africa’s Talking (or the chosen gateway) for a written quote that covers:

- The short code or shared code, including any setup or monthly fee
- Inbound SMS to that code
- Outbound reply SMS, if TUWASCO wants to send the reference back
- Sandbox versus live pricing
- Any premium or shared-code revenue share
- Taxes and whether the price is in KES

Safaricom, Airtel and Telkom Kenya may also levy interconnect charges. Confirm those with the provider, not from this repository.

## Kenya Data Protection Act 2019

- A phone number is personal data. Store a hash and the last three digits only. Do not paste full numbers into notes, CSV exports or screenshots.
- TUWASCO is the organisation that decides the lawful basis for receiving fault reports from residents.
- Hosted Supabase and an SMS gateway are processors. Using them for real numbers needs a processing agreement, a chosen region, and a check on cross-border transfer.
- Keep the sample project on labelled sample messages (`254700000111` and similar). Those numbers are not real subscriber lines.
- Managers reviewing the inbox should not copy sender details into WhatsApp groups or personal phones.
- When a report is approved, the fault record keeps the SMS reference and the last three digits in the field notes. It still does not keep the full number.

## What this pilot does not do

- It does not buy a short code or send a live SMS.
- It does not open a public resident app.
- It does not keep a conversation thread with the sender.
