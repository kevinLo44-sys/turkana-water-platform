import { describe, expect, it } from 'vitest';
import { messages, translate, type MessageKey } from './messages';

describe('Kiswahili catalogue', () => {
  it('has a non-empty string for every English key', () => {
    const keys = Object.keys(messages.en) as MessageKey[];
    expect(keys.length).toBeGreaterThan(40);
    for (const key of keys) {
      expect(messages.sw[key].trim().length).toBeGreaterThan(0);
    }
  });

  it('translates the field navigation and the main actions', () => {
    expect(translate('sw', 'nav.map')).toBe('Ramani');
    expect(translate('sw', 'nav.faults')).toBe('Hitilafu');
    expect(translate('sw', 'nav.log')).toBe('Kumbukumbu');
    expect(translate('sw', 'faults.report')).not.toBe(translate('en', 'faults.report'));
    expect(translate('sw', 'prod.add')).toBe('Ongeza usomaji');
    expect(translate('sw', 'action.save')).toBe('Hifadhi');
    expect(translate('en', 'nav.map')).toBe('Map');
  });
});
