import React, { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';
import { anchorFromTouch, fullPage, pinPosition } from '../lib/compareImage';
import { fileUri } from '../lib/files';
import { noteAnchorMatchesLang, pagePointToPane } from '../shared/noteAnchors';
import {
  DEFAULT_OFFSET,
  langName,
  langShort,
  type NoteAnchor,
  type PageEntry,
  type Panel,
} from '../shared/types';
import { colors, radius, spacing } from '../theme';
import { PanelImage } from './PanelImage';
import { Chip } from './ui';

const diameter = 16;

/** Switching preview languages never moves a pin. Only a tap on the image edits it. */
export function AnchorPicker({
  page,
  panel,
  anchor,
  disabled,
  onChange,
}: {
  page?: PageEntry;
  panel?: Panel;
  anchor?: NoteAnchor;
  disabled?: boolean;
  onChange: (anchor?: NoteAnchor) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [preview, setPreview] = useState(anchor?.lang);
  const languages = Object.keys(page?.files ?? {}).filter(
    lang => page?.files[lang],
  );
  if (!languages.length && !anchor) return null;
  const lang = preview && languages.includes(preview) ? preview : languages[0];
  const file = page?.files[lang];
  const rect = panel?.rect ?? fullPage;
  const position =
    anchor &&
    noteAnchorMatchesLang(anchor, lang) &&
    Number.isFinite(anchor.x) &&
    Number.isFinite(anchor.y)
      ? pagePointToPane(anchor, rect, DEFAULT_OFFSET)
      : undefined;

  return (
    <View style={styles.picker}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded, disabled: disabled || !file }}
          disabled={disabled || !file}
          hitSlop={6}
          onPress={() => {
            Keyboard.dismiss();
            setExpanded(value => !value);
          }}
        >
          <Text style={styles.toggle}>
            {t('notes.pin')}
            {typeof anchor?.lang === 'string' && anchor.lang
              ? ` · ${langShort(anchor.lang)}`
              : ''}
            {file ? (expanded ? '  ▴' : '  ▾') : ''}
          </Text>
        </Pressable>
        {anchor ? (
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            hitSlop={6}
            onPress={() => onChange(undefined)}
          >
            <Text style={styles.remove}>{t('notes.unpin')}</Text>
          </Pressable>
        ) : null}
      </View>
      {expanded && file ? (
        <>
          <Text style={styles.hint}>{t('notes.pinHint')}</Text>
          <View style={styles.row}>
            {languages.map(id => (
              <Chip
                key={id}
                active={id === lang}
                label={langName(id)}
                dotColor={anchor?.lang === id ? colors.warning : undefined}
                onPress={() => setPreview(id)}
              />
            ))}
          </View>
          <View style={styles.preview}>
            <PanelImage
              uri={fileUri(file)}
              rect={rect}
              renderOverlay={frame => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${langName(lang)} · ${t(
                    'notes.pinHint',
                  )}`}
                  style={StyleSheet.absoluteFill}
                  disabled={disabled}
                  onPress={({ nativeEvent: { locationX, locationY } }) =>
                    onChange(
                      anchorFromTouch(locationX, locationY, frame, lang, rect),
                    )
                  }
                >
                  {position ? (
                    <View
                      pointerEvents="none"
                      style={[
                        styles.dot,
                        pinPosition(frame, diameter, position.u, position.v),
                      ]}
                    />
                  ) : null}
                </Pressable>
              )}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.md,
  },
  toggle: {
    fontSize: 14,
    color: colors.accent,
    fontWeight: '600',
    paddingVertical: spacing.sm,
  },
  remove: { fontSize: 13, color: colors.danger, paddingVertical: spacing.sm },
  hint: { fontSize: 12, color: colors.textMuted },
  preview: {
    height: 300,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  dot: {
    position: 'absolute',
    width: diameter,
    height: diameter,
    borderRadius: diameter / 2,
    backgroundColor: colors.warning,
    borderColor: '#ffffff',
    borderWidth: 2,
  },
});
