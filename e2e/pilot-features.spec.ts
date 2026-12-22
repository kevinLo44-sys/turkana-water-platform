import { expect, test } from '@playwright/test';

test('field staff can update pump status offline and managers see the pumps panel', async ({ page, context }) => {
  await page.goto('/#/map');
  await expect(page.getByTestId('map')).toBeVisible();
  await page.getByRole('button', { name: 'List' }).click();
  await page.getByRole('button', { name: /Nakwamekwi BH1 pump/ }).click();
  await expect(page.getByTestId('pump-status-form')).toBeVisible();
  await context.setOffline(true);
  await page.getByTestId('pump-status-select').selectOption('fault');
  await page.getByRole('button', { name: 'Save pump status' }).click();
  await expect(page.getByText('Pump status saved on this device.')).toBeVisible();
  await context.setOffline(false);

  await page.getByRole('button', { name: 'Manager' }).click();
  await page.goto('/#/monitoring');
  await expect(page.getByTestId('pumps-panel')).toBeVisible();
  await expect(page.getByTestId('pumps-panel').getByText('Nakwamekwi BH1 pump')).toBeVisible();
  await expect(page.getByTestId('pumps-panel').getByText(/longest down first/i)).toBeVisible();
});

test('a manager can simulate an SMS, see it pending, and approve it', async ({ page }) => {
  await page.goto('/#/map');
  await page.getByRole('button', { name: 'Manager' }).click();
  await page.goto('/#/sms');
  await expect(page.getByTestId('sms-inbox')).toBeVisible();
  await expect(page.getByTestId('sms-simulator')).toBeVisible();
  await page.getByTestId('sms-text').fill('VUJA NAPETET');
  await page.getByTestId('sms-simulate').click();
  await expect(page.getByText(/TUWASCO sample: received SMS-/)).toBeVisible();
  await expect(page.getByTestId('sms-review').getByText('VUJA NAPETET')).toBeVisible();
  await expect(page.getByTestId('sms-review').getByText('···333')).toBeVisible();
  await page.getByTestId('sms-approve').click();
  await expect(page.getByText(/Approved SMS-/)).toBeVisible();
  await page.goto('/#/faults');
  await expect(page.getByText(/SMS SMS-/)).toBeVisible();
});

test('staff can log an M-Pesa reference, flag a duplicate, and managers see totals', async ({ page }) => {
  await page.goto('/#/payments');
  await expect(page.getByTestId('payments')).toBeVisible();
  await page.getByTestId('payment-kiosk').selectOption({ label: 'Lodwar Central kiosk' });
  await page.getByTestId('payment-code').fill('SMPL000099');
  await page.getByTestId('payment-amount').fill('75');
  await page.getByTestId('payment-date').fill('2026-12-14');
  await page.getByTestId('payment-save').click();
  await expect(page.getByText('Saved SMPL000099 on this device.')).toBeVisible();

  await page.getByTestId('payment-code').fill('SMPL000099');
  await page.getByTestId('payment-amount').fill('20');
  await expect(page.getByText('Already logged as SMPL000099.')).toBeVisible();
  await page.getByTestId('payment-save').click();
  await expect(page.getByText('M-Pesa code SMPL000099 is already logged on this device.')).toBeVisible();

  await page.getByRole('button', { name: 'Manager' }).click();
  await page.goto('/#/payments');
  await expect(page.getByTestId('payment-totals')).toBeVisible();
  await page.getByTestId('payment-period').fill('2026-12-14');
  await expect(page.getByTestId('payment-totals').getByText('Lodwar Central kiosk')).toBeVisible();
  await expect(page.getByTestId('payment-export-totals')).toBeVisible();
});
