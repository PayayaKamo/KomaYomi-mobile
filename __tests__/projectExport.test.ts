import * as RNFS from '@dr.pogodin/react-native-fs';
import { saveDocuments } from '@react-native-documents/picker';
import { ensureDir, removeDirectory } from '../src/lib/files';
import { exportProjectCopy } from '../src/lib/projectExport';
import type { StoredProject } from '../src/types/project';

const mockReadBuffer = new Uint8Array([1,2,3,4]).buffer;
let mockSize = 0;
const image = { volume: 'V', chapter: 'C', lang: 'ja', name: '1.jpg', pageIndex: 0 };
jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/cache path',
  read: jest.fn(async () => mockReadBuffer),
  stat: jest.fn(async () => ({size: mockSize})),
  writeFile: jest.fn(),
  appendFile: jest.fn(async (_path: string, chunk: ArrayBuffer) => {
    // A direct buffer from a native read cannot be handed back to Android appendFile.
    if (chunk === mockReadBuffer) throw new Error('Direct ByteBuffer has no backing array');
    mockSize += chunk.byteLength;
  }),
}));
jest.mock('@react-native-documents/picker', () => ({
  saveDocuments: jest.fn(async () => [{uri:'content://copy',error:null}]),
  errorCodes: { OPERATION_CANCELED: 'cancel' },
  isErrorWithCode: (e: { code?: string }) => !!e?.code,
}));
jest.mock('../src/lib/files', () => ({ ensureDir: jest.fn(), removeDirectory: jest.fn() }));
jest.mock('../src/lib/db', () => ({
  getExportPages: async () => [],
  getImages: async () => [{ ...image, projectId:'p', localPath:'/private/p/assets/1.jpg',size:4 }],
  getLangOrder: async () => null,
}));

const project: StoredProject = {
  id:'p', name:'本 #1', storageMode:'packaged', sourceFile:'original.mnproj',
  directory:'/private/p', importedAt:'', config:{}, warnings:[],
  manifest:{ schemaVersion:2, storageMode:'packaged', inventory:{volumes:[],images:[image]} },
  library:{root:'',languages:[],volumes:[]},
};
const callbacks = {progress: jest.fn(),cancelled: () => false};

beforeEach(() => {
  jest.clearAllMocks();
  mockSize = 0;
});

it('saves the complete archive using an encoded temporary URI and copies native buffers', async () => {
  expect(await exportProjectCopy(project,'packaged',callbacks)).toBe(true);
  const folder = jest.mocked(ensureDir).mock.calls[0][0];
  expect(folder).toMatch(/^\/cache path\/export-/);
  expect(RNFS.read).toHaveBeenCalledTimes(1);
  const options = jest.mocked(saveDocuments).mock.calls[0][0];
  expect(options.fileName).toBe('本 #1-mobile.mnproj');
  expect(options.copy).toBe(true);
  expect(options.sourceUris).toEqual(['file://' + folder.replace(' ', '%20') + '/%E6%9C%AC%20%231-mobile.mnproj']);
  expect(removeDirectory).toHaveBeenCalledWith(folder);
});

it('returns quietly when a user dismisses the save dialog and always removes the temporary file', async () => {
  jest.mocked(saveDocuments).mockRejectedValueOnce({ code:'cancel' });
  expect(await exportProjectCopy(project,'reference',callbacks)).toBe(false);
  expect(RNFS.read).not.toHaveBeenCalled();
  expect(removeDirectory).toHaveBeenCalledWith(jest.mocked(ensureDir).mock.calls[0][0]);
});

it('does not offer a partial archive to the picker or report a failed copy as saved', async () => {
  jest.mocked(RNFS.stat).mockResolvedValueOnce({ size: 0 } as Awaited<ReturnType<typeof RNFS.stat>>);
  await expect(exportProjectCopy(project,'packaged',callbacks)).rejects.toThrow('invalid');
  expect(saveDocuments).not.toHaveBeenCalled();
  jest.mocked(saveDocuments).mockResolvedValueOnce([{uri:'',name:null,error:'No space left'}]);
  mockSize = 0;
  await expect(exportProjectCopy(project,'reference',callbacks)).rejects.toThrow();
  expect(removeDirectory).toHaveBeenCalledTimes(2);
});
