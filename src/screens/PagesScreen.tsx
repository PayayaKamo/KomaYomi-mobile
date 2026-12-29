import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PageEntry, StoredProject } from '../types/project';
import { t } from '../i18n';
import { fileUri } from '../lib/files';
import { getAnnotatedPages, getSetting, setSetting } from '../lib/db';
import { pageListMetrics, pageRows, type PageLayout } from '../lib/pageLayout';
import { langShort } from '../shared/types';
import { Badge, Chip, Header, Screen, Segmented } from '../components/ui';
import { colors, radius, spacing } from '../theme';

const LAYOUT_KEY = 'page-list-layout';
const GAP = spacing.sm;

export function PagesScreen({
  project,
  volumeId,
  chapterId,
  onBack,
  onOpenPage,
}: {
  project: StoredProject;
  volumeId: string;
  chapterId: string;
  onBack: () => void;
  onOpenPage: (pageIndex: number) => void;
}) {
  const volume = project.library.volumes.find((item) => item.id === volumeId);
  const chapter = volume?.chapters.find((item) => item.chapter === chapterId);
  const [annotated, setAnnotated] = useState<Set<number>>(new Set());
  const [notesOnly, setNotesOnly] = useState(false);
  const [layout, setLayout] = useState<PageLayout | null>(null);

  useEffect(() => {
    let alive = true;
    getSetting(LAYOUT_KEY).then(saved => {
      if (alive && (saved === 'list' || saved === 'compact')) {
        setLayout(current => current ?? saved);
      }
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    getAnnotatedPages(project.id, volumeId, chapterId)
      .then((set) => {
        if (alive) setAnnotated(set);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [project.id, volumeId, chapterId]);

  const pages = useMemo(() => pageRows(chapter?.pages ?? [], annotated), [chapter, annotated]);
  const noted = useMemo(() => pages.filter(row => row.annotated), [pages]);
  const { width: windowWidth } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const width = windowWidth - left - right - spacing.lg * 2;
  const { columns, itemWidth } = pageListMetrics(width, GAP, layout ?? 'grid');

  return (
    <Screen>
      <Header
        title={chapter?.title ?? chapterId}
        subtitle={volume?.title ?? volumeId}
        onBack={onBack}
        right={<Badge label={t('library.pages', { count: pages.length })} />}
      />
      <View style={styles.controls}>
        <View style={styles.layout}>
          <Segmented<PageLayout>
            value={layout ?? 'grid'}
            options={[
              { value: 'grid', label: t('pages.grid') },
              { value: 'compact', label: t('pages.compact') },
              { value: 'list', label: t('pages.list') },
            ]}
            onChange={next => {
              setLayout(next);
              setSetting(LAYOUT_KEY, next).catch(() => undefined);
            }}
          />
        </View>
        {noted.length || notesOnly ? (
          <Chip label={t('pages.onlyNotes', { count: noted.length })} active={notesOnly}
            dotColor={colors.accent} onPress={() => setNotesOnly(value => !value)} />
        ) : null}
      </View>
      <FlatList
        key={columns}
        data={notesOnly ? noted : pages}
        keyExtractor={(item) => String(item.page.index)}
        numColumns={columns}
        contentContainerStyle={styles.content}
        columnWrapperStyle={columns > 1 ? styles.row : undefined}
        ListEmptyComponent={<Text style={styles.empty}>{t('pages.empty')}</Text>}
        renderItem={({ item }) => (
          <PageThumb
            {...item}
            list={layout === 'list'}
            width={itemWidth}
            onPress={() => onOpenPage(item.page.index)}
          />
        )}
      />
    </Screen>
  );
}

function PageThumb({
  page,
  position,
  width,
  list,
  annotated,
  onPress,
}: {
  page: PageEntry;
  position: number;
  width: number;
  list: boolean;
  annotated: boolean;
  onPress: () => void;
}) {
  const file = Object.values(page.files).find(Boolean);
  const thumbWidth = list ? 52 : width;
  const label = t('pages.page', { number: position });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={annotated ? label + ' · ' + t('pages.notes') : label}
      onPress={onPress}
      style={({ pressed }) => [{ width }, list && styles.listItem, pressed && styles.pressed]}>
      <View style={[styles.thumbFrame, { width: thumbWidth, height: thumbWidth * 1.4 }]}>
        {file ? (
          <Image source={{ uri: fileUri(file) }} style={styles.thumb} resizeMode="cover" />
        ) : (
          <Text style={styles.thumbMissing}>—</Text>
        )}
        {annotated ? <View style={styles.noteDot} /> : null}
      </View>
      {list ? (
        <>
          <View style={styles.title}>
            <Text style={styles.pageTitle}>{label}</Text>
            <Text numberOfLines={1} style={styles.languages}>
              {Object.keys(page.files).filter(lang => page.files[lang]).map(langShort).join(' · ')}
            </Text>
          </View>
          {annotated ? <Badge label={t('pages.notes')} /> : null}
        </>
      ) : <Text style={styles.thumbLabel}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  controls: {
    paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: GAP,
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
  },
  layout: { flexGrow: 1, flexBasis: 232 },
  listItem: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.sm,
  },
  title: { flex: 1, gap: spacing.xs },
  pageTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  languages: { color: colors.textMuted, fontSize: 12 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: GAP },
  row: { gap: GAP },
  pressed: { opacity: 0.7 },
  thumbFrame: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: { width: '100%', height: '100%' },
  thumbMissing: { color: colors.textMuted, fontSize: 20 },
  thumbLabel: { color: colors.textMuted, fontSize: 11, marginTop: spacing.xs, textAlign: 'center' },
  noteDot: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  empty: { color: colors.textMuted, textAlign: 'center', padding: spacing.xxl },
});
