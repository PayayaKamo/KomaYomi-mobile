import { strFromU8, unzipSync } from 'fflate';
import * as RNFS from '@dr.pogodin/react-native-fs';
import { pick, keepLocalCopy, pickDirectory, types } from '@react-native-documents/picker';
import type { PageDoc } from '../shared/types';
import { findArchiveEntry, normalizeConfig, normalizeManifest, parsePageDoc } from './projectFormat';
import type { LibraryConfig, ManifestImage, ProjectManifest, StoredImage } from '../types/project';
import { buildLibrary } from './library';
import { base64ToBytes, bytesToBase64 } from './base64';
import { copyImageDirectory, fileUri, projectDirectory, ensureDir, archiveScratchDirectory, removeDirectory, extractArchive, writeBase64File } from './files';
import type { CopiedFile } from './files';
import { insertProject } from './db';

export type ImportPhase = 'reading' | 'extracting' | 'images' | 'saving';

export type ImportProgress = (phase: ImportPhase, done: number, total: number) => void;

type PreparedProject = {
  id: string;
  name: string;
  storageMode: 'packaged' | 'reference';
  sourceFile: string;
  importedAt: string;
  directory: string;
  manifest: ProjectManifest;
  config: LibraryConfig;
  pageDocs: PageDoc[];
  images: StoredImage[];
  missing: string[];
  warnings: string[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const normalizePath = (value: string) => value.replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase();

const localFilePath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ''));

const makeId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const REFERENCE_HINT = 'This is a reference project. Pick its image folder to attach the original pages.';

/**
 * Unpacked archive access. Android extracts the zip natively, so only the small JSON
 * files are read through JS and the images are moved on disk; the in-memory fallback
 * keeps iOS (no native extractor) working with the previous approach.
 */
type ArchiveContents = {
  names: string[];
  text(name: string): Promise<string>;
  /** Move one entry to `target` and return its size in bytes. */
  materialize(name: string, target: string): Promise<number>;
  dispose(): Promise<void>;
};

function archiveError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(`Could not read the project archive: ${message}`);
}

async function openArchiveInMemory(archivePath: string): Promise<ArchiveContents> {
  let files: Record<string, Uint8Array>;
  try {
    const base64 = await RNFS.readFile(archivePath, 'base64');
    files = unzipSync(base64ToBytes(base64));
  } catch (error) {
    throw archiveError(error);
  }
  return {
    names: Object.keys(files),
    text: async (name) => strFromU8(files[name]),
    materialize: async (name, target) => {
      const entry = files[name];
      // Drop the entry as soon as it is written so a large archive is not held twice.
      delete files[name];
      await writeBase64File(target, bytesToBase64(entry));
      return entry.byteLength;
    },
    dispose: async () => undefined,
  };
}

async function openArchive(archivePath: string, scratch: string): Promise<ArchiveContents> {
  let entries: Awaited<ReturnType<typeof extractArchive>>;
  try {
    entries = await extractArchive(archivePath, scratch);
  } catch (error) {
    await removeDirectory(scratch);
    throw archiveError(error);
  }
  if (!entries) return openArchiveInMemory(archivePath);

  const sizes = new Map(entries.map((entry) => [entry.name, entry.size]));
  return {
    names: [...sizes.keys()],
    text: (name) => RNFS.readFile(`${scratch}/${name}`, 'utf8'),
    materialize: async (name, target) => {
      await RNFS.moveFile(`${scratch}/${name}`, target);
      return sizes.get(name) ?? 0;
    },
    dispose: () => removeDirectory(scratch),
  };
}

async function readConfig(contents: ArchiveContents): Promise<LibraryConfig> {
  const key = contents.names.find((name) => name === 'config/library.json' || name.endsWith('/config/library.json'));
  if (!key) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(await contents.text(key));
  } catch {
    return {};
  }
  return normalizeConfig(parsed);
}

async function readPageDocs(contents: ArchiveContents, config: LibraryConfig, warnings: string[]): Promise<PageDoc[]> {
  const docs: PageDoc[] = [];
  for (const name of contents.names) {
    if (!name.startsWith('pages/') || !name.endsWith('.json')) continue;
    const doc = parsePageDoc(name, await contents.text(name), config);
    if (doc) docs.push(doc);
    else warnings.push(`Skipped an invalid page file: ${name}`);
  }
  return docs;
}

export type PickedArchive = { path: string; name: string; dispose?: () => Promise<void> };

