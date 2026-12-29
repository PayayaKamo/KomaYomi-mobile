import { Book, Bookmark, Chapter, Note, Page, langName, readBookmark } from '../generated/lib/harmonyBook'

// Each imported copy is immutable, so chapter, reading position and panel index
// identify a spot within it. Language and layout affect how it reopens.
export interface ReadingSpot extends Bookmark {
  stacked: boolean
}

export function spotKey(spot: Bookmark): string {
  return spot.chapter + '/' + spot.page + '/' + spot.panel
}

export function toggleSpot(spots: ReadingSpot[], mark: ReadingSpot): ReadingSpot[] {
  const key = spotKey(mark)
  const others = spots.filter((spot: ReadingSpot) => spotKey(spot) !== key)
  return others.length === spots.length ? [mark, ...others] : others
}

// readBookmark accepts progress saved by older versions and repairs stale
// language/panel selections. Default to the original side-by-side layout.
export function readPosition(book: Book, value: string): ReadingSpot | undefined {
  const mark = readBookmark(book, value) as ReadingSpot | undefined
  if (!mark) return undefined
  return {
    chapter: mark.chapter, page: mark.page, panel: mark.panel,
    language: mark.language, stacked: mark.stacked === true
  }
}

export function readSpots(book: Book, values: string[]): ReadingSpot[] {
  const seen = new Set<string>()
  const spots: ReadingSpot[] = []
  for (const value of values) {
    if (typeof value !== 'string') continue
    const mark = readPosition(book, value)
    if (!mark || seen.has(spotKey(mark))) continue
    seen.add(spotKey(mark))
    spots.push(mark)
  }
  return spots
}

export function spotNotes(page: Page, index: number): Note[] {
  const id = page.panels[index]?.id
  return id ? page.notes.filter((note: Note) => note.scope === 'page' || note.panelId === id) : page.notes.slice()
}

export function noteLabel(page: Page, note: Note): string {
  const index = page.panels.findIndex(panel => panel.id === note.panelId)
  const scope = note.scope === 'page' ? '整页' : index < 0 ? '分格' : '第 ' + (index + 1) + ' 格'
  const type = note.type ?? 'background'
  const category = type.startsWith('lang:') ? langName(type.slice(5)) :
    type === 'background' ? '背景知识' : type === 'vocab' ? '生词' : type === 'rant' ? '吐槽' : type
  return scope + '  ·  ' + category
}

// Practice shows one edition first, even if the saved spot used comparison.
export function promptLanguage(chapter: Chapter, mark: ReadingSpot): string {
  const files = chapter.pages[mark.page].files
  if (mark.language && files[mark.language]) return mark.language
  return chapter.languages.find((lang: string) => !!files[lang]) ?? chapter.languages[0]
}
