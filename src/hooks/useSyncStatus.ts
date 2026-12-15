import { useEffect, useState } from 'react';
import { getSyncSnapshot, subscribeSync, type SyncSnapshot } from '../sync/engine';

export function useSyncStatus(): SyncSnapshot {
  const [snapshot, setSnapshot] = useState(getSyncSnapshot);
  useEffect(() => subscribeSync(setSnapshot), []);
  return snapshot;
}
