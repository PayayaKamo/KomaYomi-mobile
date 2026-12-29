import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import type {
  AlignOffset,
  Lang,
  NoteTypeDef,
  PageDoc,
  PageEntry,
  PanelRect,
} from '../shared/types';
import { DEFAULT_NOTE_TYPE, langName, langShort } from '../shared/types';
import { fileUri } from '../lib/files';
import {
  compareOffset,
  pinPosition,
  visiblePins,
  type Size,
} from '../lib/compareImage';
import { noteCategories } from '../lib/notes';
import { t } from '../i18n';
import { PanelImage } from './PanelImage';
import { colors, radius, spacing } from '../theme';

export type CompareMode = 'split' | 'overlay';

type CompareData = {
  offsets: Partial<Record<Lang, AlignOffset>>;
  /** Normalized panel rectangle to crop to; null shows the whole page. */
  panel: PanelRect | null;
  panelId?: string;
  doc?: PageDoc;
  noteTypes?: NoteTypeDef[];
  onOpenNote?: (panelId: string | null, noteId: string) => void;
};

type Props = CompareData & {
  page: PageEntry;
  languages: Lang[];
  mode: CompareMode;
  maskEnabled: boolean;
  masked: Record<string, boolean>;
  width: number;
  height: number;
  onToggleMask: (lang: Lang) => void;
  missingLabel: string;
};

