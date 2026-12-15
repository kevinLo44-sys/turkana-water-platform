import { daysBetween, monthWindow, parseISODate } from './dates';

export const PERMIT_RULES = {
  expiryWarningDays: 90,
  expiryCriticalDays: 30,
  nearRatio: 0.8,
} as const;

export type AlertLevel = 'ok' | 'warning' | 'critical';

export interface PermitInput {
  id: string;
  sourceId: string;
  permitNumber: string;
  permittedDailyM3: number;
  expiryDate: string;
}

export interface PermitAssessment {
  permitId: string;
  sourceId: string;
  permitNumber: string;
  ok: boolean;
  overall: AlertLevel;
  expiry: { level: AlertLevel; daysRemaining: number | null; message: string };
  volume: {
    level: AlertLevel;
    abstractedM3: number;
    allowedToDateM3: number | null;
    allowedMonthM3: number | null;
    ratioToDate: number | null;
    ratioMonth: number | null;
    message: string;
  };
  messages: string[];
}

export function worstLevel(levels: AlertLevel[]): AlertLevel {
  if (levels.includes('critical')) return 'critical';
  if (levels.includes('warning')) return 'warning';
  return 'ok';
}

export function assessPermit(
  permit: PermitInput,
  abstractedM3: number,
  month: string,
  asOf: string,
  rules: { expiryWarningDays: number; expiryCriticalDays: number; nearRatio: number } = PERMIT_RULES,
): PermitAssessment {
  const identity = { permitId: permit.id, sourceId: permit.sourceId, permitNumber: permit.permitNumber };
  const window = monthWindow(month, asOf);
  const expiry = parseISODate(permit.expiryDate);
  const today = parseISODate(asOf);
  const inputsOk =
    window &&
    expiry &&
    today &&
    Number.isFinite(permit.permittedDailyM3) &&
    permit.permittedDailyM3 > 0 &&
    Number.isFinite(abstractedM3) &&
    abstractedM3 >= 0;

  if (!inputsOk || !window) {
    const message = 'Permit dates or the permitted volume need checking.';
    return {
      ...identity,
      ok: false,
      overall: 'warning',
      expiry: { level: 'warning', daysRemaining: null, message },
      volume: {
        level: 'warning',
        abstractedM3,
        allowedToDateM3: null,
        allowedMonthM3: null,
        ratioToDate: null,
        ratioMonth: null,
        message: 'Abstraction could not be checked.',
      },
      messages: [message],
    };
  }

  const daysRemaining = daysBetween(asOf, permit.expiryDate) ?? 0;
  let expiryLevel: AlertLevel = 'ok';
  let expiryMessage = `Permit is in date for another ${daysRemaining} days.`;
  if (daysRemaining < 0) {
    expiryLevel = 'critical';
    expiryMessage = `Permit expired ${Math.abs(daysRemaining)} days ago.`;
  } else if (daysRemaining === 0) {
    expiryLevel = 'critical';
    expiryMessage = 'Permit expires today.';
  } else if (daysRemaining <= rules.expiryCriticalDays) {
    expiryLevel = 'critical';
    expiryMessage = `Permit expires in ${daysRemaining} days.`;
  } else if (daysRemaining <= rules.expiryWarningDays) {
    expiryLevel = 'warning';
    expiryMessage = `Permit expires in ${daysRemaining} days.`;
  }

  const allowedToDate = permit.permittedDailyM3 * window.daysElapsed;
  const allowedMonth = permit.permittedDailyM3 * window.daysInMonth;
  const ratioToDate = window.daysElapsed > 0 ? abstractedM3 / allowedToDate : null;
  const ratioMonth = allowedMonth > 0 ? abstractedM3 / allowedMonth : null;

  let volumeLevel: AlertLevel = 'ok';
  let volumeMessage = 'Abstraction is within the permitted rate for this period.';
  if (ratioMonth !== null && ratioMonth >= 1) {
    volumeLevel = 'critical';
    volumeMessage = "Abstraction has reached this month's permitted volume.";
  } else if (ratioToDate !== null && ratioToDate >= 1) {
    volumeLevel = 'critical';
    volumeMessage = 'Abstraction is above the permitted daily rate.';
  } else if (ratioMonth !== null && ratioMonth >= rules.nearRatio) {
    volumeLevel = 'warning';
    volumeMessage = "Abstraction has used 80% or more of this month's permitted volume.";
  } else if (ratioToDate !== null && ratioToDate >= rules.nearRatio) {
    volumeLevel = 'warning';
    volumeMessage = 'Abstraction is nearing the permitted daily rate.';
  } else if (window.daysElapsed === 0) {
    volumeMessage = 'This month has not started yet, so there is no abstraction to check.';
  }

  const messages = [expiryLevel !== 'ok' ? expiryMessage : null, volumeLevel !== 'ok' ? volumeMessage : null].filter(
    (message): message is string => Boolean(message),
  );

  return {
    ...identity,
    ok: true,
    overall: worstLevel([expiryLevel, volumeLevel]),
    expiry: { level: expiryLevel, daysRemaining, message: expiryMessage },
    volume: {
      level: volumeLevel,
      abstractedM3,
      allowedToDateM3: allowedToDate,
      allowedMonthM3: allowedMonth,
      ratioToDate,
      ratioMonth,
      message: volumeMessage,
    },
    messages,
  };
}
