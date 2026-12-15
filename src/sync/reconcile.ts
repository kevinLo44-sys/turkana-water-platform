export type ReconcileDecision = 'apply-remote' | 'keep-local' | 'conflict-apply-remote';

export function timestampMs(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Last write wins. A pending local edit that loses is recorded as a conflict. */
export function reconcile(input: {
  localUpdatedAt: string | null;
  remoteUpdatedAt: string;
  pendingLocal: boolean;
}): ReconcileDecision {
  if (!input.localUpdatedAt) return 'apply-remote';
  if (timestampMs(input.remoteUpdatedAt) > timestampMs(input.localUpdatedAt)) {
    return input.pendingLocal ? 'conflict-apply-remote' : 'apply-remote';
  }
  return 'keep-local';
}

export async function withBackoff<T>(
  task: () => Promise<T>,
  options?: { attempts?: number; sleep?: (ms: number) => Promise<void> },
): Promise<T> {
  const attempts = options?.attempts ?? 3;
  const sleep = options?.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('conflict:')) throw error;
      lastError = error;
      if (attempt < attempts - 1) await sleep(100 * 2 ** attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Sync request failed');
}

export function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const match = /^data:image\/jpeg;base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) return null;
  const binary = atob(match[1].replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function bytesToDataUrl(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((value) => {
    binary += String.fromCharCode(value);
  });
  return `data:image/jpeg;base64,${btoa(binary)}`;
}
