import { CachesDirectoryPath, moveFile, readFile } from '@dr.pogodin/react-native-fs';
import { keepLocalCopy, pickDirectory } from '@react-native-documents/picker';
import { strToU8, zipSync } from 'fflate';
import { bytesToBase64 } from '../src/lib/base64';
import { insertProject } from '../src/lib/db';
import {
  copyImageDirectory,
  extractArchive,
  removeDirectory,
  writeBase64File,
} from '../src/lib/files';
import {
  attachReferenceFolder,
  finalizePreparedProject,
  importPickedProject,
  prepareProject,
} from '../src/lib/projectImport';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/缓存 100%20',
  readFile: jest.fn(),
  moveFile: jest.fn(),
}));
jest.mock('@react-native-documents/picker', () => ({
  types: { allFiles: '*/*' },
  pick: jest.fn(async () => [
    {
      uri: 'file:///source/' + encodeURIComponent('格读 01.mnproj'),
      name: '格读 01.mnproj',
    },
  ]),
  keepLocalCopy: jest.fn(),
  pickDirectory: jest.fn(async () => ({ uri: 'tree://picked' })),
}));
jest.mock('../src/lib/files', () => ({
  archiveScratchDirectory: () => '/scratch',
  projectDirectory: () => '/project',
  extractArchive: jest.fn(),
  copyImageDirectory: jest.fn(),
  ensureDir: jest.fn(),
  removeDirectory: jest.fn(),
  writeBase64File: jest.fn(),
}));
jest.mock('../src/lib/db', () => ({
  insertProject: jest.fn(),
}));

const archive = { path: '/picked/demo.mnproj', name: 'demo.mnproj' };
const image = {
  volume: 'v',
  chapter: '01',
  pageIndex: 0,
  name: '01.jpg',
  lang: 'ja',
  asset: 'assets/shared.jpg',
};
const manifest = {
  schemaVersion: 1,
  storageMode: 'packaged',
  inventory: { volumes: [], images: [image, { ...image, lang: 'zh' }] },
};

const cacheFolder = CachesDirectoryPath + '/cb54850b-6523-4289-9a39-ec4b18a4a8f2';

function mockCacheCopy(folder = cacheFolder) {
  jest.mocked(keepLocalCopy).mockImplementationOnce(async ({ files }) => [
    {
      status: 'success',
      sourceUri: files[0].uri,
      localUri: folder
        ? 'file://' + encodeURI(folder + '/' + files[0].fileName)
        : files[0].uri,
    },
  ]);
}

function nativeArchive(entries: Record<string, string>) {
  const sizes = Object.entries(entries).map(([name, text]) => ({
    name,
    size: strToU8(text).length,
  }));
  jest.mocked(extractArchive).mockResolvedValue(sizes);
  jest.mocked(readFile).mockImplementation(async path => {
    const entry = entries[path.slice('/scratch/'.length)];
    if (entry === undefined) {
      throw new Error('Unexpected archive read: ' + path);
    }
    return entry;
  });
}

async function importArchive() {
  const prepared = await prepareProject(archive, undefined, { id: 'sample' });
  return finalizePreparedProject(prepared);
}

beforeEach(() => jest.clearAllMocks());

