import { expect, test, type Page } from '@playwright/test'

const api = 'https://group-preview.supabase.co'
const users = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Ava',
    group: 'Ava Family',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Mia',
    group: 'Mia Family',
  },
].map(({ id, name, group }, index) => {
  const email = `${name.toLowerCase()}@example.invalid`
  const user = {
    id,
    email,
    aud: 'authenticated',
    user_metadata: { display_name: name },
  }
  const accessToken =
    [
      { alg: 'HS256', typ: 'JWT' },
      { sub: id, exp: Math.floor(Date.now() / 1000) + 3600 },
    ]
      .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'))
      .join('.') + '.c2ln'
  return {
    ...user,
    name,
    group,
    accessToken,
    groupId: `33333333-3333-4333-8333-33333333333${index}`,
    session: {
      access_token: accessToken,
      refresh_token: `synthetic-${name}`,
      token_type: 'bearer',
      expires_in: 3600,
      user,
    },
  }
})

async function login(page: Page, email: string) {
  const form = page.getByRole('form', { name: 'Login form' })
  await form.getByLabel('Email').fill(email)
  await form.getByLabel('Password').fill('synthetic-password')
  await form.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard(?:\?|$)/)
}

for (const width of [390, 1280]) {
  test(`switches isolated device accounts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const [ava, mia] = users
    const signedIn: string[] = []
    const removed: string[] = []
    const writes: string[] = []
    let miaExpired = false
    let releaseRead: (() => void) | undefined
    let releaseWrite: (() => void) | undefined
    let holdAvaRead = false
    const date = new Date().toISOString().slice(0, 10)
    await page.route(`${api}/**`, async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const account = users.find(
        ({ accessToken }) =>
          request.headers().authorization === `Bearer ${accessToken}`,
      )
      const reply = (json: unknown, status = 200) =>
        route.fulfill({ json, status })
      if (
        url.pathname === '/auth/v1/token' &&
        url.searchParams.get('grant_type') === 'password'
      ) {
        const selected = users.find(
          ({ email }) => request.postDataJSON().email === email,
        )!
        signedIn.push(selected.name)
        if (selected === mia) miaExpired = false
        return reply(selected.session)
      }
      if (url.pathname === '/auth/v1/user') {
        if (!account || (account === mia && miaExpired))
          return reply(
            { message: 'Session expired', code: 'session_not_found' },
            401,
          )
        return reply(account.session.user)
      }
      if (url.pathname === '/auth/v1/logout') {
        if (account) removed.push(account.name)
        return route.fulfill({ status: 204 })
      }
      const avatarPath = `${ava.id}/avatar.png`
      if (
        url.pathname === `/storage/v1/object/sign/profile-avatars/${avatarPath}`
      ) {
        if (request.method() === 'POST') {
          expect(account?.id).toBe(ava.id)
          return reply({
            signedURL: `/object/sign/profile-avatars/${avatarPath}?token=synthetic`,
          })
        }
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#aaa"/></svg>',
        })
      }
      if (!account) return reply([], 200)
      if (url.pathname === '/rest/v1/profiles') {
        expect(url.searchParams.get('id')).toBe(`eq.${account.id}`)
        return reply({
          id: account.id,
          display_name: account.name,
          avatar_path: account === ava ? avatarPath : null,
          avatar_preset_id: null,
        })
      }
      if (url.pathname === '/rest/v1/challenges') {
        return reply([
          {
            id: account.groupId,
            name: account.group,
            status: 'active',
            owner_id: account.id,
            created_by: account.id,
            start_date: date,
            end_date: '2099-12-31',
            created_at: `${date}T00:00:00Z`,
            updated_at: `${date}T00:00:00Z`,
          },
        ])
      }
      if (url.pathname === '/rest/v1/participants') {
        return reply([
          {
            id: account.id,
            user_id: account.id,
            challenge_id: account.groupId,
            display_name: account.name,
            starting_weight_kg: 100,
            target_weight_kg: 70,
            status: 'active',
            joined_at: `${date}T00:00:00Z`,
          },
        ])
      }
      if (url.pathname.endsWith('/save_personal_weigh_in')) {
        writes.push(account.name)
        await new Promise<void>((resolve) => {
          releaseWrite = resolve
        })
        return reply([]).catch(() => undefined)
      }
      if (url.pathname.endsWith('/list_my_personal_weigh_ins')) {
        if (account === ava && holdAvaRead) {
          holdAvaRead = false
          await new Promise<void>((resolve) => {
            releaseRead = resolve
          })
        }
        return reply([
          {
            id: account.id,
            recorded_date: date,
            weight_kg: account === ava ? 87.6 : 76.4,
            note: `${account.name}'s private note`,
            shared_challenge_ids: [],
          },
        ]).catch(() => undefined)
      }
      return reply([])
    })

    const profile = (name: string) =>
      page.getByLabel(`Profile and account for ${name}`)
    async function menu(name: string) {
      if (width === 390) {
        await profile(name).press('Enter')
        const sheet = page.getByRole('dialog', { name: 'Profile and accounts' })
        await expect(sheet).toBeVisible()
        const close = sheet.getByRole('button', { name: 'Close', exact: true })
        const heading = sheet.getByRole('heading', { name: 'Switch account' })
        const active = sheet.locator('[aria-current="true"]')
        const [sheetBox, button, title, firstRow] = await Promise.all(
          [sheet, close, heading, active].map((element) =>
            element.boundingBox(),
          ),
        )
        expect(button!.height).toBeGreaterThanOrEqual(44)
        expect(button!.width).toBeGreaterThanOrEqual(44)
        expect(button!.y + button!.height / 2).toBeCloseTo(
          title!.y + title!.height / 2,
          0,
        )
        expect(
          sheetBox!.x + sheetBox!.width - button!.x - button!.width,
        ).toBeGreaterThan(4)
        expect(firstRow!.y - button!.y - button!.height).toBeGreaterThan(4)
        await expect(close).toBeFocused()
        await expect(close).toHaveCSS('outline-style', 'solid')
      } else {
        await profile(name).click()
        await expect(
          page.getByRole('button', { name: 'Close', exact: true }),
        ).toHaveCount(0)
      }
    }
    const groupChooser = () =>
      page.getByRole('button', { name: /^Choose group/ })
    async function expectGroup(name: string, absent: string) {
      await groupChooser().click()
      const panel = page.locator('.group-switcher-panel')
      await expect(panel.getByRole('link', { name, exact: true })).toBeVisible()
      await expect(
        panel.getByRole('link', { name: absent, exact: true }),
      ).toHaveCount(0)
      await groupChooser().press('Escape')
    }
    await page.goto('/login')
    await login(page, ava.email)
    await expectGroup(ava.group, mia.group)
    await menu(ava.name)
    await page.getByRole('button', { name: 'Add account' }).click()
    await expect(
      page.getByRole('button', { name: 'Return to Ava' }),
    ).toBeVisible()
    await login(page, mia.email)
    await expectGroup(mia.group, ava.group)
    await expect(
      page.getByText('76.4 kg', { exact: true }).first(),
    ).toBeVisible()
    await expect(page.getByText('87.6 kg', { exact: true })).toHaveCount(0)
    await page.reload()
    await expect(profile(mia.name)).toBeVisible()
    await menu(mia.name)
    const accountMenu = page.getByRole('region', { name: 'Switch account' })
    const avaRow = accountMenu.getByRole('button', { name: 'Ava', exact: true })
    const miaRow = accountMenu.locator('[aria-current="true"]')
    await expect(miaRow).toContainText('Active')
    await expect(miaRow.locator('.device-account-avatar')).toHaveText('M')
    await expect(avaRow.locator('img')).toHaveAttribute(
      'src',
      new RegExp(ava.id),
    )
    await expect
      .poll(() =>
        avaRow
          .locator('img')
          .evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0)
    await expect(avaRow).not.toContainText('›')
    await expect(miaRow).not.toContainText('✓')
    await expect(
      accountMenu.getByRole('button', { name: 'Add account' }),
    ).toHaveText('Add account ＋')
    await expect(
      accountMenu.getByRole('button', { name: 'Manage accounts' }),
    ).toHaveText('Manage accounts ⚙')
    await avaRow.click()
    await expect(profile(ava.name)).toBeVisible()
    expect(signedIn).toEqual(['Ava', 'Mia'])

    holdAvaRead = true
    await page.reload()
    await expect.poll(() => Boolean(releaseRead)).toBe(true)
    await menu(ava.name)
    await page.getByRole('button', { name: 'Mia', exact: true }).click()
    await expect(profile(mia.name)).toBeVisible()
    releaseRead?.()
    await expect(page.getByText('87.6 kg', { exact: true })).toHaveCount(0)

    // Start a real save using Mia's session, then discard the in-flight form by
    // switching documents. The old request must keep Mia's authorization.
    await page
      .getByRole('button', { name: 'Record weight', exact: true })
      .click()
    const editor = page.getByRole('form', { name: 'Personal weigh-in form' })
    await editor.getByLabel('Weight in kg').fill('71.5')
    await editor
      .getByRole('button', { name: /Update weight|Save weight/ })
      .click()
    await expect.poll(() => Boolean(releaseWrite)).toBe(true)
    const avaSlot = await page.evaluate(() => {
      const metadata = Object.keys(localStorage).map((key) =>
        key.startsWith('slimpossible.accounts.')
          ? JSON.parse(localStorage.getItem(key)!)
          : null,
      )
      return metadata.find((value) => value?.name === 'Ava').slot as string
    })
    page.once('dialog', (dialog) => void dialog.accept())
    await page.goto(`/login?accountSlot=${avaSlot}`)
    await expect(profile(ava.name)).toBeVisible()
    releaseWrite?.()
    expect(writes).toEqual(['Mia'])
    await page
      .getByRole('button', { name: 'Record weight', exact: true })
      .click()
    await expect(editor.getByLabel('Weight in kg')).not.toHaveValue('71.5')
    await page.keyboard.press('Escape')

    miaExpired = true
    await menu(ava.name)
    await page.getByRole('button', { name: 'Mia', exact: true }).click()
    await expect(
      page.getByText('Sign in again to continue with this account.'),
    ).toBeVisible()
    await expect(page.getByLabel('Email')).toHaveValue(mia.email)
    await login(page, mia.email)

    await menu(mia.name)
    await page.getByRole('button', { name: 'Manage accounts' }).click()
    await page
      .getByRole('button', { name: 'Remove Ava from this device' })
      .click()
    await page
      .getByRole('button', { name: 'Remove account', exact: true })
      .click()
    await expect(
      page.getByRole('button', { name: 'Remove Ava from this device' }),
    ).toHaveCount(0)
    expect(removed).toContain('Ava')
    await page.reload()
    await expect(profile(mia.name)).toBeVisible()
    await menu(mia.name)
    await expect(
      page.getByRole('button', { name: 'Ava', exact: true }),
    ).toHaveCount(0)
    expect(signedIn).toEqual(['Ava', 'Mia', 'Mia'])
  })
}
