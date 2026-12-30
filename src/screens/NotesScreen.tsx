import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { PageEntry, StoredProject } from '../types/project';
import { DEFAULT_NOTE_TYPE, type Note, type NoteTypeDef, type PageDoc } from '../shared/types';
import { applyGroupOrder, sortReadingOrder } from '../shared/panelOrder';
import { t } from '../i18n';
import { getNotePage, savePageNotes } from '../lib/db';
import {
  applyDraft,
  noteCategories,
  noteDraft,
  notesInScope,
  searchNotes,
  type NoteDraft,
} from '../lib/notes';
import { AppModal } from '../components/AppModal';
import { Banner, Button, Chip, EmptyState, Header, ModeButton, Screen } from '../components/ui';
import { AnchorPicker } from '../components/AnchorPicker';
import { colors, radius, spacing } from '../theme';

export function NotesScreen({
  project,
  volumeId,
  chapterId,
  pageIndex,
  panelId,
  noteId,
  readOnly,
  onModeChange,
  onBack,
}: {
  project: StoredProject;
  volumeId: string;
  chapterId: string;
  pageIndex: number;
  panelId?: string | null;
  noteId?: string;
  readOnly: boolean;
  onModeChange: (mode: 'edit' | 'read') => void;
  onBack: () => void;
}) {
  const volume = project.library.volumes.find(item => item.id === volumeId);
  const chapter = volume?.chapters.find(item => item.chapter === chapterId);
  const pages = useMemo(() => chapter?.pages.filter(page => !page.excluded) ?? [], [chapter]);
  const position = pages.findIndex(page => page.index === pageIndex);
  const direction = project.config.volumes?.[volumeId]?.defaultDirection ?? 'rtl';
  const [doc, setDoc] = useState<PageDoc>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [scope, setScope] = useState<string | null | undefined>(panelId ?? undefined);
  const [focus, setFocus] = useState(noteId);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<NoteDraft>();
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    setDoc(undefined);
    getNotePage(project.id, volumeId, chapterId, pageIndex, direction)
      .then(page => {
        if (alive) setDoc(page);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [project.id, volumeId, chapterId, pageIndex, direction, attempt]);

  const panels = useMemo(() => {
    const ordered = applyGroupOrder(
      sortReadingOrder(doc?.panels ?? [], doc?.readingDirection ?? direction, p => p.rect),
      doc?.groups,
    );
    return new Map(ordered.map((p, i) => [p.id, t('notes.panel', { number: i + 1 })]));
  }, [doc, direction]);
  const categories = useMemo(
    () =>
      noteCategories(
        volume?.languages ?? project.library.languages,
        project.config.noteTypes,
        doc?.notes ?? [],
      ),
    [volume, project, doc],
  );

  const persist = async (notes: Note[], savedDraft?: NoteDraft) => {
    if (readOnly || !doc || writing.current) return;
    writing.current = true;
    setSaving(true);
    try {
      const updated = await savePageNotes(project.id, doc, notes);
      setDoc(updated);
      setDraft(undefined);
      if (savedDraft) {
        setQuery('');
        if (scope !== undefined) setScope(savedDraft.panelId);
        setFocus(savedDraft.id ?? notes[0].id);
      }
    } catch {
      Alert.alert(t('common.error'), t('notes.saveError'));
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  const remove = (note: Note) => {
    if (readOnly || !doc || writing.current) return;
    Alert.alert(t('notes.deleteTitle'), t('notes.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => persist(doc.notes.filter(item => item.id !== note.id)),
      },
    ]);
  };

  const filtered = searchNotes(notesInScope(doc?.notes ?? [], scope), query, categories);
  const selected = filtered.find(note => note.id === focus);
  const visible = selected ? [selected, ...filtered.filter(note => note !== selected)] : filtered;

  return (
    <Screen>
      <Header
        title={scope && panels.has(scope) ? t('notes.title') + ' · ' + panels.get(scope) : t('notes.title')}
        subtitle={t('notes.subtitle', {
          volume: volume?.title ?? volumeId,
          chapter: chapter?.title ?? chapterId,
          page: (position >= 0 ? position : pageIndex) + 1,
        })}
        onBack={onBack}
        right={
          <ModeButton
            readOnly={readOnly}
            onToggle={() => {
              if (!writing.current) onModeChange(readOnly ? 'edit' : 'read');
            }}
          />
        }
      />
      {failed ? (
        <>
          <Banner text={t('notes.loadError')} tone="error" />
          <Button label={t('common.retry')} variant="ghost" onPress={() => setAttempt(n => n + 1)} />
        </>
      ) : !doc ? (
        <EmptyState title={t('common.loading')} />
      ) : (
        <>
          <View style={styles.filters}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
              <Chip label={t('notes.all')} active={scope === undefined} onPress={() => setScope(undefined)} />
              <Chip label={t('reader.scopePage')} active={scope === null} onPress={() => setScope(null)} />
              {[...panels].map(([id, name]) => (
                <Chip key={id} label={name} active={scope === id} onPress={() => setScope(id)} />
              ))}
            </ScrollView>
            {(doc.notes.length > 1 || !!query) && (
              <View style={styles.search}>
                <TextInput
                  accessibilityRole="search"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder={t('notes.search')}
                  placeholderTextColor={colors.textMuted}
                  value={query}
                  onChangeText={setQuery}
                  style={styles.query}
                />
                {query ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('notes.clearSearch')}
                    onPress={() => setQuery('')}
                    hitSlop={8}
                  >
                    <Text style={styles.clear}>×</Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </View>
          <FlatList
            key={scope === undefined ? 'all' : scope === null ? 'page' : 'panel-' + scope}
            data={visible}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={<EmptyState title={t(query.trim() ? 'notes.noResults' : 'notes.empty')} />}
            renderItem={({ item }) => {
              const category = categories.get(item.type ?? '') ?? categories.get(DEFAULT_NOTE_TYPE)!;
              return (
                <View style={[styles.card, item === selected && styles.focused]}>
                  <View style={styles.wrap}>
                    <Chip label={category.name} dotColor={category.color} active={false} />
                    <Text style={styles.meta}>
                      {item.scope === 'panel'
                        ? panels.get(item.panelId ?? '') ?? t('notes.missingPanel')
                        : t('reader.scopePage')}
                    </Text>
                  </View>
                  <Text style={styles.text} selectable>
                    {item.text}
                  </Text>
                  {item.tags?.length ? (
                    <Text style={styles.tags} selectable>
                      {item.tags.map(tag => '#' + tag).join('  ')}
                    </Text>
                  ) : null}
                  {item.source ? (
                    <Text style={styles.meta} selectable>
                      {[item.source.title, item.source.url, item.source.text].filter(Boolean).join('\n')}
                    </Text>
                  ) : null}
                  {Array.isArray(item.images) &&
                    item.images.map(image =>
                      /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(image?.dataUrl) ? (
                        <Image
                          key={image.id}
                          source={{ uri: image.dataUrl }}
                          accessibilityLabel={image.name}
                          style={styles.image}
                          resizeMode="contain"
                        />
                      ) : null,
                    )}
                  {!readOnly && (
                    <View style={styles.actions}>
                      <Button
                        variant="ghost"
                        label={t('notes.edit')}
                        disabled={saving}
                        onPress={() => setDraft(noteDraft(item))}
                      />
                      <Button
                        variant="danger"
                        label={t('common.delete')}
                        disabled={saving}
                        onPress={() => remove(item)}
                      />
                    </View>
                  )}
                </View>
              );
            }}
          />
          {!readOnly && (
            <View style={styles.footer}>
              <Button
                label={t('notes.add')}
                disabled={saving}
                onPress={() => setDraft(noteDraft(undefined, scope))}
              />
            </View>
          )}
          {!readOnly && draft && (
            <NoteEditor
              initial={draft}
              page={pages[position]}
              doc={doc}
              categories={categories}
              panels={panels}
              saving={saving}
              onClose={() => setDraft(undefined)}
              onSave={next => persist(applyDraft(doc.notes, next), next)}
            />
          )}
        </>
      )}
    </Screen>
  );
}

function NoteEditor({
  initial,
  page,
  doc,
  panels,
  categories,
  saving,
  onSave,
  onClose,
}: {
  initial: NoteDraft;
  page?: PageEntry;
  doc: PageDoc;
  panels: Map<string, string>;
  categories: Map<string, NoteTypeDef>;
  saving: boolean;
  onSave: (draft: NoteDraft) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const change = (patch: Partial<NoteDraft>) => {
    if (!saving) setDraft(prev => ({ ...prev, ...patch }));
  };
  const dirty =
    draft.text !== initial.text ||
    draft.tags !== initial.tags ||
    draft.type !== initial.type ||
    draft.panelId !== initial.panelId ||
    draft.anchor !== initial.anchor;
  // An imported screenshot-only note can be recategorized without adding text.
  const hasContent = !!draft.text.trim() || (!!initial.id && !initial.text.trim());
  const close = () => {
    if (saving) return;
    if (!dirty) return onClose();
    Alert.alert(t('notes.unsaved'), t('notes.discardBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('notes.discard'), style: 'destructive', onPress: onClose },
    ]);
  };
  return (
    <AppModal visible animationType="slide" onRequestClose={close}>
      <Screen>
        <Header
          title={initial.id ? t('notes.edit') : t('notes.add')}
          onBack={close}
          right={
            <Button
              label={initial.id ? t('notes.update') : t('notes.save')}
              onPress={() => onSave(draft)}
              busy={saving}
              disabled={!dirty || !hasContent}
            />
          }
        />
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.wrap}>
              <Chip
                label={t('reader.scopePage')}
                active={draft.panelId === null}
                onPress={() => change({ panelId: null })}
              />
              {[...panels].map(([id, name]) => (
                <Chip
                  key={id}
                  label={name}
                  active={draft.panelId === id}
                  onPress={() => change({ panelId: id })}
                />
              ))}
              {draft.panelId && !panels.has(draft.panelId) && <Chip label={t('notes.missingPanel')} active />}
            </View>
            <View style={styles.wrap}>
              {[...categories.values()].map(type => (
                <Chip
                  key={type.id}
                  label={type.name}
                  dotColor={type.color}
                  active={draft.type === type.id}
                  onPress={() => change({ type: type.id })}
                />
              ))}
            </View>
            <TextInput
              value={draft.text}
              onChangeText={text => change({ text })}
              placeholder={t('notes.placeholder')}
              placeholderTextColor={colors.textMuted}
              editable={!saving}
              multiline
              textAlignVertical="top"
              style={[styles.input, styles.markdown]}
            />
            <TextInput
              value={draft.tags}
              onChangeText={tags => change({ tags })}
              placeholder={t('notes.tags')}
              placeholderTextColor={colors.textMuted}
              editable={!saving}
              autoCapitalize="none"
              style={styles.input}
            />
            <AnchorPicker
              page={page}
              panel={doc.panels.find(panel => panel.id === draft.panelId)}
              anchor={draft.anchor}
              disabled={saving}
              onChange={anchor => change({ anchor })}
            />
            <Text style={styles.meta}>{t('notes.hint')}</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </Screen>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  filters: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.sm },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
  },
  query: { flex: 1, paddingVertical: spacing.sm, fontSize: 14, color: colors.text },
  clear: { color: colors.textMuted, fontSize: 20, paddingHorizontal: spacing.xs },
  body: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  focused: { borderColor: colors.accent },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  tags: { fontSize: 13, color: colors.accent },
  meta: { fontSize: 12, lineHeight: 18, color: colors.textMuted },
  image: { height: 180, width: '100%' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  footer: { padding: spacing.lg, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
  },
  markdown: { minHeight: 160, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
});
