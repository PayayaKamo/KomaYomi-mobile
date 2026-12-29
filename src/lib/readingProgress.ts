import type { Library } from '../types/project';
import type { ReaderView } from './deeplink';

export type ReaderDisplay = {
  mode?: 'split' | 'overlay';
  maskEnabled?: boolean;
  hidden?: string[];
  focusLang?: string;
};

export type ReadingProgress = {
  volumeId: string;
  chapterId: string;
  /** Stable page index in the imported project, independent of reading order. */
  pageIndex: number;
  view: ReaderView;
  panelId?: string | null;
  display?: ReaderDisplay;
};

/** Resolve a saved position against the current chapter order and visible pages. */
export function resolveReadingProgress(library: Library, raw: string | null) {
  if (!raw) return null;
  let saved: Partial<ReadingProgress> | null;
  try {
    saved = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!saved) return null;
  const { volumeId, chapterId, pageIndex, view, panelId } = saved;
  if (
    typeof volumeId !== 'string' ||
    typeof chapterId !== 'string' ||
    typeof pageIndex !== 'number' ||
    !Number.isSafeInteger(pageIndex) ||
    pageIndex < 0 ||
    (view !== 'compare' && view !== 'original')
  ) {
    return null;
  }

  const volume = library.volumes.find(item => item.id === volumeId);
  if (!volume || volume.hiddenChapters?.includes(chapterId)) return null;
  const chapter = volume.chapters.find(item => item.chapter === chapterId);
  if (!chapter) return null;
  const pages = chapter.pages.filter(page => !page.excluded);
  const index = pages.findIndex(page => page.index === pageIndex);
  if (index < 0) return null;

  const files = pages[index].files;
  const preferred = library.langOrder?.find(
    lang => typeof files[lang] === 'string' && files[lang],
  );
  const position: ReadingProgress = {
    volumeId,
    chapterId,
    pageIndex,
    view,
    panelId:
      view === 'compare' && typeof panelId === 'string' && panelId.trim()
        ? panelId
        : null,
  };
  const display = saved.display;
  if (display && typeof display === 'object') {
    position.display = {
      mode: display.mode === 'overlay' ? 'overlay' : 'split',
      maskEnabled: display.maskEnabled === true,
      hidden: Array.isArray(display.hidden)
        ? display.hidden.filter(lang => volume.languages.includes(lang))
        : undefined,
      focusLang: display.focusLang && volume.languages.includes(display.focusLang)
        ? display.focusLang : undefined,
    };
  }
  return {
    position,
    volumeTitle: volume.title || volumeId,
    chapterTitle: chapter.title || chapterId,
    page: index + 1,
    total: pages.length,
    thumbnail: preferred
      ? files[preferred]
      : Object.values(files).find(Boolean),
  };
}
