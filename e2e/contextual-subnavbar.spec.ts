import { expect, test } from '@playwright/test'

const fixture = (path = '/dashboard') =>
  `/e2e/fixtures/personal-dashboard-harness.html?${new URLSearchParams({ scenario: 'tabs', path })}`

for (const width of [1280, 320]) {
  test(`contextual navigation selects content, preserves drafts and supports keyboard at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(fixture())
    const sections = page.getByRole('navigation', {
      name: 'Dashboard sections',
    })
    const overview = sections.getByRole('link', {
      name: 'Overview',
      exact: true,
    })
    await overview.focus()
    await page.keyboard.press('Enter')
    await expect(overview).toHaveAttribute('aria-current', 'page')
    await expect(page.getByText('Latest weight')).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Your personal trend' }),
    ).toBeVisible()
    await expect(
      page.getByRole('img', { name: /^Personal weight history chart/ }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Fixture back' }).click()
    await expect(overview).toHaveAttribute('aria-current', 'page')
    await page.getByRole('button', { name: 'Fixture forward' }).click()
    await expect(overview).toHaveAttribute('aria-current', 'page')
    await sections.getByRole('link', { name: 'Weigh-ins' }).click()
    await expect(
      page.getByRole('link', { name: 'Dashboard', exact: true }),
    ).toHaveAttribute('aria-current', 'page')
    const input = page.getByLabel('Weight in kg', { exact: true }).first()
    await input.fill('83.2')
    await overview.click()
    await expect(
      page.getByRole('dialog', { name: 'Discard unsaved input?' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Stay', exact: true }).click()
    await expect(input).toHaveValue('83.2')
    await overview.click()
    await page.getByRole('button', { name: 'Discard and leave' }).click()
    await expect(overview).toHaveAttribute('aria-current', 'page')
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    await page.screenshot({
      path: test.info().outputPath(`contextual-${width}.png`),
      fullPage: true,
    })
    await page.goto(fixture('/dashboard?tab=progress&source=direct'))
    await page.reload()
    await expect(overview).toHaveAttribute('aria-current', 'page')
    await expect(
      page.getByRole('img', { name: /^Personal weight history chart/ }),
    ).toBeVisible()
    await expect(page.getByTestId('fixture-route')).toHaveText(
      '/dashboard?tab=progress&source=direct',
    )
    await expect(
      page.getByText('Other member private note must never render'),
    ).toHaveCount(0)
    await page.goto(fixture('/dashboard?tab=overview#personal-history'))
    await expect(page.getByTestId('fixture-route')).toHaveText('/weigh-ins')
    await expect(
      sections.getByRole('link', { name: 'Weigh-ins' }),
    ).toHaveAttribute('aria-current', 'page')
  })

  test(`selected Dashboard and Group tabs use the dropdown frame at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })

    for (const [path, name] of [
      ['/dashboard', 'Dashboard sections'],
      ['/group', 'Group sections'],
    ]) {
      await page.goto(fixture(path))
      const sections = page.getByRole('navigation', { name })
      const active = sections.locator('a[aria-current="page"]')
      const groupTrigger = page.locator('.group-switcher-trigger')
      await expect(active).toHaveCount(1)
      await expect(groupTrigger).toBeVisible()
      const geometry = await page.evaluate(() => {
        const nav = document.querySelector('.contextual-subnav')!
        const scroll = nav.querySelector('.contextual-subnav-scroll')!
        const selected = nav.querySelector('a[aria-current="page"]')!
        const main = document.querySelector('.app-shell-main')!
        const mainStyle = getComputedStyle(main)
        const navRect = nav.getBoundingClientRect()
        const scrollRect = scroll.getBoundingClientRect()
        const selectedRect = selected.getBoundingClientRect()
        const mainRect = main.getBoundingClientRect()
        const scrollStyle = getComputedStyle(scroll)
        return {
          navHeight: navRect.height,
          scrollHeight: scrollRect.height,
          activeHeight: selectedRect.height,
          activeLeft: selectedRect.left,
          activeTop: selectedRect.top,
          scrollTop: scrollRect.top,
          scrollPaddingTop: Number.parseFloat(scrollStyle.paddingTop),
          scrollPaddingBottom: Number.parseFloat(scrollStyle.paddingBottom),
          contentLeft: mainRect.left + Number.parseFloat(mainStyle.paddingLeft),
        }
      })
      expect(geometry.activeHeight).toBe(44)
      expect(geometry.scrollHeight - geometry.activeHeight).toBe(12)
      expect(geometry.activeTop - geometry.scrollTop).toBe(
        geometry.scrollPaddingTop,
      )
      expect(geometry.activeTop - geometry.scrollTop).toBe(6)
      expect(geometry.scrollPaddingBottom).toBe(6)
      expect(geometry.activeLeft).toBeCloseTo(geometry.contentLeft, 0)
      expect(geometry.navHeight).toBeGreaterThanOrEqual(57)
      await sections.screenshot({
        path: test
          .info()
          .outputPath(
            `subnav-${name.startsWith('Group') ? 'group' : 'dashboard'}-${width}.png`,
          ),
      })
      const activeStyle = await active.evaluate((element) => {
        const style = getComputedStyle(element)
        const rect = element.getBoundingClientRect()
        return {
          radius: style.borderTopLeftRadius,
          borderStyle: style.borderTopStyle,
          borderWidth: style.borderTopWidth,
          borderColor: style.borderTopColor,
          height: rect.height,
        }
      })
      const groupTriggerFrame = await groupTrigger.evaluate((element) => {
        const style = getComputedStyle(element, '::before')
        return {
          radius: style.borderTopLeftRadius,
          borderWidth: style.borderTopWidth,
          borderColor: style.borderTopColor,
        }
      })
      expect(activeStyle.radius).toBe(groupTriggerFrame.radius)
      expect(activeStyle.borderStyle).toBe('solid')
      expect(activeStyle.borderWidth).toBe(groupTriggerFrame.borderWidth)
      expect(activeStyle.borderColor).toBe(groupTriggerFrame.borderColor)
      expect(activeStyle.height).toBeGreaterThanOrEqual(44)

      await active.focus()
      await expect(active).toBeFocused()
      await expect(active).toHaveAttribute('aria-current', 'page')
      expect(
        await active.evaluate(
          (element) => getComputedStyle(element).outlineStyle,
        ),
      ).toBe('solid')
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true)
    }
  })
}
