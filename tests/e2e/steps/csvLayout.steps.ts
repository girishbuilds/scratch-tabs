const { When: CsvLayoutWhen, Then: CsvLayoutThen } = require('@cucumber/cucumber');
const { expect: csvLayoutExpect } = require('@playwright/test');

// The row number and row actions columns have no filter button, so this selects data columns only.
const dataHeaders = '[data-testid="column-header"]:has([data-testid^="facet-button-"])';

CsvLayoutWhen('I open the value filter for the {string} column', async function(name: string) {
  await this.page.getByRole('button', { name: `Filter ${name} by value` }).click();
});

CsvLayoutThen('every CSV column should be narrower than {int} pixels', async function(limit: number) {
  const headers = this.page.locator(dataHeaders);
  await csvLayoutExpect(headers.first()).toBeVisible();
  for (const header of await headers.all()) {
    const box = await header.boundingBox();
    csvLayoutExpect(box.width).toBeLessThan(limit);
  }
});

CsvLayoutThen('every CSV column header button should be inside its column', async function() {
  for (const header of await this.page.locator(dataHeaders).all()) {
    const column = await header.boundingBox();
    for (const button of await header.locator('button').all()) {
      const box = await button.boundingBox();
      csvLayoutExpect(box.x).toBeGreaterThanOrEqual(column.x);
      csvLayoutExpect(box.x + box.width).toBeLessThanOrEqual(column.x + column.width);
    }
  }
});

CsvLayoutThen('the value filter popup should be fully visible', async function() {
  await csvLayoutExpect(this.page.getByTestId('facet-popover')).toBeInViewport({ ratio: 0.99 });
});
