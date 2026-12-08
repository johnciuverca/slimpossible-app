import { expect, test } from '@playwright/test'

test.use({
  viewport: { width: 430, height: 932 },
  isMobile: true,
  hasTouch: true,
  timezoneId: 'UTC',
})

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-30T12:00:00Z'))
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

  const weekly = plot.locator('[data-point-kind="weekly-summary"]').first()
  await weekly.tap()
  await expect(page.getByRole('tooltip')).toContainText(/Weekly average .* kg/)
  await expect(page.getByRole('button', { name: 'Expand week' })).toBeVisible()
  await page.getByRole('button', { name: 'Expand week' }).tap()
  await expect(
    page.getByRole('button', { name: 'Collapse history' }),
  ).toBeVisible()

  await page.goto(
    '/e2e/fixtures/group-chart-harness.html?view=overview&gestures',
  )
  await expect(page.locator('[data-chart-touch-surface]')).toHaveCount(0)
})

test('plot claims two touches and leaves vertical and outside gestures to Safari', async ({
  page,
}) => {
  await page.goto('/e2e/fixtures/group-chart-harness.html?view=charts&gestures')
  const plot = page.locator('svg[data-chart-plot-left]')
  const surface = page.locator('[data-chart-touch-surface]')
  await expect(surface).toHaveCSS('touch-action', 'pan-y')
  await expect(surface.locator('svg[data-chart-plot-left]')).toBeVisible()
  const cancellations = await plot.evaluate((element) => {
    const wrapper = element.closest('[data-chart-touch-surface]')!
    const rect = element.getBoundingClientRect()
    const outside = document.querySelector('main > p')!
    function contact(
      identifier: number,
      x: number,
      y: number,
      target = element,
    ) {
      return {
        identifier,
        target,
        clientX: rect.left + x,
        clientY: rect.top + y,
      }
    }
    function send(
      target: Element,
      type: string,
      touches: ReturnType<typeof contact>[],
    ) {
      // Desktop WebKit does not expose a constructible Touch. This verifies
      // our listener contract, while the Chromium case sends browser input.
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'touches', { value: touches })
      return !target.dispatchEvent(event)
    }
    const first = contact(1, 120, 110, wrapper)
    const second = contact(2, 200, 110)
    const outsideContact = contact(2, 200, 110, outside)
    const singleStart = send(wrapper, 'touchstart', [first])
    const verticalMove = send(element, 'touchmove', [contact(1, 121, 145)])
    send(element, 'touchcancel', [])
    const outsideStart = send(outside, 'touchstart', [outsideContact])
    const mixedStart = send(element, 'touchstart', [first, outsideContact])
    send(element, 'touchcancel', [])
    const secondStart = send(element, 'touchstart', [first, second])
    const safariGesture = !document.dispatchEvent(
      new Event('gesturestart', { bubbles: true, cancelable: true }),
    )
    const pinchMove = send(element, 'touchmove', [
      contact(1, 65, 110),
      contact(2, 255, 110),
    ])
    send(element, 'touchend', [])
    const safariOutside = !outside.dispatchEvent(
      new Event('gesturechange', { bubbles: true, cancelable: true }),
    )
    return {
      singleStart,
      verticalMove,
      outsideStart,
      mixedStart,
      secondStart,
      safariGesture,
      safariOutside,
      pinchMove,
    }
  })
  expect(cancellations).toEqual({
    singleStart: false,
    verticalMove: false,
    outsideStart: false,
    mixedStart: false,
    secondStart: true,
    safariGesture: true,
    safariOutside: false,
    pinchMove: true,
  })
  await expect(page.getByRole('button', { name: 'Reset zoom' })).toBeVisible()
})

test('pinch settles around a date boundary and keeps the final input', async ({
  page,
}) => {
  await page.goto('/e2e/fixtures/group-chart-harness.html?view=charts&gestures')
  const plot = page.locator('svg[data-chart-plot-left]')
  const spans = await plot.evaluate(async (element) => {
    const rect = element.getBoundingClientRect()
    const readSpan = () => {
      const start = document.querySelector('[aria-label="Visible range start"]')
      const end = document.querySelector('[aria-label="Visible range end"]')
      return (
        Number(end?.getAttribute('aria-valuenow')) -
        Number(start?.getAttribute('aria-valuenow'))
      )
    }
    const before = readSpan()
    function send(type: string, separation: number) {
      const event = new Event(type, { bubbles: true, cancelable: true })
      const touches =
        type === 'touchend'
          ? []
          : [-1, 1].map((side, identifier) => ({
              identifier,
              target: element,
              clientX: rect.left + rect.width / 2 + (side * separation) / 2,
              clientY: rect.top + 110,
            }))
      Object.defineProperty(event, 'touches', { value: touches })
      element.dispatchEvent(event)
    }
    const frame = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
    send('touchstart', 80)
    send('touchmove', (80 * before) / 40)
    send('touchmove', (80 * before) / 35.4)
    const beforeFrame = readSpan()
    await frame()
    const settled = readSpan()
    send('touchmove', (80 * before) / 35.6)
    await frame()
    const jitter = readSpan()
    send('touchmove', (80 * before) / 35.9)
    send('touchend', 0)
    await frame()
    const final = readSpan()
    return { beforeFrame, before, settled, jitter, final }
  })
  expect(spans).toEqual({
    before: 59,
    beforeFrame: 59,
    settled: 35,
    jitter: 35,
    final: 36,
  })
})

