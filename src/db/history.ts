import { db } from './db';
import { createId } from '../lib/id';
import type { Asset, AssetEditRecord } from '../types';

export async function rememberEdit(input: {
  assetId: string;
  action: AssetEditRecord['action'];
  before: Asset | null;
  after: Asset | null;
  actor?: string;
}): Promise<void> {
  await db.assetEdits.put({
    id: createId('edit'),
    assetId: input.assetId,
    at: new Date().toISOString(),
    actor: input.actor ?? 'manager',
    action: input.action,
    before: input.before,
    after: input.after,
  });
}

export async function undoLastEdit(): Promise<AssetEditRecord | null> {
  const edits = await db.assetEdits.orderBy('at').reverse().limit(1).toArray();
  const latest = edits[0];
  if (!latest) return null;
  await db.assetEdits.delete(latest.id);
  return latest;
}
