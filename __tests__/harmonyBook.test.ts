import { buildBook, laneCrop, pageLanes, readBookmark, stepPanel } from '../src/lib/harmonyBook';

const image = { volume: 'v', chapter: 'c', pageIndex: 2, name: 'page.png', asset: 'assets/page.png', lang: 'ja' };
const manifest = {
  schemaVersion: 2,
  storageMode: 'packaged',
  inventory: {
    volumes: [{ volume: 'v', chapters: [{ chapter: 'c', pages: 4 }] }],
    images: [image, { ...image, lang: 'zh' }, { ...image, pageIndex: 0, lang: 'zh' }],
  },
};
const config = JSON.stringify({
  data: { langOrder: ['zh', 'ja'], volumes: { v: { title: 'Volume', chapters: {
    c: { order: [2, 2, 1, 0], excluded: [3], title: 'Intro' },
  } } } },
});
const rect = { x: 0.25, y: 0.5, w: 0.5, h: 0.25 };
const pages = {
  'pages/v/c/0.json': JSON.stringify({ panels: [{ id: 'end', rect }] }),
  'pages/v/c/2.json': JSON.stringify({
    schemaVersion: 4,
    panels: [{ id: 'b', rect, number: 2 }, { id: 'a', rect, number: 1 }, { id: 'c', rect, number: 3 }, null],
    groups: [{ id: 'pair', panelIds: ['c', 'a'] }],
    offsets: { ja: { x: 0.1, y: 0, scale: 1 } },
    panelOffsets: { c: { ja: { x: -0.1, y: 0, scale: 1 } } },
    notes: [
      null,
      { id: 'n', scope: 'panel', panelId: 'c', text: '例', anchor: { lang: 'ja', x: 0.5, y: 0.625 }, tags: 9 },
    ],
  }),
  'pages/v/c/2.json.bak': '{"schemaVersion":99}',
};
const assets = { 'assets/page.png': 'file://app/page.png' };
const book = buildBook(JSON.stringify(manifest), config, pages, assets, 'Demo');
const chapter = book.chapters[0];

describe('HarmonyOS reader', () => {
  it('uses the inventory, volume overrides, language order and visible pages', () => {
    expect(book).toMatchObject({ name: 'Demo', pageCount: 3, imageCount: 3 });
    expect(chapter).toMatchObject({ volume: 'Volume', title: 'Intro', languages: ['zh', 'ja'] });
    expect(chapter.pages.map(page => page.index)).toEqual([2, 1, 0]);
    expect(chapter.pages[0].panels.map(panel => panel.id)).toEqual(['c', 'a', 'b']);
    expect(chapter.pages[0].notes).toMatchObject([{ id: 'n', tags: [] }]);
    expect(pageLanes(chapter, 2, -1, '').map(lane => lane.uri)).toEqual(['file://app/page.png', '']);
  });

  it('steps into panels and skips unpanelled pages in both directions', () => {
    expect(stepPanel(chapter, 0, -1, 1)).toEqual({ page: 0, panel: 0 });
    expect(stepPanel(chapter, 0, -1, -1)).toEqual({ page: 0, panel: 2 });
    expect(stepPanel(chapter, 0, 2, 1)).toEqual({ page: 2, panel: 0 });
    expect(stepPanel(chapter, 2, 0, -1)).toEqual({ page: 0, panel: 2 });
    expect(stepPanel(chapter, 2, 0, 1)).toBeNull();
  });

  it('aligns pins with a clipped panel, fitting to the actual source aspect', () => {
    const [zh, ja] = pageLanes(chapter, 0, 0, '');
    expect(zh.pins).toHaveLength(0);
    expect(ja.pins).toMatchObject([{ u: 0.5, v: 0.5, panelId: 'c' }]);
    expect(laneCrop(ja, 120, 400, 0.5)).toEqual({
      width: 120, height: 120, imageWidth: 240, imageHeight: 480, x: -60, y: -240,
    });
    expect(pageLanes(chapter, 0, -1, 'ja')).toMatchObject([
      { rect: null, pins: [], offset: { x: 0, y: 0, scale: 1 } },
    ]);
  });

  it('restores a position only when still available', () => {
    const valid = { chapter: 0, page: 0, panel: 1, language: 'zh' };
    expect(readBookmark(book, JSON.stringify(valid))).toEqual(valid);
    expect(readBookmark(book, JSON.stringify({ ...valid, panel: 10, language: 'ko' }))).toEqual({
      ...valid, panel: -1, language: '',
    });
    expect(readBookmark(book, JSON.stringify({ ...valid, page: 3 }))).toBeUndefined();
    expect(readBookmark(book, 'bad json')).toBeUndefined();
  });

  it('rejects reference archives, unreadable libraries and unsupported versions', () => {
    const open = (overrides: object, files = assets) =>
      buildBook(JSON.stringify({ ...manifest, ...overrides }), config, pages, files, 'Demo');
    expect(() => open({ storageMode: 'reference' })).toThrow(/打包/);
    expect(() => buildBook(JSON.stringify(manifest), config, pages, {}, 'Demo')).toThrow(/图片/);
    expect(() => open({ schemaVersion: 999 })).toThrow(/schemaVersion/);
  });
});
