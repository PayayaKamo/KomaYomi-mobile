import { buildLibrary } from '../src/lib/library';
import { resolveReadingProgress } from '../src/lib/readingProgress';

const library = buildLibrary(
  {
    schemaVersion: 2,
    storageMode: 'packaged',
    inventory: {
      volumes: [
        {
          volume: 'v1',
          languages: ['ja', 'zh'],
          chapters: [
            { chapter: '01', pages: 5 },
            { chapter: '02', pages: 1 },
          ],
        },
      ],
      images: [],
    },
  },
  {
    langOrder: ['zh', 'ja'],
    volumes: {
      v1: {
        title: 'Vol. 1',
        chapters: {
          '01': { title: 'Intro', order: [3, 4, 0, 1, 2], excluded: [0, 3] },
        },
      },
    },
  },
  ['ja', 'zh'].map(lang => ({
    volume: 'v1',
    chapter: '01',
    pageIndex: 4,
    lang,
    name: '05.png',
    localPath: `/${lang}/05.png`,
  })),
);
const saved = {
  volumeId: 'v1',
  chapterId: '01',
  pageIndex: 4,
  view: 'compare',
  panelId: 'p3',
};

describe('reading progress', () => {
  it('restores the selected language and mask without keeping unknown lanes', () => {
    const display = { mode: 'overlay', maskEnabled: true, hidden: ['ja', 'old'], focusLang: 'zh' };
    const raw = JSON.stringify({ ...saved, display });
    expect(resolveReadingProgress(library, raw)?.position.display).toEqual({ ...display, hidden: ['ja'] });
  });

  it('shows the visible position but resumes the original page and panel', () => {
    expect(resolveReadingProgress(library, JSON.stringify(saved))).toEqual({
      position: saved,
      volumeTitle: 'Vol. 1',
      chapterTitle: 'Intro',
      page: 1,
      total: 3,
      thumbnail: '/zh/05.png',
    });
  });

  it('opens original view without a stale panel or a required image', () => {
    const raw = JSON.stringify({
      ...saved,
      chapterId: '02',
      pageIndex: 0,
      view: 'original',
    });
    const progress = resolveReadingProgress(library, raw);
    expect(progress?.position).toMatchObject({
      view: 'original',
      panelId: null,
    });
    expect(progress?.chapterTitle).toBe('02');
    expect(progress?.thumbnail).toBeUndefined();
  });

  it('hides progress in a hidden chapter', () => {
    const hidden = {
      ...library,
      volumes: [{ ...library.volumes[0], hiddenChapters: ['01'] }],
    };
    expect(resolveReadingProgress(hidden, JSON.stringify(saved))).toBeNull();
  });

  it.each([undefined, null, '', '  '])(
    'allows a page without a panel (%p)',
    panelId => {
      const raw = JSON.stringify({ ...saved, panelId });
      expect(resolveReadingProgress(library, raw)?.position.panelId).toBeNull();
    },
  );

  it.each([
    { volumeId: 'gone' },
    { chapterId: 'gone' },
    { pageIndex: 3 }, // excluded
    { pageIndex: 5 }, // missing
    { pageIndex: '4' },
    { pageIndex: -1 },
    { pageIndex: 1.25 },
    { view: 'unsupported' },
  ])('ignores stale or invalid positions (%p)', change => {
    const raw = JSON.stringify({ ...saved, ...change });
    expect(resolveReadingProgress(library, raw)).toBeNull();
  });

  it.each([null, '', 'null', '[', '{}', '42'])(
    'ignores corrupt settings (%p)',
    raw => {
      expect(resolveReadingProgress(library, raw)).toBeNull();
    },
  );
});
