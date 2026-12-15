import { expect, test } from '@playwright/test';

test('a manager can add a valve and a pipe that stay after reload', async ({ page }) => {
  await page.goto('/#/map');
  await page.getByRole('button', { name: 'Manager' }).click();
  await page.goto('/#/map');
  await page.getByTestId('edit-network').click();
  await page.getByTestId('add-valve').click();
  await page.getByLabel('Name').fill('Office valve');
  await page.getByLabel('Latitude').fill('3.121');
  await page.getByLabel('Longitude').fill('35.596');
  await page.getByRole('button', { name: 'Save on this device' }).click();
  await expect(page.getByRole('heading', { name: 'Office valve' })).toBeVisible();

  await page.getByTestId('add-pipe').click();
  await page.getByLabel('Name').fill('Office link');
  await page.getByTestId('pipe-vertices').fill('35.595 3.120; 35.597 3.122');
  await page.getByRole('button', { name: 'Save on this device' }).click();
  await expect(page.getByRole('heading', { name: 'Office link' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'List' }).click();
  await expect(page.getByRole('button', { name: /Office valve/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Office link/ })).toBeVisible();
});

test('field staff do not see network editing tools', async ({ page }) => {
  await page.goto('/#/map');
  await page.getByRole('button', { name: 'Field' }).click();
  await expect(page.getByTestId('edit-network')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add asset' })).toHaveCount(0);
});

test('a tank-low alarm can be acknowledged and opened as a work order', async ({ page }) => {
  await page.goto('/#/map');
  await page.getByRole('button', { name: 'Manager' }).click();
  await page.goto('/#/monitoring');
  await expect(page.getByText('Simulated sample data for Lodwar')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Acknowledge Central tank level' })).toBeVisible();
  await page.getByRole('button', { name: 'Acknowledge Central tank level' }).click();
  await expect(page.getByRole('button', { name: 'Acknowledge Central tank level' })).toHaveText('Acknowledged');
  await page.getByRole('button', { name: 'Work order for Central tank level' }).click();
  await expect(page.getByText('Work order opened from the alarm.')).toBeVisible();
  await page.goto('/#/faults');
  await expect(page.getByText(/Central tank level alarm/)).toBeVisible();
});
