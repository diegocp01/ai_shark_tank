import { test as base, expect } from '@playwright/test';
export { expect };

// The player waits for the opening frame before starting its clock. Allow
// for a cold SwiftShader compile here only, keeping interaction deadlines.
export async function waitForStudio(page) {
  const timeout = process.env.PLAYWRIGHT_GPU === '1' ? 15_000 : 60_000;
  await expect(page.locator('body')).toHaveAttribute('data-view', 'show', { timeout });
}

export const test = base.extend({
  offlineOnly: [async ({ context, request, baseURL }, use) => {
    const config = await (await request.get(`${baseURL}/api/config`)).json();
    expect(config.provider.id).toBe('scripted');
    expect(config.generation).toBeNull();
    const external = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (['http:', 'https:'].includes(url.protocol) && url.origin !== new URL(baseURL).origin) {
        external.push(url.origin); return route.abort();
      }
      return route.continue();
    });
    await use();
    expect(external, 'No external requests during browser tests').toEqual([]);
  }, { auto: true }],
});
