import type { RemoteChange } from './adapter';
import { reconcile } from './reconcile';
import type { PushConflict } from './queue';

export interface LocalStamp {
  id: string;
  updatedAt?: string;
}

export type ApplyAction =
  | { type: 'skip' }
  | { type: 'put'; payload: unknown; conflict: PushConflict | null }
  | { type: 'delete'; conflict: PushConflict | null };

export function decideApply(input: {
  change: RemoteChange;
  local: LocalStamp | null;
  pendingLocal: boolean;
}): ApplyAction {
  const decision = reconcile({
    localUpdatedAt: input.local?.updatedAt ?? null,
    remoteUpdatedAt: input.change.at,
    pendingLocal: input.pendingLocal,
  });
  if (decision === 'keep-local') return { type: 'skip' };
  const conflict: PushConflict | null =
    decision === 'conflict-apply-remote'
      ? {
          id: `conflict-${input.change.entity}-${input.change.entityId}-${input.change.at}`,
          entity: input.change.entity,
          entityId: input.change.entityId,
          localUpdatedAt: input.local?.updatedAt ?? '',
          remoteUpdatedAt: input.change.at,
          message: 'A newer copy arrived from the server. This device kept the server copy and dropped the queued edit.',
          at: input.change.at,
        }
      : null;
  if (input.change.operation === 'delete') return { type: 'delete', conflict };
  return { type: 'put', payload: input.change.payload, conflict };
}
