import { expect, test } from '@playwright/test'

test.use({
  viewport: { width: 430, height: 932 },
  isMobile: true,
  hasTouch: true,
})

test('Group Charts supports pinch, pan, scrolling, point taps and keyboard reset', async ({
  page,
}) => {
  await page.goto('/e2e/fixtures/group-chart-harness.html?view=charts&gestures')
  const plot = page.locator('svg[data-chart-plot-left]')
  await plot.scrollIntoViewIfNeeded()
  const box = (await plot.boundingBox())!
  const start = page.getByRole('slider', { name: 'Visible range start' })
  const end = page.getByRole('slider', { name: 'Visible range end' })
  const read = async () => ({
    start: Number(await start.getAttribute('aria-valuenow')),
    end: Number(await end.getAttribute('aria-valuenow')),
  })
  const all = await read()
  const client = await page.context().newCDPSession(page)
  const centerX = Math.round(box.x + box.width / 2)
  const centerY = Math.round(box.y + box.height * 0.65)
  const touch = (x: number, y: number, id = 1) => ({ x, y, id })
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      touch(centerX - 40, centerY),
      touch(centerX + 40, centerY, 2),
    ],
  })
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      touch(centerX - 95, centerY),
      touch(centerX + 95, centerY, 2),
    ],
  })
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  const reset = page.getByRole('button', { name: 'Reset zoom' })
  await expect(reset).toBeVisible()
  const zoomed = await read()
  expect(zoomed.end - zoomed.start).toBeLessThan(all.end - all.start)

  const swipe = async (x: number, y: number) => {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [touch(centerX, centerY)],
    })
    for (const fraction of [0.25, 0.5, 0.75, 1]) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [touch(centerX + x * fraction, centerY + y * fraction)],
      })
    }
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
  }
  await swipe(70, 0)
  const panned = await read()
  expect(panned.start).toBeLessThan(zoomed.start)
  expect(panned.end - panned.start).toBe(zoomed.end - zoomed.start)

  const scroll = await page.evaluate(() => window.scrollY)
  await swipe(0, -160)
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(scroll)
  expect(await read()).toEqual(panned)

  await reset.tap()
  expect(await read()).toEqual(all)
  await expect(reset).toHaveCount(0)
  await page.getByRole('button', { name: 'Show last 2 weeks' }).tap()
  expect((await read()).end - (await read()).start).toBe(13)
  await start.press('ArrowRight')
  expect((await read()).end - (await read()).start).toBe(12)
  await reset.press('Enter')
  expect(await read()).toEqual(all)

  await plot
    .locator('[data-point-kind="recorded"][data-date="2026-10-30"]')
    .tap()
  await expect(page.getByRole('tooltip')).toContainText(
    /Recorded 30\.10\.2026: 84\.1 kg/,
  )
  // Adjacent hit circles overlap. Tap the point's screen coordinates so the
  // chart's nearest-point logic can resolve the intended marker.
  const estimated = plot.locator(
    '[data-point-kind="estimated"][data-date="2026-10-28"]',
  )
  const estimateBox = (await estimated.boundingBox())!
  await page.touchscreen.tap(
    estimateBox.x + estimateBox.width / 2,
    estimateBox.y + estimateBox.height / 2,
  )
  await expect(page.getByRole('tooltip')).toContainText(
    /Estimated 28\.10\.2026: 84\.3 kg/,
  )

  const weekly = plot.locator('[data-weekly-summary]').first()
  await weekly.tap()
  await expect(page.getByRole('tooltip')).toContainText(/Weekly average .* kg/)
  await expect(page.getByRole('button', { name: 'Expand week' })).toBeVisible()
  await page.getByRole('button', { name: 'Expand week' }).tap()
  await expect(
    page.getByRole('button', { name: 'Back to weekly averages' }),
  ).toBeVisible()

  await page.goto(
    '/e2e/fixtures/group-chart-harness.html?view=overview&gestures',
  )
  await expect(plot).not.toHaveCSS('touch-action', 'pan-y')
})
