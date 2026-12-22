// @flow
import optionalRequire from '../../Utils/OptionalRequire';
import { getUID } from '../../Utils/LocalUserInfo';
import Window from '../../Utils/Window';
import { isURL } from '../../ResourcesList/ResourceUtils';
import { decodePercentEncodedFileName } from '../../Utils/PercentEncodedFileName';
const fs = optionalRequire('fs-extra');
const path = optionalRequire('path');
const os = optionalRequire('os');
const process = optionalRequire('process');

const gd: libGDevelop = global.gd;

/**
 * The folder of the temporary files (previews, exports). An editor running a
 * command of the CLI (or the stdio MCP server) has its own, so that several
 * can run at the same time (like gameplay tests, each exporting its preview).
 */
export const getLocalTempDir = (): string => {
  const appArguments = Window.getArguments();
  const isCli = !!appArguments['run-command'] || !!appArguments['mcp'];
  return path.join(
    os.tmpdir(),
    `GDTMP-${getUID()}${isCli && process ? `-cli-${process.pid}` : ''}`
  );
};

/** To be called when an editor running a command of the CLI exits. */
export const removeLocalTempDirOfCli = () => {
  if (!fs || !path || !os) return;
  const tempDir = getLocalTempDir();
  if (!tempDir.includes('-cli-')) return;
  try {
    fs.removeSync(tempDir);
  } catch (error) {
    console.warn('[CLI] Unable to remove the temporary folder:', error);
  }
};

export type UrlFileDescriptor = {|
  filePath: string,
  url: string,
|};

// For some reason, `path.posix` is undefined when packaged
// with webpack, so we're using `path` directly. As it's for the web-app,
// it should always be the posix version. In tests on Windows,
// it's necessary to use path.posix.
// Search for "pathPosix" in the codebase for other places where this is used.
const pathPosix = path.posix || path;

/**
 * Copy a regular file to a destination that does not exist yet, which is the
 * case of almost all the (hundreds of) files copied by a preview or an export.
 * It avoids the numerous file system calls made by `copySync` of `fs-extra`.
 *
 * Returns false if nothing was copied (not a regular file, existing destination,
 * destination folder not created yet, missing source...).
 */
const copyFileToNewFile = (source: string, dest: string): boolean => {
  try {
    if (!fs.lstatSync(source).isFile()) return false;
    fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
    return true;
  } catch (error) {
    return false;
  }
};

/**
 * Gives access to the local filesystem, but returns paths
 * that are using "/" as a path separator, even on Windows
 * (so that in exported games, paths are slashs, which is
 * supported everywhere).
 */
class LocalFileSystem {
  /**
   * True if URLs should be downloaded (useful for an export, but not for a preview).
   * @private
   */
  _downloadUrlsToLocalFiles: boolean;

  /**
   * Store all the files that should be downloaded (filepath => url)
   * @private
   */
  _filesToDownload: { [string]: string } = {};

  constructor(
    options: ?{|
      downloadUrlsToLocalFiles: boolean,
    |}
  ) {
    this._downloadUrlsToLocalFiles =
      !!options && options.downloadUrlsToLocalFiles;
  }

  /**
   * Returns all the files that should be downloaded from a URL, with the specified destination path prefix.
   */
  getAllUrlFilesIn = (pathPrefix: string): Array<UrlFileDescriptor> => {
    // Ensure the path prefix we're searching the files in is normalized,
    // because everything that we stored was normalized. If we don't do this,
    // we risk missing files on Windows (as pathPrefix can contain backslashes).
    const normalizedPathPrefix = pathPosix
      .normalize(pathPrefix)
      .replace(/\\/g, '/');

    return Object.keys(this._filesToDownload)
      .filter(filePath => filePath.indexOf(normalizedPathPrefix) === 0)
      .map(filePath => ({
        filePath,
        url: this._filesToDownload[filePath],
      }));
  };

