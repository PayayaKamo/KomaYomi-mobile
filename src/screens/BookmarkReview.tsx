import React, { useEffect, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useBookmarks } from '../components/Bookmarks';
import { AppModal } from '../components/AppModal';
import { CompareImage } from '../components/ComparePage';
import { Button, Chip, EmptyState, Header, Screen } from '../components/ui';
import { t } from '../i18n';
import {
  bookmarkKey,
  rateBookmark,
  reviewContent,
  type Bookmark,
} from '../lib/bookmarks';
import { getNotePage } from '../lib/db';
import { fileUri } from '../lib/files';
import { normalizeLangOrder } from '../lib/library';
import { noteCategories } from '../lib/notes';
import { applyGroupOrder, sortReadingOrder } from '../shared/panelOrder';
import { DEFAULT_NOTE_TYPE, langShort } from '../shared/types';
import { colors, radius, spacing } from '../theme';
import type { PageDoc, PageEntry, StoredProject } from '../types/project';

export type ReviewItem = {
  mark: Bookmark;
  page: PageEntry;
  title: string;
  location: string;
};

export function BookmarkReview({
  project,
  queue,
  onBack,
}: {
  project: StoredProject;
  queue: ReviewItem[];
  onBack: () => void;
}) {
  const { marks, save, saving } = useBookmarks();
  const [cards, setCards] = useState(queue);
  const [index, setIndex] = useState(0);
  const [missed, setMissed] = useState<ReviewItem[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [lang, setLang] = useState(project.library.langOrder?.[0]);
  const item = cards[index];

  const advance = async (remembered: boolean | null) => {
    if (remembered === null) setSkipped(skipped + 1);
    else {
      const next = rateBookmark(item.mark, remembered);
      const key = bookmarkKey(next);
      const updated = marks.map(mark =>
        bookmarkKey(mark) === key ? next : mark,
      );
      if (!(await save(updated))) return;
      if (!remembered) setMissed([...missed, { ...item, mark: next }]);
    }
    setIndex(index + 1);
  };

  const content = (
    <Screen>
      <Header
        title={t('marks.review')}
        subtitle={item ? item.location : project.name}
        onBack={onBack}
        right={
          item ? (
            <Text style={styles.progress}>
              {index + 1} / {cards.length}
            </Text>
          ) : null
        }
      />
      {item ? (
        <ReviewCard
          key={bookmarkKey(item.mark)}
          project={project}
          item={item}
          saving={saving}
          onGrade={advance}
          lang={lang}
          onLang={setLang}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.done}>
          <EmptyState
            title={t('marks.done')}
            hint={t('marks.score', {
              known: cards.length - missed.length - skipped,
              again: missed.length,
              skipped,
            })}
          />
          {missed.length > 0 && (
            <Button
              label={t('marks.retry', { count: missed.length })}
              onPress={() => {
                setCards(missed);
                setIndex(0);
                setMissed([]);
                setSkipped(0);
              }}
            />
          )}
          <Button
            variant="secondary"
            label={t('common.close')}
            onPress={onBack}
          />
        </ScrollView>
      )}
    </Screen>
  );
  return (
    <AppModal visible animationType="slide" onRequestClose={onBack}>
      {content}
    </AppModal>
  );
}

