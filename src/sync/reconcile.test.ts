import { describe, expect, it } from 'vitest';
import { dataUrlToBytes, reconcile, timestampMs, withBackoff } from './reconcile';

describe('reconcile', () => {
  it('applies a remote row the device has never seen', () => {
    expect(reconcile({ localUpdatedAt: null, remoteUpdatedAt: '2026-12-01T00:00:00Z', pendingLocal: false })).toBe('apply-remote');
  });

  it('keeps a newer local edit', () => {
    expect(
      reconcile({
        localUpdatedAt: '2026-12-02T00:00:00Z',
        remoteUpdatedAt: '2026-12-01T00:00:00Z',
        pendingLocal: true,
      }),
    ).toBe('keep-local');
  });

  it('applies a newer remote row when this device has no pending edit', () => {
    expect(
      reconcile({
        localUpdatedAt: '2026-12-01T00:00:00Z',
        remoteUpdatedAt: '2026-12-01T03:00:00Z',
        pendingLocal: false,
      }),
    ).toBe('apply-remote');
  });

  it('treats the same instant written with an offset as a tie and keeps the local row', () => {
    expect(
      reconcile({
        localUpdatedAt: '2026-12-01T00:00:00.000Z',
        remoteUpdatedAt: '2026-12-01T03:00:00+03:00',
        pendingLocal: false,
      }),
    ).toBe('keep-local');
  });

  it('records a conflict when a pending local edit loses on updated_at', () => {
    expect(
      reconcile({
        localUpdatedAt: '2026-12-01T00:00:00.000Z',
        remoteUpdatedAt: '2026-12-01T00:00:01.000Z',
        pendingLocal: true,
      }),
    ).toBe('conflict-apply-remote');
  });

  it('compares instants rather than the raw timestamp text', () => {
    expect(timestampMs('2026-12-01T03:00:00+03:00')).toBe(timestampMs('2026-12-01T00:00:00.000Z'));
  });
});

describe('withBackoff', () => {
  it('retries then returns the later success', async () => {
    const waits: number[] = [];
    let calls = 0;
    const value = await withBackoff(
      async () => {
        calls += 1;
        if (calls < 3) throw new Error('offline');
        return 'ok';
      },
      { sleep: async (ms) => { waits.push(ms); } },
    );
    expect(value).toBe('ok');
    expect(calls).toBe(3);
    expect(waits).toEqual([100, 200]);
  });

  it('throws after the last attempt', async () => {
    await expect(withBackoff(async () => { throw new Error('nope'); }, { attempts: 2, sleep: async () => undefined })).rejects.toThrow('nope');
  });
});

describe('jpeg data urls', () => {
  it('round-trips a small jpeg payload', () => {
    const bytes = dataUrlToBytes('data:image/jpeg;base64,YQ==');
    expect(bytes).toEqual(new Uint8Array([97]));
    expect(dataUrlToBytes('data:image/png;base64,YQ==')).toBeNull();
  });
});
