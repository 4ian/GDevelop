// @flow
// $FlowFixMe[cannot-resolve-module]
import 'fake-indexeddb/auto';
// $FlowFixMe[cannot-resolve-module]
import { deserialize, serialize } from 'v8';
import BrowserSWFileSystem from './BrowserSWFileSystem';
import { putFiles } from './BrowserSWPreviewLauncher/BrowserSWPreviewIndexedDB';

const rootUrl = 'https://editor.com/browser_sw_preview/';

// Read the files like the service worker does, without using the tested code.
const readStoredFiles = (): Promise<{ [path: string]: string }> =>
  new Promise((resolve, reject) => {
    // $FlowFixMe[cannot-resolve-name]
    const openRequest = indexedDB.open('gdevelop-browser-sw-preview');
    openRequest.onerror = () => reject(openRequest.error);
    openRequest.onsuccess = () => {
      const db = openRequest.result;
      const files = {};
      const cursorRequest = db
        .transaction('files')
        .objectStore('files')
        .openCursor();
      cursorRequest.onerror = () => reject(cursorRequest.error);
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) {
          db.close();
          resolve(files);
          return;
        }
        const { bytes, contentType } = cursor.value;
        const text = new TextDecoder().decode(bytes);
        files[cursor.key] = `${contentType} | ${text}`;
        cursor.continue();
      };
    };
  });

const writeFiles = async (
  files: { [path: string]: string },
  dirToClear?: string
) => {
  const fileSystem = new BrowserSWFileSystem({ filesContent: [], rootUrl });
  if (dirToClear) fileSystem.clearDir(rootUrl + dirToClear);
  Object.keys(files).forEach(path =>
    fileSystem.writeToFile(rootUrl + path, files[path])
  );
  await fileSystem.applyPendingOperations();
};

describe('BrowserSWFileSystem (storage in IndexedDB)', () => {
  beforeAll(() => {
    // Not exposed by the Jest environment.
    global.structuredClone = value => deserialize(serialize(value));
    ['log', 'info', 'error'].forEach(method => {
      jest.spyOn(console, method).mockImplementation(() => {});
    });
  });
  afterAll(() => {
    delete global.structuredClone;
    jest.restoreAllMocks();
  });

  it('replaces the files of a preview without changing the others', async () => {
    await writeFiles({
      '1/preview/index.html': 'Old index',
      '1/preview/sub/removed.js': 'Removed',
      '1/preview-code/code.js': 'Other folder',
      '10/preview/index.html': 'Other instance',
    });

    await writeFiles({ '1/preview/index.html': 'New été 🎮' }, '1/preview');

    expect(await readStoredFiles()).toEqual({
      '/1/preview/index.html': 'text/html; charset=utf-8 | New été 🎮',
      '/1/preview-code/code.js':
        'text/javascript; charset=utf-8 | Other folder',
      '/10/preview/index.html': 'text/html; charset=utf-8 | Other instance',
    });
  });

  it('does not store any file when one of them fails', async () => {
    const filesBefore = await readStoredFiles();
    const contentType = 'text/plain';
    const bytes = new ArrayBuffer(1);
    const notStorable: any = () => {};

    await expect(
      putFiles([
        { path: '/2/valid.txt', bytes, contentType },
        { path: '/2/invalid.txt', bytes: notStorable, contentType },
      ])
    ).rejects.toThrow();
    expect(await readStoredFiles()).toEqual(filesBefore);

    await writeFiles({ '2/valid.txt': 'Valid' });
    expect(await readStoredFiles()).toEqual({
      ...filesBefore,
      '/2/valid.txt': 'text/plain; charset=utf-8 | Valid',
    });
  });
});
