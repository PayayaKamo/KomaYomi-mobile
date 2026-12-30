import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ChapterEntry, StoredProject } from '../types/project';
import { t } from '../i18n';
import { getSetting } from '../lib/db';
import { fileUri } from '../lib/files';
import { resolveReadingProgress, type ReadingProgress } from '../lib/readingProgress';
import { langShort } from '../shared/types';
import { ExportProject } from '../components/ExportProject';
import {
  Badge,
  Banner,
  Button,
  Chip,
  Header,
  ModeButton,
  Screen,
} from '../components/ui';
import { colors, radius, spacing } from '../theme';

export function LibraryScreen({
  project,
  readOnly,
  onModeChange,
  onBack,
  onBookmarks,
  onOpenChapter,
  onResume,
}: {
  project: StoredProject;
  readOnly: boolean;
  onModeChange: (mode: 'edit' | 'read') => void;
  onBack: () => void;
  onBookmarks: () => void;
  onOpenChapter: (volumeId: string, chapterId: string) => void;
  onResume: (position: ReadingProgress) => void;
}) {
  return (
    <Screen>
      <Header
        title={project.name}
        subtitle={project.storageMode === 'packaged' ? t('home.packaged') : t('home.reference')}
        onBack={onBack}
        right={
          <>
            <ModeButton
              readOnly={readOnly}
              onToggle={() => onModeChange(readOnly ? 'edit' : 'read')}
            />
            <Badge
              label={t('home.volumes', { count: project.library.volumes.length })}
              tone={project.storageMode === 'packaged' ? 'accent' : 'muted'}
            />
          </>
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        {readOnly ? <Banner text={t('mode.readOnlyHint')} /> : null}
        {project.warnings.length ? <Banner text={project.warnings.join('\n')} /> : null}
        <ResumeCard key={project.id} project={project} onResume={onResume} />
        <View style={styles.actions}>
          <View style={styles.action}><Button variant="secondary" label={t('marks.title')} onPress={onBookmarks} /></View>
          <View style={styles.action}><ExportProject key={project.id} project={project} /></View>
        </View>
        {project.library.volumes.map((volume) => (
          <View key={volume.id} style={styles.volume}>
            <Text style={styles.volumeTitle}>{volume.title}</Text>
            <View style={styles.chips}>
              {volume.languages.map((lang) => (
                <Chip key={lang} label={langShort(lang)} active={false} />
              ))}
            </View>
            {volume.chapters.length === 0 ? (
              <Text style={styles.muted}>{t('library.noChapters')}</Text>
            ) : (
              volume.chapters.map((chapter) => (
                <ChapterRow key={chapter.id} chapter={chapter} onPress={() => onOpenChapter(volume.id, chapter.chapter)} />
              ))
            )}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

function ResumeCard({
  project,
  onResume,
}: {
  project: StoredProject;
  onResume: (position: ReadingProgress) => void;
}) {
  const [raw, setRaw] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    getSetting(`progress:${project.id}`)
      .then(value => {
        if (active) setRaw(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project.id]);

  const saved = resolveReadingProgress(project.library, raw);
  if (!saved) return null;
  const { position, page, total, thumbnail, volumeTitle, chapterTitle } = saved;
  const view = position.panelId
    ? t('reader.scopePanel')
    : position.view === 'original'
      ? t('reader.viewOriginal')
      : t('reader.viewCompare');
  const title = `${volumeTitle} · ${chapterTitle}`;
  const meta = `${t('reader.pageOf', { page, total })} · ${view}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('library.resume')}, ${title}, ${meta}`}
      onPress={() => onResume(position)}
      style={({ pressed }) => [styles.resume, pressed && styles.pressed]}
    >
      {thumbnail ? (
        <Image source={{ uri: fileUri(thumbnail) }} resizeMethod="resize" style={styles.thumbnail} />
      ) : null}
      <View style={styles.resumeText}>
        <Text style={styles.resumeAction}>{t('library.resume')}</Text>
        <Text style={styles.chapterTitle} numberOfLines={2}>{title}</Text>
        <Text style={styles.resumeMeta}>{meta}</Text>
        <View style={styles.track}>
          <View style={[styles.progress, { width: `${(100 * page) / total}%` }]} />
        </View>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function ChapterRow({ chapter, onPress }: { chapter: ChapterEntry; onPress: () => void }) {
  const pages = chapter.pages.filter((page) => !page.excluded).length;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.chapter, pressed && styles.pressed]}>
      <View style={styles.chapterText}>
        <Text style={styles.chapterTitle} numberOfLines={1}>
          {chapter.title ?? chapter.chapter}
        </Text>
        <Text style={styles.chapterMeta}>{t('library.pages', { count: pages })}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1, flexBasis: 182 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  resume: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  thumbnail: { width: 58, height: 82, borderRadius: radius.sm, backgroundColor: colors.surface },
  resumeText: { flex: 1, gap: spacing.xs },
  resumeAction: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  resumeMeta: { color: colors.text, fontSize: 12 },
  track: { height: 3, marginTop: spacing.xs, borderRadius: 2, backgroundColor: colors.surface },
  progress: { height: '100%', backgroundColor: colors.accent, borderRadius: 2 },
  volume: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  volumeTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.xs },
  chapter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: spacing.md,
  },
  pressed: { opacity: 0.7 },
  chapterText: { flex: 1, gap: 2 },
  chapterTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  chapterMeta: { color: colors.textMuted, fontSize: 12 },
  chevron: { color: colors.textMuted, fontSize: 22 },
  muted: { color: colors.textMuted, fontSize: 13, paddingVertical: spacing.sm },
});
