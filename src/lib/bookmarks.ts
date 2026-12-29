import type { PageDoc } from '../types/project';
import { notesInScope } from './notes';
import type { ReadingProgress } from './readingProgress';

export type Bookmark = ReadingProgress & {
  /** A display hint only. Panel ids are the stable navigation target. */
  panelNo: number | null;
  step: number;
  due: number;
};

const intervals = [1, 3, 7, 14, 30];
export const DAY_MS = 86400000;

/** Count local calendar days so crossing a DST boundary cannot shift a review. */
export function reviewDay(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

export function rateBookmark(
  mark: Bookmark,
  remembered: boolean,
  today = reviewDay(),
): Bookmark {
  if (!remembered) return { ...mark, step: 0, due: today };
  if (mark.due > today) return mark;
  const step = Math.min(mark.step + 1, intervals.length);
  return { ...mark, step, due: today + intervals[step - 1] };
}

export function bookmarkKey(mark: ReadingProgress) {
  return JSON.stringify([
    mark.volumeId,
    mark.chapterId,
    mark.pageIndex,
    mark.panelId ?? null,
  ]);
}

/** A removed panel must not silently show another panel's answer. */
export function reviewContent(
  mark: Bookmark,
  doc: Pick<PageDoc, 'panels' | 'notes'>,
) {
  const panel = doc.panels.find(item => item.id === mark.panelId);
  if (mark.panelId && !panel) return null;
  return { panel, notes: notesInScope(doc.notes, mark.panelId ?? undefined) };
}

/** Persist the destination and reader preferences only. The artwork and notes are read live. */
export function createBookmark(
  position: ReadingProgress,
  panelNo: number | null = null,
): Bookmark {
  const { volumeId, chapterId, pageIndex, view, display } = position;
  const panelId = view === 'compare' ? position.panelId ?? null : null;
  const mark: Bookmark = {
    volumeId,
    chapterId,
    pageIndex,
    view,
    panelId,
    panelNo: panelId ? panelNo : null,
    step: 0,
    due: 0,
  };
  if (display && typeof display === 'object') {
    mark.display = {
      mode: display.mode === 'overlay' ? 'overlay' : 'split',
      maskEnabled: display.maskEnabled === true,
      hidden: Array.isArray(display.hidden)
        ? display.hidden.filter(item => typeof item === 'string')
        : undefined,
      focusLang:
        typeof display.focusLang === 'string' ? display.focusLang : undefined,
    };
  }
  return mark;
}

export function parseBookmarks(raw: string | null): Bookmark[] {
  if (raw === null) return [];
  const parsed = JSON.parse(raw);
  // A broken setting must not be silently replaced when the reader next adds a bookmark.
  if (!Array.isArray(parsed)) throw new Error('Invalid bookmarks');
  const seen = new Set<string>();
  const marks: Bookmark[] = [];
  for (const item of parsed) {
    if (
      !item ||
      typeof item.volumeId !== 'string' ||
      typeof item.chapterId !== 'string' ||
      !Number.isSafeInteger(item.pageIndex) ||
      item.pageIndex < 0 ||
      (item.view !== 'compare' && item.view !== 'original') ||
      !(
        (item.panelId === null && item.panelNo === null) ||
        (item.view === 'compare' &&
          typeof item.panelId === 'string' &&
          item.panelId.trim() &&
          (item.panelNo === null ||
            (Number.isSafeInteger(item.panelNo) && item.panelNo > 0)))
      ) ||
      !Number.isInteger(item.step) ||
      item.step < 0 ||
      item.step > intervals.length ||
      !Number.isInteger(item.due) ||
      item.due < 0 ||
      item.due >= 100000000
    )
      continue;
    const key = bookmarkKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    marks.push({
      ...createBookmark(item, item.panelNo),
      step: item.step,
      due: item.due,
    });
  }
  return marks;
}
