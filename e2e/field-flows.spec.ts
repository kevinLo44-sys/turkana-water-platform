import { expect, test } from '@playwright/test';

test('reports a fault while offline, then clears the queue on reconnect', async ({ page, context }) => {
  await page.goto('/#/faults');
  await expect(page.getByRole('heading', { name: 'Faults and work orders' })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole('button', { name: 'Offline' })).toBeVisible();

  await page.getByRole('button', { name: 'Report a fault' }).click();
  await page.getByLabel('What is wrong?').fill('Offline leak beside the Napetet tank during the night patrol.');
  await page.getByLabel('Latitude').fill('3.128');
  await page.getByLabel('Longitude').fill('35.578');
  await page.getByRole('button', { name: 'Save fault' }).click();
  await expect(page.getByRole('status')).toHaveText('Fault saved on this device.');
  await expect(page.getByLabel('Description')).toHaveValue('Offline leak beside the Napetet tank during the night patrol.');

  await page.getByRole('link', { name: 'More' }).click();
  await expect(page.getByText('pending create fault')).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'On device' })).toBeVisible();
  await expect(page.getByText('held create fault')).toBeVisible();
});

test('adds a production reading for a borehole', async ({ page }) => {
  await page.goto('/#/production');
  await expect(page.getByRole('heading', { name: 'Production log' })).toBeVisible();
  await page.getByLabel('Month').fill('2026-12');
  await page.getByRole('button', { name: 'Add reading' }).click();
  await page.getByRole('combobox', { name: 'Borehole', exact: true }).selectOption({ label: 'Lodwar Central BH' });
  await page.getByLabel('Date', { exact: true }).fill('2026-12-15');
  await page.getByLabel(/Volume abstracted/).fill('42');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByRole('cell', { name: '42 m³' })).toBeVisible();
  await expect(page.getByText('Reading saved on this device.')).toBeVisible();
});

test('imports a production CSV and reports the bad row', async ({ page }) => {
  await page.goto('/#/more');
  await expect(page.getByRole('heading', { name: 'Bring in utility data' })).toBeVisible();
  const csv = [
    'sourceId,date,volumeM3,energySource',
    'bh-central,2026-12-20,15,solar',
    'bh-central,not-a-date,10,solar',
  ].join('\n');
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import production' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'readings.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  });
  await expect(page.getByText('Imported 1 readings.')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Enter a valid date.' })).toBeVisible();
  await page.getByRole('link', { name: 'Log', exact: true }).click();
  await page.getByLabel('Month').fill('2026-12');
  await expect(page.getByRole('cell', { name: '15 m³' })).toBeVisible();
});

test('shows the November non-revenue water figure on the monthly report', async ({ page }) => {
  await page.goto('/#/map');
  await page.getByRole('button', { name: 'Manager' }).click();
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Monthly report' }).click();
  await expect(page.getByRole('heading', { name: 'Monthly report' })).toBeVisible();
  await page.getByLabel('Month').fill('2026-11');
  await expect(page.getByRole('cell', { name: '52%', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print or save PDF' })).toBeVisible();
  await expect(page.getByText('9,672 m³ of 18,600 m³ system input.')).toBeVisible();
});
