import {
  applyDraft,
  noteCategories,
  noteDraft,
  notesInScope,
  readNotePage,
  searchNotes,
} from '../src/lib/notes';
import { CURRENT_SCHEMA_VERSION } from '../src/shared/format';
import { setLocale } from '../src/i18n';
import type { Note } from '../src/shared/types';

const key = { volume: 'A', chapter: '01', pageIndex: 1 };
const original = {
  id: 'mobile-v1',
  scope: 'panel',
  panelId: 'p2',
  text: '**おはよう**',
  tags: ['one,two', '朝'],
  anchor: { lang: 'ja', x: 0.1, y: 0.2 },
  type: 'custom-1',
  images: [{ id: 'i1', name: 'paste.png', dataUrl: 'data:image/png;base64,AAA=' }],
  source: { text: 'Dictionary', url: 'https://example.org' },
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  extra: 42,
} satisfies Note & { extra: number };

describe('project notes', () => {
  it('keeps imported fields and tags intact when only Markdown changes', () => {
    const next = applyDraft([original], { ...noteDraft(original), text: 'New' });
    expect(next).toEqual([{ ...original, updatedAt: expect.any(String), text: 'New' }]);
    expect(original.text).toBe('**おはよう**');
    expect(() => applyDraft([], noteDraft(original))).toThrow();
  });

  it('adds, filters and reassigns page and panel notes by id', () => {
    const first = applyDraft([original], { ...noteDraft(), text: 'Page' });
    const notes = applyDraft(first, {
      ...noteDraft(undefined, 'p1'),
      type: 'lang:ja',
      text: 'こんにちは',
      tags: 'new, 語彙 ， new、 ',
    });
    expect(notesInScope(notes)).toHaveLength(3);
    expect(notesInScope(notes, 'p2')).toEqual([original]);
    expect(notesInScope(notes, 'p1')).toMatchObject([{ tags: ['new', '語彙'], type: 'lang:ja' }]);
    expect(notesInScope(notes, null)).toMatchObject([{ text: 'Page', panelId: null }]);
    const moved = applyDraft(notes, { ...noteDraft(original), panelId: null });
    expect(notesInScope(moved, null)).toHaveLength(2);
    expect(notesInScope(moved, 'p2')).toHaveLength(0);
  });

  it('places, moves and removes a pin without affecting the source note', () => {
    const notes = applyDraft([], { ...noteDraft(undefined, 'p1'), text: 'New', anchor: original.anchor });
    expect(notes[0].anchor).toEqual(original.anchor);
    const anchor = { x: 0.4, y: 0.7, lang: 'zh' };
    const moved = applyDraft(notes, { ...noteDraft(notes[0]), anchor });
    expect(moved[0].anchor).toEqual(anchor);
    const removed = applyDraft(moved, { ...noteDraft(moved[0]), anchor: undefined });
    expect(JSON.stringify(removed)).not.toContain('"anchor"');
    expect(notes[0].anchor).toEqual(original.anchor);
  });

  it('matches text, tags and category names within the current scope', () => {
    const notes = applyDraft([original], { ...noteDraft(), text: 'An English phrase' });
    const types = noteCategories([], [{ id: 'custom-1', name: '口語', color: '#6ca8fb' }], notes);
    expect(searchNotes(notes, ' ENGLISH ', types)).toHaveLength(1);
    expect(searchNotes(notes, '#朝', types)).toEqual([original]);
    expect(searchNotes(notes, '口語', types)).toEqual([original]);
    expect(searchNotes(notesInScope(notes, null), '口語', types)).toEqual([]);
  });

  it('retains imported and legacy notes with colliding ids during a read', () => {
    const payload = {
      ...key,
      panels: [],
      notes: [original],
      schemaVersion: 1,
      annotations: [{ id: 'old' }],
      custom: true,
    };
    const row = { doc_json: JSON.stringify(payload), text: 'Markdown **v1**', updated_at: '2025-01-01' };
    const doc = readNotePage(key, 'rtl', row);
    expect(doc.notes[0]).toEqual(original);
    expect(doc.notes[1]).toMatchObject({
      id: 'mobile-v1-1',
      text: row.text,
      scope: 'page',
      type: 'background',
      updatedAt: row.updated_at,
    });
    expect(doc).toMatchObject({
      schemaVersion: CURRENT_SCHEMA_VERSION.page,
      annotations: [{ allLangs: true }],
      custom: true,
    });
    expect(row.doc_json).toBe(JSON.stringify(payload));
    expect(readNotePage(key, 'rtl', row)).toEqual(doc);
  });

  it.each([
    '{bad',
    JSON.stringify({ ...key, panels: [], notes: [original, original] }),
    JSON.stringify({ ...key, panels: [], notes: [null] }),
    JSON.stringify({ ...key, panels: [], notes: [], schemaVersion: 999 }),
    JSON.stringify({ ...key, pageIndex: 10, panels: [], notes: [] }),
  ])('does not substitute empty pages for damaged or mismatched rows', doc_json => {
    expect(() => readNotePage(key, 'rtl', { doc_json, text: 'old', updated_at: '2025' })).toThrow();
  });

  it('uses localized categories, imported custom types and unknown ids', () => {
    setLocale('ja');
    const custom = { id: 'custom-1', name: '口語', color: '#6ca8fb' };
    const types = noteCategories(['zh', 'ja'], [custom], [original, { ...original, type: 'unknown' }]);
    expect(types.get('lang:zh')?.name).toBe('中文');
    expect(types.get('vocab')?.name).toBe('単語');
    expect(types.get('custom-1')).toEqual(custom);
    expect(types.get('unknown')?.name).toBe('unknown');
    setLocale('en');
  });
});