describe('project import', () => {
  it('decodes the cache URI once and keeps the original project name', async () => {
    mockCacheCopy();
    nativeArchive({
      'manifest.json': JSON.stringify(manifest),
      [image.asset]: 'abc',
    });
    const result = await importPickedProject();
    const { fileName } = jest.mocked(keepLocalCopy).mock.calls[0][0].files[0];
    expect(fileName).toMatch(/^import-[a-z0-9]+\.mnproj$/);
    const path = cacheFolder + '/' + fileName;
    expect(extractArchive).toHaveBeenCalledWith(path, '/scratch');
    expect(result?.project.sourceFile).toBe('格读 01.mnproj');
    expect(result?.project.name).toBe('格读 01');
    expect(removeDirectory).toHaveBeenCalledWith(path);
    expect(removeDirectory).toHaveBeenCalledTimes(2);
  });

  it.each(['', '/source', cacheFolder + '/../other'])(
    'never deletes an unverified picker path (%s)',
    async folder => {
      mockCacheCopy(folder);
      jest.mocked(extractArchive).mockRejectedValueOnce(new Error('bad zip'));
      await expect(importPickedProject()).rejects.toThrow('bad zip');
      expect(removeDirectory).toHaveBeenCalledTimes(1);
      expect(removeDirectory).toHaveBeenCalledWith('/scratch');
    },
  );

  it.each([{}, { title: 'random' }, { inventory: { images: {} } }])(
    'rejects unrelated JSON before folder selection and releases the copy (%p)',
    async raw => {
      mockCacheCopy();
      nativeArchive({ 'manifest.json': JSON.stringify(raw) });
      await expect(importPickedProject()).rejects.toThrow(/inventory/);
      const { fileName } = jest.mocked(keepLocalCopy).mock.calls[0][0].files[0];
      expect(removeDirectory).toHaveBeenCalledWith(cacheFolder + '/' + fileName);
      expect(pickDirectory).not.toHaveBeenCalled();
      expect(insertProject).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, 2])(
    'keeps volume-only chapters without requesting image access (schema %p)',
    async schemaVersion => {
      mockCacheCopy();
      const volumes = [{ volume: 'v', chapters: [{ chapter: '01', pages: 2 }] }];
      nativeArchive({
        'manifest.json': JSON.stringify({
          schemaVersion,
          storageMode: 'reference',
          inventory: { volumes },
        }),
      });
      const result = await importPickedProject();
      expect(result?.project.manifest.inventory.images).toEqual([]);
      expect(result?.project.library.volumes[0].chapters[0].pages).toHaveLength(2);
      expect(result?.warnings).toEqual([]);
      expect(pickDirectory).not.toHaveBeenCalled();
    },
  );

  it.each([100, 101])(
    'does not borrow another language’s same-named image (size %i)',
    async size => {
      const images = [
        { ...image, lang: 'zh', path: 'raw/v/zh/01/01.jpg', size },
        { ...image, path: 'raw/v/ja/01/01.jpg', size: 100 },
      ];
      nativeArchive({
        'manifest.json': JSON.stringify({
          ...manifest,
          storageMode: 'reference',
          inventory: { images },
        }),
      });
      const ja = { relativePath: 'ja/01/01.jpg', name: image.name, size: 100 };
      jest.mocked(copyImageDirectory).mockResolvedValue([ja]);
      const prepared = await prepareProject(archive);
      await attachReferenceFolder(prepared);
      const result = await finalizePreparedProject(prepared);
      expect(result.project.library.volumes[0].chapters[0].pages[0].files).toEqual({
        ja: '/project/ref/ja/01/01.jpg',
      });
      expect(result.missingImages).toBe(1);
      expect(result.warnings).toHaveLength(1);
    },
  );

  it('rejects ties in either direction and files of the wrong size', async () => {
    const images = [
      image,
      { ...image, lang: 'zh' },
      { ...image, name: '02.jpg', pageIndex: 1 },
      { ...image, name: '03.jpg', pageIndex: 2, size: 42 },
    ];
    nativeArchive({
      'manifest.json': JSON.stringify({
        ...manifest,
        storageMode: 'reference',
        inventory: { images },
      }),
    });
    jest.mocked(copyImageDirectory).mockResolvedValue([
      { name: '01.jpg', relativePath: '01.jpg', size: 1 },
      { name: '02.jpg', relativePath: 'a/02.jpg', size: 2 },
      { name: '02.jpg', relativePath: 'b/02.jpg', size: 2 },
      { name: '03.jpg', relativePath: '03.jpg', size: 3 },
    ]);
    const prepared = await prepareProject(archive);
    await attachReferenceFolder(prepared);
    expect(prepared.missing).toHaveLength(4);
    expect(prepared.images).toEqual([]);
  });

  it('cleans up a partial native extraction without touching a project or source file', async () => {
    jest.mocked(extractArchive).mockRejectedValueOnce(new Error('incomplete zip'));
    await expect(importArchive()).rejects.toThrow('incomplete zip');
    expect(removeDirectory).toHaveBeenCalledTimes(1);
    expect(removeDirectory).toHaveBeenCalledWith('/scratch');
    expect(insertProject).not.toHaveBeenCalled();
  });

  it('moves a shared asset once and saves both language rows with migrated v1 notes', async () => {
    const page = {
      schemaVersion: 1,
      notes: [
        { id: 'a', text: '旧笔记' },
        { id: 'b', type: 'lang:ja', anchor: { lang: 'ja', x: 0.5, y: 0.1 } },
      ],
      annotations: [{ id: 'global' }, { id: 'local', lang: 'ja' }],
      extension: { preserved: true },
    };
    nativeArchive({
      'manifest.json': JSON.stringify(manifest),
      'config/library.json': JSON.stringify({ langOrder: ['zh', 'ja'] }),
      'pages/v/01/0.json': JSON.stringify(page),
      'pages/v/01/0.json.bak': '{"schemaVersion":99}',
      'history/pages/v/01/0.json': '{"schemaVersion":99}',
      [image.asset]: 'abc',
    });
    const { project, pages, images } = await importArchive();
    expect(project.manifest.schemaVersion).toBe(2);
    expect(project.library.langOrder).toEqual(['zh', 'ja']);
    expect(pages).toBe(1);
    expect(images).toBe(2);
    expect(moveFile).toHaveBeenCalledTimes(1);
    const [source, target] = jest.mocked(moveFile).mock.calls[0];
    expect(source).toBe('/scratch/' + image.asset);
    expect(target).toMatch(/^\/project\/assets\/.+\.jpg$/);
    expect(insertProject).toHaveBeenCalledTimes(1);
    const [row, storedImages, docs] = jest.mocked(insertProject).mock.calls[0];
    expect(row).toEqual(project);
    expect(storedImages).toEqual([
      expect.objectContaining({ lang: 'ja', localPath: target, size: 3 }),
      expect.objectContaining({ lang: 'zh', localPath: target, size: 3 }),
    ]);
    expect(project.library.volumes[0].chapters[0].pages[0].files).toEqual({
      ja: target,
      zh: target,
    });
    expect(docs).toEqual([
      expect.objectContaining({
        schemaVersion: 4,
        volume: 'v',
        chapter: '01',
        pageIndex: 0,
        notes: [{ ...page.notes[0], type: 'background' }, page.notes[1]],
        annotations: [{ id: 'global', allLangs: true }, page.annotations[1]],
        extension: page.extension,
      }),
    ]);
    expect(removeDirectory).toHaveBeenCalledWith('/scratch');
    expect(removeDirectory).not.toHaveBeenCalledWith('/project');
  });

  it('writes a shared asset once when using the in-memory ZIP fallback', async () => {
    const bytes = new Uint8Array([0, 1, 254, 255]);
    const zip = zipSync({
      'manifest.json': strToU8(JSON.stringify(manifest)),
      [image.asset]: bytes,
    });
    jest.mocked(extractArchive).mockResolvedValue(null);
    jest.mocked(readFile).mockResolvedValue(bytesToBase64(zip));
    const { project } = await importArchive();
    const files = project.library.volumes[0].chapters[0].pages[0].files;
    expect(readFile).toHaveBeenCalledWith(archive.path, 'base64');
    expect(writeBase64File).toHaveBeenCalledTimes(1);
    expect(writeBase64File).toHaveBeenCalledWith(
      files.ja,
      bytesToBase64(bytes),
    );
    expect(files.zh).toBe(files.ja);
    expect(moveFile).not.toHaveBeenCalled();
  });

  it('keeps same-named assets distinct and ignores traversal paths', async () => {
    const images = [
      image,
      { ...image, lang: 'zh', asset: 'assets\\zh\\shared.jpg' },
      { ...image, lang: 'en', asset: '../assets/shared.jpg' },
    ];
    nativeArchive({
      'manifest.json': JSON.stringify({ ...manifest, inventory: { images } }),
      [image.asset]: 'Japanese',
      'assets/zh/shared.jpg': 'Chinese',
    });
    const { project, missingImages } = await importArchive();
    const files = project.library.volumes[0].chapters[0].pages[0].files;
    expect(moveFile).toHaveBeenCalledTimes(2);
    expect(files.ja).not.toBe(files.zh);
    expect(files.en).toBeUndefined();
    expect(missingImages).toBe(1);
  });

  it('migrates v0 file paths, language directories, wrapped config and unversioned pages', async () => {
    nativeArchive({
      'manifest.json': JSON.stringify({
        langDirs: { v: { ja: 'Japanese' } },
        images: [
          {
            volume: 'v',
            chapter: '01',
            pageIndex: 1,
            file: 'v\\Japanese\\01\\02.jpg',
          },
        ],
      }),
      'config/library.json': JSON.stringify({
        data: {
          volumes: {
            v: {
              title: 'Vol. 1',
              defaultDirection: 'vertical-rl',
              chapters: {
                '01': { title: 'Intro', order: [1, 0], excluded: [0] },
              },
            },
          },
        },
      }),
      'pages/v/01/1.json': JSON.stringify({
        version: 1,
        notes: [{ id: 'a', text: '古いメモ' }],
      }),
    });
    jest.mocked(copyImageDirectory).mockResolvedValue([
      { relativePath: 'other/02.jpg', name: '02.jpg', size: 3 },
      { relativePath: 'v/japanese/01/02.jpg', name: '02.jpg', size: 4 },
    ]);
    const prepared = await prepareProject(archive);
    expect(prepared.storageMode).toBe('reference');
    expect(prepared.manifest).toMatchObject({
      schemaVersion: 2,
      language: { volumes: { v: { ja: 'Japanese' } } },
      inventory: { images: [{ name: '02.jpg', path: 'v/Japanese/01/02.jpg' }] },
    });
    expect(prepared.pageDocs[0]).toMatchObject({
      schemaVersion: 4,
      readingDirection: 'vertical-rl',
      pageIndex: 1,
      notes: [{ id: 'a', text: '古いメモ', type: 'background' }],
    });
    expect(prepared.pageDocs[0]).not.toHaveProperty('version');
    await attachReferenceFolder(prepared);
    const { project } = await finalizePreparedProject(prepared);
    const volume = project.library.volumes[0];
    expect(volume.title).toBe('Vol. 1');
    expect(volume.langDirs.ja).toBe('Japanese');
    expect(volume.chapters[0]).toMatchObject({
      title: 'Intro',
      pages: [
        { index: 1, files: { ja: '/project/ref/v/japanese/01/02.jpg' } },
        { index: 0, excluded: true },
      ],
    });
  });

  it.each([
    { manifestVersion: 3, pageVersion: 4, config: { schemaVersion: 1 } },
    { manifestVersion: 2, pageVersion: 5, config: { schemaVersion: 1 } },
    { manifestVersion: 2, pageVersion: 4, config: { schemaVersion: 2 } },
    {
      manifestVersion: 2,
      pageVersion: 4,
      config: { data: { schemaVersion: 2 } },
    },
  ])(
    'rejects newer schemas before moving images or writing the database (%p)',
    async ({ manifestVersion, pageVersion, config }) => {
      nativeArchive({
        'manifest.json': JSON.stringify({
          ...manifest,
          schemaVersion: manifestVersion,
        }),
        'pages/v/01/0.json': JSON.stringify({ schemaVersion: pageVersion }),
        'config/library.json': JSON.stringify(config),
        [image.asset]: 'abc',
      });
      await expect(importArchive()).rejects.toThrow(/schemaVersion/);
      expect(moveFile).not.toHaveBeenCalled();
      expect(writeBase64File).not.toHaveBeenCalled();
      expect(insertProject).not.toHaveBeenCalled();
      expect(removeDirectory).toHaveBeenCalledWith('/scratch');
      expect(removeDirectory).toHaveBeenCalledWith('/project');
    },
  );

  it.each([-1, 100001])(
    'cleans up both directories if the chapter declares %i pages',
    async pages => {
      nativeArchive({
        'manifest.json': JSON.stringify({
          ...manifest,
          inventory: {
            ...manifest.inventory,
            volumes: [{ volume: 'v', chapters: [{ chapter: '01', pages }] }],
          },
        }),
        [image.asset]: 'abc',
      });
      await expect(importArchive()).rejects.toThrow(/page/i);
      expect(insertProject).not.toHaveBeenCalled();
      expect(removeDirectory).toHaveBeenCalledWith('/scratch');
      expect(removeDirectory).toHaveBeenCalledWith('/project');
    },
  );

  it('discards materialized images if saving the database transaction fails', async () => {
    nativeArchive({
      'manifest.json': JSON.stringify(manifest),
      [image.asset]: 'abc',
    });
    jest.mocked(insertProject).mockRejectedValueOnce(new Error('disk full'));
    await expect(importArchive()).rejects.toThrow('disk full');
    expect(moveFile).toHaveBeenCalledTimes(1);
    expect(removeDirectory).toHaveBeenCalledWith('/scratch');
    expect(removeDirectory).toHaveBeenCalledWith('/project');
  });
});
