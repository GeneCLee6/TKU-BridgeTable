import { expect, test, type Page } from '@playwright/test'
import { STRINGS } from '../../src/strings.ts'
import { auctionBoard, CHALLENGE_NOW, playBoard, resultBoard, serve, table, type Club } from './fixtures.ts'

/**
 * The main screens, compared with the baselines in __screenshots__ (e3-t37, AC-3.11): the table
 * while bidding, playing and after the board, on a computer, a 390px phone, two tablets (e3-t36)
 * and in dark mode, plus the tour, the lobby, the history list, the challenges and the sign-in page.
 */

const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 390, height: 844 }
const TABLET = { width: 1024, height: 768 }
const WIDE = { width: 1500, height: 800 }
const TABLET_PORTRAIT = { width: 1024, height: 1366 }

async function open(page: Page, path: string, club: Club, size: { width: number; height: number }) {
  await page.setViewportSize(size)
  await serve(page, club)
  await page.goto(path)
  await page.evaluate(() => document.fonts.ready)
}

/** The table, once its cards are drawn */
async function atTable(page: Page, club: Club, size: { width: number; height: number }) {
  await open(page, '/table/t1', club, size)
  await expect(page.locator('[data-hand="S"]')).toBeVisible()
  // A finished trick on the table goes to its winner when the next is led (the pace's collectMs)
  await page.waitForTimeout(1500)
}

const shot = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true })

const screens = [
  { name: 'auction', board: auctionBoard },
  { name: 'play', board: playBoard },
  { name: 'result', board: resultBoard },
]

for (const { name, board } of screens) {
  test(`table ${name} · desktop`, async ({ page }) => {
    await atTable(page, { table: table(board) }, DESKTOP)
    await shot(page, `table-${name}-desktop`)
  })

  test(`table ${name} · phone`, async ({ page }) => {
    await atTable(page, { table: table(board) }, PHONE)
    await shot(page, `table-${name}-phone`)
  })
}

for (const { name, board } of screens) {
  test(`table ${name} · every button by the title can be clicked`, async ({ page }) => {
    await atTable(page, { table: table(board) }, DESKTOP)
    const gear = page.getByRole('button', { name: STRINGS.zh.tableSettings })
    await expect(gear).toBeVisible()
    // A hand laid over it is what the member would click instead
    const onTop = await gear.evaluate((button) => {
      const { left, right, top, bottom } = button.getBoundingClientRect()
      return [left + 2, right - 2].every((x) => button.contains(document.elementFromPoint(x, (top + bottom) / 2)))
    })
    expect(onTop).toBe(true)
  })
}

test('table play · dark', async ({ page }) => {
  await atTable(page, { table: table(playBoard), prefs: { mode: 'dark' } }, DESKTOP)
  await shot(page, 'table-play-dark')
})

test('table auction · phone dark', async ({ page }) => {
  await atTable(page, { table: table(auctionBoard), prefs: { mode: 'dark' } }, PHONE)
  await shot(page, 'table-auction-phone-dark')
})

for (const [name, size] of [
  ['tablet', TABLET],
  ['tablet-portrait', TABLET_PORTRAIT],
] as const) {
  test(`table auction · ${name}`, async ({ page }) => {
    await atTable(page, { table: table(auctionBoard) }, size)
    await shot(page, `table-auction-${name}`)
  })

  test(`table play · ${name}`, async ({ page }) => {
    await atTable(page, { table: table(playBoard) }, size)
    await shot(page, `table-play-${name}`)
  })
}

test('table tour, first step', async ({ page }) => {
  await atTable(page, { table: table(auctionBoard), prefs: { tableTourSeen: false } }, DESKTOP)
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, 'table-tour-desktop')
})

test('lobby · desktop', async ({ page }) => {
  await open(page, '/', {}, DESKTOP)
  await expect(page.getByRole('main')).toBeVisible()
  await shot(page, 'lobby-desktop')
})

test('lobby · phone', async ({ page }) => {
  await open(page, '/', {}, PHONE)
  await expect(page.getByRole('main')).toBeVisible()
  await shot(page, 'lobby-phone')
})

