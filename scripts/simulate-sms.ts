/**
 * Local SMS simulator. Does not call Africa's Talking or any live gateway.
 * Usage: npx tsx scripts/simulate-sms.ts "LEAK NAPETET" 254700000333
 */
import { buildSampleData } from '../src/sample/lodwar';
import { hashSender, makeSmsReference, matchSmsPlace, parseSmsBody, senderLast3, smsReply } from '../src/domain/sms';

const text = process.argv[2] ?? 'LEAK NAPETET';
const from = process.argv[3] ?? '254700000333';
const sample = buildSampleData();
const parsed = parseSmsBody(text);
const place = matchSmsPlace(parsed.locationText, sample.zones, sample.assets);
const reference = makeSmsReference(`${from}-${text}-${Date.now()}`);
const hash = await hashSender(from);

console.log(JSON.stringify({
  sampleOnly: true,
  text,
  keyword: parsed.keyword,
  locationText: parsed.locationText,
  place,
  senderLast3: senderLast3(from),
  senderHash: hash,
  reference,
  reply: smsReply(reference),
}, null, 2));