  mkDir = (path: string): any => {
    if (isURL(path)) {
      // URLs are always assumed to exist.
      return;
    }

    try {
      fs.mkdirsSync(path);
    } catch (e) {
      console.error('mkDir(' + path + ') failed: ' + e);
      return false;
    }
    return true;
  };
  dirExists = (path: string): any => {
    if (isURL(path)) {
      // URLs are always assumed to exist.
      return true;
    }

    return fs.existsSync(path);
  };
  clearDir = (path: string) => {
    try {
      fs.emptyDirSync(path);
    } catch (e) {
      console.error('clearDir(' + path + ') failed: ' + e);
    }
  };
  getTempDir = (): any => {
    return getLocalTempDir();
  };
  fileNameFrom = (fullPath: string): any => {
    // If URLs are not downloaded, then filenames are not changed.
    if (!this._downloadUrlsToLocalFiles && isURL(fullPath)) return fullPath;

    // For URLs that are downloaded (like resources of cloud projects), decode
    // the percent-encoded file name, so that the file is stored on disk with
    // its decoded name (required for the file to be found when the game runs -
    // notably in a mobile app, where the WebView decodes the requested URL path
    // before looking up the file).
    if (isURL(fullPath)) {
      return decodePercentEncodedFileName(path.basename(fullPath));
    }

    return path.basename(fullPath);
  };
  dirNameFrom = (fullPath: string): any => {
    return path.dirname(fullPath).replace(/\\/g, '/');
  };
  makeAbsolute = (filename: string, baseDirectory: string): any => {
    if (isURL(filename)) return filename;

    if (!this.isAbsolute(baseDirectory))
      baseDirectory = path.resolve(baseDirectory);

    if (isURL(baseDirectory)) {
      return baseDirectory + '/' + filename;
    }

    return path
      .resolve(baseDirectory, path.normalize(filename))
      .replace(/\\/g, '/');
  };
  makeRelative = (filename: string, baseDirectory: string): any => {
    if (isURL(filename)) return filename;

    return path
      .relative(baseDirectory, path.normalize(filename))
      .replace(/\\/g, '/');
  };
  isAbsolute = (fullPath: string): any => {
    if (isURL(fullPath)) return true;

    if (fullPath.length === 0) return true;
    return (
      (fullPath.length > 0 && fullPath.charAt(0) === '/') ||
      (fullPath.length > 1 && fullPath.charAt(1) === ':')
    );
  };
  copyFile = (source: string, dest: string): any => {
    if (isURL(source)) {
      // If URLs are not downloaded, then there is nothing to copy.
      if (!this._downloadUrlsToLocalFiles) return true;

      if (isURL(dest)) {
        console.error(
          `Destination can't be a URL in copyFile (from ${source} to ${dest}).`
        );
        return false;
      }

      this._filesToDownload[pathPosix.normalize(dest)] = source;
      return true;
    }

    try {
      if (source !== dest && !copyFileToNewFile(source, dest))
        fs.copySync(source, dest);
    } catch (e) {
      if (e.code === 'ENOENT') {
        // If the file does not exist, it's possible it is meant to be downloaded.
        // In this case, consider the file copied by getting it to be downloaded in the new destination.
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
      }

      console.error('copyFile(' + source + ', ' + dest + ') failed: ' + e);
      return false;
    }
    return true;
  };
  writeToFile = (file: string, contents: string): any => {
    try {
      fs.outputFileSync(file, contents);
    } catch (e) {
      console.error('writeToFile(' + file + ', ...) failed: ' + e);
      return false;
    }
    return true;
  };
  readFile = (file: string): any => {
    try {
      var contents = fs.readFileSync(file);
      return contents.toString();
    } catch (e) {
      console.error('readFile(' + file + ') failed: ' + e);
      return '';
    }
  };
  readDir = (path: string, ext: string): any => {
    ext = ext.toUpperCase();
    var output = new gd.VectorString();
    try {
      var files: Array<string> = [];
      if (fs.existsSync(path)) {
        files = fs.readdirSync(path);
        files.forEach(function(file) {
          if (
            ext.length === 0 ||
            file.toUpperCase().indexOf(ext, file.length - ext.length) !== -1
          ) {
            output.push_back(path + '/' + file);
          }
        });
      }
    } catch (e) {
      console.error('readDir(' + path + ',' + ext + ') failed: ' + e);
    }

    return output;
  };
  fileExists = (filePath: string): any => {
    // Check if a file WILL exists once downloaded.
    const normalizedFilePath = pathPosix.normalize(filePath);
    const shouldTheFileBeDownloaded = !!this._filesToDownload[
      normalizedFilePath
    ];
    if (shouldTheFileBeDownloaded) {
      return true;
    }

    // Check if a local file exists.
    try {
      const stat = fs.statSync(filePath);
      return stat.isFile();
    } catch (e) {
      return false;
    }
  };
}

export default LocalFileSystem;
