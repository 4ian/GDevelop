// @flow
import LocalFileSystem from './LocalFileSystem';
// $FlowFixMe[cannot-resolve-module]
import path from 'path';
// $FlowFixMe[cannot-resolve-module]
import fs from 'fs';
// $FlowFixMe[cannot-resolve-module]
import os from 'os';

describe('LocalFileSystem', () => {
  describe('file content storing and reading', () => {
    test('it can mark files to be copied from an URL as to be downloaded', () => {
      const localFileSystem = new LocalFileSystem({
        downloadUrlsToLocalFiles: true,
      });

      localFileSystem.copyFile(
        'http://file.com/from/url',
        '/folder/downloaded-file'
      );
      expect(localFileSystem.getAllUrlFilesIn('/')).toEqual([
        {
          filePath: '/folder/downloaded-file',
          url: 'http://file.com/from/url',
        },
      ]);
      expect(localFileSystem.getAllUrlFilesIn('/folder/')).toEqual([
        {
          filePath: '/folder/downloaded-file',
          url: 'http://file.com/from/url',
        },
      ]);
      expect(localFileSystem.getAllUrlFilesIn('/another-folder/')).toEqual([]);

      // Check that backslashes are normalized to slashes, so that paths can be using both on Windows:
      expect(localFileSystem.getAllUrlFilesIn('\\')).toEqual([
        {
          filePath: '/folder/downloaded-file',
          url: 'http://file.com/from/url',
        },
      ]);
      expect(localFileSystem.getAllUrlFilesIn('/folder\\')).toEqual([
        {
          filePath: '/folder/downloaded-file',
          url: 'http://file.com/from/url',
        },
      ]);
    });
  });

  describe('file path manipulation', () => {
    test('it can make a path relative to another', () => {
      const localFileSystem = new LocalFileSystem({
        downloadUrlsToLocalFiles: true,
      });

      expect(localFileSystem.makeRelative('/folder/file1', '/folder')).toBe(
        'file1'
      );
      expect(localFileSystem.makeRelative('/folder/file1', '/')).toBe(
        'folder/file1'
      );
    });
    test('it does not make URL relative to another one (on the same domain)', () => {
      const localFileSystem = new LocalFileSystem({
        downloadUrlsToLocalFiles: true,
      });

      expect(
        localFileSystem.makeRelative(
          'http://test.com/path/to/file1',
          'http://test.com/path/'
        )
      ).toBe('http://test.com/path/to/file1');
    });
    test('it does not make URL relative to another one (not on the same domain)', () => {
      const localFileSystem = new LocalFileSystem({
        downloadUrlsToLocalFiles: true,
      });

      expect(
        localFileSystem.makeRelative(
          'http://test.com/url1',
          'http://test2.com/url1'
        )
      ).toBe('http://test.com/url1');
    });
    test('it can make a path absolute', () => {
      const localFileSystem = new LocalFileSystem({
        downloadUrlsToLocalFiles: true,
      });

      expect(localFileSystem.makeAbsolute('subfolder/file1', '/folder')).toBe(
        path.resolve('/folder', 'subfolder/file1').replace(/\\/g, '/')
      );
      expect(localFileSystem.makeAbsolute('/folder/file2', '/')).toBe(
        path.resolve('/', '/folder/file2').replace(/\\/g, '/')
      );
    });
  });

  describe('copyFile', () => {
    let tempDir = '';
    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-file-system-'));
      fs.writeFileSync(path.join(tempDir, 'source.txt'), 'Source content');
      fs.chmodSync(path.join(tempDir, 'source.txt'), 0o755);
    });
    afterEach(() => {
      fs.rmSync(tempDir, { recursive: true });
    });

    test('it copies a file, creating the missing folders', () => {
      const localFileSystem = new LocalFileSystem();
      const source = path.join(tempDir, 'source.txt');
      ['a/b/copy1.txt', 'a/b/copy2.txt'].forEach(name => {
        const dest = path.join(tempDir, name);
        expect(localFileSystem.copyFile(source, dest)).toBe(true);
        expect(fs.readFileSync(dest, 'utf8')).toBe('Source content');
        expect(fs.statSync(dest).mode).toBe(fs.statSync(source).mode);
      });
    });
    test('it overwrites an existing file', () => {
      const localFileSystem = new LocalFileSystem();
      const dest = path.join(tempDir, 'dest.txt');
      fs.writeFileSync(dest, 'A longer content that must be replaced');
      expect(
        localFileSystem.copyFile(path.join(tempDir, 'source.txt'), dest)
      ).toBe(true);
      expect(fs.readFileSync(dest, 'utf8')).toBe('Source content');
    });
    test('it copies a folder', () => {
      const localFileSystem = new LocalFileSystem();
      const source = path.join(tempDir, 'folder');
      fs.mkdirSync(source);
      fs.writeFileSync(path.join(source, 'file.txt'), 'Content');
      const dest = path.join(tempDir, 'copied-folder');
      expect(localFileSystem.copyFile(source, dest)).toBe(true);
      expect(fs.readFileSync(path.join(dest, 'file.txt'), 'utf8')).toBe(
        'Content'
      );
    });
    test('it fails when the source does not exist', () => {
      const consoleError = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      const localFileSystem = new LocalFileSystem();
      expect(
        localFileSystem.copyFile(
          path.join(tempDir, 'missing.txt'),
          path.join(tempDir, 'dest.txt')
        )
      ).toBe(false);
      expect(fs.existsSync(path.join(tempDir, 'dest.txt'))).toBe(false);
      consoleError.mockRestore();
    });
  });
});
