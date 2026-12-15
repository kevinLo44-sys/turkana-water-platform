export function parseISODate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Whole days from `from` to `to`. Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number | null {
  const start = parseISODate(from);
  const end = parseISODate(to);
  if (!start || !end) return null;
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

export function enumerateDates(start: string, end: string): string[] {
  const first = parseISODate(start);
  const last = parseISODate(end);
  if (!first || !last || first.getTime() > last.getTime()) return [];
  const dates: string[] = [];
  let cursor = first.getTime();
  const endTime = last.getTime();
  while (cursor <= endTime) {
    dates.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 86400000;
  }
  return dates;
}

export interface MonthWindow {
  start: string;
  end: string;
  daysElapsed: number;
  daysInMonth: number;
}

/** Calendar month clipped to `asOf`. Days are inclusive. */
export function monthWindow(month: string, asOf: string): MonthWindow | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match || !parseISODate(asOf)) return null;
  const year = Number(match[1]);
  const monthNum = Number(match[2]);
  if (monthNum < 1 || monthNum > 12) return null;
  const dim = daysInMonth(year, monthNum);
  const start = `${match[1]}-${match[2]}-01`;
  const endOfMonth = `${match[1]}-${match[2]}-${String(dim).padStart(2, '0')}`;
  if (asOf < start) return { start, end: start, daysElapsed: 0, daysInMonth: dim };
  if (asOf >= endOfMonth) return { start, end: endOfMonth, daysElapsed: dim, daysInMonth: dim };
  const elapsed = daysBetween(start, asOf);
  if (elapsed === null) return null;
  return { start, end: asOf, daysElapsed: elapsed + 1, daysInMonth: dim };
}

export function nairobiToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function nairobiMonth(now = new Date()): string {
  return nairobiToday(now).slice(0, 7);
}
