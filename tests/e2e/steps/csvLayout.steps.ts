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
  const headers = this.page.locator(dataHeaders);
  await csvLayoutExpect(headers.first()).toBeVisible();
  // Measured in one step: the table replaces its header buttons while it settles, so a button
  // found in one call can be gone by the next.
  const outside = await headers.evaluateAll((columns: Element[]) =>
    columns.flatMap((column) => {
      const columnBox = column.getBoundingClientRect();
      return Array.from(column.querySelectorAll('button'))
        .filter((button) => {
          const box = button.getBoundingClientRect();
          return box.width === 0 || box.left < columnBox.left || box.right > columnBox.right;
        })
        .map((button) => button.getAttribute('aria-label') ?? button.title);
    }),
  );
  csvLayoutExpect(outside).toEqual([]);
});

CsvLayoutThen('the value filter popup should be fully visible', async function() {
  await csvLayoutExpect(this.page.getByTestId('facet-popover')).toBeInViewport({ ratio: 0.99 });
});
