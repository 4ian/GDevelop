// @ts-check

describe('Game resolution in the in-game editor', function () {
  /** @type {gdjs.RuntimeGame | null} */
  let runtimeGame = null;
  /** @type {ProjectData} */
  let previousProjectData;

  beforeEach(() => {
    previousProjectData = gdjs.projectData;
  });

  afterEach(() => {
    gdjs.projectData = previousProjectData;
    if (runtimeGame) runtimeGame.dispose(true);
    runtimeGame = null;
  });

  /**
   * @param {number} windowWidth
   * @param {number} windowHeight
   * @returns {ProjectData}
   */
  const createProjectData = (windowWidth, windowHeight) => {
    const projectData = gdjs.createProjectData({});
    projectData.properties.windowWidth = windowWidth;
    projectData.properties.windowHeight = windowHeight;
    return projectData;
  };

  it('uses the game resolution changed in the project properties', async () => {
    const projectData = createProjectData(1280, 720);
    // Set by exported games, and read by the hot-reloader.
    gdjs.projectData = projectData;
    /** @type {gdjs.RuntimeGameStatus} */
    const runtimeGameStatus = {
      isPaused: true,
      isInGameEdition: true,
      sceneName: null,
      injectedExternalLayoutName: null,
      skipCreatingInstancesFromScene: false,
      eventsBasedObjectType: null,
      eventsBasedObjectVariantName: null,
      editorId: 'scene-editor',
    };
    runtimeGame = new gdjs.RuntimeGame(projectData, {
      initialRuntimeGameStatus: runtimeGameStatus,
    });
    runtimeGame.loadFirstAssetsAndStartBackgroundLoading = async () => {};

    // Like the IDE does when the project properties are applied.
    await new gdjs.HotReloader(runtimeGame).hotReload({
      shouldReloadResources: false,
      projectData: createProjectData(800, 600),
      runtimeGameOptions: { initialRuntimeGameStatus: runtimeGameStatus },
    });

    expect([
      runtimeGame.getOriginalWidth(),
      runtimeGame.getOriginalHeight(),
    ]).to.eql([800, 600]);
  });

  it('keeps the initial game resolution in a game', () => {
    runtimeGame = new gdjs.RuntimeGame(createProjectData(1280, 720), {});

    runtimeGame.setProjectData(createProjectData(800, 600));

    expect([
      runtimeGame.getOriginalWidth(),
      runtimeGame.getOriginalHeight(),
    ]).to.eql([1280, 720]);
  });
});
