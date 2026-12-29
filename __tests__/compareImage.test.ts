import {
  anchorFromTouch,
  compareOffset,
  fitCrop,
  fullPage,
  pinPosition,
  visiblePins,
} from '../src/lib/compareImage';
import { DEFAULT_OFFSET, type Note } from '../src/shared/types';

const panel = { x: 0.25, y: 0.5, w: 0.5, h: 0.25 };
const source = { width: 1000, height: 1500 };
const box = { width: 200, height: 400 };
const offset = compareOffset(
  { x: 0.1, y: -0.15, scale: 1.2 },
  { x: -0.05, y: 0.05, scale: 1.25 },
);

function note(id: string, panelId: string | null = null, lang = 'ja'): Note {
  return {
    id,
    scope: panelId ? 'panel' : 'page',
    panelId,
    anchor: { x: 0.55, y: 0.65, lang },
    text: id,
    tags: [],
    createdAt: '',
    updatedAt: '',
  };
}

describe('compare image alignment', () => {
  it('letterboxes the page and crops only the panel area, not adjacent artwork', () => {
    expect(fitCrop(box, source, null, DEFAULT_OFFSET)?.frame).toEqual({
      width: 200,
      height: 300,
    });
    expect(fitCrop(box, source, panel, DEFAULT_OFFSET)).toEqual({
      frame: { width: 200, height: 150 },
      image: { left: -100, top: -300, width: 400, height: 600 },
    });
    expect(fitCrop(box, source, { ...panel, w: 0 }, DEFAULT_OFFSET)).toBeNull();
  });

  it('keeps the pin on the same pixel after composing page and panel offsets', () => {
    expect(offset.x).toBeCloseTo(0.05);
    expect(offset.y).toBeCloseTo(-0.1);
    expect(offset.scale).toBe(1.5);
    const { frame, image } = fitCrop(box, source, panel, offset)!;
    const [pin] = visiblePins([note('n', 'p')], 'ja', panel, 'p', offset);
    expect(pin.u * frame.width).toBeCloseTo(image.left + 0.55 * image.width);
    expect(pin.v * frame.height).toBeCloseTo(image.top + 0.65 * image.height);
  });
});

describe('note pins', () => {
  it('round-trips a tap on an unshifted panel preview through whole-page coordinates', () => {
    const frame = fitCrop(box, source, panel, DEFAULT_OFFSET)!.frame;
    const anchor = anchorFromTouch(120, 90, frame, 'ko', panel);
    expect(anchor).toEqual({ x: 0.55, y: 0.65, lang: 'ko' });
    const [pin] = visiblePins(
      [{ ...note('n', 'p'), anchor }],
      'ko',
      panel,
      'p',
      DEFAULT_OFFSET,
    );
    expect(pin.u * frame.width).toBeCloseTo(120);
    expect(pin.v * frame.height).toBeCloseTo(90);
  });

  it('clamps edge taps to the image and keeps the marker inside the frame', () => {
    expect(anchorFromTouch(-5, 405, box, 'ja', fullPage)).toEqual({
      x: 0,
      y: 1,
      lang: 'ja',
    });
    expect(anchorFromTouch(205, -5, box, 'ja', panel)).toEqual({
      x: 0.75,
      y: 0.5,
      lang: 'ja',
    });
    expect(pinPosition(box, 16, 1, 0)).toEqual({ left: 184, top: 0 });
  });

  it('groups the same position in one language and keeps the panel for navigation', () => {
    const notes = [
      note('one', 'p'),
      note('two', 'p'),
      note('three', 'p', 'zh'),
    ];
    const pins = visiblePins(notes, 'ja', null, undefined, DEFAULT_OFFSET);
    expect(pins).toHaveLength(1);
    expect(pins[0].notes.map(n => n.id)).toEqual(['one', 'two']);
    expect(pins[0].panelId).toBe('p');
    expect(notes[0].scope).toBe('panel');
    expect(visiblePins(notes, 'fr', null, undefined, DEFAULT_OFFSET)).toEqual(
      [],
    );
  });

  it('includes page notes inside a panel and excludes notes from other panels', () => {
    const notes = [
      note('page'),
      note('personal', 'p'),
      note('other', 'q'),
      { ...note('outside'), anchor: { x: 0, y: 0, lang: 'ja' } },
      { ...note('unplaced'), anchor: undefined },
    ];
    const pins = visiblePins(notes, 'ja', panel, 'p', DEFAULT_OFFSET);
    expect(pins).toHaveLength(1);
    expect(pins[0].panelId).toBeNull();
    expect(pins[0].notes.map(n => n.id)).toEqual(['page', 'personal']);
  });

  it('preserves separate positions, sharing a legacy anchor with no language', () => {
    const notes = [
      note('personal', 'p'),
      { ...note('shared'), anchor: { x: 0.3, y: 0.6, lang: '' } },
    ];
    expect(visiblePins(notes, 'ja', panel, 'p', DEFAULT_OFFSET)).toHaveLength(
      2,
    );
    const pins = visiblePins(notes, 'zh', panel, 'p', DEFAULT_OFFSET);
    expect(pins).toHaveLength(1);
    expect(pins[0].notes[0].id).toBe('shared');
  });

  it('hides invalid anchors and pins shifted outside the viewport', () => {
    const bad = { ...note('bad'), anchor: { x: NaN, y: 0, lang: 'ja' } };
    expect(visiblePins([bad], 'ja', null, undefined, DEFAULT_OFFSET)).toEqual(
      [],
    );
    expect(
      visiblePins([note('a')], 'ja', panel, 'p', {
        x: 0.5,
        y: 0,
        scale: 1,
      }),
    ).toEqual([]);
  });
});
