import { strFromU8, unzipSync } from 'fflate';
import { archiveName, writeProjectArchive, type ArchiveIO } from '../src/lib/projectArchive';
import { normalizeManifest, parsePageDoc } from '../src/lib/projectFormat';
import type { StoredImage, StoredProject } from '../src/types/project';

const image = { volume: '巻一', chapter: 'A', pageIndex: 1, name: '2.png', lang: 'ja' };
const files: StoredImage[] = ['ja','en'].map(lang => ({
  ...image, lang, projectId: 'p', localPath: '/private/p/assets/a.png', size: 540000,
}));
const project: StoredProject = {
  id: 'p', name: '試読', directory: '/private/p', storageMode: 'packaged',
  sourceFile: 'test.mnproj', warnings: [], importedAt: '',
  library: { volumes: [], languages: [], root: '' },
  config: { langOrder: ['ja','en'], volumes: { 巻一: { chapters: { A: { excluded: [0] } } } } },
  manifest: {
    storageMode: 'packaged', schemaVersion: 2, notes: { text: 'Project note' },
    inventory: {
      volumes: [{ volume: '巻一', chapters: [{ chapter: 'A', pages: 2 }] }],
      images: files.map(file => ({ ...image, lang: file.lang, asset: 'assets/a.png' })),
    },
  },
};
const path = 'pages/巻一/A/1.json';
const doc = parsePageDoc(path, JSON.stringify({
  volume: '巻一', chapter: 'A', pageIndex: 1, panels: [{id:'p1',rect:{x:0,y:0,w:1,h:1}}],
  notes: [{id:'n',text:'今日',scope:'panel',panelId:'p1',tags:['study'],anchor:{lang:'ja',x:0.4,y:0.7}}],
  annotations: [{ id: 'a', lang: 'en' }],
}), {})!;

function output() {
  const pieces: Uint8Array[] = [];
  const io: ArchiveIO = {
    read: jest.fn(async (_file, offset, length) => new Uint8Array(length).fill(offset ? 17 : 3)),
    write: async chunk => { pieces.push(chunk); },
    progress: jest.fn(),
    cancelled: () => false,
  };
  const bytes = () => {
    const result = new Uint8Array(pieces.reduce((n, part) => n + part.byteLength, 0));
    let offset = 0;
    for (const part of pieces) {
      result.set(part, offset);
      offset += part.byteLength;
    }
    return result;
  };
  return { io, bytes };
}

it('round-trips notes, anchors, hidden pages, custom order and shared artwork in bounded chunks', async () => {
  const { io, bytes } = output();
  const size = await writeProjectArchive(project,'packaged',files,[doc],['en','ja'],io);
  expect(size).toBe(bytes().length);
  const entries = unzipSync(new Uint8Array(bytes()));
  const raw = strFromU8(entries['manifest.json']);
  expect(raw).not.toContain('/private/');
  const manifest = normalizeManifest(JSON.parse(raw));
  expect(manifest.notes).toMatchObject({text:'Project note',pages:1,noteCount:1,annotationCount:1});
  expect(manifest.inventory.images.map(i => i.asset)).toEqual(['assets/0.png','assets/0.png']);
  expect(entries['assets/0.png'].length).toBe(540000);
  expect(entries['assets/0.png'][0]).toBe(3);
  expect(entries['assets/0.png'][539999]).toBe(17);
  expect(io.read).toHaveBeenCalledTimes(2);
  expect(io.progress).toHaveBeenLastCalledWith(4,4);
  const config = JSON.parse(strFromU8(entries['config/library.json']));
  expect(config.langOrder).toEqual(['en','ja']);
  expect(config.volumes.巻一.chapters.A.excluded).toEqual([0]);
  expect(parsePageDoc(path,strFromU8(entries[path]),config)).toEqual(doc);
});

it('exports references without reading images or exposing device paths', async () => {
  const { io, bytes } = output();
  await writeProjectArchive(project,'reference',[],[doc],null,io);
  const entries = unzipSync(new Uint8Array(bytes()));
  expect(Object.keys(entries)).toEqual(['manifest.json','config/library.json',path]);
  const manifest = normalizeManifest(JSON.parse(strFromU8(entries['manifest.json'])));
  expect(manifest.storageMode).toBe('reference');
  expect(manifest.inventory.images[0].path).toBe('raw/巻一/ja/A/2.png');
  expect(manifest.inventory.images[0].asset).toBeUndefined();
  expect(io.read).not.toHaveBeenCalled();
});

it('stops on missing or misplaced assets, unsafe paths and duplicate page keys', async () => {
  const { io } = output();
  for (const data of [[],files.slice(1),files.map(f => ({...f,projectId:'other'}))]) {
    await expect(writeProjectArchive(project,'packaged',data,[doc],null,io)).rejects.toThrow('missing');
  }
  for (const localPath of ['/private/q/assets/x','/private/p/ref/../x']) {
    await expect(writeProjectArchive(project,'packaged',files.map(f=>({...f,localPath})),[doc],null,io)).rejects.toThrow('invalid');
  }
  for (const pages of [[doc,doc],[{...doc,chapter:'..'}]]) {
    await expect(writeProjectArchive(project,'reference',[],pages,null,io)).rejects.toThrow('invalid');
  }
  expect(io.read).not.toHaveBeenCalled();
});

it('stops on cancellation, short files or a failed disk write', async () => {
  const { io } = output();
  await expect(writeProjectArchive(project,'packaged',files,[doc],null,{...io,cancelled:()=>true})).rejects.toThrow('cancelled');
  await expect(writeProjectArchive(project,'packaged',files,[doc],null,{...io,read:async()=>new Uint8Array()})).rejects.toThrow('missing');
  await expect(writeProjectArchive(project,'packaged',files,[doc],null,{...io,write:async()=>{throw Error('disk');}})).rejects.toThrow('disk');
});

it('suggests a new safe filename even for long Unicode titles', () => {
  expect(archiveName('タイトル.mnproj')).toBe('タイトル-mobile.mnproj');
  expect(archiveName('../B:/?')).not.toMatch(/[\\/:?]/);
  expect(archiveName('📖'.repeat(90))).toBe('📖'.repeat(50)+'-mobile.mnproj');
});