/** Copy a picked `.mnproj` into the cache and return its local path, or `null` when the user cancels. */
export async function pickProjectArchive(): Promise<PickedArchive | null> {
  try {
    const [picked] = await pick({ type: [types.allFiles], mode: 'import' });
    if (!picked?.uri) return null;
    const name = picked.name ?? `project-${Date.now()}.mnproj`;
    if (!/\.mnproj$/i.test(name)) {
      throw new Error('Please pick a KomaYomi project file (.mnproj).');
    }
    const fileName = `import-${makeId()}.mnproj`;
    const [copy] = await keepLocalCopy({ files: [{ uri: picked.uri, fileName }], destination: 'cachesDirectory' });
    if (!copy || copy.status !== 'success') {
      throw new Error(copy && 'copyError' in copy ? copy.copyError : 'Could not read the picked project.');
    }
    const path = localFilePath(copy.localUri);
    // On both platforms the picker creates Caches/<UUID>/<fileName>. Only
    // unlink that generated file, never a source URI or the enclosing folder.
    const root = `${RNFS.CachesDirectoryPath}/`;
    const folder = path.slice(root.length, path.lastIndexOf('/'));
    const owned = path === `${root}${folder}/${fileName}` &&
      /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(folder) &&
      (!picked.uri.startsWith('file://') || path !== localFilePath(picked.uri));
    return { path, name, dispose: owned ? () => removeDirectory(path) : undefined };
  } catch (error) {
    if (isRecord(error) && error.code === 'OPERATION_CANCELED') return null;
    throw error;
  }
}

/**
 * Unpack an archive and prepare the project. Packaged images are moved next to the
 * project; reference projects wait for `attachReferenceFolder`.
 */
export async function prepareProject(
  source: PickedArchive,
  onProgress: ImportProgress = () => undefined,
  overrides: { id?: string; name?: string } = {},
): Promise<PreparedProject> {
  const id = overrides.id ?? makeId();
  const directory = projectDirectory(id);
  onProgress('reading', 0, 1);
  onProgress('extracting', 0, 1);
  const contents = await openArchive(source.path, archiveScratchDirectory(id));

  try {
    if (!contents.names.includes('manifest.json')) {
      throw new Error('manifest.json is missing. This file is not a KomaYomi project (.mnproj).');
    }
    let manifestRaw: unknown;
    try {
      manifestRaw = JSON.parse(await contents.text('manifest.json'));
    } catch {
      throw new Error('manifest.json is not valid JSON.');
    }
    const manifest = normalizeManifest(manifestRaw);
    const config = await readConfig(contents);
    const warnings: string[] = [];
    if (manifest.storageMode === 'reference' && manifest.inventory.images.length) {
      warnings.push(REFERENCE_HINT);
    }
    const pageDocs = await readPageDocs(contents, config, warnings);

    const name = overrides.name ?? (manifest.name?.trim() || source.name.replace(/\.mnproj$/i, ''));
    const images: StoredImage[] = [];
    const missing: string[] = [];

    if (manifest.storageMode === 'packaged') {
      await ensureDir(`${directory}/assets`);
      const entries = new Set(contents.names);
      // A packaged archive stores identical images once, even across languages.
      const materialized = new Map<string, { localPath: string; size: number }>();
      const total = manifest.inventory.images.length;
      let done = 0;
      for (const image of manifest.inventory.images) {
        const assetPath = image.asset ?? '';
        const entryName = findArchiveEntry(entries, assetPath);
        if (!entryName) {
          missing.push(`${image.volume}/${image.chapter}/${image.name}`);
        } else {
          let asset = materialized.get(entryName);
          if (!asset) {
            const extension = /\.[a-z0-9]{1,8}$/i.exec(entryName)?.[0] ?? '';
            const localPath = `${directory}/assets/${materialized.size}${extension}`;
            asset = { localPath, size: await contents.materialize(entryName, localPath) };
            materialized.set(entryName, asset);
          }
          images.push({
            projectId: id,
            volume: image.volume,
            chapter: image.chapter,
            pageIndex: image.pageIndex,
            lang: image.lang,
            name: image.name,
            ...asset,
          });
        }
        done += 1;
        if (done % 4 === 0 || done === total) onProgress('images', done, total);
      }
    }

    if (missing.length) {
      warnings.push(
        `${missing.length} image${missing.length === 1 ? '' : 's'} could not be found in the archive.`,
      );
    }

    return {
      id,
      name,
      storageMode: manifest.storageMode,
      sourceFile: source.name,
      importedAt: new Date().toISOString(),
      directory,
      manifest,
      config,
      pageDocs,
      images,
      missing,
      warnings,
    };
  } catch (error) {
    // Do not leave a half-written project folder behind when parsing fails.
    await removeDirectory(directory);
    throw error;
  } finally {
    await contents.dispose();
  }
}

type RankedMatch<T> = { depth: number; match?: T };

function rankMatch<K, T>(map: Map<K, RankedMatch<T>>, key: K, match: T, depth: number) {
  const previous = map.get(key);
  if (!previous || depth > previous.depth) map.set(key, { depth, match });
  else if (depth === previous.depth) map.set(key, { depth });
}

