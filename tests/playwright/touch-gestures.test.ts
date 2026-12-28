import { fixtureTest, showFixture } from './fixture-page';
import {
  expect,
  test as base,
  type Locator,
  type Page,
} from '@playwright/test';

const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
base.skip(!applicationUrl, 'Set APP_URL to the running application entry.');

const mobile = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  locale: 'en-US',
};
base.use(mobile);

/** Moves one real finger, slowly and resting before letting go unless it is a flick. Returns the panel's travel. */
async function drag(
  page: Page,
  from: { x: number; y: number },
  by: { x?: number; y?: number },
  { flick = false, panel }: { flick?: boolean; panel?: Locator } = {},
): Promise<{ x: number; y: number }> {
  const client = await page.context().newCDPSession(page);
  // Preserve the gesture timeline even when the CDP round trips stall under load.
  const steps = flick ? 4 : 10;
  const interval = flick ? 10 : 20;
  const duration = steps * interval + (flick ? 0 : 150);
  const start = Date.now() - duration;
  const send = (
    elapsed: number,
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: { x: number; y: number }[],
  ) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints,
      timestamp: (start + elapsed) / 1000,
    });
  const before = await panel?.boundingBox();
  await send(0, 'touchStart', [from]);
  for (let step = 1; step <= steps; step += 1) {
    await send(step * interval, 'touchMove', [
      {
        x: from.x + ((by.x ?? 0) * step) / steps,
        y: from.y + ((by.y ?? 0) * step) / steps,
      },
    ]);
  }
  // Measuring would pause a flick.
  const moved = flick ? before : await panel?.boundingBox();
  await send(duration, 'touchEnd', []);
  await client.detach();
  return {
    x: (moved?.x ?? 0) - (before?.x ?? 0),
    y: (moved?.y ?? 0) - (before?.y ?? 0),
  };
}

/** Waits for the opening animation, which moves the panel too. */
async function opened(panel: Locator): Promise<void> {
  await panel.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
}

/** Drags a panel from just inside its header, by `ratio` of its size, towards the edge it slid in from. */
async function dragOut(
  page: Page,
  panel: Locator,
  side: 'left' | 'right' | 'bottom',
  ratio: number,
  flick = false,
) {
  await opened(panel);
  const box = (await panel.boundingBox())!;
  const from = {
    x: side === 'left' ? box.x + box.width - 20 : box.x + 20,
    y: box.y + 20,
  };
  const by =
    side === 'bottom'
      ? { y: box.height * ratio }
      : { x: box.width * ratio * (side === 'left' ? -1 : 1) };
  return drag(page, from, by, { flick, panel });
}

const test = fixtureTest(
  `${applicationUrl}/tests/fixtures/touch-gestures.html`,
  mobile,
);
test.describe('drawers', () => {
  for (const side of ['right', 'left', 'bottom'] as const) {
    test(`a ${side} sheet follows the finger, slides back and closes`, async ({
      page,
    }) => {
      await showFixture(page);
      const open = page.getByRole('button', { name: `Open ${side}` });
      await open.tap();
      const panel = page.getByRole('dialog', { name: `Panel ${side}` });
      const moved = await dragOut(page, panel, side, 0.3);
      expect(Math.abs(moved.x) + Math.abs(moved.y)).toBeGreaterThan(40);
      await expect(panel).toHaveCSS('transform', 'none');
      await expect(panel).toBeVisible();
      await dragOut(page, panel, side, 0.7);
      await expect(panel).toHaveCount(0);
      // A quick flick closes long before half way.
      await open.tap();
      await dragOut(page, panel, side, 0.3, true);
      await expect(panel).toHaveCount(0);
    });
  }

  test('a drag asks before it drops unsaved input, and a save locks it', async ({
    page,
  }) => {
    await showFixture(page);
    await page.getByRole('link', { name: 'Edit order' }).tap();
    const panel = page.getByRole('dialog', { name: 'Edit order' });
    const name = panel.getByRole('textbox', { name: 'Name' });
    await name.fill('Changed');
    await dragOut(page, panel, 'right', 0.7);
    const question = page.getByRole('alertdialog');
    await question.getByRole('button', { name: 'Keep editing' }).tap();
    await expect(panel).toHaveCSS('transform', 'none');
    await expect(name).toHaveValue('Changed');

    await panel.getByRole('button', { name: 'Save' }).tap();
    await dragOut(page, panel, 'right', 0.7);
    await expect(panel).toHaveCSS('transform', 'none');
    await expect(panel).toBeVisible();
    await expect(question).toHaveCount(0);
    // Complete the pending save only after checking that the drag was ignored.
    await page.evaluate(() => window.dispatchEvent(new Event('order-saved')));
    await expect(panel).toHaveCount(0);
  });

  test('a drag over a picker closes only the picker, and discarding closes the form', async ({
    page,
  }) => {
    await showFixture(page);
    await page.getByRole('link', { name: 'Edit order' }).tap();
    const form = page.getByRole('dialog', { name: 'Edit order' });
    await form.getByRole('textbox', { name: 'Name' }).fill('Changed');
    await form.getByRole('button', { name: 'Choose' }).tap();
    const picker = page.getByRole('dialog', { name: 'Choose a department' });
    await picker.getByRole('button', { name: 'Product' }).tap();
    await dragOut(page, picker, 'bottom', 0.7);
    await expect(picker).toHaveCount(0);
    await expect(form.getByText('Picked: Product')).toBeVisible();
    await expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue(
      'Changed',
    );
    await dragOut(page, form, 'right', 0.7);
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Discard' })
      .tap();
    await expect(form).toHaveCount(0);
  });

  test('a drag on content that scrolls sideways scrolls it', async ({
    page,
  }) => {
    await showFixture(page);
    await page.getByRole('link', { name: 'Edit order' }).tap();
    const panel = page.getByRole('dialog', { name: 'Edit order' });
    await opened(panel);
    const wide = panel.getByTestId('wide');
    await wide.evaluate((element) => {
      element.scrollLeft = 300;
    });
    const box = (await wide.boundingBox())!;
    const from = { x: box.x + 20, y: box.y + 40 };
    await drag(page, from, { x: 250 });
    expect(await wide.evaluate((element) => element.scrollLeft)).toBeLessThan(
      200,
    );
    // Not at its edge either, where it has nothing left to scroll.
    await wide.evaluate((element) => {
      element.scrollLeft = 0;
    });
    await drag(page, from, { x: 250 });
    await expect(panel).toHaveCSS('transform', 'none');
    await expect(panel).toBeVisible();
  });
});

base.describe('on a computer', () => {
  base.use({
    viewport: { width: 1280, height: 800 },
    hasTouch: false,
    isMobile: false,
  });

  base('a mouse still selects text', async ({ page }) => {
    await page.goto(`${applicationUrl}/tests/fixtures/touch-gestures.html`);
    await page.getByRole('button', { name: 'Open right' }).click();
    const panel = page.getByRole('dialog', { name: 'Panel right' });
    await opened(panel);
    const box = (await panel.getByText('Plain text').boundingBox())!;
    await page.mouse.move(box.x + 26, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + 160, box.y + 8, { steps: 8 });
    expect(await page.evaluate(() => String(getSelection()))).not.toBe('');
    await expect(panel).toHaveCSS('transform', 'none');
    await page.mouse.up();
    await expect(panel).toBeVisible();
  });
});
