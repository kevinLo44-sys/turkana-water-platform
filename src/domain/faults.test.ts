import { describe, expect, it } from 'vitest';
import { averageCloseHours, countFaults, validateFaultDraft, validateFaultTransition } from './faults';

describe('validateFaultDraft', () => {
  it('requires a short description and a real coordinate', () => {
    expect(validateFaultDraft({ description: 'burst', latitude: 3.1, longitude: 35.6 }).ok).toBe(false);
    expect(validateFaultDraft({ description: 'Burst on the rising main', latitude: 91, longitude: 35.6 }).ok).toBe(false);
    expect(validateFaultDraft({ description: 'Burst on the rising main', latitude: 3.1, longitude: 35.6 }).ok).toBe(true);
  });
});

describe('validateFaultTransition', () => {
  it('lets field staff start work without assigning or closing', () => {
    expect(validateFaultTransition({ role: 'field', status: 'in_progress', crew: null, closeNotes: '' }).ok).toBe(true);
    expect(validateFaultTransition({ role: 'field', status: 'assigned', crew: 'Network crew A', closeNotes: '' }).ok).toBe(false);
    expect(validateFaultTransition({ role: 'field', status: 'closed', crew: 'Network crew A', closeNotes: 'Done and flushed.' }).ok).toBe(false);
  });

  it('requires a crew and close-out notes before a manager closes', () => {
    expect(validateFaultTransition({ role: 'manager', status: 'closed', crew: '', closeNotes: 'Done and flushed.' }).ok).toBe(false);
    expect(validateFaultTransition({ role: 'manager', status: 'closed', crew: 'Network crew A', closeNotes: 'Done' }).ok).toBe(false);
    expect(validateFaultTransition({ role: 'manager', status: 'closed', crew: 'Network crew A', closeNotes: 'Clamp fitted.' }).ok).toBe(true);
  });

  it('requires a crew when a manager assigns or starts work', () => {
    expect(validateFaultTransition({ role: 'manager', status: 'assigned', crew: null, closeNotes: '' }).ok).toBe(false);
    expect(validateFaultTransition({ role: 'manager', status: 'in_progress', crew: 'Production crew', closeNotes: '' }).ok).toBe(true);
    expect(validateFaultTransition({ role: 'manager', status: 'open', crew: null, closeNotes: '' }).ok).toBe(true);
  });
});

describe('fault metrics', () => {
  const faults = [
    { status: 'open' as const, priority: 'critical' as const, reportedAt: '2026-12-12T06:40:00+03:00', closedAt: null },
    { status: 'assigned' as const, priority: 'high' as const, reportedAt: '2026-12-11T15:00:00+03:00', closedAt: null },
    { status: 'closed' as const, priority: 'low' as const, reportedAt: '2026-12-01T08:00:00Z', closedAt: '2026-12-01T20:00:00Z' },
    { status: 'closed' as const, priority: 'medium' as const, reportedAt: '2026-12-02T08:00:00Z', closedAt: '2026-12-03T08:00:00Z' },
    { status: 'closed' as const, priority: 'low' as const, reportedAt: '2026-12-04T10:00:00Z', closedAt: '2026-12-04T08:00:00Z' },
  ];

  it('averages only closed faults with a positive duration', () => {
    expect(averageCloseHours(faults)).toBe(18);
  });

  it('counts active faults by status and priority', () => {
    const counts = countFaults(faults);
    expect(counts.byStatus).toEqual({ open: 1, assigned: 1, in_progress: 0, closed: 3 });
    expect(counts.openByPriority).toEqual({ low: 0, medium: 0, high: 1, critical: 1 });
    expect(counts.activeCount).toBe(2);
    expect(counts.averageCloseHours).toBe(18);
  });

  it('returns null when nothing has been closed', () => {
    expect(averageCloseHours([{ status: 'open', reportedAt: '2026-12-01T00:00:00Z', closedAt: null }])).toBeNull();
  });
});
