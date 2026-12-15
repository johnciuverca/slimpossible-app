import { expect, test } from '@playwright/test'

for (const width of [1280, 390]) {
  test(`approved Dashboard composition, personal trend and Profile at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => {
      const ago = (days: number) =>
        new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
      localStorage.setItem(
        'slimpossible.local.personal-weigh-ins',
        JSON.stringify([
          ...[0, 3, 9, 20, 60].map((days, index) => ({
            id: `synthetic-visual-${index}`,
            userId: 'user-alex',
            date: ago(days),
            weightKg: [105.2, 104.1, 103.2, 102.1, 80.3][index],
            sharedChallengeIds: [],
            note: 'Synthetic design test',
          })),
        ]),
      )
    })
    await page.goto(
      '/e2e/fixtures/dashboard-workspace-harness.html?path=%2Fdashboard',
    )
    await expect(
      page.getByRole('button', { name: 'Record weight', exact: true }),
    ).toBeEnabled()
    await expect(page.getByRole('region', { name: 'About you' })).toHaveCount(0)
    for (const action of ['Record weight', 'Invite people', 'Join challenge'])
      await expect(
        page.getByRole('button', { name: action, exact: true }),
      ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Create challenge', exact: true }),
    ).toBeVisible()
    await page.screenshot({
      path: test.info().outputPath(`dashboard-overview-${width}.png`),
      fullPage: true,
    })
    await page
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Weigh-ins', exact: true })
      .click()
    await expect(
      page.getByRole('list', { name: 'Personal weigh-in history' }),
    ).toBeVisible()
    await expect(
      page.getByRole('img', { name: /^Personal weight history chart/ }),
    ).toHaveCount(0)
    await page
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Overview', exact: true })
      .click()
    await expect(
      page.getByRole('table', { name: 'Your saved personal weigh-ins' }),
    ).toHaveCount(0)
    const chart = page.getByRole('img', {
      name: /^Personal weight history chart/,
    })
    await expect(
      chart.locator(
        'circle[data-point-kind]:not([data-point-kind="estimated"])[data-date]',
      ),
    ).toHaveCount(5)
    await expect(chart.locator('[data-chart-trend]')).not.toHaveCount(0)
    await expect(chart.locator('[data-chart-reference]')).toHaveCount(0)
    await expect(chart.locator('[data-chart-trend]').first()).toHaveAttribute(
      'opacity',
      '0.32',
    )
    await expect(
      chart.locator('[data-chart-trend]').first(),
    ).not.toHaveAttribute('stroke-dasharray')
    const dataLineColor = await chart
      .locator('path[data-chart-series-id="personal-history"]')
      .first()
      .getAttribute('stroke')
    await expect(chart.locator('[data-chart-trend]').first()).toHaveAttribute(
      'stroke',
      dataLineColor!,
    )
    const mappedTrend = await chart
      .locator('[data-chart-trend]')
      .evaluateAll((segments) =>
        segments.map((line) => ({
          x1: line.getAttribute('x1'),
          x2: line.getAttribute('x2'),
          y1: line.getAttribute('y1'),
          y2: line.getAttribute('y2'),
        })),
      )
    expect(mappedTrend.length).toBeGreaterThan(1)
    for (let index = 1; index < mappedTrend.length; index++) {
      expect(mappedTrend[index].x1).toBe(mappedTrend[index - 1].x2)
      expect(mappedTrend[index].y1).toBe(mappedTrend[index - 1].y2)
    }
    await expect(chart.locator('.chart-legend')).toHaveCount(0)
    await expect(chart).toHaveAccessibleDescription(
      /The trend uses only saved records/,
    )
    await expect(chart.locator('.chart-value')).toHaveCount(2)
    await expect(chart).toHaveAttribute(
      'viewBox',
      width <= 600 ? '0 0 320 266' : /^0 0 \d+ 320$/,
    )
    const firstPoint = chart
      .locator('circle[data-point-kind="recorded"][data-value="80.3"]')
      .first()
    await firstPoint.hover()
    const pointTooltip = page.getByRole('tooltip')
    await expect(pointTooltip).toBeVisible()
    await expect(pointTooltip).toHaveText(
      /Recorded — \d{2}\.\d{2}\.\d{4}: 80\.3 kg/,
    )
    await expect(pointTooltip.locator('..')).toHaveClass(/bg-panel/)
    await firstPoint.focus()
    await expect(firstPoint).toHaveAttribute(
      'aria-describedby',
      await pointTooltip.getAttribute('id'),
    )
    await page.keyboard.press('Escape')
    await expect(pointTooltip).toHaveCount(0)
    if (width <= 600) {
      await firstPoint.dispatchEvent('pointerdown', { pointerType: 'touch' })
      await expect(pointTooltip).toBeVisible()
      await expect(pointTooltip).toHaveText(
        /Recorded — \d{2}\.\d{2}\.\d{4}: 80\.3 kg/,
      )
      await page.keyboard.press('Escape')
    }
    for (const label of await chart.locator('.chart-value').all())
      await expect(label).toHaveAttribute(
        'font-size',
        width <= 600 ? '11' : '12.5',
      )
    const yTicks = await chart
      .locator('[data-chart-tick]')
      .evaluateAll((ticks) =>
        ticks.map((tick) => Number(tick.getAttribute('data-chart-tick'))),
      )
    expect(yTicks.every((tick) => tick % 5 === 0)).toBe(true)
    await expect(chart.locator('[data-chart-minor-tick]')).not.toHaveCount(0)
    await expect(chart.locator('[data-chart-date-tick]').first()).toHaveCSS(
      'font-size',
      '11.9px',
    )
    await expect(page.getByText('Weight (kg)', { exact: true })).toHaveCount(1)
    await chart.screenshot({
      path: test.info().outputPath('personal-chart-narrow-preview.png'),
    })
    const dateControls = page.getByRole('group', {
      name: 'Chart date range controls',
    })
    await expect(dateControls).toBeVisible()
    const chartHeading = dateControls.getByRole('heading', {
      name: 'Your personal trend',
    })
    await expect(chartHeading).toBeVisible()
    const chartHeadingBox = await chartHeading.boundingBox()
    const quickRangesBox = await dateControls
      .getByRole('group', { name: 'Quick date ranges' })
      .boundingBox()
    const chartBox = await chart.boundingBox()
    const chartCardBox = await chart
      .locator('xpath=ancestor::section[1]')
      .boundingBox()
    expect(chartHeadingBox).not.toBeNull()
    expect(quickRangesBox).not.toBeNull()
    expect(chartBox).not.toBeNull()
    expect(chartCardBox).not.toBeNull()
    if (width <= 600) {
      expect(chartHeadingBox!.y).toBeLessThan(quickRangesBox!.y)
      expect(quickRangesBox!.x).toBeGreaterThanOrEqual(chartCardBox!.x)
      expect(quickRangesBox!.x + quickRangesBox!.width).toBeLessThanOrEqual(
        chartCardBox!.x + chartCardBox!.width,
      )
      const presetButtons = await dateControls
        .getByRole('button')
        .evaluateAll((buttons) =>
          buttons.map((button) => button.getBoundingClientRect().y),
        )
      expect(
        Math.max(...presetButtons) - Math.min(...presetButtons),
      ).toBeLessThan(1)
    } else {
      expect(chartHeadingBox!.y + chartHeadingBox!.height / 2).toBeCloseTo(
        quickRangesBox!.y + quickRangesBox!.height / 2,
        0,
      )
      expect(chartHeadingBox!.x).toBeLessThan(quickRangesBox!.x)
      expect(quickRangesBox!.x + quickRangesBox!.width).toBeLessThanOrEqual(
        chartCardBox!.x + chartCardBox!.width,
      )
    }
    for (const name of [
      'Show last 1 week',
      'Show last 2 weeks',
      'Show last 1 month',
      'Show last 3 months',
      'Show all dates',
    ])
      await expect(dateControls.getByRole('button', { name })).toBeVisible()
    const sliderTrack = page.getByRole('group', {
      name: 'Adjust visible date range',
    })
    await expect(sliderTrack.getByRole('slider')).toHaveCount(2)
    const sliderHandles = await sliderTrack.getByRole('slider').all()
    for (const handle of sliderHandles) {
      const handleBox = await handle.boundingBox()
      expect(handleBox).not.toBeNull()
      expect(handleBox!.width).toBeGreaterThanOrEqual(width <= 600 ? 44 : 28)
      expect(handleBox!.x).toBeGreaterThanOrEqual(chartCardBox!.x)
      expect(handleBox!.x + handleBox!.width).toBeLessThanOrEqual(
        chartCardBox!.x + chartCardBox!.width,
      )
    }
    await dateControls
      .getByRole('button', { name: 'Show last 1 month' })
      .click()
    await expect(
      chart.locator(
        'circle[data-point-kind]:not([data-point-kind="estimated"])[data-date]',
      ),
    ).toHaveCount(4)
    const recentTicks = await chart
      .locator('[data-chart-tick]')
      .evaluateAll((ticks) =>
        ticks.map((tick) => Number(tick.getAttribute('data-chart-tick'))),
      )
    expect(recentTicks.every((tick) => tick % 5 === 0)).toBe(true)
    await expect(chart.locator('[data-chart-minor-tick]')).not.toHaveCount(0)
    const startSlider = sliderTrack.getByRole('slider', {
      name: 'Visible range start',
    })
    const originalStart = await startSlider.getAttribute('aria-valuetext')
    await startSlider.focus()
    await page.keyboard.press('ArrowRight')
    await expect(startSlider).not.toHaveAttribute(
      'aria-valuetext',
      originalStart!,
    )
    await dateControls.getByRole('button', { name: 'Show all dates' }).click()
    await expect(
      chart.locator(
        'circle[data-point-kind]:not([data-point-kind="estimated"])[data-date]',
      ),
    ).toHaveCount(5)
    const endSlider = sliderTrack.getByRole('slider', {
      name: 'Visible range end',
    })
    const originalEnd = await endSlider.getAttribute('aria-valuetext')
    await endSlider.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(endSlider).not.toHaveAttribute('aria-valuetext', originalEnd!)
    await expect(
      chart.locator(
        'circle[data-point-kind]:not([data-point-kind="estimated"])[data-date]',
      ),
    ).toHaveCount(4)
    await chart.scrollIntoViewIfNeeded()
    const chartBottomBox = await chart.boundingBox()
    const sliderBox = await sliderTrack.boundingBox()
    expect(sliderBox).not.toBeNull()
    expect(chartBottomBox).not.toBeNull()
    expect(sliderBox!.y).toBeGreaterThan(
      chartBottomBox!.y + chartBottomBox!.height - 1,
    )
    await dateControls.getByRole('button', { name: 'Show all dates' }).click()
    await expect(
      chart.locator(
        'circle[data-point-kind]:not([data-point-kind="estimated"])[data-date]',
      ),
    ).toHaveCount(5)
    await expect(
      dateControls.getByRole('button', { name: 'Show all dates' }),
    ).toHaveAttribute('aria-pressed', 'true')
    const selectedAll = dateControls.getByRole('button', {
      name: 'Show all dates',
    })
    await expect(selectedAll).toBeDisabled()
    await expect(selectedAll).toHaveCSS('opacity', '1')
    const selectedSegment =
      width < 640
        ? selectedAll.locator('.group-overview-range-label')
        : selectedAll
    if (width < 640) {
      await expect(selectedAll).toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)',
      )
      expect(
        await dateControls
          .getByRole('group', { name: 'Quick date ranges' })
          .evaluate(
            (element) => getComputedStyle(element, '::before').borderTopColor,
          ),
      ).toBe('rgb(53, 67, 83)')
    } else {
      await expect(selectedAll).toHaveCSS('border-color', 'rgb(49, 219, 176)')
    }
    await expect(selectedSegment).toHaveCSS(
      'background-color',
      'rgb(20, 84, 71)',
    )
    await expect(selectedSegment).toHaveCSS('color', 'rgb(241, 255, 251)')
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    await page.screenshot({
      path: test.info().outputPath(`dashboard-progress-${width}.png`),
      fullPage: true,
    })
    const account = page.getByLabel(
      'Profile and account for Synthetic account',
      {
        exact: true,
      },
    )
    await account.click()
    await page.getByRole('button', { name: 'Profile', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Profile' })).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Close Profile' }),
    ).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(account).toBeFocused()

    await expect(
      chart.locator(
        'circle[data-point-kind]:not([data-point-kind="estimated"])[data-date]',
      ),
    ).toHaveCount(5)
  })
}
