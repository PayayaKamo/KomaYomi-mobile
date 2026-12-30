import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { confirmRemoval, useBookmarks } from '../components/Bookmarks';
import { AppModal } from '../components/AppModal';
import { Badge, Button, EmptyState, Header, Screen } from '../components/ui';
import { formatDate, t } from '../i18n';
import {
  bookmarkKey,
  DAY_MS,
  reviewContent,
  reviewDay,
  type Bookmark,
} from '../lib/bookmarks';
import { getNotePage } from '../lib/db';
import { fileUri } from '../lib/files';
import { findReadingPage, type ReadingProgress } from '../lib/readingProgress';
import { colors, radius, spacing } from '../theme';
import type { StoredProject } from '../types/project';
import { BookmarkReview, type ReviewItem } from './BookmarkReview';

function dueDate(day: number) {
  // Format the stored calendar day in the device's time zone.
  const utc = new Date(day * DAY_MS);
  const local = new Date(
    utc.getUTCFullYear(),
    utc.getUTCMonth(),
    utc.getUTCDate(),
  );
  return formatDate(local.toISOString());
}

export function BookmarksScreen({
  project,
  onBack,
  onOpen,
}: {
  project: StoredProject;
  onBack: () => void;
  onOpen: (position: ReadingProgress) => void;
}) {
  const store = useBookmarks();
  const [today, setToday] = useState(reviewDay);
  const [round, setRound] = useState<ReviewItem[] | null>(null);
  const [opening, setOpening] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const refresh = () => setToday(reviewDay());
    const timer = setInterval(refresh, 60000);
    const subscription = AppState.addEventListener('change', refresh);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  const rows = useMemo(
    () =>
      store.marks.map(mark => {
        const target = findReadingPage(project.library, mark);
        const title = `${target?.volume.title || mark.volumeId} · ${
          target?.chapter.title || mark.chapterId
        }`;
        const location = [
          t('pages.page', { number: target?.page ?? mark.pageIndex + 1 }),
          mark.panelNo
            ? t('notes.panel', { number: mark.panelNo })
            : t(mark.panelId ? 'reader.scopePanel' : 'reader.scopePage'),
        ].join(' · ');
        return { mark, target, title, location };
      }),
    [project.library, store.marks],
  );
  const available = rows.flatMap(({ mark, target, title, location }) =>
    target ? [{ mark, page: target.entry, title, location }] : [],
  );
  const due = available.filter(item => item.mark.due <= today);

  const open = async (mark: Bookmark) => {
    if (opening) return;
    if (!mark.panelId) {
      onOpen(mark);
      return;
    }
    setOpening(true);
    try {
      const doc = await getNotePage(
        project.id,
        mark.volumeId,
        mark.chapterId,
        mark.pageIndex,
      );
      if (!mounted.current) return;
      if (reviewContent(mark, doc)) {
        onOpen(mark);
      } else {
        Alert.alert(t('notes.missingPanel'), t('marks.panelGone'), [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('reader.scopePage'),
            onPress: () => onOpen({ ...mark, panelId: null }),
          },
        ]);
      }
    } catch {
      if (mounted.current) Alert.alert(t('common.error'), t('notes.loadError'));
    } finally {
      if (mounted.current) setOpening(false);
    }
  };

  return (
    <Screen>
      <Header
        title={t('marks.title')}
        subtitle={project.name}
        onBack={onBack}
      />
      <View style={styles.content}>
        {store.failed ? (
          <>
            <EmptyState title={t('marks.loadError')} />
            <Button label={t('common.retry')} onPress={store.reload} />
          </>
        ) : store.loading ? (
          <EmptyState title={t('common.loading')} />
        ) : !rows.length ? (
          <EmptyState title={t('marks.empty')} hint={t('marks.hint')} />
        ) : (
          <>
            <View style={styles.actions}>
              <Button
                label={t('marks.reviewDue', { count: due.length })}
                disabled={!due.length || opening || store.saving}
                onPress={() => setRound(due)}
              />
              <Button
                variant="secondary"
                label={t('marks.reviewAll', { count: available.length })}
                disabled={!available.length || opening || store.saving}
                onPress={() => setRound(available)}
              />
            </View>
            <FlatList
              data={rows}
              keyExtractor={row => bookmarkKey(row.mark)}
              contentContainerStyle={styles.list}
              renderItem={({ item: { mark, title, location, target } }) => {
                const thumbnail =
                  target && Object.values(target.entry.files).find(Boolean);
                const ready = mark.due <= today;
                return (
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={!target || opening}
                      onPress={() => open(mark)}
                      style={styles.destination}
                    >
                      {thumbnail ? (
                        <Image
                          style={styles.thumbnail}
                          source={{ uri: fileUri(thumbnail) }}
                          resizeMethod="resize"
                        />
                      ) : null}
                      <View style={styles.info}>
                        <Text style={styles.title} numberOfLines={2}>
                          {title}
                        </Text>
                        <Text style={styles.location}>{location}</Text>
                        <Badge
                          tone={
                            !target ? 'warning' : ready ? 'accent' : 'muted'
                          }
                          label={
                            !target
                              ? t('marks.unavailable')
                              : ready
                              ? t('marks.due')
                              : t('marks.next', { date: dueDate(mark.due) })
                          }
                        />
                      </View>
                    </Pressable>
                    <Pressable
                      accessibilityLabel={`${t('marks.remove')} · ${location}`}
                      accessibilityRole="button"
                      disabled={opening || store.saving}
                      onPress={() => confirmRemoval(store, mark)}
                      style={styles.remove}
                    >
                      <Text style={styles.cross}>×</Text>
                    </Pressable>
                  </View>
                );
              }}
            />
          </>
        )}
      </View>
      {round && (
        <AppModal
          visible
          animationType="slide"
          onRequestClose={() => setRound(null)}
        >
          <BookmarkReview
            project={project}
            queue={round}
            onBack={() => setRound(null)}
          />
        </AppModal>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  list: { gap: spacing.sm, paddingBottom: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingRight: spacing.xs,
  },
  destination: {
    flex: 1,
    flexDirection: 'row',
    padding: spacing.md,
    gap: spacing.md,
    alignItems: 'center',
  },
  thumbnail: {
    width: 50,
    height: 72,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  info: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  location: { color: colors.textMuted, fontSize: 13 },
  remove: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cross: { color: colors.textMuted, fontSize: 23 },
});
