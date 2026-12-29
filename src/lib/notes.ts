import { prepareExchange } from '../shared/format';
import {
  BUILTIN_NOTE_TYPES,
  DEFAULT_NOTE_TYPE,
  NOTE_TYPE_COLORS,
  langName,
  languageNoteTypeId,
  type Note,
  type NoteAnchor,
  type NoteTypeDef,
  type PageDoc,
  type ReadingDirection,
} from '../shared/types';
import { t } from '../i18n';

type PageKey = Pick<PageDoc, 'volume' | 'chapter' | 'pageIndex'>;
export type NoteRow = {
  doc_json: string | null;
  text: string | null;
  updated_at: string | null;
};

/**
 * Older mobile versions kept one independent Markdown entry alongside a
 * project's imported notes. Merge it in memory, including in read-only mode.
 * The first successful edit moves it into the page in the same transaction.
 */
export function readNotePage(key: PageKey, direction: ReadingDirection, row: NoteRow): PageDoc {
  const raw =
    row.doc_json === null
      ? {
          ...key,
          panels: [],
          notes: [],
          offsets: {},
          alignMode: 'page',
          panelOffsets: {},
          readingDirection: direction,
          updatedAt: row.updated_at ?? '',
        }
      : JSON.parse(row.doc_json);
  // Never overwrite damaged JSON with an empty page on the next edit.
  const doc = prepareExchange('page', raw, { strict: false }).value as unknown as PageDoc;
  if (
    doc.volume !== key.volume ||
    doc.chapter !== key.chapter ||
    doc.pageIndex !== key.pageIndex ||
    !Array.isArray(doc.panels) ||
    doc.panels.some(p => typeof p?.id !== 'string' || !p.id || !p.rect) ||
    !Array.isArray(doc.notes)
  ) {
    throw new Error('Invalid page document');
  }
  const ids = new Set<string>();
  for (const note of doc.notes) {
    if (
      typeof note?.id !== 'string' ||
      !note.id ||
      ids.has(note.id) ||
      typeof note.text !== 'string' ||
      (note.scope !== 'page' && note.scope !== 'panel') ||
      (note.scope === 'panel' && typeof note.panelId !== 'string') ||
      (note.type != null && typeof note.type !== 'string') ||
      (note.tags != null && (!Array.isArray(note.tags) || note.tags.some(tag => typeof tag !== 'string')))
    ) {
      throw new Error('Invalid note');
    }
    ids.add(note.id);
  }
  if (row.text) {
    let id = 'mobile-v1';
    let suffix = 1;
    while (ids.has(id)) id = `mobile-v1-${suffix++}`;
    doc.notes.push({
      id,
      scope: 'page',
      panelId: null,
      type: DEFAULT_NOTE_TYPE,
      text: row.text,
      tags: [],
      createdAt: row.updated_at ?? '',
      updatedAt: row.updated_at ?? '',
    });
  }
  return doc;
}

/** Undefined means all notes on the page, null only whole-page notes. */
export function notesInScope(notes: Note[], panelId?: string | null): Note[] {
  if (panelId === undefined) return notes;
  return notes.filter(note =>
    panelId === null ? note?.scope === 'page' : note?.scope === 'panel' && note.panelId === panelId,
  );
}

export function searchNotes(notes: Note[], query: string, categories: Map<string, NoteTypeDef>): Note[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return notes;
  return notes.filter(note => {
    const category = categories.get(note.type || DEFAULT_NOTE_TYPE);
    return (
      note.text.toLowerCase().includes(needle) ||
      category?.name.toLowerCase().includes(needle) ||
      note.tags?.some(tag => ('#' + tag).toLowerCase().includes(needle))
    );
  });
}

export function noteCategories(
  languages: string[],
  custom: NoteTypeDef[] | undefined,
  notes: Note[],
): Map<string, NoteTypeDef> {
  const types = new Map<string, NoteTypeDef>();
  for (const id of BUILTIN_NOTE_TYPES) {
    types.set(id, { id, name: t(`notes.${id}`), color: NOTE_TYPE_COLORS[id] });
  }
  for (const lang of languages) {
    const id = languageNoteTypeId(lang);
    types.set(id, { id, name: langName(lang), color: '#3f9e7a' });
  }
  if (Array.isArray(custom)) {
    for (const item of custom) {
      if (
        typeof item?.id !== 'string' ||
        !item.id ||
        types.has(item.id) ||
        typeof item.name !== 'string' ||
        !/^#[\da-f]{6}$/i.test(item.color)
      )
        continue;
      types.set(item.id, item);
    }
  }
  // A project may no longer define a category which is still in use.
  for (const { type: id } of notes) {
    if (typeof id === 'string' && id && !types.has(id)) {
      types.set(id, { id, name: id, color: '#6b7a8f' });
    }
  }
  return types;
}

export type NoteDraft = {
  id?: string;
  panelId: string | null;
  text: string;
  type: string;
  tags: string;
  anchor?: NoteAnchor;
};

export function noteDraft(note?: Note, panelId: string | null = null): NoteDraft {
  return {
    id: note?.id,
    panelId: note ? (note.scope === 'panel' ? note.panelId : null) : panelId,
    text: note?.text ?? '',
    type: note?.type || DEFAULT_NOTE_TYPE,
    tags: note?.tags?.join(', ') ?? '',
    anchor: note?.anchor,
  };
}

/** Preserve source, attachments, pins and future fields when editing text. */
export function applyDraft(notes: Note[], draft: NoteDraft): Note[] {
  const previous = notes.find(note => note.id === draft.id);
  if (draft.id && !previous) throw new Error('Note no longer exists');
  const now = new Date().toISOString();
  const updated: Note = {
    ...previous,
    id: previous?.id ?? `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    scope: draft.panelId === null ? 'page' : 'panel',
    panelId: draft.panelId,
    text: draft.text,
    type: draft.type,
    anchor: draft.anchor,
    tags:
      previous?.tags?.join(', ') === draft.tags
        ? previous.tags
        : [
            ...new Set(
              draft.tags
                .split(/[,，、]/)
                .map(tag => tag.trim())
                .filter(Boolean),
            ),
          ],
  };
  return previous ? notes.map(note => (note.id === previous.id ? updated : note)) : [updated, ...notes];
}
