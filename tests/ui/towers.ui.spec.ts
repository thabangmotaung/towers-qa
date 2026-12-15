import { test, expect } from '@playwright/test';
import { defect, uniqueName } from '../helpers/data';

test.describe('UI: happy paths (should pass today)', () => {
  test('page lists seeded towers', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#grid tbody tr').first()).toBeVisible();
    await expect(page.locator('#grid tbody')).toContainText('Alpha');
  });

  test('creating a valid tower adds it to the table', async ({ page }) => {
    const name = uniqueName('UI');
    await page.goto('/');
    await page.fill('#name', name);
    await page.fill('#height', '77');
    await page.selectOption('#status', 'active');
    await page.click('button[type=submit]');
    await expect(page.locator('#grid tbody')).toContainText(name);
  });
});

test.describe('UI: known defects (assert CORRECT behaviour)', () => {
  defect('"Show Active Only" hides inactive towers', async ({ page }) => {
    await page.goto('/');
    await page.click('#filterActive');
    await expect(page.locator('#grid tbody tr').first()).toBeVisible();
    const statuses = await page.locator('#grid tbody tr td:nth-child(4)').allTextContents();
    expect(statuses.length).toBeGreaterThan(0);
    expect(statuses.every(s => s === 'active')).toBe(true);
  });

  defect('"Sort by Height (desc)" sorts numerically', async ({ page, request }) => {
    // 9 vs 80 vs 100 vs 120 exposes string-vs-number sorting
    await request.post('/api/towers', { data: { name: uniqueName('Short'), height_m: 9, status: 'active' } });
    await page.goto('/');
    await expect(page.locator('td.h').first()).toBeVisible();
    await page.click('#sortHeight');
    const heights = (await page.locator('td.h').allTextContents()).map(Number);
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
  });

  defect('duplicate create does not show the success message', async ({ page, request }) => {
    const name = uniqueName('UIDup');
    await request.post('/api/towers', { data: { name, height_m: 50, status: 'active' } });
    await page.goto('/');
    await page.fill('#name', name);
    await page.fill('#height', '60');
    await page.click('button[type=submit]');
    await expect(page.locator('#msg')).not.toHaveText('Added');
  });

  defect('empty name does not show the success message', async ({ page }) => {
    await page.goto('/');
    await page.fill('#height', '50');
    await page.click('button[type=submit]');
    await expect(page.locator('#msg')).not.toHaveText('Added');
  });

  defect('tower name is rendered as text, not HTML (XSS)', async ({ page }) => {
    const marker = uniqueName('xss');
    await page.goto('/');
    await page.fill('#name', `<img src=x onerror="window.__xss=true">${marker}`);
    await page.fill('#height', '10');
    await page.click('button[type=submit]');
    await expect(page.locator('#grid tbody')).toContainText(marker);
    const executed = await page.evaluate(() => (window as any).__xss === true);
    expect(executed).toBe(false);
  });
});