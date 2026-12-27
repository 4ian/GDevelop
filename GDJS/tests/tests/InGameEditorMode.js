// @ts-check

describe('Mode of the in-game editor', function () {
  /** @type {gdjs.RuntimeGame | null} */
  let runtimeGame = null;
  /** @type {HTMLDivElement | null} */
  let gameContainer = null;

  afterEach(() => {
    if (runtimeGame) runtimeGame.dispose(true);
    if (gameContainer) gameContainer.remove();
    runtimeGame = null;
    gameContainer = null;
  });

  /** @type {LayoutData} */
  const sceneSavedIn2DData = {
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
    layers: [
      {
        name: '',
        visibility: true,
        cameras: [],
        effects: [],
        ambientLightColorR: 255,
        ambientLightColorG: 255,
        ambientLightColorB: 255,
        isLightingLayer: false,
        followBaseLayerCamera: false,
        renderingType: '2d+3d',
        camera3DNearPlaneDistance: 3,
        camera3DFarPlaneDistance: 10000,
        camera3DFieldOfView: 45,
        cameraType: 'perspective',
      },
    ],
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
      editorMode: '2d-editor',
    },
  };

  /**
   * @param {{isRealTime2DEditorEnabled: boolean}} options
   * @returns {Promise<gdjs.InGameEditor>}
   */
  const createInGameEditorForSceneSavedIn2D = async ({
    isRealTime2DEditorEnabled,
  }) => {
    runtimeGame = new gdjs.RuntimeGame(
      gdjs.createProjectData({ layouts: [sceneSavedIn2DData] }),
      {
        initialRuntimeGameStatus: {
          isPaused: true,
          isInGameEdition: true,
          sceneName: 'Scene',
          injectedExternalLayoutName: null,
          skipCreatingInstancesFromScene: false,
          eventsBasedObjectType: null,
          eventsBasedObjectVariantName: null,
          editorId: 'scene-editor',
        },
        inGameEditorSettings: {
          theme: {
            iconButtonSelectedBackgroundColor: 'black',
            iconButtonSelectedColor: 'black',
            toolbarBackgroundColor: 'black',
            toolbarSeparatorColor: 'black',
            textColorPrimary: 'black',
          },
          isRealTime2DEditorEnabled,
        },
      }
    );
    // The scene has no resources to load, and the loading screen needs images.
    runtimeGame.loadFirstAssetsAndStartBackgroundLoading = async () => {};
    gameContainer = document.createElement('div');
    document.body.appendChild(gameContainer);
    runtimeGame.getRenderer().createStandardCanvas(gameContainer);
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
    return inGameEditor;
  };

  it('is in 3D for a scene saved in 2D when the real-time 2D editor is disabled', async () => {
    const inGameEditor = await createInGameEditorForSceneSavedIn2D({
      isRealTime2DEditorEnabled: false,
    });

    expect(inGameEditor.getEditorMode()).to.be('3d-editor');
  });

  it('is in 2D for a scene saved in 2D when the real-time 2D editor is enabled', async () => {
    const inGameEditor = await createInGameEditorForSceneSavedIn2D({
      isRealTime2DEditorEnabled: true,
    });

    expect(inGameEditor.getEditorMode()).to.be('2d-editor');
  });

  it('keeps the 2D plane in front of the far plane of the camera when zoomed out in the 2D editor', async () => {
    const inGameEditor = await createInGameEditorForSceneSavedIn2D({
      isRealTime2DEditorEnabled: true,
    });
    const threeCamera = inGameEditor
      .getCurrentScene()
      ?.getLayer('')
      .getRenderer()
      .getThreeCamera();
    if (!threeCamera) throw new Error('The layer has no 3D camera.');

    // Like a whole big level seen at once.
    inGameEditor.zoomToFitArea(
      { minX: 0, minY: 0, minZ: 0, maxX: 40000, maxY: 40000, maxZ: 0 },
      { minX: 0, minY: 0, maxX: 1, maxY: 1 },
      0
    );
    inGameEditor.updateAndRender();

    // The 2D plane is at Z = 0.
    expect(threeCamera.position.z).to.be.greaterThan(10000 / 100);
    expect(threeCamera.position.z).to.be.lessThan(threeCamera.far);

    inGameEditor.updateInstancesEditorSettings({
      ...sceneSavedIn2DData.uiSettings,
      editorMode: '3d-editor',
    });
    inGameEditor.updateAndRender();

    // The 3D editor shows the scene like the game: far plane of the layer.
    expect(threeCamera.far).to.be(10000 / 100);
  });

  it('applies the hot reloaded near plane, far plane and field of view of a layer in the 3D editor', async () => {
    const inGameEditor = await createInGameEditorForSceneSavedIn2D({
      isRealTime2DEditorEnabled: false,
    });
    const runtimeScene = inGameEditor.getCurrentScene();
    if (!runtimeScene) throw new Error('No scene is edited.');
    const layerRenderer = runtimeScene.getLayer('').getRenderer();
    const threeCamera = layerRenderer.getThreeCamera();
    if (!(threeCamera instanceof THREE.PerspectiveCamera))
      throw new Error('The layer has no perspective camera.');
    const oldLayersData = sceneSavedIn2DData.layers.map((layerData) => ({
      ...layerData,
    }));

    new gdjs.HotReloader(
      inGameEditor.getRuntimeGame()
    ).hotReloadRuntimeSceneLayers(
      [
        {
          ...oldLayersData[0],
          camera3DNearPlaneDistance: 5,
          camera3DFarPlaneDistance: 2000,
          camera3DFieldOfView: 60,
        },
      ],
      oldLayersData,
      runtimeScene
    );
    inGameEditor.updateAndRender();

    expect(threeCamera.near).to.be(5 / 100);
    expect(threeCamera.far).to.be(2000 / 100);
    expect(threeCamera.fov).to.be(60);

    // Like a change of the scene 3D world scale.
    layerRenderer.updateWorldScale();
    inGameEditor.updateAndRender();

    expect(threeCamera.near).to.be(5 / 100);
    expect(threeCamera.far).to.be(2000 / 100);
  });
});
