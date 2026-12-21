// @flow
import path from 'path-browserify';
import { decodePercentEncodedFileName } from '../../Utils/PercentEncodedFileName';
const gd: libGDevelop = global.gd;

export type BlobFileDescriptor = {|
  filePath: string,
  blob: Blob,
|};

export type TextFileDescriptor = {|
  filePath: string,
  text: string,
|};

export type UrlFileDescriptor = {|
  filePath: string,
  url: string,
|};

type ConstructorArgs = {|
  textFiles: Array<TextFileDescriptor>,
|};

const isURL = (filename: string) => {
  return (
    filename.startsWith('http://') ||
    filename.startsWith('https://') ||
    filename.startsWith('ftp://') ||
    filename.startsWith('blob:') ||
    filename.startsWith('data:')
  );
};

// For some reason, `path.posix` is undefined when packaged
// with webpack, so we're using `path` directly. As it's for the web-app,
// it should always be the posix version. In tests on Windows,
// it's necessary to use path.posix.
// Search for "pathPosix" in the codebase for other places where this is used.
const pathPosix = path.posix || path;

/**
 * The names of the files to export for blob URLs (like generated images),
 * which have no name of their own.
 */
const blobUrlFileNames = new Map<string, string>();

export const setBlobUrlFileName = (blobUrl: string, fileName: string) => {
  blobUrlFileNames.set(blobUrl, fileName);
};

export const removeBlobUrlFileName = (blobUrl: string) => {
  blobUrlFileNames.delete(blobUrl);
};

/**
 * An in-memory "file system" that can be used for GDevelop exports.
 */
export default class BrowserFileSystem {
  // The representation of the "file system":

  /**
   * Store all the text files (filepath => content)
   * @private
   */
  _textFiles: { [string]: string } = {};

  /**
   * Store all the files that should be downloaded (filepath => url)
   * @private
   */
  _filesToDownload: { [string]: string } = {};

  /**
   * Create a new in-memory file system.
   */
  constructor({ textFiles }: ConstructorArgs) {
    textFiles.forEach(textFileDescriptor => {
      this._textFiles[textFileDescriptor.filePath] = textFileDescriptor.text;
    });
  }

  /**
   * Returns all the in memory text files with the specified path prefix.
   */
  getAllTextFilesIn = (pathPrefix: string): Array<TextFileDescriptor> => {
    return Object.keys(this._textFiles)
      .filter(filePath => filePath.indexOf(pathPrefix) === 0)
      .map(filePath => ({
        filePath,
        text: this._textFiles[filePath],
      }));
  };

  /**
   * Returns all the files that should be downloaded from a URL, with the specified destination path prefix.
   */
  getAllUrlFilesIn = (pathPrefix: string): Array<UrlFileDescriptor> => {
    return Object.keys(this._filesToDownload)
      .filter(filePath => filePath.indexOf(pathPrefix) === 0)
      .map(filePath => ({
        filePath,
        url: this._filesToDownload[filePath],
      }));
  };

