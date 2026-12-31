// @flow
import {
  makeEditorServiceOperationRunners,
  getBuildQuotaProblem,
} from './EditorServiceOperations';
import {
  getGame,
  updateGame,
  createGameResourceSignedUrls,
} from '../Utils/GDevelopServices/Game';
import { waitForBuild } from '../Utils/GDevelopServices/Build';
import { getCloudProject } from '../Utils/GDevelopServices/Project';
import { downloadUrlsToBlobs } from '../Utils/BlobDownloader';
import { uploadBlobFile } from '../ExportAndShare/BrowserExporters/BrowserFileUploader';
import { getProjectBuildProblems } from './ProjectBuildCheck';
import {
  fakeSilverAuthenticatedUser,
  limitsReached,
} from '../fixtures/GDevelopServicesTestData';
import { type AuthenticatedUser } from '../Profile/AuthenticatedUserContext';
import { makeFakeI18n } from './TestHelpers';

jest.mock('../Utils/GDevelopServices/Game', () => ({
  ...jest.requireActual('../Utils/GDevelopServices/Game'),
  getGame: jest.fn(),
  updateGame: jest.fn(),
  createGameResourceSignedUrls: jest.fn(),
}));
// The wait for the first build of a game to be put on its page.
jest.mock('../Utils/Delay', () => ({ delay: async () => {} }));
jest.mock('./ProjectBuildCheck', () => ({
  getProjectBuildProblems: jest.fn(),
}));
// It loads the storage of projects, which does not load in tests.
jest.mock('../Utils/BlobDownloader', () => ({
  downloadUrlsToBlobs: jest.fn(),
}));
jest.mock('../ExportAndShare/BrowserExporters/BrowserFileUploader');
jest.mock('./GameplayTestTools', () => ({
  getGameplayTestScreenshotFileDataUrl: file =>
    file === 'screenshots/MyTest-1.jpg'
      ? 'data:image/jpeg;base64,fakeImage'
      : undefined,
}));
jest.mock('../ResourcesLoader', () => ({
  getResourceFullUrl: (project, resourceName) =>
    `https://resources.example.com/${resourceName}`,
}));
jest.mock('../Utils/GDevelopServices/Build', () => ({
  ...jest.requireActual('../Utils/GDevelopServices/Build'),
  waitForBuild: jest.fn(),
}));
const mockedGetGame: JestMockFn<any, any> = (getGame: any);
const mockedUpdateGame: JestMockFn<any, any> = (updateGame: any);
const mockedCreateGameResourceSignedUrls: JestMockFn<
  any,
  any
> = (createGameResourceSignedUrls: any);
const mockedDownloadUrlsToBlobs: JestMockFn<
  any,
  any
> = (downloadUrlsToBlobs: any);
const mockedUploadBlobFile: JestMockFn<any, any> = (uploadBlobFile: any);
const mockedGetProjectBuildProblems: JestMockFn<
  any,
  any
> = (getProjectBuildProblems: any);
jest.mock('../Utils/GDevelopServices/Project');
const mockedWaitForBuild: JestMockFn<any, any> = (waitForBuild: any);
const mockedGetCloudProject: JestMockFn<any, any> = (getCloudProject: any);

const createFakeBuild = (
  status: 'pending' | 'complete' | 'error',
  type: string = 'web-build'
) => ({
  id: 'fake-build-id',
  userId: 'fake-user-id',
  type,
  status,
  updatedAt: 0,
});

const fakeCloudProject = {
  id: 'fake-cloud-project-id',
  name: 'Other game',
  gameId: 'other-game-id',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  lastModifiedAt: '2026-01-02T00:00:00.000Z',
  currentVersion: 'fake-version-id',
};

const createFakeExportPipeline = (
  type: string,
  initialExportState: any,
  launchOnlineBuild: JestMockFn<any, any>
): any => ({
  onlineBuildType: type,
  getInitialExportState: () => initialExportState,
  prepareExporter: async () => null,
  launchExport: async () => null,
  launchResourcesDownload: async () => null,
  launchCompression: async () => null,
  launchUpload: async () => 'fake-upload-key',
  launchOnlineBuild,
});