test('landing page · desktop, English by ?lang=en in a Chinese browser', async ({ page }) => {
  await open(page, '/about?lang=en', { me: null }, DESKTOP)
  await expect(page.getByRole('heading', { level: 1, name: STRINGS.en.landing.headline })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await shot(page, 'landing-desktop')
})

test('landing page · phone dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await open(page, '/about?lang=en', { me: null }, PHONE)
  await expect(page.getByRole('heading', { level: 1, name: STRINGS.en.landing.headline })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await shot(page, 'landing-phone-dark')
})

test('landing page · a member, with their club in the header', async ({ page }) => {
  await open(page, '/about?lang=en', {}, WIDE)
  await expect(page.getByRole('link', { name: STRINGS.en.landing.backTo('Tamkang Bridge Club') })).toBeVisible()
  await shot(page, 'landing-member-wide')
})

// The fixtures reset the saved preferences on every navigation, so that ?lang= is remembered is
// tested in tests/presentation/landing-language.test.tsx instead
test('the landing page follows the browser too (繁中 here); ?lang=en switches it', async ({ page }) => {
  await open(page, '/about', { me: null }, DESKTOP)
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant-TW')
  await expect(page.getByRole('heading', { level: 1, name: STRINGS.zh.landing.headline })).toBeVisible()
  await page.goto('/?lang=en')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})

test('lobby · wide, with the club and the platform named in the header', async ({ page }) => {
  await open(page, '/', {}, WIDE)
  await expect(page.getByRole('main')).toBeVisible()
  await shot(page, 'lobby-wide')
})

test('sign in · desktop', async ({ page }) => {
  await open(page, '/', { me: null }, DESKTOP)
  await expect(page.getByRole('button', { name: '登入' })).toBeVisible()
  await shot(page, 'login-desktop')
})

/** The history list, once its rows are in */
async function atHistory(page: Page, size: { width: number; height: number }) {
  // The phone's cards write the date relative to today
  await page.clock.setFixedTime(new Date('2026-10-20T20:00:00+08:00'))
  await open(page, '/history?group=none', {}, size)
  await expect(page.locator('tr[data-href]').first()).toBeVisible()
}

for (const [name, size] of [
  ['desktop', DESKTOP],
  ['phone', PHONE],
] as const) {
  test(`history · ${name}`, async ({ page }) => {
    await atHistory(page, size)
    await shot(page, `history-${name}`)
  })
}

test('history never scrolls sideways, at any width (e3-t45)', async ({ page }) => {
  for (const width of [390, 480, 600, 720, 820, 960, 1100, 1440]) {
    await atHistory(page, { width, height: 800 })
    const overflow = await page.evaluate(() => {
      const table = document.querySelector('table')!
      const frame = table.parentElement!
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        table: table.getBoundingClientRect().width - frame.getBoundingClientRect().width,
      }
    })
    expect(overflow, `at ${width}px`).toEqual({ page: 0, table: 0 })
  }
})

/** The challenge lobby's cards and a challenge's standings, with ~20 people (社長 2026-10-27) */
for (const [name, size] of [
  ['desktop', DESKTOP],
  ['phone', PHONE],
] as const) {
  test(`challenges · ${name}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(CHALLENGE_NOW))
    await open(page, '/challenges', { challenges: true }, size)
    await expect(page.getByRole('tab', { name: /進行中/ })).toBeVisible()
    await page.getByRole('tab', { name: /進行中/ }).click()
    await expect(page.getByRole('link', { name: /Amy 發起/ }).first()).toBeVisible()
    await shot(page, `challenges-${name}`)
  })

  test(`challenge standings · ${name}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(CHALLENGE_NOW))
    await open(page, '/challenges/c9', {}, size)
    await expect(page.getByRole('list', { name: /總成績/ })).toBeVisible()
    await shot(page, `challenge-standings-${name}`)
  })
}

/**
 * Vietnamese and English run longest (社長 2026-10-27: on a phone, pages broke when switching
 * language): the dense screens at phone width in Vietnamese, and nothing scrolls sideways in either
 */
for (const [name, path, club] of [
  ['lobby', '/', {}],
  ['challenges', '/challenges', { challenges: true }],
] as const) {
  test(`${name} · phone vi`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(CHALLENGE_NOW))
    await open(page, path, { ...club, prefs: { lang: 'vi' } }, PHONE)
    await expect(page.getByRole('main')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await shot(page, `${name}-phone-vi`)
  })
}

test('table play · phone vi', async ({ page }) => {
  await atTable(page, { table: table(playBoard), prefs: { lang: 'vi' } }, PHONE)
  await shot(page, 'table-play-phone-vi')
})

test('long languages fit a phone: no sideways scroll, the table title clear of the contract', async ({ page }) => {
  test.setTimeout(90_000)
  await page.clock.setFixedTime(new Date(CHALLENGE_NOW))
  const narrow = { width: 360, height: 800 }
  for (const lang of ['en', 'vi', 'zh', 'zh-Hans', 'ja', 'ko'] as const) {
    for (const [path, club] of [
      ['/', {}],
      ['/history?group=none', {}],
      ['/challenges', { challenges: true }],
      ['/challenges/c9', {}],
      ['/featured', {}],
      ['/account', {}],
    ] as const) {
      await open(page, path, { ...club, prefs: { lang } }, narrow)
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${lang} ${path}`).toBe(0)
    }
    await atTable(page, { table: table(playBoard), prefs: { lang } }, narrow)
    const title = await page.getByText(STRINGS[lang].boardsPlayed(4), { exact: true }).boundingBox()
    const contract = await page.locator('button[aria-expanded]').filter({ hasText: 'EW 1' }).boundingBox()
    expect(title!.x + title!.width, `${lang}: the table title runs under the contract`).toBeLessThanOrEqual(contract!.x)
  }
})

test('challenges never scroll sideways on a phone', async ({ page }) => {
  await page.clock.setFixedTime(new Date(CHALLENGE_NOW))
  for (const path of ['/challenges', '/challenges/c9']) {
    await open(page, path, { challenges: true }, PHONE)
    await page.waitForLoadState('networkidle')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, path).toBe(0)
  }
})

/** English bridge terms are longer than the words they replaced (DESIGN.md §8): the system cards and the history filters on a narrow phone */
test('long bridge terms fit a phone: system cards and history filters', async ({ page }) => {
  test.setTimeout(120_000)
  const narrow = { width: 360, height: 800 }
  for (const lang of ['en', 'vi', 'zh', 'zh-Hans', 'ja', 'ko'] as const) {
    for (const path of ['/system-card/gib', '/system-card/sayc', '/system-card/precision', '/history?group=none&bracket=game&result=down'] as const) {
      await open(page, path, { prefs: { lang } }, narrow)
      await page.waitForLoadState('networkidle')
      // Every section of a card open, the longest words included
      await page.evaluate(() => document.querySelectorAll('details').forEach((section) => (section.open = true)))
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${lang} ${path}`).toBe(0)
    }
  }
})
