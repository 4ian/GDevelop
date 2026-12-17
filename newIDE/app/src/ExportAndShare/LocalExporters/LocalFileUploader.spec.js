// @flow
// $FlowFixMe[cannot-resolve-module]
const EventEmitter = require('events');

const mockIpcRenderer = new EventEmitter();
const mockSentMessages: Array<Array<any>> = [];
// $FlowFixMe[prop-missing]
mockIpcRenderer.send = (...args) => mockSentMessages.push(args);

jest.mock('../../Utils/OptionalRequire', () => ({
  __esModule: true,
  default: (moduleName: string) =>
    moduleName === 'electron' ? { ipcRenderer: mockIpcRenderer } : null,
}));

// Required after the mock is set up, as it reads `ipcRenderer` when loaded.
const { uploadLocalFile } = require('./LocalFileUploader');

const uploadOptions = {
  signedUrl: 'https://fake-signed-url',
  contentType: 'application/zip',
};

const getStartedUploadIds = (): Array<string> =>
  mockSentMessages
    .filter(([channel]) => channel === 'local-file-upload')
    .map(([channel, localFilePath, options, uploadId]) => uploadId);

const waitForPromises = () => new Promise(resolve => setTimeout(resolve, 0));

describe('LocalFileUploader', () => {
  beforeEach(() => {
    mockSentMessages.length = 0;
  });

  it('does not consider an upload done when a previous upload finishes', async () => {
    uploadLocalFile('/tmp/first.zip', uploadOptions, () => {}).catch(() => {});
    let isSecondUploadDone = false;
    uploadLocalFile('/tmp/second.zip', uploadOptions, () => {}).then(() => {
      isSecondUploadDone = true;
    });
    const [firstUploadId, secondUploadId] = getStartedUploadIds();

    mockIpcRenderer.emit('local-file-upload-done', {}, firstUploadId, null);
    await waitForPromises();
    expect(isSecondUploadDone).toBe(false);

    mockIpcRenderer.emit('local-file-upload-done', {}, secondUploadId, null);
    await waitForPromises();
    expect(isSecondUploadDone).toBe(true);
  });

  it('cancels the upload still running when a new one is started', async () => {
    uploadLocalFile('/tmp/first.zip', uploadOptions, () => {}).catch(() => {});
    const [firstUploadId] = getStartedUploadIds();
    const secondUpload = uploadLocalFile(
      '/tmp/second.zip',
      uploadOptions,
      () => {}
    );

    expect(mockSentMessages).toContainEqual([
      'local-file-upload-cancel',
      firstUploadId,
    ]);

    const [, secondUploadId] = getStartedUploadIds();
    mockIpcRenderer.emit('local-file-upload-done', {}, secondUploadId, null);
    await secondUpload;
  });
});
