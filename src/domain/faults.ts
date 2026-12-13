import type { FaultPriority, FaultStatus, Role } from '../types';

export function validateFaultDraft(input: {
  description: string;
  latitude: number;
  longitude: number;
}): { ok: true } | { ok: false; message: string } {
  if (input.description.trim().length < 8) return { ok: false, message: 'Describe the fault in a few words.' };
  if (
    !Number.isFinite(input.latitude) ||
    !Number.isFinite(input.longitude) ||
    Math.abs(input.latitude) > 90 ||
    Math.abs(input.longitude) > 180
  ) {
    return { ok: false, message: 'Set a location with GPS, an asset, or coordinates.' };
  }
  return { ok: true };
}

export function validateFaultTransition(input: {
  role: Role;
  status: FaultStatus;
  crew: string | null;
  closeNotes: string;
}): { ok: true } | { ok: false; message: string } {
  const crew = input.crew?.trim() ?? '';
  if (input.status === 'closed') {
    if (input.role !== 'manager') return { ok: false, message: 'Only a manager can close a fault.' };
    if (!crew) return { ok: false, message: 'Choose a crew before closing.' };
    if (input.closeNotes.trim().length < 5) return { ok: false, message: 'Add close-out notes.' };
  }
  if (input.status === 'assigned') {
    if (input.role !== 'manager') return { ok: false, message: 'Only a manager can assign a fault.' };
    if (!crew) return { ok: false, message: 'Choose a crew.' };
  }
  if (input.status === 'in_progress' && input.role === 'manager' && !crew) {
    return { ok: false, message: 'Choose a crew.' };
  }
  return { ok: true };
}

export function averageCloseHours(
  faults: { status: string; reportedAt: string; closedAt: string | null }[],
): number | null {
  const hours: number[] = [];
  for (const fault of faults) {
    if (fault.status !== 'closed' || !fault.closedAt) continue;
    const start = new Date(fault.reportedAt).getTime();
    const end = new Date(fault.closedAt).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const diff = (end - start) / 36e5;
    if (diff < 0) continue;
    hours.push(diff);
  }
  if (hours.length === 0) return null;
  return hours.reduce((sum, value) => sum + value, 0) / hours.length;
}

export function countFaults(
  faults: { status: FaultStatus; priority: FaultPriority; reportedAt: string; closedAt: string | null }[],
): {
  byStatus: Record<FaultStatus, number>;
  openByPriority: Record<FaultPriority, number>;
  activeCount: number;
  averageCloseHours: number | null;
} {
  const byStatus: Record<FaultStatus, number> = { open: 0, assigned: 0, in_progress: 0, closed: 0 };
  const openByPriority: Record<FaultPriority, number> = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const fault of faults) {
    byStatus[fault.status] += 1;
    if (fault.status !== 'closed') openByPriority[fault.priority] += 1;
  }
  return {
    byStatus,
    openByPriority,
    activeCount: faults.length - byStatus.closed,
    averageCloseHours: averageCloseHours(faults),
  };
}
