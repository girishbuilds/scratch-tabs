const { Given: ToolbarGiven, When: ToolbarWhen, Then: ToolbarThen } = require('@cucumber/cucumber');
const { expect: toolbarExpect } = require('@playwright/test');

ToolbarGiven('I resize the window to {int} by {int}', async function(width: number, height: number) {
  await this.page.setViewportSize({ width, height });
});

ToolbarWhen('I click the control titled {string}', async function(title: string) {
  await this.page.getByTitle(title, { exact: true }).click();
});

// toBeInViewport also accounts for clipping by a parent panel, not just the window edge.
ToolbarThen('the control titled {string} should be fully visible', async function(title: string) {
  await toolbarExpect(this.page.getByTitle(title, { exact: true })).toBeInViewport({ ratio: 0.99 });
});

ToolbarThen('the text {string} should be fully visible', async function(text: string) {
  await toolbarExpect(this.page.getByText(text, { exact: true })).toBeInViewport({ ratio: 0.99 });
});