  mkDir = (path: string): any => {
    // "Directories" are assumed to exist.
    return true;
  };
  dirExists = (path: string): any => {
    // TODO: To be changed to be EnsureDirExists.
    // "Directories" are assumed to exist.
    return true;
  };
  clearDir = (path: string): any => {
    // Clear the files to be written in the specified directory.
    const filePaths = Object.keys(this._textFiles);
    filePaths.forEach(filePath => {
      if (filePath.indexOf(path) === 0) {
        delete this._textFiles[filePath];
      }
    });

    return true;
  };
  getTempDir = (): any => {
    return '/browser-file-system-tmp-dir';
  };
  fileNameFrom = (fullpath: string): any => {
    // For URLs (like resources of cloud projects), decode the percent-encoded
    // file name, so that the file is stored on disk with its decoded name
    // (required for the file to be found when the game runs - notably in
    // a mobile app, where the WebView decodes the requested URL path before
    // looking up the file).
    if (isURL(fullpath)) {
      const blobUrlFileName = blobUrlFileNames.get(fullpath);
      if (blobUrlFileName) return blobUrlFileName;

      return decodePercentEncodedFileName(pathPosix.basename(fullpath));
    }

    return pathPosix.basename(fullpath);
  };
  dirNameFrom = (fullpath: string): any => {
    return pathPosix.dirname(fullpath);
  };
  makeAbsolute = (filePathOrURL: string, baseDirectoryOrURL: string): any => {
    // URLs are always absolute
    if (isURL(filePathOrURL)) return filePathOrURL;

    if (!this.isAbsolute(baseDirectoryOrURL))
      baseDirectoryOrURL = pathPosix.resolve(baseDirectoryOrURL);

    if (isURL(baseDirectoryOrURL)) {
      return baseDirectoryOrURL + '/' + filePathOrURL;
    }

    return pathPosix.resolve(
      baseDirectoryOrURL,
      pathPosix.normalize(filePathOrURL)
    );
  };
  makeRelative = (filePathOrURL: string, baseDirectoryOrURL: string): any => {
    if (isURL(filePathOrURL)) {
      // Cutting the start if the URL is relative to the base URL
      if (filePathOrURL.indexOf(baseDirectoryOrURL) === 0) {
        return filePathOrURL.substring(baseDirectoryOrURL.length);
      }

      // Keep the URL "absolute" if on different domains.
      console.warn(
        `${filePathOrURL} cannot be made relative to ${baseDirectoryOrURL}, please double check this behavior is correct.`
      );
      return filePathOrURL;
    }

    // Paths are treated as usual paths.
    return pathPosix.relative(
      baseDirectoryOrURL,
      pathPosix.normalize(filePathOrURL)
    );
  };
  isAbsolute = (fullpath: string): any => {
    // URLs are always absolute
    if (isURL(fullpath)) return true;

    // Paths are absolute if starting from the root
    return fullpath.length > 0 && fullpath.charAt(0) === '/';
  };

  copyFile = (source: string, dest: string): any => {
    // URLs are not copied, but marked as to be downloaded.
    if (isURL(source)) {
      if (isURL(dest)) {
        console.error(
          `Destination can't be a URL in copyFile (from ${source} to ${dest}).`
        );
        return false;
      }

      this._filesToDownload[pathPosix.normalize(dest)] = source;
      return true;
    }

    // If this is a file that we have already in memory,
    // copy its path.
    if (!!this._textFiles[source]) {
      this._textFiles[pathPosix.normalize(dest)] = this._textFiles[source];
      return true;
    }

    // If this is a file that we have to download,
    // consider the file copied by getting it to be downloaded in the new destination
    const existingDestToDownload = Object.keys(this._filesToDownload).find(
      filePath => filePath === source
    );
    if (existingDestToDownload) {
      const existingSourceToDownload = this._filesToDownload[
        existingDestToDownload
      ];
      this._filesToDownload[
        pathPosix.normalize(dest)
      ] = existingSourceToDownload;
      return true;
    }

    console.error(`File not found in copyFile (from ${source} to ${dest}).`);
    return false;
  };

  writeToFile = (filePath: string, content: string): any => {
    this._textFiles[pathPosix.normalize(filePath)] = content;
    return true;
  };

  readFile = (file: string): string => {
    if (this._textFiles[file]) return this._textFiles[file];

    console.error(`Unknown file ${file}, returning an empty string`);
    return '';
  };

  readDir = (path: string, ext: string): any => {
    ext = ext.toUpperCase();
    var output = new gd.VectorString();

    // Simulate ReadDir by returning all external URLs
    // with the filename matching the extension.
    Object.keys(this._filesToDownload).forEach(filePath => {
      const upperCaseFilePath = filePath.toUpperCase();
      if (
        upperCaseFilePath.indexOf(ext) ===
        upperCaseFilePath.length - ext.length
      ) {
        output.push_back(filePath);
      }
    });

    return output;
  };

  fileExists = (filePath: string): any => {
    if (isURL(filePath)) return true;

    const normalizedFilePath = pathPosix.normalize(filePath);
    return (
      !!this._textFiles[normalizedFilePath] ||
      !!this._filesToDownload[normalizedFilePath]
    );
  };
}
