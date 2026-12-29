import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('Performance separates scopes, dates, missing reports and linked ad history', async () => {
  const run = await signedIn({ name: 'ads-performance' });
  const { shell } = run;
  shell.setDefaultTimeout(6000);
  const tab = (name) => shell.getByRole('tab', { name, exact: true }).click();
  const page = shell.locator('.ap');
  const press = (name) => page.getByRole('button', { name }).first().click();
  const title = (name) => page.getByRole('heading', { name, exact: true }).first().waitFor();
  try {
    await run.open('g-ads', 'ads');
    await tab('Performance');
    await title('Harbor Cafe');
    await page.getByText('28 of 30 days reported').waitFor();
    await page.getByText(/43.21 EUR of spend/).waitFor();
    const coverage = page.locator('summary').filter({ hasText: 'Partial coverage' });
    await coverage.click();
    await page.getByText(/Pending · 0 of 1 days/).waitFor();
    await page.getByText(/Recent Meta report · 28 of 28 days/).waitFor();
    await run.shot('automatic-coverage');
    await coverage.click();
    await run.shot('performance');
    await press('All history');
    await page.getByText('29 of 31 days reported').waitFor();
    await tab('Week');
    await page.getByText(/weeks reported/).waitFor();
    await tab('Month');
    await page.getByText(/months? reported/).waitFor();
    await run.shot('monthly');
    await tab('Day');
    await page.getByLabel('Read Meta campaign').selectOption('123');
    await page.getByText('Live Meta overlay for Spring brunch.').waitFor();
    await press('Return to saved history');
    await title('Harbor Cafe');

    const metric = page.getByLabel('Chart metric');
    await metric.selectOption({ label: 'CAC' });
    await page.getByText('1 of 31 days reported').waitFor();
    await metric.selectOption({ label: 'CPA · purchase' });
    await page.getByLabel('Inspect day').press('ArrowLeft');
    await press('7 days');
    await page.getByText('6 of 7 days reported').waitFor();
    const end = await page.getByLabel('End date').inputValue();
    await page.getByLabel('Start date').fill(end);
    await page.getByText('1 of 1 day reported').waitFor();
    await press('30 days');
    await press('Summer menu');
    await title('No measurements in this range');
    await press('Back to overview');
    await press('Coffee on the pier');
    await title('Coffee on the pier');
    await page.getByRole('tab', { name: /ICPs/ }).click();
    await press('Weekend walkers');
    await title('Weekend walkers');
    await page.getByRole('tab', { name: /Marketing tests/ }).click();
    await press('Brunch headlines');
    await press('Early birds');
    await title('Early birds');
    await run.shot('variant');
    await page.getByLabel('Performance scope').selectOption('account');
    await title('Whole account');
    assert.equal(await metric.locator('option').getByText('CAC', { exact: true }).count(), 0);
    await page.getByRole('tab', { name: /Campaigns/ }).click();
    await page.getByRole('button', { name: 'Imported campaign' }).waitFor();
    await run.shot('account');
    await page.getByLabel('Performance scope').selectOption('unassigned');
    await page.locator('.ap-tiles').getByText('750.00 EUR', { exact: true }).waitFor();
    await page.getByText(/750\.00 EUR of spend/).waitFor();
    await title('Nothing here yet');
    await coverage.click();
    await page.getByText(/Unavailable · 0 of 1 days/).waitFor();
    await page.getByText(/Read failed · 0 of 1 days/).waitFor();
    await run.shot('campaign-only');
    await page.getByRole('tab', { name: /Campaigns/ }).click();
    await page
      .getByRole('row', { name: /Autumn/ })
      .getByText('300.00 EUR')
      .waitFor();
    await page
      .getByRole('row', { name: /Winter/ })
      .getByText('450.00 EUR')
      .waitFor();
    await page.getByLabel('Performance scope').selectOption('product');
    await title('Harbor Cafe');
    await shell.getByRole('button', { name: /switch product/ }).click();
    await shell.getByRole('menuitemradio', { name: /Quay Books/ }).click();
    await shell.getByRole('button', { name: /Quay Books: switch product/ }).waitFor();
    if (!(await page.count())) await tab('Performance');
    await title('Quay Books');
    await title('No measurements in this range');
    assert.equal(await page.getByText('Coffee on the pier').count(), 0);
    await run.shot('empty-product');
    run.clean();
  } catch (error) {
    await run.shot('failure');
    throw error;
  } finally {
    await run.done();
  }
});
