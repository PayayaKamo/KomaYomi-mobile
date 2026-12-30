import { strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { CURRENT_SCHEMA_VERSION, SCHEMA_URLS, validateExchange } from '../shared/format';
import type { ManifestImage, PageDoc, StoredImage, StoredProject } from '../types/project';

export type ExportMode = 'packaged' | 'reference';
export type ArchiveIO = {
  read(path: string, offset: number, length: number): Promise<Uint8Array>;
  write(bytes: Uint8Array): Promise<void>;
  progress(done: number, total: number): void;
  cancelled(): boolean;
};

export class ArchiveError extends Error {
  constructor(public readonly reason: 'missing' | 'invalid' | 'cancelled' | 'limit') {
    super(reason);
  }
}

const imageKey = (entry: ManifestImage) =>
  JSON.stringify([entry.volume, entry.chapter, entry.pageIndex, entry.lang]);

function safeRelative(value: string) {
  return !/[\\:]/.test(value) && !Array.from(value).some(c => c.charCodeAt(0) < 32) &&
    value.split('/').every(part => part && part !== '.' && part !== '..');
}

function pageName(doc: PageDoc) {
  const { volume, chapter, pageIndex } = doc;
  if (!safeRelative(volume) || !safeRelative(chapter) || chapter.includes('/') ||
      !Number.isSafeInteger(pageIndex) || pageIndex < 0) throw new ArchiveError('invalid');
  return `pages/${volume}/${chapter}/${pageIndex}.json`;
}

export function archiveName(name: string) {
  const clean = Array.from(name, c => c.charCodeAt(0) < 32 ? '_' : c).join('')
    .replace(/\.mnproj$/i, '').replace(/[\\/:*?"<>|]/g, '_')
    .trim().replace(/^[. ]+|[. ]+$/g, '');
  return `${Array.from(clean || 'KomaYomi').slice(0, 50).join('')}-mobile.mnproj`;
}

/** Local paths are used for reading only. They never appear in the archive. */
function prepareImages(project: StoredProject, mode: ExportMode, files: StoredImage[]) {
  const byKey = new Map(files.filter(f => f.projectId === project.id).map(f => [imageKey(f), f]));
  const assets = new Map<string, { name: string; size: number }>();
  const seen = new Set<string>();
  const images = project.manifest.inventory.images.map(original => {
    const key = imageKey(original);
    if (seen.has(key)) throw new ArchiveError('invalid');
    seen.add(key);
    const image = { ...original };
    delete image.asset;
    delete image.path;
    if (mode === 'reference') {
      const dir = project.manifest.language?.resolved?.[image.volume]?.[image.lang] ??
        project.config.volumes?.[image.volume]?.dirs?.[image.lang] ?? image.lang;
      const relative = original.path?.replace(/\\/g, '/');
      image.path = relative && safeRelative(relative) ? relative :
        `raw/${image.volume}/${dir}/${image.chapter}/${image.name}`;
      if (!safeRelative(image.path)) throw new ArchiveError('invalid');
      return image;
    }
    const file = byKey.get(key);
    if (!file || !Number.isSafeInteger(file.size) || file.size < 1) throw new ArchiveError('missing');
    const prefix = project.directory + '/';
    const local = file.localPath.slice(prefix.length);
    if (!file.localPath.startsWith(prefix) || !/^(assets|ref)\//.test(local) ||
        !safeRelative(local)) throw new ArchiveError('invalid');
    let asset = assets.get(file.localPath);
    if (!asset) {
      const ext = /\.[a-z0-9]{1,8}$/i.exec(image.name)?.[0] ?? '.bin';
      asset = { name: `assets/${assets.size}${ext}`, size: file.size };
      assets.set(file.localPath, asset);
    }
    image.asset = asset.name;
    image.size = asset.size;
    // A reference may have been relinked to a different copy of the same image.
    if (project.storageMode === 'reference') delete image.sha1;
    return image;
  });
  return { images, assets };
}

export async function writeProjectArchive(
  project: StoredProject, mode: ExportMode, files: StoredImage[], pages: PageDoc[],
  langOrder: string[] | null, io: ArchiveIO,
) {
  const { images, assets } = prepareImages(project, mode, files);
  const source = project.manifest;
  const manifest = {
    ...source,
    $schema: SCHEMA_URLS.mnproj,
    schemaVersion: CURRENT_SCHEMA_VERSION.mnproj,
    name: project.name,
    updatedAt: new Date().toISOString(),
    storageMode: mode,
    language: { volumes: source.language?.volumes ?? {}, resolved: source.language?.resolved ?? {} },
    inventory: {
      ...source.inventory,
      images,
      pageCount: project.library.volumes.reduce((n, volume) =>
        n + volume.chapters.reduce((count, chapter) => count + chapter.pages.length, 0), 0),
    },
    notes: {
      ...source.notes,
      pages: pages.length,
      noteCount: pages.reduce((n, page) => n + page.notes.length, 0),
      annotationCount: pages.reduce((n, page) => n + (page.annotations?.length ?? 0), 0),
    },
  };
  if (!validateExchange('mnproj', manifest).ok) throw new ArchiveError('invalid');
  const names = pages.map(pageName);
  if (new Set(names).size !== pages.length) throw new ArchiveError('invalid');
  const total = 2 + pages.length + assets.size;
  // This writer uses classic ZIP offsets and entry counts.
  if (total >= 65535) throw new ArchiveError('limit');
  let done = 0;
  let written = 0;
  let finished = false;
  const chunks: Uint8Array[] = [];
  const zip = new Zip((err, chunk, final) => {
    if (err) throw err;
    if (chunk.length) chunks.push(chunk);
    finished = final;
  });
  const drain = async () => {
    for (const chunk of chunks) {
      if (io.cancelled()) throw new ArchiveError('cancelled');
      written += chunk.byteLength;
      if (written >= 0xffffffff) throw new ArchiveError('limit');
      await io.write(chunk);
    }
    chunks.length = 0;
  };
  const json = async (name: string, value: unknown) => {
    const entry = new ZipDeflate(name, { level: 3 });
    zip.add(entry);
    entry.push(strToU8(JSON.stringify(value)), true);
    await drain();
    io.progress(++done, total);
  };
  try {
    await json('manifest.json', manifest);
    await json('config/library.json', langOrder?.length ? { ...project.config, langOrder } : project.config);
    for (let i = 0; i < pages.length; i++) await json(names[i], pages[i]);
    // Backpressure at every chunk keeps large image collections off the JS heap.
    for (const [path, asset] of assets) {
      const entry = new ZipPassThrough(asset.name);
      zip.add(entry);
      let offset = 0;
      while (offset < asset.size) {
        if (io.cancelled()) throw new ArchiveError('cancelled');
        const length = Math.min(512 * 1024, asset.size - offset);
        const chunk = await io.read(path, offset, length);
        if (!chunk.byteLength || chunk.byteLength > length) throw new ArchiveError('missing');
        offset += chunk.byteLength;
        entry.push(chunk, offset === asset.size);
        await drain();
      }
      io.progress(++done, total);
    }
    zip.end();
    await drain();
    if (!finished) throw new ArchiveError('invalid');
    return written;
  } finally {
    if (!finished) zip.terminate();
  }
}
