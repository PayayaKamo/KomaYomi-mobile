// Keep the file format, inventory builder and panel order identical on all mobile platforms.
import { buildLibrary } from './library';
import { findArchiveEntry, normalizeConfig, normalizeManifest, parsePageDoc } from './projectFormat';
import { applyGroupOrder, sortReadingOrder } from '../shared/panelOrder';
import { stepPanelTarget } from './panelNavigation';
import { compareOffset, fitCrop, visiblePins, type NotePin } from './compareImage';
import { langName, type AlignOffset, type PageDoc, type Panel, type Note, type PanelRect } from '../shared/types';

export interface Page {
  index: number;
  files: Record<string, string>;
  panels: Panel[];
  notes: Note[];
  offsets: PageDoc['offsets'];
  panelOffsets: PageDoc['panelOffsets'];
}

export interface Chapter {
  volume: string;
  title: string;
  languages: string[];
  pages: Page[];
}

export interface Book {
  name: string;
  pageCount: number;
  imageCount: number;
  chapters: Chapter[];
}

// Keep the archive intact. A damaged optional note must not prevent a chapter opening.
function readableNotes(notes: Note[]): Note[] {
  const ids = new Set<string>();
  return notes.flatMap(note => {
    if (typeof note?.id !== 'string' || !note.id || ids.has(note.id) || typeof note.text !== 'string') {
      return [];
    }
    ids.add(note.id);
    return [{
      ...note,
      type: typeof note.type === 'string' ? note.type : 'background',
      tags: Array.isArray(note.tags) ? note.tags.filter(tag => typeof tag === 'string') : [],
    }];
  });
}

export function buildBook(
  manifestJson: string,
  configJson: string,
  pagesJson: Record<string, string>,
  assets: Record<string, string>,
  fallbackName: string,
): Book {
  const manifest = normalizeManifest(JSON.parse(manifestJson));
  if (manifest.storageMode !== 'packaged') {
    throw new Error('鸿蒙版目前仅支持打包工程。请在桌面或网页版另存为含图片的 .mnproj。');
  }
  const config = normalizeConfig(JSON.parse(configJson));
  const names = new Set(Object.keys(assets));
  const images = manifest.inventory.images.flatMap(image => {
    const file = findArchiveEntry(names, image.asset);
    return file ? [{ ...image, localPath: assets[file] }] : [];
  });
  const library = buildLibrary(manifest, config, images);
  const docs = new Map<string, PageDoc>();
  for (const name of Object.keys(pagesJson)) {
    const doc = parsePageDoc(name, pagesJson[name], config);
    if (doc) docs.set(JSON.stringify([doc.volume, doc.chapter, doc.pageIndex]), doc);
  }
  const chapters: Chapter[] = [];
  let pageCount = 0;
  for (const volume of library.volumes) {
    for (const chapter of volume.chapters) {
      const languages = new Set<string>();
      const pages = chapter.pages.filter(page => !page.excluded).map(page => {
        Object.keys(page.files).forEach(lang => languages.add(lang));
        const doc = docs.get(JSON.stringify([volume.id, chapter.chapter, page.index]));
        const panels = applyGroupOrder(
          sortReadingOrder(doc?.panels ?? [], doc?.readingDirection ?? volume.defaultDirection ?? 'rtl', p => p.rect),
          doc?.groups,
        );
        return {
          index: page.index,
          files: page.files as Record<string, string>,
          panels,
          notes: readableNotes(doc?.notes ?? []),
          offsets: doc?.offsets ?? {},
          panelOffsets: doc?.panelOffsets ?? {},
        };
      });
      if (!pages.length || !languages.size) continue;
      chapters.push({
        volume: volume.title,
        title: chapter.title ?? chapter.chapter,
        languages: (library.langOrder ?? library.languages).filter(lang => languages.has(lang)),
        pages,
      });
      pageCount += pages.length;
    }
  }
  if (!pageCount) throw new Error('工程中没有可阅读的图片。请检查打包时是否包含了原图。');
  return { name: manifest.name?.trim() || fallbackName, chapters, imageCount: images.length, pageCount };
}

export interface Position {
  page: number;
  panel: number;
}

export function stepPanel(chapter: Chapter, page: number, panel: number, delta: number): Position | null {
  const pages = chapter.pages;
  const current = pages[page];
  if (!current) return null;
  if (panel < 0 && current.panels.length) {
    return { page, panel: delta > 0 ? 0 : current.panels.length - 1 };
  }
  const byIndex = new Map(pages.map(p => [p.index, p.panels]));
  const target = stepPanelTarget(pages, index => byIndex.get(index) ?? [],
    current.index, panel, delta);
  if (!target) return null;
  return { page: pages.findIndex(p => p.index === target.pageIndex), panel: target.panelIndex };
}

export interface Lane {
  key: string;
  uri: string;
  label: string;
  rect: PanelRect | null;
  offset: AlignOffset;
  pins: NotePin[];
}

/** An empty selection shows all languages side by side. A selected language shows the original. */
export function pageLanes(chapter: Chapter, pageIndex: number, panelIndex: number, selected: string): Lane[] {
  const page = chapter.pages[pageIndex];
  const panel = page.panels[panelIndex];
  const rect = panel?.rect ?? null;
  return (selected ? [selected] : chapter.languages).map(lang => {
    const offset = selected && !panel
      ? compareOffset()
      : compareOffset(page.offsets[lang], panel && page.panelOffsets[panel.id]?.[lang]);
    return {
      key: JSON.stringify([page.index, panelIndex, selected, lang]),
      uri: page.files[lang] ?? '',
      label: langName(lang),
      rect,
      offset,
      pins: selected && !panel ? [] : visiblePins(page.notes, lang, rect, panel?.id, offset),
    };
  });
}

export interface Crop {
  width: number;
  height: number;
  imageWidth: number;
  imageHeight: number;
  x: number;
  y: number;
}

export function laneCrop(lane: Lane, width: number, height: number, aspect: number): Crop {
  const crop = fitCrop({ width, height }, { width: aspect, height: 1 }, lane.rect, lane.offset);
  if (!crop) return { width, height, imageWidth: width, imageHeight: height, x: 0, y: 0 };
  const { frame, image } = crop;
  return { ...frame, imageWidth: image.width, imageHeight: image.height, x: image.left, y: image.top };
}

export interface Bookmark extends Position {
  chapter: number;
  language: string;
}

export function readBookmark(book: Book, value: string): Bookmark | undefined {
  if (!value) return;
  try {
    const mark = JSON.parse(value) as Bookmark;
    if (!Number.isInteger(mark.chapter) || !Number.isInteger(mark.page)) return;
    const chapter = book.chapters[mark.chapter];
    const page = chapter?.pages[mark.page];
    if (!page) return;
    if (!Number.isInteger(mark.panel) || !page.panels[mark.panel]) mark.panel = -1;
    if (!chapter.languages.includes(mark.language)) mark.language = '';
    return mark;
  } catch {
    return;
  }
}

export { langName };
export type { NotePin } from './compareImage';
export type { Note } from '../shared/types';