const makeFakeRunners = (
  project: gdProject,
  {
    isReplacingConfirmed = true,
    authenticatedUser = fakeSilverAuthenticatedUser,
    isConfirmed = true,
  }: {|
    isReplacingConfirmed?: boolean,
    authenticatedUser?: AuthenticatedUser,
    isConfirmed?: boolean,
  |} = {}
) => {
  let openedProject = project;
  const openProject: JestMockFn<any, any> = jest.fn(async () => {
    // $FlowFixMe[incompatible-type] - only what is read of the new project.
    openedProject = { getName: () => fakeCloudProject.name };
  });
  const launchOnlineBuild: JestMockFn<any, any> = jest.fn(async () =>
    createFakeBuild('pending')
  );
  const launchAndroidBuild: JestMockFn<any, any> = jest.fn(async () =>
    createFakeBuild('pending', 'cordova-build')
  );
  const exportPipelines: { [string]: any } = {
    'web-build': createFakeExportPipeline('web-build', null, launchOnlineBuild),
    'cordova-build': createFakeExportPipeline(
      'cordova-build',
      { targets: ['androidApk'], keystore: 'new' },
      launchAndroidBuild
    ),
  };
  const confirm: JestMockFn<any, any> = jest.fn(async () => isConfirmed);
  const runners = makeEditorServiceOperationRunners({
    getProject: () => openedProject,
    getI18n: () => makeFakeI18n(),
    getAuthenticatedUser: () => authenticatedUser,
    getOnlineExportPipeline: buildType => exportPipelines[buildType] || null,
    ensureExtensionsLoaded: async () => {},
    openSubscriptionDialog: () => {},
    getOpenProject: () => openProject,
    isAiOpeningProjectRef: { current: false },
    confirmReplacingOpenedProject: async () => isReplacingConfirmed,
  });
  const run = (operationId: string) => (parameters: { [string]: any }) =>
    runners[operationId](parameters, { confirm });
  return {
    buildGame: run('builds.buildGame'),
    buildGameForWeb: run('builds.buildGameForWeb'),
    checkProject: run('builds.checkProject'),
    setGameImages: run('games.setGameImages'),
    launchOnlineBuild,
    launchAndroidBuild,
    confirm,
    openCloudProject: run('projects.openProject'),
    openProject,
  };
};

