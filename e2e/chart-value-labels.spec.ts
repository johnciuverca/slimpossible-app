import { expect, test } from '@playwright/test'

for (const width of [1280, 390]) {
  test(`labels only the Dashboard range extremes and keeps labels inside the plot at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => {
      const today = new Date()
      const currentMonday = new Date(
        Date.UTC(
          today.getUTCFullYear(),
          today.getUTCMonth(),
          today.getUTCDate(),
        ),
      )
      currentMonday.setUTCDate(
        currentMonday.getUTCDate() - ((currentMonday.getUTCDay() + 6) % 7),
      )
      currentMonday.setUTCDate(currentMonday.getUTCDate() - 14)
      const olderWeekDates = [1, 2, 3].map((offset) => {
        const date = new Date(currentMonday)
        date.setUTCDate(date.getUTCDate() + offset)
        return date.toISOString().slice(0, 10)
      })
      const dates = [...olderWeekDates, today.toISOString().slice(0, 10)]
      localStorage.setItem(
        'slimpossible.local.personal-weigh-ins',
        JSON.stringify(
          dates.map((date, index) => ({
            id: `synthetic-chart-label-${index}`,
            userId: 'user-alex',
            date,
            weightKg: index === 3 ? 85 : 90,
            sharedChallengeIds: [],
            note: 'Synthetic label-layout test',
          })),
        ),
      )
    })
    await page.goto(
      '/e2e/fixtures/dashboard-workspace-harness.html?path=%2Fdashboard%3Ftab%3Dprogress',
    )

    const chart = page.getByRole('img', {
      name: /^Personal weight history chart/,
    })
    await expect(
      chart.locator('circle[data-point-kind="recorded"][data-chart-point]'),
    ).toHaveCount(1)
    await expect(chart).toHaveAccessibleName(/4 saved weigh-ins/)
    await expect(
      chart.locator('circle[data-point-kind="weekly-summary"]'),
    ).not.toHaveCount(0)
    await expect(chart.locator('.chart-value')).toHaveCount(2)
    const labels = await chart.locator('.chart-value').evaluateAll((elements) =>
      elements.map((element) => {
        const bounds = (element as SVGTextElement).getBBox()
        return {
          date: element.getAttribute('data-date'),
          x: Number(element.getAttribute('x')),
          y: Number(element.getAttribute('y')),
          anchor: element.getAttribute('text-anchor'),
          value: Number(element.getAttribute('data-value')),
          left: bounds.x,
          right: bounds.x + bounds.width,
        }
      }),
    )
    const points = await chart
      .locator(
        'circle[data-point-kind]:not([data-point-kind="estimated"])[data-chart-point]',
      )
      .evaluateAll((elements) =>
        elements.map((element) => ({
          date: element.getAttribute('data-date'),
          x: Number(element.getAttribute('cx')),
          y: Number(element.getAttribute('cy')),
          value: Number(element.getAttribute('data-value')),
        })),
      )

    const minValue = Math.min(...points.map((point) => point.value))
    const maxValue = Math.max(...points.map((point) => point.value))
    expect(labels.map((label) => label.value)).toEqual([maxValue, minValue])
    expect(labels.map((label) => label.date)).toEqual([
      points.find((point) => point.value === maxValue)!.date,
      points.find((point) => point.value === minValue)!.date,
    ])
    for (const label of labels) {
      const point = points.find((candidate) => candidate.date === label.date)
      expect(point).toBeDefined()
      expect(label.anchor).toBe('middle')
      expect(label.y).toBeLessThan(point!.y)
      expect(label.y).toBeGreaterThan(0)
      const plotLeft = Number(await chart.getAttribute('data-chart-plot-left'))
      const plotRight = Number(
        await chart.getAttribute('data-chart-plot-right'),
      )
      expect(label.left).toBeGreaterThanOrEqual(plotLeft)
      expect(label.right).toBeLessThanOrEqual(plotRight)
    }
    await chart.screenshot({
      path: test.info().outputPath(`chart-value-labels-${width}px.png`),
    })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
  })
}