export function ComparePage({
  page,
  languages,
  mode,
  maskEnabled,
  masked,
  width,
  height,
  onToggleMask,
  missingLabel,
  ...data
}: Props) {
  return (
    <View style={{ width, height }}>
      <View style={styles.canvas}>
        {mode === 'split' ? (
          <View style={styles.row}>
            {languages.map(lang => {
              const file = page.files[lang];
              const isMasked = maskEnabled && Boolean(masked[lang]);
              return (
                <View key={lang} style={styles.column}>
                  {file ? (
                    <CompareImage
                      {...data}
                      uri={fileUri(file)}
                      lang={lang}
                      onOpenNote={isMasked ? undefined : data.onOpenNote}
                    />
                  ) : (
                    <View style={styles.missing}>
                      <Text style={styles.missingText}>{missingLabel}</Text>
                    </View>
                  )}
                  <View pointerEvents="none" style={styles.columnLabel}>
                    <Text style={styles.columnLabelText}>
                      {langShort(lang)}
                    </Text>
                  </View>
                  {isMasked ? (
                    <Pressable
                      style={styles.mask}
                      accessibilityRole="button"
                      accessibilityLabel={langName(lang)}
                      accessibilityHint={t('reader.tapToToggle')}
                      onPress={() => onToggleMask(lang)}
                    >
                      <Text style={styles.maskTitle}>{langName(lang)}</Text>
                      <Text style={styles.maskHint}>{langShort(lang)}</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : (
          <Overlay
            page={page}
            languages={languages}
            maskEnabled={maskEnabled}
            masked={masked}
            {...data}
            missingLabel={missingLabel}
          />
        )}
      </View>
    </View>
  );
}

function laneData(data: CompareData, lang: Lang) {
  const { offsets, panel, panelId, doc, onOpenNote } = data;
  const offset = compareOffset(
    offsets[lang],
    panel && panelId ? doc?.panelOffsets?.[panelId]?.[lang] : undefined,
  );
  const pins =
    onOpenNote && doc?.notes?.length
      ? visiblePins(doc.notes, lang, panel, panelId, offset)
      : [];
  return { lang, offset, pins };
}

type Lane = ReturnType<typeof laneData>;

/** A single pane in the comparison or the enlarged panel detail. */
export function CompareImage({
  uri,
  style,
  lang,
  ...data
}: CompareData & { uri: string; lang: Lang; style?: StyleProp<ViewStyle> }) {
  const lane = laneData(data, lang);
  return (
    <PanelImage
      uri={uri}
      style={style}
      rect={data.panel}
      offset={lane.offset}
      renderOverlay={pinsOverlay(lane, data)}
    />
  );
}

function pinsOverlay(
  { pins, lang }: Lane,
  { noteTypes, onOpenNote }: CompareData,
) {
  if (!onOpenNote || !pins.length) return undefined;
  const categories = noteCategories(
    [lang],
    noteTypes,
    pins.flatMap(pin => pin.notes),
  );
  return (frame: Size) =>
    pins.map(pin => {
      const note = pin.notes[0];
      const count = pin.notes.length;
      const category = categories.get(note.type || DEFAULT_NOTE_TYPE);
      const diameter = count > 1 ? 23 : 16;
      return (
        <Pressable
          key={pin.key}
          accessibilityRole="button"
          accessibilityLabel={[
            langName(lang),
            t('reader.notes'),
            count,
            category?.name,
            note.text?.slice(0, 60),
          ].join(' · ')}
          hitSlop={10}
          onPress={() => onOpenNote(pin.panelId, note.id)}
          style={[
            styles.pin,
            {
              ...pinPosition(frame, diameter, pin.u, pin.v),
              width: diameter,
              height: diameter,
              backgroundColor: category?.color ?? colors.accent,
            },
          ]}
        >
          {count > 1 ? <Text style={styles.pinCount}>{count}</Text> : null}
        </Pressable>
      );
    });
}

function Overlay({
  page,
  languages,
  maskEnabled,
  masked,
  missingLabel,
  ...data
}: Omit<Props, 'mode' | 'onToggleMask' | 'width' | 'height'>) {
  const [selected, setSelected] = useState<Lang>();
  const visible = languages
    .filter(lang => Boolean(page.files[lang]) && !(maskEnabled && masked[lang]))
    .map(lang => laneData(data, lang));
  if (!visible.length) {
    return (
      <View style={styles.missing}>
        <Text style={styles.missingText}>{missingLabel}</Text>
      </View>
    );
  }
  // A single pin layer above all the blended images keeps coincident pins in
  // different languages reachable without dimming them with the artwork.
  const pinned = visible.filter(lane => lane.pins.length);
  const active = pinned.find(lane => lane.lang === selected) ?? pinned[0];
  return (
    <>
      {visible.map(({ lang, offset }, index) => (
        <PanelImage
          key={lang}
          uri={fileUri(page.files[lang]!)}
          rect={data.panel}
          offset={offset}
          opacity={index === 0 ? 1 : 0.5}
          style={StyleSheet.absoluteFill}
        />
      ))}
      {active ? (
        <PanelImage
          uri={fileUri(page.files[active.lang]!)}
          rect={data.panel}
          offset={active.offset}
          opacity={0}
          style={StyleSheet.absoluteFill}
          renderOverlay={pinsOverlay(active, data)}
        />
      ) : null}
      <View pointerEvents="box-none" style={styles.overlayBadges}>
        {visible.map(({ lang, pins }) =>
          pins.length ? (
            <Pressable
              key={lang}
              accessibilityRole="button"
              accessibilityState={{ selected: lang === active.lang }}
              accessibilityLabel={`${langName(lang)} · ${t('reader.notes')}`}
              onPress={() => setSelected(lang)}
              hitSlop={6}
              style={[
                styles.overlayBadge,
                lang === active.lang && styles.activeBadge,
              ]}
            >
              <Text style={styles.overlayBadgeText}>
                {langShort(lang)} · {pins.length}
              </Text>
            </Pressable>
          ) : (
            <View key={lang} pointerEvents="none" style={styles.overlayBadge}>
              <Text style={styles.overlayBadgeText}>{langShort(lang)}</Text>
            </View>
          ),
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: '#05070a' },
  row: { flex: 1, flexDirection: 'row' },
  pin: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#ffffff',
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.55,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  pinCount: { color: '#ffffff', fontSize: 10, fontWeight: '800' },
  column: {
    flex: 1,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  missingText: { color: colors.textMuted, fontSize: 12 },
  columnLabel: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(8, 11, 16, 0.72)',
  },
  columnLabelText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  mask: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.mask,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  maskTitle: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  maskHint: {
    color: colors.border,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 2,
  },
  overlayBadges: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  overlayBadge: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(8, 11, 16, 0.72)',
  },
  activeBadge: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  overlayBadgeText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
});
