import * as RNFS from '@dr.pogodin/react-native-fs';
import { errorCodes, isErrorWithCode, saveDocuments } from '@react-native-documents/picker';
import { getExportPages, getImages, getLangOrder } from './db';
import { ensureDir, removeDirectory } from './files';
import { ArchiveError, archiveName, writeProjectArchive, type ArchiveIO, type ExportMode } from './projectArchive';
import type { StoredProject } from '../types/project';

/** Build in a private cache folder. Never open the imported document for writing. */
export async function exportProjectCopy(
  project: StoredProject,
  mode: ExportMode,
  callbacks: Pick<ArchiveIO, 'cancelled' | 'progress'>,
): Promise<boolean> {
  const name = archiveName(project.name);
  const scratch = `${RNFS.CachesDirectoryPath}/export-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const path = `${scratch}/${name}`;
  try {
    const [pages, images, order] = await Promise.all([
      getExportPages(project), mode === 'packaged' ? getImages(project.id) : [], getLangOrder(project.id),
    ]);
    if (callbacks.cancelled()) return false;
    await ensureDir(scratch);
    await RNFS.writeFile(path, new ArrayBuffer(0));
    const written = await writeProjectArchive(project, mode, images, pages, order, {
      ...callbacks,
      async read(file, offset, length) {
        const chunk = await RNFS.read(file, length, offset, 'ArrayBuffer');
        return new Uint8Array(chunk);
      },
      async write(chunk) {
        // RNFS reads can return a direct ByteBuffer on Android. Its writer calls
        // array(), which only works for heap-backed data. Copy exactly this slice.
        await RNFS.appendFile(path, new Uint8Array(chunk).buffer);
      },
    });
    if (Number((await RNFS.stat(path)).size) !== written) throw new ArchiveError('invalid');
    if (callbacks.cancelled()) return false;
    const [result] = await saveDocuments({
      sourceUris: ['file://' + path.split('/').map(encodeURIComponent).join('/')],
      fileName: name, mimeType: 'application/octet-stream', copy: true,
    });
    if (!result?.uri || result.error) throw new Error('Failed to save the copy');
    return true;
  } catch (error) {
    if (error instanceof ArchiveError && error.reason === 'cancelled') return false;
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) return false;
    throw error;
  } finally {
    await removeDirectory(scratch);
  }
}
