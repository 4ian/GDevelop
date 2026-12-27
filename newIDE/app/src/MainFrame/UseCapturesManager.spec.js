// @flow
import * as React from 'react';
import { act } from 'react-dom/test-utils';
import renderer from 'react-test-renderer';
import MockAdapter from 'axios-mock-adapter';
import { client as gameApiAxiosClient } from '../Utils/GDevelopServices/Game';
import {
  type CaptureOptions,
  type LaunchCaptureOptions,
} from '../ExportAndShare/PreviewLauncher.flow';
import useCapturesManager from './UseCapturesManager';

const CapturesManagerTester = ({ resultRef }: {| resultRef: any |}) => {
  resultRef.current = useCapturesManager({
    project: null,
    gamesList: ({ games: null }: any),
  });
  return null;
};

const renderCapturesManager = (): any => {
  const resultRef = { current: (null: any) };
  act(() => {
    renderer.create(<CapturesManagerTester resultRef={resultRef} />);
  });
  return resultRef.current;
};

const flushPromises = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

const automaticCaptures: LaunchCaptureOptions = {
  screenshots: [{ delayTimeInSeconds: 3000 }],
  previewVideo: 'automatic',
};

const captureRecordedByUser: LaunchCaptureOptions = {
  screenshots: [],
  previewVideo: 'recorded-by-user',
};

const makeSignedUrlsResponse = (config: any) => {
  const { uploadType } = JSON.parse(config.data);
  return [
    200,
    {
      signedUrls: [
        {
          signedUrl: `https://upload/${uploadType}`,
          publicUrl: `https://public/${uploadType}`,
        },
      ],
    },
  ];
};

// Answer after the delay, unless the request is aborted before by its own timeout
// (like axios does).
const answerAfter = (delayInMs: number) => (config: any) =>
  new Promise((resolve, reject) => {
    if (config.timeout && config.timeout < delayInMs)
      setTimeout(
        () => reject(new Error(`timeout of ${config.timeout}ms exceeded`)),
        config.timeout
      );
    else setTimeout(() => resolve(makeSignedUrlsResponse(config)), delayInMs);
  });

describe('useCapturesManager', () => {
  let axiosMock: any;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    axiosMock = new MockAdapter(gameApiAxiosClient);
    global.window = { MediaRecorder: { isTypeSupported: () => true } };
  });

  afterEach(() => {
    axiosMock.restore();
    delete global.window;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const createCaptureOptions = (launchCaptureOptions: LaunchCaptureOptions) => {
    const { createCaptureOptionsForPreview } = renderCapturesManager();
    const onDone: CaptureOptions => void = jest.fn();
    createCaptureOptionsForPreview(launchCaptureOptions).then(onDone);
    return onDone;
  };

  it('gives the signed URLs for the automatic captures', async () => {
    axiosMock.onPost('/resource-signed-url').reply(answerAfter(200));

    const onDone = createCaptureOptions(automaticCaptures);
    await flushPromises();
    jest.advanceTimersByTime(200);
    await flushPromises();
    jest.advanceTimersByTime(200);
    await flushPromises();

    expect(onDone).toHaveBeenCalledWith({
      screenshots: [
        {
          delayTimeInSeconds: 3000,
          signedUrl: 'https://upload/game-screenshot',
          publicUrl: 'https://public/game-screenshot',
        },
      ],
      previewVideo: {
        signedUrl: 'https://upload/game-preview-video',
        publicUrl: 'https://public/game-preview-video',
        isRecordedByUser: false,
      },
    });
  });

  it('does not hold back the preview for automatic captures when the server is not answering', async () => {
    axiosMock.onPost('/resource-signed-url').reply(answerAfter(60000));

    const onDone = createCaptureOptions(automaticCaptures);
    await flushPromises();
    jest.advanceTimersByTime(5000);
    await flushPromises();

    expect(onDone).toHaveBeenCalledWith({
      screenshots: [],
      previewVideo: null,
    });
    // There is no need to try to get the URL for the video.
    expect(axiosMock.history.post).toHaveLength(1);
  });

  it('waits for the signed URL of a video that the user asked to record', async () => {
    axiosMock.onPost('/resource-signed-url').reply(answerAfter(10000));

    const onDone = createCaptureOptions(captureRecordedByUser);
    await flushPromises();
    jest.advanceTimersByTime(10000);
    await flushPromises();

    expect(onDone).toHaveBeenCalledWith({
      screenshots: [],
      previewVideo: {
        signedUrl: 'https://upload/game-preview-video',
        publicUrl: 'https://public/game-preview-video',
        isRecordedByUser: true,
      },
    });
  });
});
