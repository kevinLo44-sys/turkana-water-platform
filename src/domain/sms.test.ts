import { describe, expect, it } from 'vitest';
import { buildSampleData } from '../sample/lodwar';
import {
  hashSender,
  matchSmsPlace,
  parseAfricasTalkingPayload,
  parseGenericSmsPayload,
  parseSmsBody,
  senderLast3,
  smsReply,
} from './sms';

describe('SMS fault reports', () => {
  const sample = buildSampleData();

  it('parses English and Kiswahili keywords and a place name', () => {
    expect(parseSmsBody('LEAK NAPETET')).toMatchObject({ keyword: 'leak', locationText: 'napetet' });
    expect(parseSmsBody('NO WATER KANAMKEMER near school')).toMatchObject({ keyword: 'no_supply', locationText: 'kanamkemer near school' });
    expect(parseSmsBody('VUJA NAPETET')).toMatchObject({ keyword: 'leak' });
    expect(parseSmsBody('HAKUNA MAJI KANAMKEMER')).toMatchObject({ keyword: 'no_supply', locationText: 'kanamkemer' });
  });

  it('matches zone and asset names fuzzily and case-insensitively', () => {
    const napetet = matchSmsPlace('napetet', sample.zones, sample.assets);
    expect(napetet.zoneId).toBe('zone-napetet');
    const kanamkemer = matchSmsPlace('kanamkemr', sample.zones, sample.assets);
    expect(kanamkemer.zoneId).toBe('zone-kanamkemer');
    const pump = matchSmsPlace('Nakwamekwi BH1 pump', sample.zones, sample.assets);
    expect(pump.assetId).toBe('pump-nakwamekwi-1');
  });

  it('reads Africa\'s Talking form fields and a generic JSON body', () => {
    const form = parseAfricasTalkingPayload({ from: '+254700000111', text: 'LEAK NAPETET', id: 'AT-1', date: '2026-12-22 09:00:00' });
    expect(form).toMatchObject({ from: '+254700000111', text: 'LEAK NAPETET', id: 'AT-1' });
    const json = parseGenericSmsPayload({ phone: '254700000222', message: 'VUJA KANAMKEMER' });
    expect(json.text).toBe('VUJA KANAMKEMER');
  });

  it('keeps only the last three digits and hashes the sender', async () => {
    expect(senderLast3('+254700000111')).toBe('111');
    const hash = await hashSender('+254700000111');
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain('254700000111');
    expect(await hashSender('254700000111')).toBe(hash);
    expect(smsReply('SMS-ABC123')).toContain('SMS-ABC123');
  });
});
