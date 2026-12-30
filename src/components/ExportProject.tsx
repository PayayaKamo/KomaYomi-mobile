import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../i18n';
import { ArchiveError, type ExportMode } from '../lib/projectArchive';
import { exportProjectCopy } from '../lib/projectExport';
import { colors, radius, spacing } from '../theme';
import type { StoredProject } from '../types/project';
import { AppModal } from './AppModal';
import { Button, Segmented } from './ui';

export function ExportProject({ project }: { project: StoredProject }) {
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<ExportMode>('packaged');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const job = useRef<{ cancelled: boolean } | null>(null);

  useEffect(() => () => {
    if (job.current) job.current.cancelled = true;
    job.current = null;
  }, []);

  const close = () => {
    if (job.current) job.current.cancelled = true;
    else setVisible(false);
  };

  const save = async () => {
    if (job.current) return;
    const task = { cancelled: false };
    job.current = task;
    setProgress(t('common.loading'));
    setError('');
    try {
      const saved = await exportProjectCopy(project, mode, {
        cancelled: () => task.cancelled,
        progress: (done, total) => {
          if (task.cancelled) return;
          if (done === total) setProgress(t('export.choose'));
          else if (done === 1 || done % 4 === 0) setProgress(t('export.progress', { done, total }));
        },
      });
      if (job.current !== task) return;
      if (task.cancelled || saved) setVisible(false);
      if (saved) Alert.alert(t('export.saved'));
    } catch (e) {
      if (job.current !== task) return;
      if (e instanceof ArchiveError && e.reason === 'missing') setError(t('export.missing'));
      else if (e instanceof ArchiveError && e.reason === 'limit') setError(t('export.limit'));
      else setError(t('export.failed'));
    } finally {
      if (job.current === task) {
        job.current = null;
        setProgress('');
      }
    }
  };

  return (
    <>
      <Button variant="secondary" label={t('export.title')} onPress={() => {
        setMode('packaged');
        setError('');
        setVisible(true);
      }} />
      <AppModal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <SafeAreaView
          style={styles.overlay}
          edges={{ top: 'maximum', bottom: 'maximum', left: 'maximum', right: 'maximum' }}
        >
          <View style={styles.card}>
            <ScrollView contentContainerStyle={styles.content}>
              <Text style={styles.title}>{t('export.title')}</Text>
              <Text numberOfLines={2} style={styles.name}>{project.name}</Text>
              {!progress ? (
                <Segmented<ExportMode>
                  value={mode}
                  options={[
                    { value: 'packaged', label: t('export.packaged') },
                    { value: 'reference', label: t('export.reference') },
                  ]}
                  onChange={next => { setMode(next); setError(''); }}
                />
              ) : null}
              <Text style={styles.description}>
                {mode === 'packaged' ? t('export.images') : t('export.paths')}
              </Text>
              <Text style={styles.hint}>{t('export.local')}</Text>
              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              <Button label={progress || t('export.save')} onPress={save} busy={!!progress} />
              <Button label={t('common.cancel')} variant="ghost" onPress={close} />
            </ScrollView>
          </View>
        </SafeAreaView>
      </AppModal>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlay, padding: 16 },
  card: { width: '100%', maxWidth: 470, maxHeight: '92%', borderRadius: radius.lg, backgroundColor: colors.surface },
  content: { gap: spacing.md, padding: spacing.lg },
  title: { color: colors.text, fontWeight: '700', fontSize: 19 },
  name: { color: colors.accent, fontSize: 15 },
  description: { color: colors.text, fontSize: 15, lineHeight: 22 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 14, lineHeight: 21 },
});
