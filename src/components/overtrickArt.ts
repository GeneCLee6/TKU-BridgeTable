/**
 * The TKU BridgeTable logo as data (DESIGN.md §6): `src/components/Logo.tsx` draws it inline and
 * `scripts/brand-assets.ts` makes the files in `public/` from the same shapes. No font is involved:
 * the wordmark is strokes, so it reads the same everywhere and has no text in any other language.
 *
 * The mark is a bridge table seen from above: a trick of four cards laid around it, one per seat.
 * The gold card on top sits a step out of the ring: the card that wins the trick.
 */

/** The cards of the ring, on a 64×64 canvas */
export const MARK_CARDS = [
  { x: 44, y: 8, width: 14, height: 36 },
  { x: 22, y: 46, width: 36, height: 14 },
  { x: 6, y: 24, width: 14, height: 36 },
] as const

export const MARK_GOLD_CARD = { x: 6, y: 4, width: 36, height: 14 } as const

export const MARK_RADIUS = 3

export const WORD_WIDTH = 478
export const WORD_HEIGHT = 68
export const WORD_STROKE = 7

/** The wordmark's letters (TKU BridgeTable) as stroke paths on a 478×68 canvas; baseline 50, x-height 22, cap height 7, descender 63.5 */
export const WORD_PATHS = [
  // T
  'M4 7h30M19 7v43',
  // K
  'M46 7v43M72 7L46 33M55 24L73 50',
  // U
  'M85 7v27c0 10 6 16 15 16s15-6 15-16V7',
  // B
  'M145 50V7h11c6.5 0 10.5 4 10.5 10.5S162.5 28 156 28H145M156 28h2c7 0 12 4.5 12 11s-5 11-12 11H145',
  // r
  'M182 22v28M182 34c1-7.5 6-12 13-11.5',
  // i
  'M207 22v28M207 7.5v2',
  // d
  'M243 5v45M243 36c0-8-5-14-12-14S219 28 219 36s5 14 12 14 12-6 12-14',
  // g
  'M279 22v29c0 8-5 12.5-12 12.5-4.5 0-8-1.5-10.5-4.5M279 36c0-8-5-14-12-14S255 28 255 36s5 14 12 14 12-6 12-14',
  // e
  'M291 35.5h24c0-8-5-13.5-12-13.5-7.5 0-12.5 6-12.5 14s5 14 12.8 14c4.2 0 7.5-1.5 10.2-4.5',
  // T
  'M327 7h30M342 7v43',
  // a
  'M390 22v28M390 36c0-8-5-14-12-14S366 28 366 36s5 14 12 14 12-6 12-14',
  // b
  'M402 5v45M402 36c0-8 5-14 12-14s12 6 12 14-5 14-12 14S402 44 402 36',
  // l
  'M438 5v45',
  // e
  'M450 35.5h24c0-8-5-13.5-12-13.5-7.5 0-12.5 6-12.5 14s5 14 12.8 14c4.2 0 7.5-1.5 10.2-4.5',
] as const