/** Remount for each question so the last answer cannot flash while loading a new page. */
function ReviewCard({
  project,
  item,
  saving,
  onGrade,
  lang,
  onLang,
}: {
  project: StoredProject;
  item: ReviewItem;
  saving: boolean;
  onGrade: (remembered: boolean | null) => void;
  lang?: string;
  onLang: (lang: string) => void;
}) {
  const { mark, page, title } = item;
  const { height, width } = useWindowDimensions();
  const [doc, setDoc] = useState<PageDoc | null>(null);
  const [failed, setFailed] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    getNotePage(project.id, mark.volumeId, mark.chapterId, mark.pageIndex)
      .then(result => {
        if (active) setDoc(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [project.id, mark, attempt]);

  const content = doc && reviewContent(mark, doc);
  if (failed || (doc && !content)) {
    return (
      <ScrollView contentContainerStyle={styles.done}>
        <EmptyState
          title={t(failed ? 'notes.loadError' : 'notes.missingPanel')}
          hint={title}
        />
        {failed && (
          <Button
            label={t('common.retry')}
            onPress={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          />
        )}
        <Button
          label={t('marks.skip')}
          variant="secondary"
          onPress={() => onGrade(null)}
        />
      </ScrollView>
    );
  }
  if (!doc || !content) return <EmptyState title={t('common.loading')} />;
  const { panel, notes } = content;

  const languages = normalizeLangOrder(
    project.library.langOrder,
    Object.keys(page.files).filter(id => !!page.files[id]),
  );
  const first = lang && languages.includes(lang) ? lang : languages[0];
  const shown = revealed
    ? [first, ...languages.filter(id => id !== first)]
    : [first];
  const twoColumns = width >= 700 && revealed && shown.length > 1;
  const paneHeight = Math.max(
    180,
    Math.min(560, height * (panel ? 0.35 : 0.52)),
  );
  const categories = noteCategories(languages, project.config.noteTypes, notes);
  const ordered = applyGroupOrder(
    sortReadingOrder(doc.panels, doc.readingDirection, p => p.rect),
    doc.groups,
  );

  return (
    <View style={styles.content}>
      <ScrollView contentContainerStyle={styles.card}>
        <Text style={styles.title}>{title}</Text>
        {!revealed && languages.length > 1 && (
          <View style={styles.wrap}>
            {languages.map(id => (
              <Chip
                key={id}
                active={first === id}
                label={langShort(id)}
                onPress={() => onLang(id)}
              />
            ))}
          </View>
        )}
        {languages.length ? (
          <View style={styles.wrap}>
            {shown.map(id => (
              <View
                key={id}
                style={[
                  styles.pane,
                  twoColumns && styles.half,
                  { height: paneHeight },
                ]}
              >
                <CompareImage
                  uri={fileUri(page.files[id]!)}
                  lang={id}
                  doc={doc}
                  offsets={doc.offsets ?? {}}
                  panel={panel?.rect ?? null}
                  panelId={panel?.id}
                />
                {revealed && (
                  <Text style={styles.language}>{langShort(id)}</Text>
                )}
              </View>
            ))}
          </View>
        ) : (
          <EmptyState title={t('reader.noImages')} />
        )}
        {!revealed ? (
          <Text style={styles.hint}>{t('marks.prompt')}</Text>
        ) : notes.length === 0 ? (
          <Text style={styles.hint}>{t('notes.empty')}</Text>
        ) : (
          notes.map(note => {
            const category = categories.get(note.type || DEFAULT_NOTE_TYPE);
            const panelNo = ordered.findIndex(p => p.id === note.panelId) + 1;
            return (
              <View key={note.id} style={styles.note}>
                <Text style={styles.meta}>
                  {[
                    category?.name,
                    !panel && panelNo
                      ? t('notes.panel', { number: panelNo })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <Text style={styles.text} selectable>
                  {note.text}
                </Text>
                {Array.isArray(note.images) &&
                  note.images.map(image =>
                    /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(
                      image?.dataUrl,
                    ) ? (
                      <Image
                        key={image.id}
                        source={{ uri: image.dataUrl }}
                        style={styles.attachment}
                        resizeMode="contain"
                        accessibilityLabel={image.name}
                      />
                    ) : null,
                  )}
                {note.tags?.length ? (
                  <Text style={styles.meta}>
                    {note.tags.map(tag => '#' + tag).join('  ')}
                  </Text>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
      <View style={styles.footer}>
        {revealed ? (
          <View style={styles.ratings}>
            <Button
              disabled={saving}
              variant="secondary"
              label={t('marks.again')}
              onPress={() => onGrade(false)}
            />
            <Button
              disabled={saving}
              label={t('marks.known')}
              onPress={() => onGrade(true)}
            />
          </View>
        ) : (
          <Button label={t('marks.reveal')} onPress={() => setRevealed(true)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, width: '100%', maxWidth: 1080, alignSelf: 'center' },
  card: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  done: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.sm,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  progress: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.textMuted, textAlign: 'center', lineHeight: 21 },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'center',
  },
  pane: {
    width: '100%',
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  half: { width: '49%' },
  language: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: colors.overlay,
    padding: spacing.xs,
    borderRadius: radius.sm,
  },
  note: {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  meta: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  text: { color: colors.text, fontSize: 15, lineHeight: 22 },
  attachment: { width: '100%', height: 180 },
  footer: {
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  ratings: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'center',
  },
});
