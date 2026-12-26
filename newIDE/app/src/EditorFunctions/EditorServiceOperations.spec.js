// @flow
import { makeEditorServiceOperationRunners } from './EditorServiceOperations';
import { getGame } from '../Utils/GDevelopServices/Game';
import { waitForBuild } from '../Utils/GDevelopServices/Build';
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
const mockedWaitForBuild: JestMockFn<any, any> = (waitForBuild: any);

const createFakeBuild = (status: 'pending' | 'complete' | 'error') => ({
  id: 'fake-build-id',
  userId: 'fake-user-id',
  type: 'web-build',
  status,
  updatedAt: 0,
});

const makeFakeRunners = (project: gdProject) => {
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
    getProject: () => project,
    getI18n: () => makeFakeI18n(),
    getAuthenticatedUser: () => fakeSilverAuthenticatedUser,
    getOnlineWebExportPipeline: () => onlineWebExportPipeline,
    ensureExtensionsLoaded: async () => {},
    openSubscriptionDialog: () => {},
  });
  return {
    buildGameForWeb: runners['builds.buildGameForWeb'],
    launchOnlineBuild,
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
  });

  it('builds the opened project for its game, and waits for the build to be complete', async () => {
    mockedGetGame.mockResolvedValue({ id: 'fake-game-id' });
    mockedWaitForBuild.mockResolvedValue(createFakeBuild('complete'));
    const { buildGameForWeb, launchOnlineBuild } = makeFakeRunners(project);

    const result = await buildGameForWeb({});

    expect(result).toEqual({
      success: true,
      data: createFakeBuild('complete'),
      nextPageUri: null,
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
});
