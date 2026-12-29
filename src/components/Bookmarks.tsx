import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { t } from '../i18n';
import {
  bookmarkKey,
  createBookmark,
  parseBookmarks,
  type Bookmark,
} from '../lib/bookmarks';
import { getSetting, setSetting } from '../lib/db';
import type { ReadingProgress } from '../lib/readingProgress';
import { colors } from '../theme';

type Store = {
  marks: Bookmark[];
  loading: boolean;
  failed: boolean;
  saving: boolean;
  reload: () => void;
  save: (next: Bookmark[]) => Promise<boolean>;
};

const Bookmarks = createContext<Store | null>(null);

/** Keep a single copy while moving between reader, panel detail and review. */
export function BookmarksProvider({
  projectId,
  children,
}: {
  projectId: string;
  children: React.ReactNode;
}) {
  const key = `bookmarks:${projectId}`;
  const [marks, setMarks] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    getSetting(key)
      .then(parseBookmarks)
      .then(items => {
        if (active) setMarks(items);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [key, attempt]);

  const save = async (next: Bookmark[]) => {
    if (loading || failed || writing.current) return false;
    writing.current = true;
    setSaving(true);
    try {
      await setSetting(key, JSON.stringify(next));
      setMarks(next);
      return true;
    } catch {
      Alert.alert(t('common.error'), t('marks.saveError'));
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  return (
    <Bookmarks.Provider
      value={{
        marks,
        loading,
        failed,
        saving,
        save,
        reload: () => setAttempt(attempt + 1),
      }}
    >
      {children}
    </Bookmarks.Provider>
  );
}

export function useBookmarks() {
  const store = useContext(Bookmarks);
  if (!store) throw new Error('Missing bookmarks provider');
  return store;
}

export function confirmRemoval(store: Store, mark: Bookmark) {
  Alert.alert(t('marks.remove'), t('marks.removeHint'), [
    { text: t('common.cancel'), style: 'cancel' },
    {
      text: t('common.delete'),
      style: 'destructive',
      onPress: () =>
        store.save(
          store.marks.filter(item => bookmarkKey(item) !== bookmarkKey(mark)),
        ),
    },
  ]);
}

export function BookmarkButton({
  position,
  panelNo,
  pending,
}: {
  position: ReadingProgress;
  panelNo?: number;
  pending?: boolean;
}) {
  const store = useBookmarks();
  const mark = createBookmark(position, panelNo);
  const key = bookmarkKey(mark);
  const saved = store.marks.find(item => bookmarkKey(item) === key);
  const disabled = store.loading || store.saving || !!pending;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(
        saved
          ? 'marks.remove'
          : mark.panelId
          ? 'marks.addPanel'
          : 'marks.addPage',
      )}
      accessibilityState={{ selected: !!saved, disabled }}
      disabled={disabled}
      style={[
        styles.star,
        saved && styles.selected,
        disabled && styles.disabled,
      ]}
      onPress={() => {
        if (store.failed) {
          Alert.alert(t('common.error'), t('marks.loadError'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('common.retry'), onPress: store.reload },
          ]);
        } else if (saved) confirmRemoval(store, saved);
        else store.save([mark, ...store.marks]);
      }}
    >
      <Text style={[styles.icon, saved && styles.filled]}>
        {saved ? '★' : '☆'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  star: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 19,
    backgroundColor: colors.surfaceAlt,
  },
  selected: { backgroundColor: colors.accentSoft },
  disabled: { opacity: 0.5 },
  icon: { color: colors.text, fontSize: 23 },
  filled: { color: colors.accent },
});
