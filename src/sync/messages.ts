export function syncChip(
  online: boolean,
  counts: { pending: number; held: number; failed: number },
  mode: 'local' | 'remote',
): string {
  if (!online) return 'Offline';
  if (counts.failed > 0) return 'Sync failed';
  if (counts.pending > 0) return 'Queued';
  if (mode === 'local') return 'On device';
  return 'Synced';
}

export function syncMessage(
  online: boolean,
  counts: { pending: number; held: number; failed: number },
  mode: 'local' | 'remote',
): string {
  const plural = (count: number) => (count === 1 ? '' : 's');
  if (!online && counts.pending > 0) {
    return `Offline. ${counts.pending} change${plural(counts.pending)} queued on this device.`;
  }
  if (!online) return 'Offline. You can keep working. New changes will queue on this device.';
  if (counts.failed > 0) return `${counts.failed} change${plural(counts.failed)} could not sync. Try again when you have a signal.`;
  if (counts.pending > 0) return `${counts.pending} change${plural(counts.pending)} waiting to sync.`;
  if (mode === 'local' && counts.held > 0) {
    return `Saved on this device. ${counts.held} change${plural(counts.held)} will be ready if a server is connected later.`;
  }
  if (mode === 'local') return 'Saved on this device. Remote sync is not set up yet.';
  return 'Synced with the server.';
}