/** Match path suffixes in both directions so one language cannot borrow another's page. */
function referenceMatcher(manifest: ProjectManifest, files: CopiedFile[]) {
  const byName = new Map<string, { file: CopiedFile; parts: string[] }[]>();
  for (const file of files) {
    const name = file.name.toLowerCase();
    const group = byName.get(name) ?? [];
    group.push({ file, parts: normalizePath(file.relativePath).split('/').reverse() });
    byName.set(name, group);
  }
  const matches = new Map<ManifestImage, RankedMatch<CopiedFile>>();
  const owners = new Map<CopiedFile, RankedMatch<ManifestImage>>();
  for (const image of manifest.inventory.images) {
    const dir = manifest.language?.resolved?.[image.volume]?.[image.lang] ||
      manifest.language?.volumes?.[image.volume]?.[image.lang] || image.lang;
    const path = image.path || `raw/${image.volume}/${dir}/${image.chapter}/${image.name}`;
    const wanted = normalizePath(path).split('/').reverse();
    for (const { file, parts } of byName.get(wanted[0]) ?? []) {
      if (image.size && image.size !== file.size) continue;
      let depth = 0;
      while (depth < wanted.length && wanted[depth] === parts[depth]) depth++;
      if (!depth) continue;
      rankMatch(matches, image, file, depth);
      rankMatch(owners, file, image, depth);
    }
  }
  return (image: ManifestImage) => {
    const file = matches.get(image)?.match;
    return file && owners.get(file)?.match === image ? file : undefined;
  };
}

/**
 * Ask for the original image folder and copy the matching pages into the project.
 * Returns `false` when the user cancels; the project then loads with placeholders.
 */
export async function attachReferenceFolder(
  prepared: PreparedProject,
  onProgress: ImportProgress = () => undefined,
): Promise<boolean> {
  let picked: { uri: string };
  try {
    picked = await pickDirectory({ requestLongTermAccess: false });
  } catch (error) {
    if (isRecord(error) && error.code === 'OPERATION_CANCELED') {
      prepared.warnings.push('No image folder was picked, so reference pages have no images yet.');
      return false;
    }
    throw error;
  }

  const destination = `${prepared.directory}/ref`;
  await ensureDir(destination);
  const copied = await copyImageDirectory(picked.uri, destination);
  prepared.warnings = prepared.warnings.filter(warning => warning !== REFERENCE_HINT);
  const matchImage = referenceMatcher(prepared.manifest, copied);

  prepared.images = [];
  prepared.missing = [];
  const total = prepared.manifest.inventory.images.length;
  let done = 0;
  for (const image of prepared.manifest.inventory.images) {
    const match = matchImage(image);
    if (!match) {
      prepared.missing.push(`${image.volume}/${image.chapter}/${image.name}`);
    } else {
      prepared.images.push({
        projectId: prepared.id,
        volume: image.volume,
        chapter: image.chapter,
        pageIndex: image.pageIndex,
        lang: image.lang,
        name: image.name,
        localPath: `${destination}/${match.relativePath}`,
        size: match.size,
      });
    }
    done += 1;
    if (done % 4 === 0 || done === total) onProgress('images', done, total);
  }

  if (prepared.missing.length) {
    prepared.warnings.push(
      `${prepared.missing.length} page image${prepared.missing.length === 1 ? '' : 's'} could not be matched in the picked folder.`,
    );
  }
  return true;
}

/** Build the library, persist everything and return the stored project. */
export async function finalizePreparedProject(
  prepared: PreparedProject,
  onProgress: ImportProgress = () => undefined,
): Promise<import('../types/project').ImportResult> {
  const { id, name, storageMode, sourceFile, importedAt, directory, manifest, config, warnings } = prepared;
  let project;
  try {
    const library = buildLibrary(manifest, config, prepared.images);
    project = { id, name, storageMode, sourceFile, importedAt, directory, manifest, config, library, warnings };
    onProgress('saving', 0, 1);
    await insertProject(project, prepared.images, prepared.pageDocs);
  } catch (error) {
    await removeDirectory(directory);
    throw error;
  }
  onProgress('saving', 1, 1);
  return {
    project,
    pages: prepared.pageDocs.length,
    images: prepared.images.length,
    missingImages: prepared.missing.length,
    warnings: prepared.warnings,
  };
}

/** Full import flow used by the home screen. */
export async function importPickedProject(
  onProgress: ImportProgress = () => undefined,
): Promise<import('../types/project').ImportResult | null> {
  const archive = await pickProjectArchive();
  if (!archive) return null;
  const prepared = await prepareProject(archive, onProgress).finally(archive.dispose);
  if (prepared.storageMode === 'reference' && prepared.manifest.inventory.images.length) {
    try {
      await attachReferenceFolder(prepared, onProgress);
    } catch (error) {
      await removeDirectory(prepared.directory);
      throw error;
    }
  }
  return finalizePreparedProject(prepared, onProgress);
}

/** Absolute URI helper shared by the reader. */
export const imageUri = fileUri;