describe('EditorServiceOperations', () => {
  // $FlowFixMe[incompatible-type] - only what an export reads of a project.
  const project: gdProject = {
    getProjectUuid: () => 'fake-game-id',
    getName: () => 'Fake game',
    getVersion: () => '1.0.0',
    getResourcesManager: () => ({
      hasResource: resourceName => resourceName === 'Cover.png',
    }),
  };
  const fakeUserWithNoBuildLeft: AuthenticatedUser = {
    ...fakeSilverAuthenticatedUser,
    limits: {
      ...limitsReached,
      credits: { ...limitsReached.credits, userBalance: { amount: 120 } },
    },
  };
  beforeEach(() => {
    mockedGetGame.mockReset();
    mockedUpdateGame.mockReset();
    mockedCreateGameResourceSignedUrls.mockReset();
    mockedDownloadUrlsToBlobs.mockReset();
    mockedUploadBlobFile.mockReset();
    mockedWaitForBuild.mockReset();
    mockedGetCloudProject.mockReset();
    mockedGetProjectBuildProblems.mockReset();
    mockedGetProjectBuildProblems.mockReturnValue([]);
    mockedGetGame.mockResolvedValue({ id: 'fake-game-id' });
  });

  it('builds the opened project for the web, and waits for the build to be complete', async () => {
    mockedWaitForBuild.mockResolvedValue(createFakeBuild('complete'));
    const { buildGame, launchOnlineBuild } = makeFakeRunners(project);

    const result = await buildGame({ targets: ['web'] });

    expect(result).toEqual({
      success: true,
      data: createFakeBuild('complete'),
      links: {},
      message:
        'The build is complete: its playUrl is a private link to play the game. The game has no build on its gd.games page. To put this one on it, call games.updateGame with publicWebBuildId "fake-build-id".',
    });
    expect(launchOnlineBuild).toHaveBeenCalledWith(
      null,
      fakeSilverAuthenticatedUser,
      'fake-upload-key',
      'fake-game-id',
      { gameName: 'Fake game', gameVersion: '1.0.0' },
      false
    );
  });

  it('tells that the first web build of a game was put on its page by the build service', async () => {
    mockedWaitForBuild.mockResolvedValue(createFakeBuild('complete'));
    // The game is updated a moment after the build is complete.
    mockedGetGame.mockResolvedValueOnce({ id: 'fake-game-id' });
    mockedGetGame.mockResolvedValueOnce({ id: 'fake-game-id' });
    mockedGetGame.mockResolvedValueOnce({
      id: 'fake-game-id',
      publicWebBuildId: 'fake-build-id',
      discoverable: false,
      cachedCurrentSlug: { username: 'fake-user', gameSlug: 'fake-game' },
    });
    const { buildGame, confirm } = makeFakeRunners(project);

    const result = await buildGame({ targets: ['web'] });

    expect(result.success && result.message).toBe(
      'The build is complete. As the first build of the game, it was put on its gd.games page, public to anyone with the link: https://gd.games/fake-user/fake-game. The game is not listed on gd.games: games.updateGame with discoverable true lists it. games.updateGame with publicWebBuildId null removes the build from the page.'
    );
    expect(confirm).not.toHaveBeenCalled();
  });

  it('tells that the page of a game keeps its previous build after another web build', async () => {
    mockedWaitForBuild.mockResolvedValue(createFakeBuild('complete'));
    mockedGetGame.mockResolvedValue({
      id: 'fake-game-id',
      publicWebBuildId: 'previous-build-id',
    });
    const { buildGame } = makeFakeRunners(project);

    const result = await buildGame({ targets: ['web'] });

    expect(result.success && result.message).toBe(
      'The build is complete: its playUrl is a private link to play the game. The gd.games page of the game still has its previous build. To put this one on it, call games.updateGame with publicWebBuildId "fake-build-id".'
    );
  });

  it('gives a web build still pending after the wait, with how to follow it', async () => {
    mockedWaitForBuild.mockRejectedValue(new Error('Still pending.'));
    const { buildGameForWeb } = makeFakeRunners(project);

    const result = await buildGameForWeb({});

    expect(result).toEqual({
      success: true,
      data: createFakeBuild('pending'),
      links: {},
      message: expect.stringContaining(
        'builds.getBuild({ id: "fake-build-id" })'
      ),
    });
  });

  it('launches an Android build for the targets asked, without waiting for it', async () => {
    const { buildGame, launchAndroidBuild } = makeFakeRunners(project);

    const result = await buildGame({
      targets: ['androidApk', 'androidAppBundle'],
      // The plan still gives builds: credits are not used.
      payWithCredits: true,
    });

    expect(result).toEqual({
      success: true,
      data: createFakeBuild('pending', 'cordova-build'),
      links: {},
      message: expect.stringContaining(
        'builds.getBuild({ id: "fake-build-id" })'
      ),
    });
    expect(mockedWaitForBuild).not.toHaveBeenCalled();
    expect(launchAndroidBuild).toHaveBeenCalledWith(
      { targets: ['androidApk', 'androidAppBundle'], keystore: 'new' },
      fakeSilverAuthenticatedUser,
      'fake-upload-key',
      'fake-game-id',
      { gameName: 'Fake game', gameVersion: '1.0.0' },
      false
    );
  });

  it('builds nothing once the builds of the plan are used, and tells how to pay with credits', async () => {
    const { buildGame, launchAndroidBuild } = makeFakeRunners(project, {
      authenticatedUser: fakeUserWithNoBuildLeft,
    });

    const result = await buildGame({ targets: ['androidApk'] });

    expect(result).toEqual({
      success: false,
      message:
        'The 10 builds of this kind that the plan of the user gives a month are used. A build paid with credits costs 50 credits: the user has 120. Call builds.buildGame with payWithCredits: true (the user is asked to confirm), or account.openSubscriptionDialog to show them the plans giving more builds.',
    });
    expect(launchAndroidBuild).not.toHaveBeenCalled();
  });

  it('pays a build with credits once the builds of the plan are used', async () => {
    const { buildGame, launchAndroidBuild } = makeFakeRunners(project, {
      authenticatedUser: fakeUserWithNoBuildLeft,
    });

    const result = await buildGame({
      targets: 'androidApk',
      payWithCredits: true,
    });

    expect(result.success).toBe(true);
    expect(launchAndroidBuild.mock.calls[0][5]).toBe(true);
  });

  it('tells what to do when the user has not enough credits', () => {
    const quotaProblem = getBuildQuotaProblem({
      limits: limitsReached,
      buildType: 'cordova-build',
      payWithCredits: true,
    });

    expect(quotaProblem && quotaProblem.fix).toContain(
      'account.openSubscriptionDialog'
    );
    expect(quotaProblem && quotaProblem.fix).not.toContain('payWithCredits');
  });

  it('does not suggest credits for a web build once the builds of the plan are used', async () => {
    const { buildGame, launchOnlineBuild } = makeFakeRunners(project, {
      authenticatedUser: {
        ...fakeUserWithNoBuildLeft,
        limits: {
          ...limitsReached,
          quotas: {
            ...limitsReached.quotas,
            'web-build': {
              current: 60,
              max: 60,
              limitReached: true,
              period: '1day',
            },
          },
        },
      },
    });

    const result = await buildGame({ targets: ['web'], payWithCredits: true });

    expect(result).toEqual({
      success: false,
      message:
        'The 60 builds of this kind that the plan of the user gives a day are used. Credits cannot pay for a build of this kind. Tell the user to try again later, or call account.openSubscriptionDialog to show them the plans giving more builds.',
    });
    expect(launchOnlineBuild).not.toHaveBeenCalled();
  });

  it('refuses targets that one build cannot make, or that do not exist', async () => {
    const { buildGame, launchOnlineBuild } = makeFakeRunners(project);

    const mixedTargetsResult = await buildGame({ targets: ['web', 'winExe'] });
    const unknownTargetResult = await buildGame({ targets: ['iosAppStore'] });

    expect(mixedTargetsResult.success).toBe(false);
    expect(unknownTargetResult).toEqual({
      success: false,
      message: expect.stringContaining('Unknown targets: iosAppStore.'),
    });
    expect(launchOnlineBuild).not.toHaveBeenCalled();
  });

  it('builds nothing for a project with an error, and tells how to fix it', async () => {
    mockedGetProjectBuildProblems.mockReturnValue([
      { severity: 'warning', problem: 'No icon.', fix: 'Ask the user.' },
      { severity: 'error', problem: 'No name.', fix: 'Set the name.' },
    ]);
    const { buildGame, launchOnlineBuild } = makeFakeRunners(project);

    expect(await buildGame({ targets: ['web'] })).toEqual({
      success: false,
      message: 'No name. Set the name.',
    });
    expect(launchOnlineBuild).not.toHaveBeenCalled();
  });

  it('builds nothing for a game that is not registered', async () => {
    mockedGetGame.mockRejectedValue({ response: { status: 404 } });
    const { buildGameForWeb, launchOnlineBuild } = makeFakeRunners(project);

    const result = await buildGameForWeb({});

    expect(result).toEqual({
      success: false,
      message: 'The game is not registered. Call games.registerGame first.',
    });
    expect(launchOnlineBuild).not.toHaveBeenCalled();
  });

  it('reports a build that failed', async () => {
    mockedWaitForBuild.mockResolvedValue(createFakeBuild('error'));
    const { buildGameForWeb } = makeFakeRunners(project);

    expect(await buildGameForWeb({})).toEqual({
      success: false,
      message: 'The build fake-build-id failed.',
    });
  });

  it('tells what to do when the build service refuses a build for the quota', async () => {
    const { buildGame, launchOnlineBuild } = makeFakeRunners(project);
    launchOnlineBuild.mockRejectedValue({
      response: {
        status: 401,
        data: { code: 'build-creation/quota-exceeded' },
      },
    });

    const result = await buildGame({ targets: ['web'] });

    expect(result).toEqual({
      success: false,
      message: expect.stringContaining('payWithCredits: true'),
    });
  });

  it.each([
    ['build-creation/too-many-builds-in-progress', 'web builds in progress'],
    ['build-creation/rate-limited', 'too many web builds in the last hour'],
  ])(
    'tells not to retry in a loop when the build service refuses a build with %s',
    async (code, expectedMessage) => {
      const { buildGame, launchOnlineBuild } = makeFakeRunners(project);
      launchOnlineBuild.mockRejectedValue({
        response: { status: 429, data: { code } },
      });

      const result = await buildGame({ targets: ['web'] });

      expect(result).toEqual({
        success: false,
        message: expect.stringContaining(expectedMessage),
      });
      expect(result.message).toContain('in a loop');
      expect(launchOnlineBuild).toHaveBeenCalledTimes(1);
    }
  );

  it('lists the problems of the project, of its game and of the builds left before a build', async () => {
    mockedGetProjectBuildProblems.mockReturnValue([
      { severity: 'warning', problem: 'No icon.', fix: 'Ask the user.' },
    ]);
    mockedGetGame.mockRejectedValue({ response: { status: 404 } });
    const { checkProject } = makeFakeRunners(project, {
      authenticatedUser: fakeUserWithNoBuildLeft,
    });

    const result = await checkProject({ targets: ['androidApk'] });

    expect(mockedGetProjectBuildProblems).toHaveBeenCalledWith(
      expect.objectContaining({ buildTypes: ['cordova-build'] })
    );
    expect(result).toEqual({
      success: true,
      data: [
        { severity: 'warning', problem: 'No icon.', fix: 'Ask the user.' },
        {
          severity: 'error',
          problem: 'The game is not registered.',
          fix: 'Call games.registerGame first.',
        },
        expect.objectContaining({
          severity: 'error',
          fix: expect.stringContaining('payWithCredits: true'),
        }),
      ],
      links: {},
      message: expect.stringContaining('2 error(s)'),
    });
  });

  describe('games.setGameImages', () => {
    // $FlowFixMe[incompatible-type] - only what is read of a downloaded file.
    const fakeBlob: Blob = { type: 'image/png' };
    beforeEach(() => {
      mockedDownloadUrlsToBlobs.mockImplementation(
        async ({ urlContainers }) => [
          { item: urlContainers[0], blob: fakeBlob },
        ]
      );
      mockedCreateGameResourceSignedUrls.mockImplementation(
        async ({ uploadType }) => ({
          signedUrls: [
            {
              signedUrl: `https://upload.example.com/${uploadType}`,
              publicUrl: `https://public.example.com/${uploadType}.png`,
            },
          ],
        })
      );
      mockedUpdateGame.mockResolvedValue({ id: 'fake-game-id' });
    });

    it('sends a resource of the project as the thumbnail and a URL as a screenshot of the game', async () => {
      mockedGetGame.mockResolvedValue({
        id: 'fake-game-id',
        screenshotUrls: ['https://public.example.com/old.png'],
      });
      const { setGameImages, confirm } = makeFakeRunners(project);

      const result = await setGameImages({
        thumbnail: 'Cover.png',
        screenshots: ['https://example.com/level.png'],
      });

      expect(result.success).toBe(true);
      expect(
        mockedDownloadUrlsToBlobs.mock.calls.map(
          ([{ urlContainers }]) => urlContainers[0].url
        )
      ).toEqual([
        'https://resources.example.com/Cover.png',
        'https://example.com/level.png',
      ]);
      expect(mockedUploadBlobFile).toHaveBeenCalledWith(
        fakeBlob,
        {
          signedUrl: 'https://upload.example.com/game-thumbnail',
          contentType: 'image/png',
        },
        expect.anything()
      );
      expect(mockedUpdateGame.mock.calls[0][3]).toEqual({
        thumbnailUrl: 'https://public.example.com/game-thumbnail.png',
        screenshotUrls: [
          'https://public.example.com/old.png',
          'https://public.example.com/game-screenshot.png',
        ],
      });
      // The game has no page seen by players.
      expect(confirm).not.toHaveBeenCalled();
    });

    it('asks the user before changing the images of a public game, and changes nothing when refused', async () => {
      mockedGetGame.mockResolvedValue({
        id: 'fake-game-id',
        publicWebBuildId: 'fake-build-id',
      });
      const { setGameImages, confirm } = makeFakeRunners(project, {
        isConfirmed: false,
      });

      const result = await setGameImages({ thumbnail: 'Cover.png' });

      expect(confirm).toHaveBeenCalledWith('publish');
      expect(result.success).toBe(false);
      expect(mockedUploadBlobFile).not.toHaveBeenCalled();
      expect(mockedUpdateGame).not.toHaveBeenCalled();
    });

    it('refuses a download which is not an image, whatever the extension of its URL', async () => {
      mockedDownloadUrlsToBlobs.mockImplementation(
        async ({ urlContainers }) => [
          { item: urlContainers[0], blob: { type: 'text/html' } },
        ]
      );
      const { setGameImages } = makeFakeRunners(project);

      const result = await setGameImages({
        thumbnail: 'https://example.com/page.png',
      });

      expect(result).toEqual({
        success: false,
        message:
          '"https://example.com/page.png" is not an image: a web page cannot be used; give an image URL, a screenshot file or a resource.',
      });
      expect(mockedUploadBlobFile).not.toHaveBeenCalled();
    });

    it('sends a screenshot of a gameplay test as the thumbnail of the game', async () => {
      mockedGetGame.mockResolvedValue({ id: 'fake-game-id' });
      const { setGameImages } = makeFakeRunners(project);

      const result = await setGameImages({
        thumbnail: 'screenshots/MyTest-1.jpg',
      });

      expect(result.success).toBe(true);
      expect(
        mockedDownloadUrlsToBlobs.mock.calls[0][0].urlContainers[0].url
      ).toBe('data:image/jpeg;base64,fakeImage');
      expect(mockedUpdateGame.mock.calls[0][3]).toEqual({
        thumbnailUrl: 'https://public.example.com/game-thumbnail.png',
      });
    });

    it('tells what a file is when given something else', async () => {
      const { setGameImages } = makeFakeRunners(project);

      const result = await setGameImages({ thumbnail: 'screenshot-1' });

      expect(result).toEqual({
        success: false,
        message: expect.stringContaining(
          'give an https URL, the "file" of a screenshot of run_gameplay_test (run the test again if it is old), or the name of an image resource'
        ),
      });
      expect(mockedGetGame).not.toHaveBeenCalled();
    });
  });

  it('opens a cloud project in place of the opened one, once the user agreed', async () => {
    mockedGetCloudProject.mockResolvedValue(fakeCloudProject);
    const { openCloudProject, openProject } = makeFakeRunners(project);

    const result = await openCloudProject({ projectId: fakeCloudProject.id });

    expect(result).toMatchObject({
      success: true,
      data: fakeCloudProject,
      // What the chat of the AI goes on with.
      openedProject: expect.anything(),
    });
    expect(openProject).toHaveBeenCalledWith(
      {
        storageProviderName: 'Cloud',
        fileMetadata: expect.objectContaining({
          fileIdentifier: fakeCloudProject.id,
          gameId: fakeCloudProject.gameId,
        }),
      },
      { ignoreUnsavedChanges: true, forceOpenAskAiEditor: true }
    );
  });

  it('keeps the opened project when the user refuses to replace it', async () => {
    mockedGetCloudProject.mockResolvedValue(fakeCloudProject);
    const { openCloudProject, openProject } = makeFakeRunners(project, {
      isReplacingConfirmed: false,
    });

    const result = await openCloudProject({ projectId: fakeCloudProject.id });

    expect(result.success).toBe(false);
    expect(openProject).not.toHaveBeenCalled();
  });

  it('does not try to open a cloud project which was never saved', async () => {
    mockedGetCloudProject.mockResolvedValue({
      ...fakeCloudProject,
      currentVersion: undefined,
    });
    const { openCloudProject, openProject } = makeFakeRunners(project);

    const result = await openCloudProject({ projectId: fakeCloudProject.id });

    expect(result.success).toBe(false);
    expect(openProject).not.toHaveBeenCalled();
  });
});
