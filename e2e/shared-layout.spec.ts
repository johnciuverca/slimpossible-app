import { expect, test } from '@playwright/test'

for (const width of [320, 390, 768, 1280, 1920]) {
  test(`workspace switcher, account menu and keyboard navigation at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(
      '/e2e/fixtures/personal-dashboard-harness.html?scenario=tabs&path=%2Fdashboard%3Fchallenge%3Ddashboard-active',
    )
    const nav = page.getByRole('navigation', { name: 'Primary navigation' })
    const dashboard = nav.getByRole('link', { name: 'Dashboard', exact: true })
    const group = nav.getByRole('button', { name: /^Choose group/ })
    const groupName = nav.getByRole('link', {
      name: 'Open group: Synthetic active group',
    })
    const account = page.getByLabel('Profile and account for Synthetic Alex', {
      exact: true,
    })
    const expectBalancedAccountHighlight = async () => {
      const insets = await account.evaluate((summary) => {
        const avatar = summary.querySelector('.account-avatar')!
        const chevron = summary.querySelector('.account-chevron')!
        const frame = summary.getBoundingClientRect()
        const avatarBounds = avatar.getBoundingClientRect()
        const chevronBounds = chevron.getBoundingClientRect()
        const style = getComputedStyle(summary)
        return {
          left:
            avatarBounds.left -
            frame.left -
            Number.parseFloat(style.borderLeftWidth),
          right:
            frame.right -
            chevronBounds.right -
            Number.parseFloat(style.borderRightWidth),
        }
      })
      expect(insets.left, JSON.stringify(insets)).toBeCloseTo(insets.right, 0)
    }
    await expectBalancedAccountHighlight()
    const dashboardProfileBackground = await account.evaluate(
      (summary) => getComputedStyle(summary).backgroundColor,
    )
    await account.hover()
    await expect
      .poll(() =>
        account.evaluate(
          (summary) => getComputedStyle(summary).backgroundColor,
        ),
      )
      .not.toBe(dashboardProfileBackground)
    await expectBalancedAccountHighlight()
    await expect(dashboard).toHaveAttribute('aria-current', 'page')
    await expect(dashboard).toHaveAttribute('href', '/dashboard')
    await group.click()
    const destination = page.locator(
      '.group-switcher-panel a[href*="challenge=dashboard-active"]',
    )
    await expect(destination).toHaveAttribute(
      'href',
      '/group?challenge=dashboard-active&tab=overview',
    )
    await destination.click()
    await expect(page.getByTestId('fixture-route')).toHaveText(
      '/group?challenge=dashboard-active&tab=overview',
    )
    await expect(
      page.getByRole('link', { name: 'Open group: Synthetic active group' }),
    ).toHaveAttribute('aria-current', 'page')
    await expect(dashboard).not.toHaveAttribute('aria-current')
    expect(
      await page
        .locator('.group-switcher-trigger')
        .evaluate((el) => getComputedStyle(el, '::before').backgroundColor),
    ).toBe('rgb(26, 28, 26)')
    await expect(dashboard).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(account).toBeVisible()
    await expectBalancedAccountHighlight()
    const groupProfileBackground = await account.evaluate(
      (summary) => getComputedStyle(summary).backgroundColor,
    )
    await account.hover()
    await expect
      .poll(() =>
        account.evaluate(
          (summary) => getComputedStyle(summary).backgroundColor,
        ),
      )
      .not.toBe(groupProfileBackground)
    await expectBalancedAccountHighlight()
    if (width > 640) {
      const visibleInkCenters = await page.evaluate(() => {
        const name = document.querySelector<HTMLElement>('.account-name')!
        const path = document.querySelector<SVGGraphicsElement>(
          '.account-chevron path',
        )!
        const nameStyle = getComputedStyle(name)
        const lineHeight = Number.parseFloat(nameStyle.lineHeight)
        const context = document.createElement('canvas').getContext('2d')!
        context.font = nameStyle.font
        const metrics = context.measureText(name.textContent ?? '')
        const baselineOffset =
          (lineHeight -
            metrics.fontBoundingBoxAscent -
            metrics.fontBoundingBoxDescent) /
            2 +
          metrics.fontBoundingBoxAscent
        const nameInkCenter =
          name.getBoundingClientRect().y +
          baselineOffset +
          (metrics.actualBoundingBoxDescent - metrics.actualBoundingBoxAscent) /
            2
        const bounds = path.getBBox()
        const pathCenter = new DOMPoint(
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
        ).matrixTransform(path.getScreenCTM()!)
        return { nameInkCenter, chevronInkCenter: pathCenter.y }
      })
      expect(
        Math.abs(
          visibleInkCenters.nameInkCenter - visibleInkCenters.chevronInkCenter,
        ),
        JSON.stringify(visibleInkCenters),
      ).toBeLessThanOrEqual(2)
    }
    const header = await page.getByRole('banner').boundingBox()
    const main = await page.getByRole('main').boundingBox()
    expect(header!.y + header!.height).toBeLessThanOrEqual(main!.y + 1)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width)

    await page.getByRole('link', { name: 'Slimpossible', exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(dashboard).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(groupName).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(group).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(account).toBeFocused()
    await expect(account).toHaveCSS('outline-style', 'solid')
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('button', { name: 'Log out', exact: true }),
    ).toBeVisible()
    await page.screenshot({
      path: test.info().outputPath(`workspace-navbar-${width}.png`),
    })
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole('button', { name: 'Profile', exact: true }),
    ).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('dialog', { name: 'Profile', exact: true }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Close Profile' }).click()
    await expect(account).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(
      page.getByRole('button', { name: 'Log out', exact: true }),
    ).toBeHidden()
    await account.click()
    await expect(
      page.getByRole('button', { name: 'Log out', exact: true }),
    ).toBeVisible()
    await page.getByRole('main').click({ position: { x: 12, y: 12 } })
    await expect(
      page.getByRole('button', { name: 'Log out', exact: true }),
    ).toBeHidden()
    await dashboard.click()
    await expect(page.getByTestId('fixture-route')).toHaveText('/dashboard')
    await expect(dashboard).toHaveAttribute('aria-current', 'page')
  })
}

for (const width of [1920, 1280, 390]) {
  test(`brand hover and keyboard-focus affordances work in Dashboard and Group shells at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })

    for (const path of ['/', '/dashboard', '/group']) {
      await page.goto(
        `/e2e/fixtures/personal-dashboard-harness.html?${new URLSearchParams({ scenario: 'tabs', path })}`,
      )
      const brand = page.getByRole('link', {
        name: 'Slimpossible',
        exact: true,
      })
      await expect(brand).toHaveAttribute('href', '/dashboard')
      const brandPadding = await brand.evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          left: style.paddingLeft,
          right: style.paddingRight,
          wordmarkInset:
            Number.parseFloat(style.marginLeft) +
            Number.parseFloat(style.paddingLeft),
        }
      })
      expect(brandPadding.left).toBe(brandPadding.right)
      const expectedBrandInset =
        width <= 639
          ? Math.min(16, Math.max(12, width * 0.04))
          : Math.min(124, Math.max(16, width * 0.093))
      expect(brandPadding.wordmarkInset).toBeCloseTo(expectedBrandInset, 1)
      const brandFontSize = await brand.evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).fontSize),
      )
      expect(brandFontSize).toBeCloseTo(width <= 639 ? 17.28 : 21.6, 1)
      if (width >= 1280) {
        const brandBox = await brand.boundingBox()
        const actionsBox = await page
          .locator('.app-shell-header-actions')
          .boundingBox()
        expect(brandBox).not.toBeNull()
        expect(actionsBox).not.toBeNull()
        expect(brandBox!.x + brandBox!.width).toBeLessThan(actionsBox!.x)
      }
      const initialBackground = await brand.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      )
      await brand.hover()
      await expect
        .poll(() =>
          brand.evaluate(
            (element) => getComputedStyle(element).backgroundColor,
          ),
        )
        .not.toBe(initialBackground)

      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(brand).toBeFocused()
      await expect(brand).toHaveCSS('outline-style', 'solid')
      await expect
        .poll(() =>
          brand.evaluate(
            (element) => getComputedStyle(element).backgroundColor,
          ),
        )
        .not.toBe(initialBackground)
    }
  })

  test(`signed-in root Dashboard alias matches /dashboard shell at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    const fixtureUrl = (path: string) =>
      `/e2e/fixtures/personal-dashboard-harness.html?${new URLSearchParams({ scenario: 'tabs', path })}`

    const shellGeometry = async (path: string) => {
      await page.goto(fixtureUrl(path))
      const shell = page.locator('.app-shell')
      await expect(shell).toHaveClass(/shared-layout/)
      await expect(shell).toHaveClass(/dashboard-shell/)
      const dashboardLink = page
        .getByRole('navigation', { name: 'Primary navigation' })
        .getByRole('link', { name: 'Dashboard', exact: true })
      await expect(dashboardLink).toHaveAttribute('aria-current', 'page')
      await expect(page.locator('.account-control > summary')).toContainText(
        'Synthetic Alex',
      )
      const header = await page.getByRole('banner').boundingBox()
      const main = await page.getByRole('main').boundingBox()
      expect(header).not.toBeNull()
      expect(main).not.toBeNull()
      expect(header!.y + header!.height).toBeLessThanOrEqual(main!.y + 1)
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(width)
      return { header, main }
    }

    const root = await shellGeometry('/')
    await page.reload()
    await expect(page.locator('.app-shell')).toHaveClass(/shared-layout/)
    await expect(page.getByTestId('fixture-route')).toHaveText('/')
    const dashboard = await shellGeometry('/dashboard')
    expect(root.header!.width).toBe(dashboard.header!.width)
    expect(root.main!.x).toBe(dashboard.main!.x)

    await page.goto(fixtureUrl('/'))
    await page.getByRole('link', { name: 'Slimpossible', exact: true }).focus()
    await page.keyboard.press('Tab')
    const dashboardLink = page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Dashboard', exact: true })
    await expect(dashboardLink).toBeFocused()
    await expect(dashboardLink).toHaveCSS('outline-style', 'solid')
    await page.getByRole('link', { name: 'Slimpossible', exact: true }).click()
    const route = page.getByTestId('fixture-route')
    await expect(route).toHaveText('/dashboard')
    await expect(page.locator('.app-shell')).toHaveClass(/shared-layout/)
    await page.getByRole('button', { name: 'Fixture back' }).click()
    await expect(route).toHaveText('/')
    await page.getByRole('button', { name: 'Fixture forward' }).click()
    await expect(route).toHaveText('/dashboard')
  })

  for (const path of ['/login', '/register']) {
    test(`public shell, form focus and validation on ${path} at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.emulateMedia({ colorScheme: 'light' })
      await page.goto(path)
      const nav = page.getByRole('navigation', { name: 'Primary navigation' })
      await expect(nav.getByRole('link')).toHaveCount(3)
      await expect(
        nav.getByRole('link', {
          name: path === '/login' ? 'Log in' : 'Register',
          exact: true,
        }),
      ).toHaveAttribute('aria-current', 'page')
      for (const name of ['Dashboard', 'Group', 'Profile', 'Log out'])
        await expect(page.getByRole('link', { name, exact: true })).toHaveCount(
          0,
        )
      await expect(
        page.getByRole('button', { name: 'Profile', exact: true }),
      ).toHaveCount(0)
      const shell = page.locator('.app-shell')
      await expect(shell).toHaveCSS('color-scheme', 'dark')
      const header = await page.getByRole('banner').boundingBox()
      const main = await page.getByRole('main').boundingBox()
      expect(header).not.toBeNull()
      expect(main).not.toBeNull()
      expect(header!.y + header!.height).toBeLessThanOrEqual(main!.y + 1)
      await expect(shell).toHaveClass(/public-auth-shell/)
      const brandBox = await page
        .getByRole('link', { name: 'Slimpossible', exact: true })
        .boundingBox()
      const navBox = await nav.boundingBox()
      expect(brandBox).not.toBeNull()
      expect(navBox).not.toBeNull()
      expect(brandBox!.x + brandBox!.width).toBeLessThanOrEqual(navBox!.x + 1)
      expect(
        await page
          .locator('.app-shell-header-inner')
          .evaluate((element) => getComputedStyle(element).flexDirection),
      ).toBe('row')
      await page
        .getByRole('link', { name: 'Slimpossible', exact: true })
        .focus()
      await page.keyboard.press('Tab')
      await expect(
        nav.getByRole('link', { name: 'Home', exact: true }),
      ).toBeFocused()
      const email = page.getByRole('textbox', { name: 'Email', exact: true })
      await email.focus()
      await expect(email).toBeFocused()
      await page
        .getByRole('button', {
          name: path === '/login' ? 'Sign in' : 'Create account',
          exact: true,
        })
        .click()
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(
        page.getByText('Enter your email address.', { exact: true }),
      ).toBeVisible()
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true)
      await page.screenshot({
        path: test.info().outputPath(`public-${path.slice(1)}-${width}.png`),
        fullPage: true,
      })
    })
  }
  test(`authenticated top navbar persists from Dashboard to Group at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(
      '/e2e/fixtures/dashboard-workspace-harness.html?path=%2Fdashboard',
    )
    const header = page.getByRole('banner')
    const before = await header.boundingBox()
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('button', { name: /^Choose group/ })
      .click()
    await page
      .locator('.group-switcher-panel')
      .getByRole('link', { name: 'Synthetic first group', exact: true })
      .click()
    await expect(
      page.getByText('Authorized selected Group destination', { exact: true }),
    ).toBeVisible()
    const after = await header.boundingBox()
    expect(after!.x).toBe(before!.x)
    expect(after!.width).toBe(before!.width)
    await expect(page.locator('.app-shell')).toHaveCSS('color-scheme', 'dark')
    const main = await page.getByRole('main').boundingBox()
    expect(after!.y + after!.height).toBeLessThanOrEqual(main!.y + 1)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
  })
}

for (const width of [390, 1280]) {
  for (const area of ['Dashboard', 'Group']) {
    test(`${area} keeps both navigation rows visible while scrolling at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 720 })
      const path =
        area === 'Dashboard'
          ? '/dashboard'
          : '/group?challenge=dashboard-active'
      await page.goto(
        `/e2e/fixtures/personal-dashboard-harness.html?${new URLSearchParams({ scenario: 'tabs', path })}`,
      )
      const header = page.locator('.app-shell-header')
      const subnav = page.getByRole('navigation', { name: `${area} sections` })
      await expect(subnav.getByRole('link', { name: 'Overview' })).toBeVisible()

      // Give both routes enough content to check scrolling independent of fixture data.
      await page.locator('main').evaluate((main) => {
        main.style.minHeight = '2400px'
        const target = document.createElement('button')
        target.id = 'scroll-target'
        target.textContent = 'Scroll target'
        target.style.cssText = 'display:block;margin-block:600px'
        main.append(target)
      })
      const target = page.getByRole('button', { name: 'Scroll target' })
      await target.evaluate((button) =>
        button.scrollIntoView({ block: 'start' }),
      )
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(300)
      const frame = (await header.boundingBox())!
      const sections = (await subnav.boundingBox())!
      const primary = (await header
        .locator('.app-shell-header-inner')
        .boundingBox())!
      expect(frame.y).toBeCloseTo(0)
      expect(sections.y).toBeCloseTo(primary.y + primary.height)
      expect((await target.boundingBox())!.y).toBeGreaterThanOrEqual(
        frame.height - 1,
      )
      if (width === 390) {
        const brand = (await header
          .getByRole('link', { name: 'Slimpossible' })
          .boundingBox())!
        const actions = (await header
          .locator('.app-shell-header-actions')
          .boundingBox())!
        expect(actions.y).toBeGreaterThanOrEqual(brand.y + brand.height)
      }

      await target.evaluate((button) => {
        window.scrollBy(0, 20)
        button.focus({ preventScroll: true })
      })
      await expect(target).toBeFocused()
      expect((await target.boundingBox())!.y).toBeGreaterThanOrEqual(
        frame.height - 1,
      )

      const group = header.getByRole('button', { name: /^Choose group/ })
      await group.click()
      await expect(
        header.getByRole('link', {
          name: 'Synthetic active group',
          exact: true,
        }),
      ).toBeInViewport()
      await group.press('Escape')

      const next = subnav.getByRole('link', {
        name: area === 'Dashboard' ? 'Weigh-ins' : 'Records',
      })
      await next.click()
      await expect(next).toHaveAttribute('aria-current', 'page')
    })
  }
}
