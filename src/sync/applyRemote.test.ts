import { describe, expect, it } from 'vitest';
import { decideApply } from './applyRemote';
import type { RemoteChange } from './adapter';

function change(at: string, operation: RemoteChange['operation'] = 'update'): RemoteChange {
  return { entity: 'fault', entityId: 'f1', operation, payload: { id: 'f1', updatedAt: at }, at };
}

describe('decideApply', () => {
  it('keeps a newer local fault that is still queued', () => {
    expect(decideApply({ change: change('2026-12-01T00:00:00Z'), local: { id: 'f1', updatedAt: '2026-12-02T00:00:00Z' }, pendingLocal: true }).type).toBe('skip');
  });

  it('applies the server copy and records a conflict when the queued edit is older', () => {
    const action = decideApply({ change: change('2026-12-02T00:00:00Z'), local: { id: 'f1', updatedAt: '2026-12-01T00:00:00Z' }, pendingLocal: true });
    expect(action.type).toBe('put');
    if (action.type === 'put') expect(action.conflict?.entityId).toBe('f1');
  });

  it('deletes a local row when the server tombstone is newer', () => {
    const action = decideApply({ change: change('2026-12-02T00:00:00Z', 'delete'), local: { id: 'f1', updatedAt: '2026-12-01T00:00:00Z' }, pendingLocal: false });
    expect(action.type).toBe('delete');
  });
});
