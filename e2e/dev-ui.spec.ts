import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

test('dev/ui passes axe in light and dark modes and puts skip link first in Tab order', async ({
  page,
}) => {
  await page.goto('/dev/ui');
  await expect(page.getByRole('heading', { level: 1, name: 'Design System Asri' })).toBeVisible();

  await page.keyboard.press('Tab');
  const firstFocused = page.locator(':focus');
  await expect(firstFocused).toHaveText('Langsung ke konten');

  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Mode gelap' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.waitForTimeout(250);
  await expectNoA11yViolations(page);
});
