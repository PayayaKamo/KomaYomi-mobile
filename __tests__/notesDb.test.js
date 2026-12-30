// Run the real schema and SQL in memory. Node 22.11–22.12 need --experimental-sqlite.
import {
  deleteProjectRecord,
  getSetting,
  setSetting,
  getAnnotatedPages,
  getExportPages,
  getNotePage,
  getPageDocs,
  initDatabase,
  insertProject,
  savePageNotes,
} from '../src/lib/db';
import { applyDraft, noteDraft } from '../src/lib/notes';
import { createBookmark, parseBookmarks, rateBookmark } from '../src/lib/bookmarks';

const sqlite = process.getBuiltinModule('node:sqlite');
let mockDb;
jest.mock('@op-engineering/op-sqlite', () => ({
  open: () => {
    const client = {
      execute: async (sql, args = []) => ({ rows: mockDb.prepare(sql).all(...args) }),
      transaction: async fn => {
        mockDb.exec('BEGIN');
        try {
          await fn(client);
          mockDb.exec('COMMIT');
        } catch (error) {
          mockDb.exec('ROLLBACK');
          throw error;
        }
      },
    };
    return client;
  },
}));

const sqliteSuite = sqlite ? describe : describe.skip;

sqliteSuite('SQLite project notes', () => {
  beforeEach(async () => {
    mockDb = new sqlite.DatabaseSync(':memory:');
    await initDatabase();
    mockDb.exec(`
      INSERT INTO projects VALUES ('p','Name','reference','a','2025','/p','{}','{}','{}','[]',NULL);
      INSERT INTO notes VALUES ('p','v','ch',0,'old markdown','2025');
      INSERT INTO pages VALUES ('p','v','ch',1,
        '{"volume":"v","chapter":"ch","pageIndex":1,"panels":[],"notes":[{"id":"a","text":"Hello","scope":"page"}]}');
      INSERT INTO pages VALUES ('p','v','ch',2,'not JSON');
    `);
  });
  afterEach(() => mockDb.close());

  it('exports the current project and legacy notes without changing the database', async () => {
    const project = { id: 'p', library: { volumes: [] } };
    await expect(getExportPages(project)).rejects.toThrow();
    mockDb.exec("DELETE FROM pages WHERE page_index = 2");
    mockDb.exec("INSERT INTO notes VALUES ('other','v','ch',0,'other','2025')");
    const docs = await getExportPages(project);
    expect(docs.map(d => d.notes[0].text)).toEqual(['old markdown', 'Hello']);
    expect(await getExportPages({ ...project, id: 'other' })).toHaveLength(1);
    expect(mockDb.prepare('SELECT COUNT(*) AS n FROM notes').get().n).toBe(2);
  });

  it('persists local review progress separately and removes only the deleted project’s settings', async () => {
    const page = createBookmark({ volumeId: 'v', chapterId: 'ch', pageIndex: 1, view: 'compare' });
    const rated = rateBookmark(page, true, 100);
    await setSetting('bookmarks:p', JSON.stringify([rated]));
    await setSetting('bookmarks:q', JSON.stringify([page]));
    await setSetting('progress:p', 'reading position');
    expect(parseBookmarks(await getSetting('bookmarks:p'))).toEqual([rated]);
    expect(await getSetting('progress:p')).toBe('reading position');
    expect((await getNotePage('p', 'v', 'ch', 1)).notes[0].text).toBe('Hello');
    await deleteProjectRecord('p');
    expect(await getSetting('bookmarks:p')).toBeNull();
    expect(parseBookmarks(await getSetting('bookmarks:q'))).toEqual([page]);
  });

  it('rolls back project and image rows when inserting a page fails', async () => {
    const project = {
      id: 'q',
      name: 'Test',
      storageMode: 'packaged',
      sourceFile: 'demo.mnproj',
      importedAt: '2026',
      directory: '/q',
      manifest: {},
      config: {},
      library: {},
      warnings: [],
    };
    const page = { volume: 'v', chapter: 'ch', pageIndex: 0, notes: [], panels: [] };
    const image = {
      ...page,
      projectId: project.id,
      lang: 'ja',
      name: 'page.png',
      localPath: '/q/page.png',
      size: 10,
    };
    mockDb.exec("CREATE TRIGGER fail BEFORE INSERT ON pages BEGIN SELECT RAISE(ABORT, 'test'); END");
    await expect(insertProject(project, [image], [page])).rejects.toThrow('test');
    expect(mockDb.prepare("SELECT * FROM projects WHERE id='q'").all()).toHaveLength(0);
    expect(mockDb.prepare("SELECT * FROM images WHERE project_id='q'").all()).toHaveLength(0);
    mockDb.exec('DROP TRIGGER fail');
    await insertProject(project, [image], [page]);
    expect((await getNotePage('q', 'v', 'ch', 0)).notes).toEqual([]);
  });

  it('combines imported and old badge counts and never writes on read', async () => {
    expect(await getAnnotatedPages('p', 'v', 'ch')).toEqual(new Set([0, 1]));
    expect(await getAnnotatedPages('p', 'v', 'other')).toEqual(new Set());
    const page = await getNotePage('p', 'v', 'ch', 0, 'ltr');
    expect(page.notes).toMatchObject([{ text: 'old markdown' }]);
    expect(page.readingDirection).toBe('ltr');
    expect(mockDb.prepare('SELECT * FROM notes').all()).toHaveLength(1);
    expect(mockDb.prepare('SELECT * FROM pages').all()).toHaveLength(2);
    await expect(getNotePage('p', 'v', 'ch', 2)).rejects.toThrow();
    await expect(getNotePage('nonexistent', 'v', 'ch', 0)).rejects.toThrow();
  });

  it('rolls back both writes if the old note cannot be removed', async () => {
    const page = await getNotePage('p', 'v', 'ch', 0);
    mockDb.exec("CREATE TRIGGER fail BEFORE DELETE ON notes BEGIN SELECT RAISE(ABORT, 'test'); END");
    try {
      await expect(savePageNotes('p', page, [])).rejects.toThrow('test');
      expect(mockDb.prepare('SELECT * FROM notes').all()).toHaveLength(1);
      expect(mockDb.prepare('SELECT * FROM pages').all()).toHaveLength(2);
    } finally {
      mockDb.exec('DROP TRIGGER fail');
    }
  });

  it('saves, reopens and deletes without reviving a migrated note or losing another edit', async () => {
    const before = await getNotePage('p', 'v', 'ch', 0, 'ltr');
    const changed = applyDraft(before.notes, { ...noteDraft(), text: 'new' });
    const saved = await savePageNotes('p', before, changed);
    expect((await getPageDocs('p', 'v', 'ch'))['0']).toEqual(saved);
    expect((await getNotePage('p', 'v', 'ch', 0)).notes).toEqual(changed);
    expect(mockDb.prepare('SELECT * FROM notes').all()).toHaveLength(0);
    await expect(savePageNotes('p', before, [])).rejects.toThrow('Notes changed');
    await savePageNotes('p', saved, []);
    expect((await getNotePage('p', 'v', 'ch', 0)).notes).toHaveLength(0);
    expect(await getAnnotatedPages('p', 'v', 'ch')).toEqual(new Set([1]));
  });
});
