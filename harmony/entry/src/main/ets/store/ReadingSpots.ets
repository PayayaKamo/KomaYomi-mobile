import { Book, Bookmark, Chapter, Lane, Note, Page, langName, pageLanes, readBookmark } from '../generated/lib/harmonyBook'

// Each imported copy is immutable, so chapter, reading position and panel index
// identify a spot within it. Language and layout affect how it reopens.
export interface ReadingSpot extends Bookmark {
  stacked: boolean
  // Reading positions and bookmarks from before spaced review have no schedule.
  step?: number
  due?: number
}

const intervals: number[] = [1, 3, 7, 14, 30]
const dayMs = 86400000

// Use local calendar dates, matching the Android and iOS review schedule even across DST.
export function reviewDay(date: Date = new Date()): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs
}

export function dueSpots(spots: ReadingSpot[], today: number): ReadingSpot[] {
  return spots.filter((spot: ReadingSpot) => (spot.due ?? 0) <= today)
}

export function dueLabel(spot: ReadingSpot, today: number): string {
  const due = spot.due ?? 0
  if (due <= today) return '待复习'
  return '下次 ' + new Date(due * dayMs).toISOString().slice(0, 10)
}

export function rateSpot(spot: ReadingSpot, remembered: boolean, today: number): ReadingSpot {
  if (remembered && (spot.due ?? 0) > today) return spot
  const step = remembered ? Math.min((spot.step ?? 0) + 1, intervals.length) : 0
  return {
    chapter: spot.chapter, page: spot.page, panel: spot.panel,
    language: spot.language, stacked: spot.stacked,
    step: step, due: remembered ? today + intervals[step - 1] : today
  }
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
export function readPosition(book: Book, value: string, schedule: boolean = false): ReadingSpot | undefined {
  const mark = readBookmark(book, value) as ReadingSpot | undefined
  if (!mark) return undefined
  const position: ReadingSpot = {
    chapter: mark.chapter, page: mark.page, panel: mark.panel,
    language: mark.language, stacked: mark.stacked === true
  }
  // A broken or absent schedule must never make an otherwise valid bookmark disappear.
  const step = mark.step ?? 0
  const due = mark.due ?? 0
  if (schedule && Number.isInteger(step) && step >= 0 && step <= intervals.length &&
    Number.isInteger(due) && due >= 0 && due < 100000000) {
    position.step = step
    position.due = due
  }
  return position
}

export function readSpots(book: Book, values: string[]): ReadingSpot[] {
  const seen = new Set<string>()
  const spots: ReadingSpot[] = []
  for (const value of values) {
    if (typeof value !== 'string') continue
    const mark = readPosition(book, value, true)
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

// A previous answer language or a visible pin must never give away the next prompt.
export function practiceLanes(chapter: Chapter, mark: ReadingSpot, revealed: boolean, language: string): Lane[] {
  const edition = revealed && language && chapter.pages[mark.page].files[language] ?
    language : promptLanguage(chapter, mark)
  const lanes = pageLanes(chapter, mark.page, mark.panel, edition)
  for (const lane of lanes) {
    lane.pins = []
    lane.key = spotKey(mark) + lane.key
  }
  return lanes
}
