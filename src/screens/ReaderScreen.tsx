import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PageDoc, StoredProject } from '../types/project';
import { t } from '../i18n';
import { getPageDocs } from '../lib/db';
import { AppModal } from '../components/AppModal';
import { ComparePage } from '../components/ComparePage';
import { OriginalPage } from '../components/OriginalPage';
import { ZoomPanView } from '../components/ZoomPanView';
import { BookmarkButton } from '../components/Bookmarks';
import {
  Button,
  Chip,
  EmptyState,
  Header,
  ModeButton,
  Screen,
  Segmented,
} from '../components/ui';
import { colors, spacing } from '../theme';
import {
  langName,
  type PageEntry,
  type Panel,
  type ReadingDirection,
} from '../shared/types';
import { applyGroupOrder, sortReadingOrder } from '../shared/panelOrder';
import { stepPanelTarget } from '../lib/panelNavigation';
import type { ReaderView } from '../lib/deeplink';
import type { ReaderDisplay, ReadingProgress } from '../lib/readingProgress';

type Scope = 'page' | 'panel';

export function ReaderScreen({
  project,
  volumeId,
  chapterId,
  pageIndex: activePageIndex,
  display = {},
  panelId,
  view,
  readOnly,
  onModeChange,
  onChange,
  onBack,
  onBookmarks,
  onOpenNote,
  onOpenPanel,
}: {
  project: StoredProject;
  volumeId: string;
  chapterId: string;
  pageIndex: number;
  display?: ReaderDisplay;
  panelId?: string | null;
  view: ReaderView;
  readOnly: boolean;
  onModeChange: (mode: 'edit' | 'read') => void;
  onChange: (change: Partial<Pick<ReadingProgress, 'pageIndex' | 'view' | 'panelId' | 'display'>>) => void;
  onBack: () => void;
  onBookmarks: () => void;
  onOpenNote: (pageIndex: number, panelId?: string | null, noteId?: string) => void;
  onOpenPanel: (pageIndex: number, panelId: string) => void;
}) {
  const volume = project.library.volumes.find(item => item.id === volumeId);
  const chapter = volume?.chapters.find(item => item.chapter === chapterId);
  const pages = useMemo(
    () => chapter?.pages.filter(page => !page.excluded) ?? [],
    [chapter],
  );

  const languages = useMemo(() => {
    const found = new Set<string>();
    for (const page of pages)
      for (const lang of Object.keys(page.files)) found.add(lang);
    const preferred = (
      project.library.langOrder ??
      project.library.languages ??
      []
    ).filter(lang => found.has(lang));
    for (const lang of found)
      if (!preferred.includes(lang)) preferred.push(lang);
    return preferred;
  }, [pages, project.library.langOrder, project.library.languages]);

  const current = useMemo(() => {
    const found = pages.findIndex(page => page.index === activePageIndex);
    return found >= 0 ? found : 0;
  }, [pages, activePageIndex]);

  const { mode = 'split', maskEnabled = false, hidden = languages.slice(1), focusLang } = display;
  const masked: Record<string, boolean> = Object.fromEntries(hidden.map(lang => [lang, true]));
  const updateDisplay = (change: ReaderDisplay) => onChange({ display: { ...display, ...change } });
  const [zoomed, setZoomed] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [docs, setDocs] = useState<Record<string, PageDoc>>({});
  const [loadingDocs, setLoadingDocs] = useState(true);
  const listRef = useRef<FlatList<PageEntry>>(null);
  const currentRef = useRef(current);

  currentRef.current = current;

  const currentPage = pages[Math.min(current, Math.max(pages.length - 1, 0))];

  const directionOf = (doc: PageDoc | undefined): ReadingDirection =>
    doc?.readingDirection ??
    project.config?.volumes?.[volumeId]?.defaultDirection ??
    'rtl';

  const panelsOf = (index: number): Panel[] => {
    const doc = docs[String(index)];
    return applyGroupOrder(
      sortReadingOrder(doc?.panels ?? [], directionOf(doc), panel => panel.rect),
      doc?.groups,
    );
  };

  const orderedPanels = currentPage ? panelsOf(currentPage.index) : [];
  const selected = orderedPanels.findIndex(panel => panel.id === panelId);
  const scope: Scope = selected < 0 ? 'page' : 'panel';
  const panelIndex = Math.max(0, selected);
  const activePanel = orderedPanels[panelIndex];

  useEffect(() => {
    let alive = true;
    getPageDocs(project.id, volumeId, chapterId)
      .then(map => {
        if (alive) setDocs(map);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoadingDocs(false);
      });
    return () => {
      alive = false;
    };
  }, [project.id, volumeId, chapterId]);

  const toggleMask = (lang: string) => {
    const next = new Set(maskEnabled ? hidden : []);
    if (next.has(lang)) next.delete(lang);
    else next.add(lang);
    updateDisplay({ maskEnabled: true, hidden: [...next] });
  };

  const panelTarget = (delta: number) => {
    if (!currentPage) return null;
    if (scope === 'page' && orderedPanels.length) {
      return {
        pageIndex: currentPage.index,
        panelIndex: delta > 0 ? 0 : orderedPanels.length - 1,
      };
    }
    return stepPanelTarget(pages, panelsOf, currentPage.index, panelIndex, delta);
  };

  const stepPanel = (delta: number) => {
    const target = panelTarget(delta);
    if (!target) return;
    const panel = panelsOf(target.pageIndex)[target.panelIndex];
    if (!panel) return;
    setZoomed(false);
    onChange({ pageIndex: target.pageIndex, panelId: panel.id });
    if (target.pageIndex !== currentPage.index) {
      const position = pages.findIndex(page => page.index === target.pageIndex);
      currentRef.current = position;
      listRef.current?.scrollToIndex({ index: position, animated: true });
    }
  };

  const canStep = (delta: number) => Boolean(panelTarget(delta));

  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!area.width) return;
    const position = Math.round(event.nativeEvent.contentOffset.x / area.width);
    const target = pages[position];
    if (target && position !== currentRef.current) {
      currentRef.current = position;
      setZoomed(false);
      const nextPanel = view === 'compare' && scope === 'panel' ? panelsOf(target.index)[0] : undefined;
      onChange({ pageIndex: target.index, panelId: nextPanel?.id });
    }
  };

  const openPanel = (pageIndex: number) => {
    if (!activePanel) return;
    onOpenPanel(pageIndex, activePanel.id);
  };

  const toggleChrome = () => setChromeVisible(visible => !visible);

  if (!chapter || !pages.length) {
    return (
      <Screen>
        <Header
          title={chapter?.title ?? chapterId}
          subtitle={volume?.title ?? volumeId}
          onBack={onBack}
        />
        <EmptyState title={t('reader.noImages')} />
      </Screen>
    );
  }

  const page = pages[Math.min(current, pages.length - 1)];
  const pageStyle = { width: area.width, height: area.height };
  const panelPosition = Math.min(panelIndex, Math.max(orderedPanels.length - 1, 0)) + 1;

  return (
    <Screen>
      {chromeVisible ? (
        <Header
          title={chapter?.title ?? chapterId}
          subtitle={t('reader.pageOf', {
            page: Math.min(current, pages.length - 1) + 1,
            total: pages.length,
          })}
          onBack={onBack}
          right={
            <View style={styles.headerActions}>
              <BookmarkButton
                position={{
                  volumeId, chapterId, pageIndex: page.index, view, display,
                  panelId: view === 'compare' && scope === 'panel' ? activePanel.id : null,
                }}
                panelNo={panelPosition}
                pending={view === 'compare' && !!panelId && loadingDocs}
              />
              <Pressable
                onPress={() => onOpenNote(page.index, view === 'compare' && scope === 'panel' ? activePanel.id : undefined)}
                hitSlop={8}
                style={styles.noteButton}
                accessibilityRole="button"
              >
                <Text style={styles.noteButtonText}>{t('reader.notes')}</Text>
              </Pressable>
              <Pressable
                onPress={() => setSettingsVisible(true)}
                hitSlop={8}
                style={styles.settingsButton}
                accessibilityRole="button"
                accessibilityLabel={t('reader.settings')}
              >
                <Text style={styles.settingsButtonText}>⋯</Text>
              </Pressable>
            </View>
          }
        />
      ) : null}

      <View
        style={styles.pagerWrap}
        onLayout={event => {
          const { width, height } = event.nativeEvent.layout;
          const resized = Math.abs(width - area.width) > 1;
          if (resized || Math.abs(height - area.height) > 1) {
            // A new pager starts at 1x after rotation. Let swipes turn pages again.
            if (resized) setZoomed(false);
            setArea({ width, height });
          }
        }}
      >
        {area.width > 0 && area.height > 0 ? (
          <FlatList
            ref={listRef}
            key={`${chapterId}-${Math.round(area.width)}`}
            data={pages}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={item => String(item.index)}
            initialScrollIndex={current}
            getItemLayout={(_, index) => ({
              length: area.width,
              offset: area.width * index,
              index,
            })}
            onMomentumScrollEnd={handleScrollEnd}
            windowSize={3}
            renderItem={({ item }) =>
              view === 'original' ? (
                <View style={pageStyle}>
                  <OriginalPage
                    page={item}
                    focusLang={focusLang && languages.includes(focusLang) ? focusLang : languages[0]}
                    onFocusLang={lang => updateDisplay({ focusLang: lang })}
                    languages={languages}
                    maskEnabled={maskEnabled}
                    masked={masked}
                    width={area.width}
                    height={area.height}
                    onToggleMask={toggleMask}
                    onSingleTap={toggleChrome}
                    missingLabel={t('reader.missing')}
                  />
                </View>
              ) : (
                <View style={pageStyle}>
                  <ZoomPanView
                    resetKey={`${chapterId}/${item.index}/${mode}/${scope}/${panelIndex}`}
                    panEnabled={zoomed}
                    onSingleTap={toggleChrome}
                    onZoomChange={setZoomed}
                    onDoubleTap={
                      scope === 'panel' &&
                      activePanel &&
                      item.index === currentPage?.index
                        ? () => openPanel(item.index)
                        : undefined
                    }
                  >
                    <ComparePage
                      page={item}
                      languages={languages}
                      mode={mode}
                      maskEnabled={maskEnabled}
                      masked={masked}
                      offsets={docs[String(item.index)]?.offsets ?? {}}
                      doc={docs[String(item.index)]}
                      noteTypes={project.config.noteTypes}
                      panelId={item.index === currentPage.index && scope === 'panel' ? activePanel.id : undefined}
                      onOpenNote={(owner, noteId) => onOpenNote(item.index, owner, noteId)}
                      panel={
                        item.index === currentPage?.index
                          ? scope === 'panel'
                            ? activePanel?.rect ?? null
                            : null
                          : null
                      }
                      width={area.width}
                      height={area.height}
                      onToggleMask={toggleMask}
                      missingLabel={t('reader.missing')}
                    />
                  </ZoomPanView>
                </View>
              )
            }
          />
        ) : null}
      </View>

      {chromeVisible && view === 'compare' ? (
        <View style={styles.panelBar}>
          <Pressable
            onPress={() => stepPanel(-1)}
            disabled={!canStep(-1)}
            hitSlop={8}
            accessibilityRole="button"
            style={[
              styles.panelButton,
              !canStep(-1) && styles.panelButtonDisabled,
            ]}
          >
            <Text style={styles.panelButtonText}>
              {t('reader.prevPanel')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (!currentPage || !orderedPanels.length) return;
              if (scope === 'page') {
                stepPanel(1);
              } else {
                openPanel(currentPage.index);
              }
            }}
            disabled={!orderedPanels.length}
            accessibilityRole="button"
            accessibilityLabel={t('reader.openPanel')}
            style={styles.panelCountButton}
          >
            <Text style={styles.panelCount}>
              {orderedPanels.length
                ? t('reader.panelOf', {
                    panel: panelPosition,
                    total: orderedPanels.length,
                  })
                : t('reader.noPanels')}
            </Text>
            {scope === 'panel' && orderedPanels.length ? (
              <Text style={styles.panelOpen}>{t('reader.openPanel')}</Text>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => stepPanel(1)}
            disabled={!canStep(1)}
            hitSlop={8}
            accessibilityRole="button"
            style={[
              styles.panelButton,
              !canStep(1) && styles.panelButtonDisabled,
            ]}
          >
            <Text style={styles.panelButtonText}>
              {t('reader.nextPanel')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <AppModal
        visible={settingsVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSettingsVisible(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSettingsVisible(false)}
            accessibilityLabel={t('common.close')}
          />
          <SafeAreaView style={styles.settingsSheet} edges={['left', 'right', 'bottom']}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{t('reader.settings')}</Text>
              <Pressable
                onPress={() => setSettingsVisible(false)}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={styles.sheetClose}>{t('common.close')}</Text>
              </Pressable>
            </View>

            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetContent}
            >
              <Button
                variant="secondary"
                label={t('marks.title')}
                onPress={() => {
                  setSettingsVisible(false);
                  onBookmarks();
                }}
              />
              <View style={styles.settingSection}>
                <Text style={styles.settingLabel}>{t('reader.view')}</Text>
                <Segmented
                  value={view}
                  onChange={next => onChange({ view: next })}
                  options={[
                    { value: 'compare', label: t('reader.viewCompare') },
                    { value: 'original', label: t('reader.viewOriginal') },
                  ]}
                />
              </View>

              {view === 'compare' ? (
                <>
                  <View style={styles.settingSection}>
                    <Text style={styles.settingLabel}>
                      {t('reader.compareLayout')}
                    </Text>
                    <Segmented
                      value={mode}
                      onChange={next => updateDisplay({ mode: next })}
                      options={[
                        { value: 'split', label: t('reader.modeSplit') },
                        { value: 'overlay', label: t('reader.modeOverlay') },
                      ]}
                    />
                  </View>
                  <View style={styles.settingSection}>
                    <Text style={styles.settingLabel}>
                      {t('reader.navigationUnit')}
                    </Text>
                    <Segmented
                      value={scope}
                      onChange={(next: Scope) => {
                        if (next === scope) return;
                        setZoomed(false);
                        onChange({ panelId: next === 'panel' ? activePanel?.id : null });
                      }}
                      options={[
                        { value: 'page', label: t('reader.scopePage') },
                        { value: 'panel', label: t('reader.scopePanel') },
                      ]}
                    />
                  </View>
                </>
              ) : null}

              <View style={styles.settingInline}>
                <Text style={styles.settingLabel}>{t('reader.mask')}</Text>
                <Switch
                  value={maskEnabled}
                  onValueChange={enabled => updateDisplay({ maskEnabled: enabled })}
                  trackColor={{ false: colors.border, true: colors.accentSoft }}
                  thumbColor={maskEnabled ? colors.accent : colors.textMuted}
                />
              </View>

              <View style={styles.settingSection}>
                <Text style={styles.settingLabel}>
                  {t('reader.languages')}
                </Text>
                <View style={styles.langs}>
                  {languages.map(lang => (
                    <Chip
                      key={lang}
                      label={langName(lang)}
                      active={maskEnabled ? !masked[lang] : true}
                      onPress={() => toggleMask(lang)}
                      dotColor={
                        masked[lang] && maskEnabled
                          ? colors.warning
                          : colors.success
                      }
                    />
                  ))}
                </View>
              </View>

              <View style={styles.settingInline}>
                <Text style={styles.settingLabel}>{t('reader.editMode')}</Text>
                <ModeButton
                  readOnly={readOnly}
                  onToggle={() => onModeChange(readOnly ? 'edit' : 'read')}
                />
              </View>
              <View style={styles.sheetFooter}>
                <Text style={styles.gestureHint}>{t('reader.chromeHint')}</Text>
                <Text style={styles.gestureHint}>
                  {view === 'original'
                    ? t('reader.originalHint')
                    : scope === 'panel'
                      ? t('reader.panelHint')
                      : t('reader.zoomHint')}
                </Text>
                <Button
                  label={t('reader.hideControls')}
                  onPress={() => {
                    setSettingsVisible(false);
                    setChromeVisible(false);
                  }}
                />
              </View>
            </ScrollView>
          </SafeAreaView>
        </View>
      </AppModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  noteButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  noteButtonText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  settingsButton: {
    width: 38,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  settingsButtonText: {
    color: colors.text,
    fontSize: 24,
    lineHeight: 24,
    marginTop: -7,
  },
  pagerWrap: { flex: 1 },
  panelBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  panelButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  panelButtonDisabled: { opacity: 0.4 },
  panelButtonText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  panelCountButton: { flex: 1, alignItems: 'center', gap: 1 },
  panelCount: { color: colors.text, fontSize: 12, fontWeight: '600' },
  panelOpen: { color: colors.accent, fontSize: 10, fontWeight: '700' },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.overlay,
  },
  settingsSheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  sheetClose: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetContent: { padding: spacing.lg, gap: spacing.md },
  settingSection: { gap: spacing.xs },
  settingInline: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  settingLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  langs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  sheetFooter: {
    gap: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  gestureHint: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
});
