import {
  clampAnchorPoint,
  groupAnchoredNotes,
  pagePointToPane,
  panePointToPage,
} from '../shared/noteAnchors';
import {
  DEFAULT_OFFSET,
  type AlignOffset,
  type Lang,
  type Note,
  type NoteAnchor,
  type PanelRect,
} from '../shared/types';

export const fullPage: PanelRect = { x: 0, y: 0, w: 1, h: 1 };

export type Size = { width: number; height: number };

/** The note editor previews the unshifted crop and stores whole-page fractions. */
export function anchorFromTouch(
  x: number,
  y: number,
  frame: Size,
  lang: Lang,
  rect: PanelRect,
): NoteAnchor {
  const point = panePointToPage(
    x / frame.width,
    y / frame.height,
    rect,
    DEFAULT_OFFSET,
  );
  return { ...clampAnchorPoint(point, rect), lang };
}

/** Keep markers at crop boundaries visible and tappable. */
export function pinPosition(
  frame: Size,
  diameter: number,
  u: number,
  v: number,
) {
  const position = (size: number, t: number) =>
    Math.max(0, Math.min(size - diameter, t * size - diameter / 2));
  return { left: position(frame.width, u), top: position(frame.height, v) };
}

const translation = (value: number) => (Number.isFinite(value) ? value : 0);
const zoom = (value: number) =>
  Number.isFinite(value) && value > 0 ? value : 1;

/** The desktop reader adds translations and multiplies scales across layers. */
export function compareOffset(
  base: AlignOffset = DEFAULT_OFFSET,
  extra: AlignOffset = DEFAULT_OFFSET,
): AlignOffset {
  return {
    x: translation(base?.x) + translation(extra?.x),
    y: translation(base?.y) + translation(extra?.y),
    scale: +(zoom(base?.scale) * zoom(extra?.scale)).toFixed(4) || 1,
  };
}

/** Fit the crop, then align the entire source within that clipped viewport. */
export function fitCrop(
  box: Size,
  source: Size,
  rect: PanelRect | null,
  offset: AlignOffset,
) {
  const crop = rect ?? fullPage;
  const w = crop.w * source.width;
  const h = crop.h * source.height;
  if (
    !(w > 0 && h > 0 && box.width > 0 && box.height > 0) ||
    ![w, h, crop.x, crop.y].every(Number.isFinite)
  )
    return null;
  const fit = Math.min(box.width / w, box.height / h);
  const frame = { width: w * fit, height: h * fit };
  const origin = pagePointToPane({ x: 0, y: 0 }, crop, offset);
  return {
    frame,
    image: {
      left: frame.width * origin.u,
      top: frame.height * origin.v,
      width: source.width * fit * offset.scale,
      height: source.height * fit * offset.scale,
    },
  };
}

export type NotePin = {
  key: string;
  u: number;
  v: number;
  notes: Note[];
  panelId: string | null;
};

export function visiblePins(
  notes: Note[],
  lang: Lang,
  rect: PanelRect | null,
  panelId: string | undefined,
  offset: AlignOffset,
): NotePin[] {
  // On the full page every panel is visible. Use its owner's id so the
  // desktop grouping helper also admits panel notes without changing scope.
  const owners = new Map<string, Note[]>();
  for (const note of notes) {
    if (
      typeof note?.id !== 'string' ||
      typeof note.text !== 'string' ||
      !Number.isFinite(note.anchor?.x) ||
      !Number.isFinite(note.anchor?.y)
    )
      continue;
    const id = (rect ? panelId : note.panelId) ?? '';
    const entries = owners.get(id);
    if (entries) entries.push(note);
    else owners.set(id, [note]);
  }

  const crop = rect ?? fullPage;
  const pins = new Map<string, NotePin>();
  for (const [id, entries] of owners) {
    for (const group of groupAnchoredNotes(entries, { id, rect: crop }, lang)) {
      const { u, v } = pagePointToPane(group, crop, offset);
      if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) continue;
      // Page and panel notes at the same spot need one touch target. A
      // mixed group opens the whole list so all its notes are reachable.
      const key = `${group.x.toFixed(3)}:${group.y.toFixed(3)}`;
      const samePoint = pins.get(key);
      if (samePoint) {
        samePoint.notes.push(...group.notes);
        samePoint.panelId = null;
      } else {
        pins.set(key, {
          key,
          u,
          v,
          notes: group.notes,
          panelId: group.notes[0].panelId ?? null,
        });
      }
    }
  }
  return [...pins.values()];
}
