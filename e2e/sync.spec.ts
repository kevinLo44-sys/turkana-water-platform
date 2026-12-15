import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, email: string) {
  await page.goto('/#/faults');
  await expect(page.getByTestId('sign-in')).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('sample-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Faults and work orders' })).toBeVisible();
}

test('two signed-in devices sync a new fault', async ({ browser }) => {
  const description = `Synced leak ${Date.now()}`;
  const first = await browser.newContext();
  const second = await browser.newContext();
  const field1 = await first.newPage();
  const field2 = await second.newPage();

  await signIn(field1, 'field1@sample.invalid');
  await signIn(field2, 'field2@sample.invalid');

  await field1.getByRole('button', { name: 'Report a fault' }).click();
  await field1.getByLabel('What is wrong?').fill(description);
  await field1.getByLabel('Latitude').fill('3.119');
  await field1.getByLabel('Longitude').fill('35.596');
  await field1.getByRole('button', { name: 'Save fault' }).click();
  await expect(field1.getByText(description)).toBeVisible();

  await field1.getByRole('link', { name: 'More' }).click();
  await expect(field1.getByTestId('sync-status')).toContainText(/Last synced: (?!not yet)/);
  await field1.getByTestId('sync-now').click();
  await expect(field1.getByText('Sync finished.')).toBeVisible();
  await expect(field1.getByTestId('sync-status')).toContainText('Pending: 0');

  await field2.getByRole('link', { name: 'More' }).click();
  await expect(field2.getByTestId('sync-status')).toContainText(/Last synced: (?!not yet)/);
  await field2.getByTestId('sync-now').click();
  await expect(field2.getByText('Sync finished.')).toBeVisible();
  await field2.getByRole('link', { name: 'Faults' }).click();
  await expect(field2.getByText(description)).toBeVisible();

  await first.close();
  await second.close();
});
