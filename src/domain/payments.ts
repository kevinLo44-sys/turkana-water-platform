import type { PaymentLog, PaymentPurpose } from '../types';

export const PAYMENT_PURPOSE_LABEL: Record<PaymentPurpose, string> = {
  water_sales: 'Water sales',
  connection: 'Connection',
  bill: 'Bill',
};

/** Safaricom M-Pesa confirmation codes are 10 uppercase letters or digits. */
export const MPESA_CODE_PATTERN = /^[A-Z0-9]{10}$/;

export function normaliseMpesaCode(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidMpesaCode(value: string): boolean {
  return MPESA_CODE_PATTERN.test(normaliseMpesaCode(value));
}

export function duplicateMpesaCode(payments: PaymentLog[], code: string, ignoreId?: string): PaymentLog | null {
  const needle = normaliseMpesaCode(code);
  return payments.find((row) => row.id !== ignoreId && normaliseMpesaCode(row.mpesaCode) === needle) ?? null;
}

export function validatePayment(draft: {
  mpesaCode: string;
  amountKes: number;
  paidOn: string;
  purpose: string;
  assetId: string | null;
}, existing: PaymentLog[], ignoreId?: string): { ok: true; code: string } | { ok: false; message: string } {
  const code = normaliseMpesaCode(draft.mpesaCode);
  if (!isValidMpesaCode(code)) {
    return { ok: false, message: 'Enter the 10-character M-Pesa code, using letters and digits only.' };
  }
  if (duplicateMpesaCode(existing, code, ignoreId)) {
    return { ok: false, message: `M-Pesa code ${code} is already logged on this device.` };
  }
  if (!Number.isFinite(draft.amountKes) || draft.amountKes <= 0) {
    return { ok: false, message: 'Enter an amount in Kenya shillings greater than zero.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.paidOn)) {
    return { ok: false, message: 'Enter the payment date as YYYY-MM-DD.' };
  }
  if (!['water_sales', 'connection', 'bill'].includes(draft.purpose)) {
    return { ok: false, message: 'Choose water sales, connection or bill.' };
  }
  if (!draft.assetId) {
    return { ok: false, message: 'Choose the kiosk or water point that took the payment.' };
  }
  return { ok: true, code };
}

export interface PaymentTotalRow {
  key: string;
  label: string;
  count: number;
  amountKes: number;
}

export function paymentTotals(
  payments: PaymentLog[],
  options: {
    period: 'day' | 'month';
    on: string;
    groupBy: 'kiosk' | 'zone';
    labelOf: (id: string | null) => string;
  },
): PaymentTotalRow[] {
  const prefix = options.period === 'day' ? options.on.slice(0, 10) : options.on.slice(0, 7);
  const grouped = new Map<string, PaymentTotalRow>();
  for (const payment of payments) {
    const stamp = options.period === 'day' ? payment.paidOn : payment.paidOn.slice(0, 7);
    if (stamp !== prefix) continue;
    const key = (options.groupBy === 'kiosk' ? payment.assetId : payment.zoneId) ?? 'unassigned';
    const current = grouped.get(key) ?? { key, label: options.labelOf(key === 'unassigned' ? null : key), count: 0, amountKes: 0 };
    current.count += 1;
    current.amountKes += payment.amountKes;
    grouped.set(key, current);
  }
  return [...grouped.values()].sort((a, b) => b.amountKes - a.amountKes || a.label.localeCompare(b.label, 'en-GB'));
}

export function formatKes(amount: number): string {
  return `KES ${new Intl.NumberFormat('en-KE', { maximumFractionDigits: 0 }).format(amount)}`;
}
