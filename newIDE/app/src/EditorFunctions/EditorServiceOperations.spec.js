// @flow
import { makeEditorServiceOperationRunners } from './EditorServiceOperations';
import { getGame } from '../Utils/GDevelopServices/Game';
import { waitForBuild } from '../Utils/GDevelopServices/Build';
import { getCloudProject } from '../Utils/GDevelopServices/Project';
import { fakeSilverAuthenticatedUser } from '../fixtures/GDevelopServicesTestData';
import { makeFakeI18n } from './TestHelpers';

jest.mock('../Utils/GDevelopServices/Game');
jest.mock('../Utils/ProjectErrorsChecker', () => ({
  getProjectPropertiesErrors: () => ({}),
}));
jest.mock('../Utils/GDevelopServices/Build', () => ({
  ...jest.requireActual('../Utils/GDevelopServices/Build'),
  waitForBuild: jest.fn(),
}));
const mockedGetGame: JestMockFn<any, any> = (getGame: any);
jest.mock('../Utils/GDevelopServices/Project');
const mockedWaitForBuild: JestMockFn<any, any> = (waitForBuild: any);
const mockedGetCloudProject: JestMockFn<any, any> = (getCloudProject: any);

const createFakeBuild = (status: 'pending' | 'complete' | 'error') => ({
  id: 'fake-build-id',
  userId: 'fake-user-id',
  type: 'web-build',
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

const makeFakeRunners = (
  project: gdProject,
  { isReplacingConfirmed }: {| isReplacingConfirmed: boolean |} = {
    isReplacingConfirmed: true,
  }
) => {
  let openedProject = project;
  const openProject: JestMockFn<any, any> = jest.fn(async () => {
    // $FlowFixMe[incompatible-type] - only what is read of the new project.
    openedProject = { getName: () => fakeCloudProject.name };
  });
  const launchOnlineBuild = jest.fn(async () => createFakeBuild('pending'));
  const onlineWebExportPipeline: any = {
    getInitialExportState: () => null,
    prepareExporter: async () => null,
    launchExport: async () => null,
    launchResourcesDownload: async () => null,
    launchCompression: async () => null,
    launchUpload: async () => 'fake-upload-key',
    launchOnlineBuild,
  };
  const runners = makeEditorServiceOperationRunners({
    getProject: () => openedProject,
    getI18n: () => makeFakeI18n(),
    getAuthenticatedUser: () => fakeSilverAuthenticatedUser,
    getOnlineWebExportPipeline: () => onlineWebExportPipeline,
    ensureExtensionsLoaded: async () => {},
    openSubscriptionDialog: () => {},
    getOpenProject: () => openProject,
    isAiOpeningProjectRef: { current: false },
    confirmReplacingOpenedProject: async () => isReplacingConfirmed,
  });
  return {
    buildGameForWeb: runners['builds.buildGameForWeb'],
    launchOnlineBuild,
    openCloudProject: runners['projects.openProject'],
    openProject,
  };
};

describe('EditorServiceOperations', () => {
  // $FlowFixMe[incompatible-type] - only what an export reads of a project.
  const project: gdProject = {
    getProjectUuid: () => 'fake-game-id',
    getName: () => 'Fake game',
    getVersion: () => '1.0.0',
  };
  beforeEach(() => {
    mockedGetGame.mockReset();
    mockedWaitForBuild.mockReset();
    mockedGetCloudProject.mockReset();
  });

  it('builds the opened project for its game, and waits for the build to be complete', async () => {
    mockedGetGame.mockResolvedValue({ id: 'fake-game-id' });
    mockedWaitForBuild.mockResolvedValue(createFakeBuild('complete'));
    const { buildGameForWeb, launchOnlineBuild } = makeFakeRunners(project);

    const result = await buildGameForWeb({});

    expect(result).toEqual({
      success: true,
      data: createFakeBuild('complete'),
      links: {},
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

  it('builds nothing for a game that is not registered', async () => {
    mockedGetGame.mockRejectedValue({ response: { status: 404 } });
    const { buildGameForWeb, launchOnlineBuild } = makeFakeRunners(project);

    const result = await buildGameForWeb({});

    expect(result).toEqual({
      success: false,
      message: 'The game is not registered: call games.registerGame first.',
    });
    expect(launchOnlineBuild).not.toHaveBeenCalled();
  });

  it('reports a build that failed', async () => {
    mockedGetGame.mockResolvedValue({ id: 'fake-game-id' });
    mockedWaitForBuild.mockResolvedValue(createFakeBuild('error'));
    const { buildGameForWeb } = makeFakeRunners(project);

    expect(await buildGameForWeb({})).toEqual({
      success: false,
      message: 'The build fake-build-id failed.',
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
