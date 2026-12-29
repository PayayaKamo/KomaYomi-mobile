import { checkSchemaVersion, prepareExchange, readReadingDirection } from '../shared/format';
import type { LibraryConfig, PageDoc, ProjectManifest } from '../types/project';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Pure archive parsing, shared by React Native and the HarmonyOS reader. */
export function normalizeManifest(raw: unknown): ProjectManifest {
  // The v0 migration builds an empty inventory even for unrelated JSON.
  if (!isRecord(raw)) throw new Error('manifest.json is not a JSON object.');
  const inventory = isRecord(raw.inventory) ? raw.inventory : {};
  if (![raw.images, inventory.images, inventory.volumes].some(Array.isArray)) {
    throw new Error('manifest.json has no project inventory.');
  }
  const base = prepareExchange('mnproj', raw, { strict: false }).value;
  if (!isRecord(base.inventory) ||
    (base.inventory.images !== undefined && !Array.isArray(base.inventory.images))) {
    throw new Error('Invalid image inventory in manifest.json.');
  }
  const manifest = base as unknown as ProjectManifest;
  if (manifest.storageMode !== 'packaged' && manifest.storageMode !== 'reference') {
    throw new Error('Invalid storageMode in manifest.json.');
  }
  manifest.inventory.images ??= [];
  if (!Array.isArray(manifest.inventory.volumes)) manifest.inventory.volumes = [];
  // Unversioned manifests regenerate volumes from images, losing empty chapters.
  if (!manifest.inventory.images.length && Array.isArray(inventory.volumes)) {
    manifest.inventory.volumes = inventory.volumes;
  }
  for (const image of manifest.inventory.images) {
    image.volume = String(image.volume ?? '');
    image.chapter = String(image.chapter ?? '');
    image.pageIndex = Number(image.pageIndex ?? 0);
    image.lang = String(image.lang ?? 'ja');
    image.name = String(image.name ?? '');
    if (!Number.isSafeInteger(image.pageIndex) || image.pageIndex < 0) {
      throw new Error('Invalid pageIndex in manifest.json.');
    }
  }
  return manifest;
}

export function normalizeConfig(raw: unknown): LibraryConfig {
  if (!isRecord(raw)) return {};
  checkSchemaVersion('mnconfig', raw.schemaVersion);
  const config = isRecord(raw.data) ? raw.data : raw;
  if (config !== raw) checkSchemaVersion('mnconfig', config.schemaVersion);
  return config as LibraryConfig;
}

/** Resolve only actual entries in the package. Images may share a content-addressed asset. */
export function findArchiveEntry(names: Set<string>, asset?: string): string | undefined {
  if (!asset || typeof asset !== 'string') return undefined;
  const normalized = asset.replace(/\\/g, '/');
  if (normalized.split('/').some(part => !part || part === '.' || part === '..')) return undefined;
  if (normalized.startsWith('assets/') && names.has(normalized)) return normalized;
  const fallback = 'assets/' + normalized.split('/').pop();
  return names.has(fallback) ? fallback : undefined;
}

export function parsePageDoc(name: string, text: string, config: LibraryConfig): PageDoc | null {
  const path = /^pages\/(.+)\/([^/]+)\/(\d+)\.json$/.exec(name);
  if (!path || !Number.isSafeInteger(Number(path[3]))) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  // Do not let an unsupported page appear as an empty editable page.
  const doc = prepareExchange('page', raw, { strict: false }).value as unknown as PageDoc;
  doc.volume = doc.volume || path[1];
  doc.chapter = doc.chapter || path[2];
  doc.pageIndex = Number(path[3]);
  doc.panels = Array.isArray(doc.panels) ? doc.panels.filter(panel => {
    const rect = panel?.rect;
    return typeof panel?.id === 'string' && !!panel.id && rect &&
      [rect.x, rect.y, rect.w, rect.h].every(Number.isFinite) && rect.w > 0 && rect.h > 0;
  }) : [];
  if (doc.groups) {
    doc.groups = Array.isArray(doc.groups) ? doc.groups.filter(group => Array.isArray(group?.panelIds)) : [];
  }
  doc.notes = Array.isArray(doc.notes) ? doc.notes : [];
  doc.offsets = isRecord(doc.offsets) ? doc.offsets : {};
  doc.panelOffsets = isRecord(doc.panelOffsets) ? doc.panelOffsets : {};
  doc.readingDirection = readReadingDirection(
    doc.readingDirection ?? config.volumes?.[doc.volume]?.defaultDirection,
  ) ?? 'rtl';
  return doc;
}
