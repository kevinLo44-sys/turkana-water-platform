import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, email: string) {
  await page.goto('/#/faults');
  await expect(page.getByTestId('sign-in')).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('sample-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Faults and work orders' })).toBeVisible();
}

async function pressSync(page: Page) {
  await page.evaluate(() => {
    const button = document.querySelector('[data-testid="sync-now"]');
    if (button instanceof HTMLButtonElement) button.click();
  });
}

async function pendingFaults(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const request = indexedDB.open('turkana-water');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<Array<{ entity?: string; status?: string }>>((resolve, reject) => {
      const transaction = database.transaction('outbox', 'readonly');
      const query = transaction.objectStore('outbox').getAll();
      query.onsuccess = () => resolve(query.result as Array<{ entity?: string; status?: string }>);
      query.onerror = () => reject(query.error);
    });
    return rows.filter((row) => row.entity === 'fault' && (row.status === 'pending' || row.status === 'failed')).length;
  });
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

  await expect.poll(() => pendingFaults(field1), { timeout: 90_000 }).toBe(0);

  await field2.getByRole('link', { name: 'More' }).click();
  await expect(field2.getByTestId('sync-now')).toBeAttached();
  await pressSync(field2);
  await field2.getByRole('link', { name: 'Faults' }).click();
  await expect(field2.getByText(description)).toBeVisible({ timeout: 60_000 });

  await first.close();
  await second.close();
});
