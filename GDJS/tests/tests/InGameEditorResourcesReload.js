// @ts-check

describe('gdjs.InGameEditor while resources are reloaded', function () {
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

  /** @type {ResourcesData} */
  const resources = {
    resources: [
      {
        kind: 'image',
        name: 'Image',
        metadata: '',
        file: 'base/GDJS/tests/tests-utils/assets/64x64.jpg',
        userAdded: true,
      },
    ],
  };

  /** @type {gdjs.SpriteObjectData} */
  const spriteObjectData = {
    name: 'Sprite',
    type: 'Sprite',
    variables: [],
    behaviors: [],
    effects: [],
    updateIfNotVisible: false,
    animations: [
      {
        name: 'animation',
        useMultipleDirections: false,
        directions: [
          {
            sprites: [
              {
                image: 'Image',
                originPoint: { name: 'Origin', x: 0, y: 0 },
                centerPoint: { name: 'Center', x: 32, y: 32, automatic: true },
                points: [],
                hasCustomCollisionMask: false,
                customCollisionMask: [],
              },
            ],
            timeBetweenFrames: 0,
            looping: false,
          },
        ],
      },
    ],
  };

  /** @returns {LayoutData} */
  const createSceneData = () => ({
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
    usedResources: [{ name: 'Image' }],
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
    objects: [spriteObjectData],
    instances: [
      {
        name: 'Sprite',
        persistentUuid: 'Sprite-1',
        // Center of the default 800x600 game area.
        x: 368,
        y: 268,
        z: 0,
        angle: 0,
        rotationX: 0,
        rotationY: 0,
        layer: '',
        zOrder: 0,
        customSize: false,
        width: 0,
        height: 0,
        locked: false,
        numberProperties: [],
        stringProperties: [],
        initialVariables: [],
      },
    ],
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

  /** @param {gdjs.InGameEditor} inGameEditor */
  const runFrame = (inGameEditor) => {
    inGameEditor.updateAndRender();
    inGameEditor.getRuntimeGame().getInputManager().onFrameEnded();
  };

  it('hovers the scene without reading the textures being reloaded', async () => {
    const projectData = gdjs.createProjectData({
      layouts: [createSceneData()],
      resources,
    });
    runtimeGame = new gdjs.RuntimeGame(projectData, {
      initialRuntimeGameStatus: runtimeGameStatus,
      inGameEditorSettings: {
        theme: {
          iconButtonSelectedBackgroundColor: 'black',
          iconButtonSelectedColor: 'black',
          toolbarBackgroundColor: 'black',
          toolbarSeparatorColor: 'black',
          textColorPrimary: 'black',
        },
        isRealTime2DEditorEnabled: true,
      },
    });
    const game = runtimeGame;
    let shouldWaitForAssets = false;
    /** @type {() => void} */
    let finishLoadingAssets = () => {};
    game.loadFirstAssetsAndStartBackgroundLoading = async () => {
      if (shouldWaitForAssets) {
        shouldWaitForAssets = false;
        // Wait like a reload of the scene assets from the network.
        await new Promise((resolve) => {
          finishLoadingAssets = () => resolve(undefined);
        });
      }
      await game.getImageManager().loadResource('Image');
    };
    gameContainer = document.createElement('div');
    document.body.appendChild(gameContainer);
    game.getRenderer().createStandardCanvas(gameContainer);
    const inGameEditor = game.getInGameEditor();
    if (!inGameEditor) throw new Error('The game has no in-game editor.');
    await inGameEditor.switchToSceneOrVariant(
      'scene-editor',
      'Scene',
      null,
      null,
      null,
      null
    );
    inGameEditor.zoomToInitialPosition({ minX: 0, minY: 0, maxX: 1, maxY: 1 });
    const inputManager = game.getInputManager();
    inputManager.onMouseMove(
      game.getGameResolutionWidth() / 2,
      game.getGameResolutionHeight() / 2
    );
    runFrame(inGameEditor);
    inputManager.onMouseButtonPressed(0);
    runFrame(inGameEditor);
    inputManager.onMouseButtonReleased(0);
    runFrame(inGameEditor);
    expect(
      inGameEditor.getSelectedObjects().map((object) => object.getName())
    ).to.eql(['Sprite']);

    // Like the IDE does when the images used by an object changed.
    shouldWaitForAssets = true;
    const hotReloader = new gdjs.HotReloader(game);
    const hotReloadDone = hotReloader.hotReload({
      shouldReloadResources: true,
      projectData: gdjs.createProjectData({
        layouts: [createSceneData()],
        resources,
      }),
      runtimeGameOptions: { initialRuntimeGameStatus: runtimeGameStatus },
    });
    // Let the hot-reload start and wait for the assets.
    await new Promise((resolve) => setTimeout(resolve, 50));

    // The game loop keeps running the editor in the meantime.
    runFrame(inGameEditor);
    runFrame(inGameEditor);

    finishLoadingAssets();
    await hotReloadDone;
    runFrame(inGameEditor);
    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('No scene is edited.');
    expect(editedInstanceContainer.getInstancesOf('Sprite').length).to.be(1);
    expect(
      inGameEditor.getSelectedObjects().map((object) => object.getName())
    ).to.eql(['Sprite']);
  });

  it('shows a loading indicator, instead of the loading screen, while assets are loaded', async () => {
    runtimeGame = new gdjs.RuntimeGame(
      gdjs.createProjectData({ layouts: [createSceneData()], resources }),
      { initialRuntimeGameStatus: runtimeGameStatus }
    );
    const game = runtimeGame;
    const imageManager = game.getImageManager();
    const loadImage = imageManager.loadResource.bind(imageManager);
    /** @type {() => void} */
    let finishLoadingImage = () => {};
    imageManager.loadResource = async (resourceName) => {
      await new Promise((resolve) => {
        finishLoadingImage = () => resolve(undefined);
      });
      await loadImage(resourceName);
    };
    gameContainer = document.createElement('div');
    document.body.appendChild(gameContainer);
    game.getRenderer().createStandardCanvas(gameContainer);
    const container = gameContainer;
    const isLoadingIndicatorShown = () =>
      !!container.querySelector('.InGameEditor-LoadingIndicator');

    const loading = game.loadFirstAssetsAndStartBackgroundLoading('Scene');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(isLoadingIndicatorShown()).to.be(true);

    finishLoadingImage();
    await loading;
    expect(isLoadingIndicatorShown()).to.be(false);
  });
});
