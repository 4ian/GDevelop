// @flow
import optionalRequire from '../../Utils/OptionalRequire';
import { makeTimestampedId } from '../../Utils/TimestampedId';
const electron = optionalRequire('electron');
const ipcRenderer = electron ? electron.ipcRenderer : null;

type UploadOptions = {
  signedUrl: string,
  contentType: string,
};

let currentUploadId: ?string = null;

export const uploadLocalFile = (
  localFilePath: string,
  uploadOptions: UploadOptions,
  onProgress: (progress: number, total: number) => void
): Promise<void> => {
  if (!ipcRenderer) return Promise.reject('No support for local file upload');

  // An upload abandoned by the user (export closed or restarted) is useless:
  // cancel it so that it does not slow down the new one.
  if (currentUploadId)
    ipcRenderer.send('local-file-upload-cancel', currentUploadId);

  const uploadId = makeTimestampedId();
  currentUploadId = uploadId;

  return new Promise((resolve, reject) => {
    const onUploadProgress = (
      event: any,
      progressUploadId: string,
      stepCurrentProgress: number,
      stepMaxProgress: number
    ) => {
      if (progressUploadId !== uploadId) return;
      onProgress(stepCurrentProgress, stepMaxProgress);
    };
    const onUploadDone = (event: any, doneUploadId: string, err: any): void => {
      if (doneUploadId !== uploadId) return;

      ipcRenderer.removeListener(
        'local-file-upload-progress',
        onUploadProgress
      );
      ipcRenderer.removeListener('local-file-upload-done', onUploadDone);
      if (currentUploadId === uploadId) currentUploadId = null;

      if (err) return reject(err);
      resolve();
    };

    ipcRenderer.on('local-file-upload-progress', onUploadProgress);
    ipcRenderer.on('local-file-upload-done', onUploadDone);
    ipcRenderer.send(
      'local-file-upload',
      localFilePath,
      uploadOptions,
      uploadId
    );
  });
};
