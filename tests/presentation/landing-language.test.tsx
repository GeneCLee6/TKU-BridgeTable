import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PreferencesProvider, usePreferences } from '../../src/state/PreferencesContext.tsx'
import { STRINGS } from '../../src/strings.ts'

/**
 * Every page starts in the browser's language until the viewer picks one (owner, 2026-12-14): the
 * landing page no longer forces English. `PreferencesProvider` keeps its `unchosenLang` option (a
 * page's language for a viewer who has not chosen, never saved), which `App.tsx` no longer uses;
 * the first block pins how that option behaves should a page need it again.
 */

const KEY = 'tku-bridge-table:prefs'

function Probe() {
  const { lang, t, set } = usePreferences()
  return (
    <>
      <output>{lang}</output>
      <p>{t.landing.headline}</p>
      <button onClick={() => set({ lang: 'ja' })}>ja</button>
    </>
  )
}

const page = (landing: boolean) => (
  <PreferencesProvider unchosenLang={landing ? 'en' : undefined}>
    <Probe />
  </PreferencesProvider>
)

const saved = () => JSON.parse(localStorage.getItem(KEY) ?? '{}') as { lang?: string; langChosen?: boolean }
const browserSpeaks = (language: string) => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(language ? [language] : [])
  return vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)
}

describe('a page given unchosenLang', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it.each(['zh-TW', 'zh-CN', 'ja-JP', 'ko-KR', 'vi-VN', 'fr-FR'])('is English in a %s browser that has chosen nothing', (language) => {
    browserSpeaks(language)
    render(page(true))
    expect(screen.getByRole('status')).toHaveTextContent('en')
    expect(screen.getByText(STRINGS.en.landing.headline)).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
  })

  it('does not save English as the viewer’s language: the next page detects as before', () => {
    browserSpeaks('zh-TW')
    const { unmount } = render(page(true))
    expect(saved()).toMatchObject({ lang: 'zh', langChosen: false })
    unmount()
    render(page(false))
    expect(screen.getByRole('status')).toHaveTextContent('zh')
    expect(document.documentElement.lang).toBe('zh-Hant-TW')
  })

  it('switching on it shows that language at once and everywhere after', async () => {
    browserSpeaks('zh-TW')
    const { unmount } = render(page(true))
    await userEvent.click(screen.getByRole('button', { name: 'ja' }))
    expect(screen.getByRole('status')).toHaveTextContent('ja')
    expect(saved()).toMatchObject({ lang: 'ja', langChosen: true })
    unmount()
    render(page(true))
    expect(screen.getByRole('status')).toHaveTextContent('ja')
  })

  it('a language saved before the flag existed counts as chosen only if it is not the browser’s', () => {
    browserSpeaks('zh-TW')
    localStorage.setItem(KEY, JSON.stringify({ lang: 'ko' }))
    const chosen = render(page(true))
    expect(screen.getByRole('status')).toHaveTextContent('ko')
    chosen.unmount()

    // Written by the first visit, not picked: the landing page is English, the app stays as it was
    localStorage.setItem(KEY, JSON.stringify({ lang: 'zh' }))
    const detected = render(page(true))
    expect(screen.getByRole('status')).toHaveTextContent('en')
    detected.unmount()
    render(page(false))
    expect(screen.getByRole('status')).toHaveTextContent('zh')
  })
})

describe('members’ language detection is unchanged', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it.each([
    ['zh-TW', 'zh'],
    ['zh-HK', 'zh'],
    ['zh-CN', 'zh-Hans'],
    ['ja-JP', 'ja'],
    ['ko-KR', 'ko'],
    ['vi-VN', 'vi'],
    ['en-US', 'en'],
    ['fr-FR', 'en'],
    ['', 'en'],
  ])('a %s browser sees %s', (language, lang) => {
    browserSpeaks(language)
    render(page(false))
    expect(screen.getByRole('status')).toHaveTextContent(lang)
    // Written on the first visit, as it always was
    expect(saved().lang).toBe(lang)
  })

  it('a remembered language wins over the browser’s, chosen or not', () => {
    browserSpeaks('zh-TW')
    localStorage.setItem(KEY, JSON.stringify({ lang: 'vi' }))
    render(page(false))
    expect(screen.getByRole('status')).toHaveTextContent('vi')
  })
})

describe('the landing page follows the browser too', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it.each([
    ['zh-TW', 'zh'],
    ['en-AU', 'en'],
    ['ja-JP', 'ja'],
  ])('a %s browser that has chosen nothing sees %s', (language, lang) => {
    browserSpeaks(language)
    render(page(false))
    expect(screen.getByRole('status')).toHaveTextContent(lang)
    expect(screen.getByText(STRINGS[lang as keyof typeof STRINGS].landing.headline)).toBeInTheDocument()
  })

  it('reads the top of navigator.languages first', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-TW', 'en-US'])
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
    render(page(false))
    expect(screen.getByRole('status')).toHaveTextContent('zh')
  })
})

describe('?lang= in the address', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })
  afterEach(() => window.history.replaceState(null, '', '/'))

  it.each([
    ['en', 'en'],
    ['zh-TW', 'zh'],
    ['zh-Hans', 'zh-Hans'],
    ['ja', 'ja'],
  ])('?lang=%s opens in %s and saves it as the choice', (param, lang) => {
    browserSpeaks(param === 'en' ? 'zh-TW' : 'en-AU')
    localStorage.setItem(KEY, JSON.stringify({ lang: 'ko', langChosen: true }))
    window.history.replaceState(null, '', `/about?lang=${param}`)
    render(page(false))
    expect(screen.getByRole('status')).toHaveTextContent(lang)
    expect(saved()).toMatchObject({ lang, langChosen: true })
  })

  it('ignores a language the site does not speak', () => {
    browserSpeaks('en-AU')
    window.history.replaceState(null, '', '/?lang=fr')
    render(page(false))
    expect(screen.getByRole('status')).toHaveTextContent('en')
  })
})