test('phone Charts expands monthly squares into weekly circles and daily points', async ({
  page,
}) => {
  const fixture = '/e2e/fixtures/group-chart-harness.html?view=charts&gestures'
  await page.goto(fixture)
  const plot = page.locator('svg[data-chart-plot-left]')
  const month = plot.getByRole('button', {
    name: /Monthly average.*01\.09\.2026.*27\.09\.2026/,
  })
  const square = plot.locator('rect[data-visual-marker="monthly"]')
  await expect(square).toHaveCount(1)
  await expect(square).toHaveAttribute('rx', '3')
  await expect(square).toHaveAttribute(
    'fill',
    (await square.getAttribute('stroke'))!,
  )
  const squareBounds = (await square.boundingBox())!
  const weeklyCircle = plot
    .locator('circle[data-visual-marker="weekly"]')
    .first()
  const circleBounds = (await weeklyCircle.boundingBox())!
  expect(squareBounds.width).toBeCloseTo(circleBounds.width, 1)
  expect(squareBounds.height).toBeCloseTo(circleBounds.height, 1)
  expect((await month.boundingBox())!.width).toBeGreaterThanOrEqual(44)
  await expect(plot.locator('text[data-chart-series-id]')).toHaveCount(0)
  await expect
    .poll(() => plot.locator('[data-chart-date-tick]').count())
    .toBeLessThanOrEqual(4)
  await month.tap()
  await expect(page.getByRole('tooltip')).toContainText('Monthly average')
  await page.getByRole('button', { name: 'Expand month' }).tap()
  await expect(month).toHaveCount(0)
  const week = plot.getByRole('button', {
    name: /Weekly average.*01\.09\.2026.*06\.09\.2026/,
  })
  await week.press('Enter')
  const expandWeek = page.getByRole('button', { name: 'Expand week' })
  await expect(expandWeek).toBeFocused()
  await expandWeek.press('Enter')
  await expect(
    plot.getByRole('button', { name: /Recorded weight.*01\.09\.2026/ }),
  ).toBeFocused()
  await expect(
    plot.locator('[data-point-kind="recorded"][data-date="2026-09-01"]'),
  ).toHaveCount(1)
  await page.getByRole('button', { name: 'Collapse history' }).click()
  await expect(month).toBeVisible()
  await page.getByRole('tab', { name: 'Synthetic Alex' }).press('Enter')
  await expect(plot.locator('text[data-chart-series-id]').first()).toBeVisible()
  await page.setViewportSize({ width: 1200, height: 900 })
  await expect(plot.locator('rect[data-visual-marker="monthly"]')).toHaveCount(
    0,
  )
  await expect(
    plot.locator('circle[data-visual-marker="weekly"]').first(),
  ).toBeVisible()
})

test('sparse recent history keeps both range handles inside the mobile plot card', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-11-07T12:00:00Z'))
  await page.goto('/e2e/fixtures/group-chart-harness.html?view=charts&gestures')
  const plot = page.locator('svg[data-chart-plot-left]')
  await expect(plot.locator('rect[data-visual-marker="monthly"]')).toHaveCount(
    2,
  )
  const end = page.getByRole('slider', { name: 'Visible range end' })
  await expect(end).toHaveCSS('left', /px$/)
  const track = page.getByRole('group', { name: 'Adjust visible date range' })
  const bounds = (await track.boundingBox())!
  const handle = (await end.boundingBox())!
  expect(handle.x + handle.width / 2).toBeCloseTo(bounds.x + bounds.width, 0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    430,
  )
})

