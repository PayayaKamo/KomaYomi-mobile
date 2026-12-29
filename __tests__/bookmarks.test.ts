import {
  bookmarkKey,
  createBookmark,
  parseBookmarks,
  rateBookmark,
  reviewContent,
  reviewDay,
} from '../src/lib/bookmarks';
import { buildLibrary } from '../src/lib/library';
import { applyDraft, noteDraft } from '../src/lib/notes';
import {
  findReadingPage,
  type ReadingProgress,
} from '../src/lib/readingProgress';

const position: ReadingProgress = {
  volumeId: 'v',
  chapterId: '01',
  pageIndex: 2,
  view: 'compare',
  display: {
    mode: 'overlay',
    maskEnabled: true,
    hidden: ['zh'],
    focusLang: 'ja',
  },
};
const page = createBookmark(position);
const panel = createBookmark({ ...position, panelId: 'p3' }, 3);

describe('mobile bookmarks', () => {
  it('remembers presentation preferences and keeps page and panel identities distinct', () => {
    const original = createBookmark(
      { ...position, panelId: 'p3', view: 'original' },
      3,
    );
    expect(original.panelId).toBeNull();
    expect(bookmarkKey(original)).toBe(bookmarkKey(page));
    expect(bookmarkKey(panel)).not.toBe(bookmarkKey(page));
    const duplicate = { ...panel, panelNo: 1 };
    const marks = parseBookmarks(
      JSON.stringify([page, panel, duplicate, original]),
    );
    expect(marks).toEqual([page, panel]);
    expect(marks[1].display).toEqual(position.display);
  });

  it('persists only reader data and rejects damaged settings without overwriting them', () => {
    const extra = { ...position, images: ['sensitive'], notes: ['notes'] };
    expect(createBookmark(extra)).toEqual(page);
    expect(parseBookmarks(null)).toEqual([]);
    expect(() => parseBookmarks('{')).toThrow();
    expect(() => parseBookmarks('{}')).toThrow();
    const bad = [
      null,
      {},
      { ...panel, panelId: null },
      { ...panel, pageIndex: -1 },
      { ...panel, step: 6 },
      { ...panel, due: -1 },
    ];
    expect(
      parseBookmarks(JSON.stringify([...bad, { ...page, notes: ['extra'] }])),
    ).toEqual([page]);
  });

  it('uses the stable page id through reordering and excludes stale or hidden pages', () => {
    const library = buildLibrary(
      {
        schemaVersion: 2,
        storageMode: 'packaged',
        inventory: {
          volumes: [{ volume: 'v', chapters: [{ chapter: '01', pages: 3 }] }],
          images: [],
        },
      },
      {
        volumes: {
          v: { chapters: { '01': { order: [1, 2, 0], excluded: [1] } } },
        },
      },
      [],
    );
    expect(findReadingPage(library, panel)).toMatchObject({
      page: 1,
      total: 2,
      entry: { index: 2 },
    });
    expect(findReadingPage(library, { ...page, pageIndex: 1 })).toBeNull();
    expect(findReadingPage(library, { ...page, pageIndex: 9 })).toBeNull();
    library.volumes[0].hiddenChapters = ['01'];
    expect(findReadingPage(library, page)).toBeNull();
  });

  it('reveals page notes and panel notes together on a page, but only matching notes on a panel', () => {
    const pageNotes = applyDraft([], { ...noteDraft(), text: 'whole page' });
    const notes = applyDraft(pageNotes, {
      ...noteDraft(undefined, 'p3'),
      text: 'answer',
    });
    const doc = {
      panels: [{ id: 'p3', rect: { x: 0, y: 0, w: 1, h: 1 } }],
      notes,
    };
    expect(reviewContent(page, doc)?.notes).toEqual(notes);
    expect(reviewContent(panel, doc)?.notes).toEqual([notes[0]]);
    expect(reviewContent(panel, { ...doc, panels: [] })).toBeNull();
  });
});

describe('review schedule', () => {
  it('counts local calendar days across midnight, leap day, DST and year-end', () => {
    for (const date of [
      new Date(2024, 1, 29),
      new Date(2026, 2, 8),
      new Date(2026, 11, 31),
    ]) {
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      expect(reviewDay(end)).toBe(reviewDay(date));
      expect(reviewDay(new Date(end.getTime() + 1))).toBe(reviewDay(date) + 1);
    }
  });

  it('caps the remembered interval at 30 days and preserves the target', () => {
    let mark = panel;
    let today = 20000;
    for (const interval of [1, 3, 7, 14, 30, 30]) {
      mark = rateBookmark(mark, true, today);
      today += interval;
      expect(mark.due).toBe(today);
      expect(bookmarkKey(mark)).toEqual(bookmarkKey(panel));
    }
    expect(mark.step).toBe(5);
  });

  it('keeps early practice on schedule, but a missed card becomes due immediately', () => {
    const scheduled = { ...panel, step: 4, due: 110 };
    expect(rateBookmark(scheduled, true, 100)).toEqual(scheduled);
    const missed = rateBookmark(scheduled, false, 100);
    expect(missed).toEqual({ ...panel, step: 0, due: 100 });
    expect(rateBookmark(missed, true, 100).due).toBe(101);
    expect(rateBookmark(scheduled, true, 115).due).toBe(145);
  });
});
