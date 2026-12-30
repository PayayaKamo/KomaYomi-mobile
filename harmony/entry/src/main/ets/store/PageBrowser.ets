import { Chapter, Page, langName } from '../generated/lib/harmonyBook'

// The reader uses positions in the imported chapter, not the manifest's original
// page IDs. Filtering must leave both the displayed number and tap target intact.
export function pagePositions(chapter: Chapter, onlyNotes: boolean): number[] {
  const positions: number[] = []
  chapter.pages.forEach((page: Page, index: number) => {
    if (!onlyNotes || page.notes.length) positions.push(index)
  })
  return positions
}

export function pageLanguages(chapter: Chapter, position: number): string {
  const files = chapter.pages[position].files
  return chapter.languages.filter((lang: string) => !!files[lang])
    .map((lang: string) => langName(lang)).join(' · ') || '缺图'
}

export function pageColumns(width: number, compact: boolean): number {
  const minimum = compact ? 72 : 108
  const count = Math.floor((width + 8) / (minimum + 8))
  return Math.min(compact ? 10 : 6, Math.max(1, count))
}