for (const width of [430, 1280, 1920]) {
  test.describe(`calendar chart at ${width}px`, () => {
    test.use({
      viewport: { width, height: 932 },
      isMobile: width <= 600,
      hasTouch: width <= 600,
    })
    test(`calendar weeks keep estimate-only and mixed history continuous across December rollover at ${width}px`, async ({
      page,
    }) => {
      await page.clock.setFixedTime(new Date('2026-12-06T22:30:00Z'))
      await page.goto(
        '/e2e/fixtures/group-chart-harness.html?view=charts&gestures&calendar',
      )
      const plot = page.locator('svg[data-chart-plot-left]')
      if (width <= 600) {
        const monthly = plot.getByRole('button', {
          name: /Monthly average.*15\.11\.2026.*29\.11\.2026/,
        })
        await monthly.press('Enter')
        await page.getByRole('button', { name: 'Expand month' }).press('Enter')
      } else {
        await expect(
          plot.locator('[data-visual-marker="monthly"]'),
        ).toHaveCount(0)
      }
      const estimatedWeek = plot.getByRole('button', {
        name: /^Weekly average 86 kg.*16\.11\.2026.*22\.11\.2026/,
      })
      const estimatedMarker = estimatedWeek
        .locator('..')
        .locator('[data-visual-marker="weekly"]')
      await expect(estimatedMarker).toHaveAttribute(
        'fill',
        (await estimatedMarker.getAttribute('stroke'))!,
      )
      await estimatedWeek.press('Enter')
      await expect(page.getByRole('tooltip')).toContainText(
        'Weekly average 86 kg',
      )
      await page.getByRole('button', { name: 'Expand week' }).press('Enter')
      await expect(
        plot.locator(
          '[data-series-id="one"][data-point-kind="estimated"][data-date="2026-11-16"]',
        ),
      ).toBeFocused()
      await expect(
        plot.locator(
          '[data-series-id="one"][data-point-kind="estimated"][data-date^="2026-11-2"]',
        ),
      ).not.toHaveCount(0)

      const mixed = plot.getByRole('button', {
        name: /Weekly average 73 kg.*30\.11\.2026.*06\.12\.2026/,
      })
      await mixed.press('Enter')
      await page.getByRole('button', { name: 'Expand week' }).press('Enter')
      for (const date of ['2026-11-30', '2026-12-01']) {
        const daily = plot.locator(
          `[data-series-id="one"][data-point-kind="estimated"][data-date="${date}"]`,
        )
        await expect(daily).toHaveCount(1)
        await expect(daily).toHaveAccessibleName(/^Estimated weight/)
        await expect(
          daily.locator('..').locator('[data-visual-marker="daily"]'),
        ).toHaveAttribute('fill', 'var(--color-panel, white)')
      }
      await expect(
        plot.locator(
          '[data-series-id="one"][data-point-kind="recorded"][data-date="2026-12-07"]',
        ),
      ).toHaveCount(1)
      await expect(
        plot.locator('[data-series-id="two"][data-point-kind="estimated"]'),
      ).toHaveCount(1)
      await expect(
        plot.locator('[data-series-id="two"][data-point-kind="estimated"]'),
      ).toHaveAttribute('data-date', '2026-12-02')
      await expect(
        plot.locator('[data-series-id="two"][data-point-kind="estimated"]'),
      ).toHaveAttribute('data-value', '51')
      const counts = await plot.evaluate((svg) => {
        const points = svg.querySelectorAll(
          'circle[data-chart-point][data-series-id="one"]',
        ).length
        const connections = svg.querySelectorAll(
          'path[data-chart-series-id="one"][data-series$="-connection"]',
        ).length
        return { points, connections }
      })
      expect(counts.connections).toBe(counts.points - 1)
      await expect(
        plot.locator(
          'path[data-chart-series-id][data-series$="-connection"][stroke-dasharray]',
        ),
      ).toHaveCount(0)
      await expect(
        page.getByRole('slider', { name: 'Visible range end' }),
      ).toHaveAttribute('aria-valuetext', '07.12.2026')
      await page
        .getByRole('button', {
          name: width <= 600 ? 'Collapse history' : 'Back to weekly averages',
        })
        .click()
      await page.getByRole('button', { name: 'Show last 1 week' }).click()
      const clipped = plot.getByRole('button', {
        name: /Weekly average 73 kg.*01\.12\.2026.*06\.12\.2026/,
      })
      await expect(clipped).toBeVisible()
      await expect(plot.locator('[data-date="2026-11-30"]')).toHaveCount(0)

      await page.clock.setFixedTime(new Date('2026-12-08T12:00:00Z'))
      await page.reload()
      await expect(
        page.getByRole('slider', { name: 'Visible range end' }),
      ).toHaveAttribute('aria-valuetext', '08.12.2026')
      await expect(
        plot.locator('[data-series-id="one"][data-date="2026-12-08"]'),
      ).toHaveCount(0)
      await expect(
        plot.locator(
          '[data-series-id="one"][data-point-kind="recorded"][data-date="2026-12-07"]',
        ),
      ).toBeVisible()
    })
  })
}
