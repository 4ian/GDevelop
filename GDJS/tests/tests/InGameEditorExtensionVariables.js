// @ts-check

describe('Variables of extensions in the in-game editor', function () {
  /** @type {gdjs.RuntimeGame | null} */
  let runtimeGame = null;
  /** @type {((runtimeScene: gdjs.RuntimeScene) => void) | null} */
  let firstSceneLoadedCallback = null;

  /** @type {ProjectData} */
  let previousProjectData;
  beforeEach(() => {
    previousProjectData = gdjs.projectData;
  });

  afterEach(() => {
    gdjs.projectData = previousProjectData;
    if (runtimeGame) runtimeGame.dispose(true);
    runtimeGame = null;
    if (firstSceneLoadedCallback) {
      gdjs.callbacksFirstRuntimeSceneLoaded.splice(
        gdjs.callbacksFirstRuntimeSceneLoaded.indexOf(firstSceneLoadedCallback),
        1
      );
      firstSceneLoadedCallback = null;
    }
  });

  /** @type {gdjs.RuntimeGameStatus} */
  const runtimeGameStatus = {
    isPaused: true,
    isInGameEdition: true,
    sceneName: 'Scene',
    injectedExternalLayoutName: null,
    skipCreatingInstancesFromScene: false,
    eventsBasedObjectType: null,
    eventsBasedObjectVariantName: null,
    editorId: 'scene-editor',
  };

  /**
   * @param {EventsFunctionsExtensionData[]} eventsFunctionsExtensions
   * @returns {ProjectData}
   */
  const createProjectData = (eventsFunctionsExtensions) => {
    const projectData = gdjs.createProjectData({
      layouts: [
        {
          name: 'Scene',
          mangledName: 'Scene',
          title: '',
          r: 0,
          v: 0,
          b: 0,
          stopSoundsOnStartup: false,
          renderer3DWorldScale: 100,
          variables: [],
          behaviorsSharedData: [],
          usedResources: [],
          objectsGroups: [],
          layers: [],
          objects: [],
          instances: [],
          uiSettings: {
            grid: false,
            gridType: 'rectangular',
            gridWidth: 10,
            gridHeight: 10,
            gridDepth: 10,
            gridOffsetX: 0,
            gridOffsetY: 0,
            gridOffsetZ: 0,
            gridColor: 0,
            gridAlpha: 1,
            snap: false,
            windowMask: false,
          },
        },
      ],
    });
    projectData.eventsFunctionsExtensions.push(...eventsFunctionsExtensions);
    return projectData;
  };

  it('gives its global variables to an extension added by a hot-reload', async () => {
    const projectData = createProjectData([]);
    // Set by exported games, and read by the hot-reloader.
    gdjs.projectData = projectData;
    runtimeGame = new gdjs.RuntimeGame(projectData, {
      initialRuntimeGameStatus: runtimeGameStatus,
    });
    runtimeGame.loadFirstAssetsAndStartBackgroundLoading = async () => {};
    const inGameEditor = runtimeGame.getInGameEditor();
    if (!inGameEditor) throw new Error('The game has no in-game editor.');
    await inGameEditor.switchToSceneOrVariant(
      'scene-editor',
      'Scene',
      null,
      null,
      null,
      null
    );

    // Like the code generated for an `onFirstSceneLoaded` function reading a
    // global variable of its extension.
    /** @type {Array<string>} */
    const readValues = [];
    firstSceneLoadedCallback = (runtimeScene) => {
      const variables = runtimeScene
        .getGame()
        .getVariablesForExtension('MyExtension');
      if (!variables) throw new Error('The extension has no variables.');
      readValues.push(variables.getFromIndex(0).getAsString());
    };
    gdjs.registerFirstRuntimeSceneLoadedCallback(firstSceneLoadedCallback);

    // Like the IDE does when an extension is installed.
    const logs = await new gdjs.HotReloader(runtimeGame).hotReload({
      shouldReloadResources: false,
      projectData: createProjectData([
        {
          name: 'MyExtension',
          eventsBasedObjects: [],
          globalVariables: [
            { name: 'TargetOrientation', type: 'string', value: 'landscape' },
          ],
          sceneVariables: [],
        },
      ]),
      runtimeGameOptions: { initialRuntimeGameStatus: runtimeGameStatus },
    });

    expect(logs.filter((log) => log.kind === 'fatal')).to.eql([]);
    expect(readValues).to.eql(['landscape']);
  });
});
