// @ts-check

describe('Warm-up of a scene before showing it', () => {
  const originalNow = performance.now;
  let time = 0;
  /** @type {gdjs.RuntimeGame | null} */
  let startedGame = null;
  beforeEach(() => {
    time = 1000;
    performance.now = () => time;
  });
  afterEach(() => {
    if (startedGame) startedGame.dispose(true);
    startedGame = null;
    performance.now = originalNow;
  });

  /** @returns {LayoutData} */
  const createSceneWithSun = () => ({
    r: 0,
    v: 0,
    b: 0,
    mangledName: 'Scene',
    name: 'Scene',
    objects: [],
    objectsGroups: [],
    renderer3DWorldScale: 1,
    layers: [
      {
        name: '',
        renderingType: '3d',
        visibility: true,
        cameras: [],
        effects: [
          {
            name: 'Sun',
            effectType: 'Scene3D::DirectionalLight',
            stringParameters: {
              shadowQuality: 'low',
              shadowRenderingMode: 'fittedToCameraView',
            },
            booleanParameters: { isCastingShadow: true },
            doubleParameters: {
              shadowDistance: 300,
              distantShadowDistance: 9000,
            },
          },
        ],
        ambientLightColorR: 0,
        ambientLightColorG: 0,
        ambientLightColorB: 0,
        isLightingLayer: false,
        followBaseLayerCamera: false,
      },
    ],
    instances: [],
    behaviorsSharedData: [],
    stopSoundsOnStartup: false,
    title: '',
    variables: [],
    usedResources: [],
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
  });

  /**
   * Start a scene creating cubes, out of the screen, in its second
   * frame: like the objects that are only complete after a first one.
   * @param {{warmUpScenes?: boolean, cubesCount: number, drawingDuration?: number}} options
   */
  const startScene = async ({ warmUpScenes, cubesCount, drawingDuration }) => {
    const game = gdjs.getPixiRuntimeGame({ layouts: [createSceneWithSun()] });
    startedGame = game;
    const { loadingScreen } = game._data.properties;
    loadingScreen.warmUpScenes = warmUpScenes;
    // The logo is not included in the tests.
    loadingScreen.showGDevelopSplash = false;
    game.getRenderer().createStandardCanvas(document.createElement('div'));
    await game.getResourceLoader().loadAllResources(() => {});
    const scene = game.getSceneStack().push('Scene');
    if (!scene) throw new Error('The scene should be started.');

    /** @type {THREE.Mesh[]} */
    const cubes = [];
    const counts = { steps: 0, drawnCubes: 0 };
    scene._eventsFunction = () => {
      counts.steps++;
      if (counts.steps !== 2) return;
      const layerRenderer = scene.getLayer('').getRenderer();
      for (let i = 0; i < cubesCount; i++) {
        const cube = new THREE.Mesh(
          new THREE.BoxGeometry(10, 10, 10),
          new THREE.MeshStandardMaterial()
        );
        cube.position.set(100000, 0, 0);
        cube.onBeforeRender = () => {
          counts.drawnCubes++;
          time += drawingDuration || 0;
        };
        cubes.push(cube);
        layerRenderer.add3DRendererObject(cube);
      }
    };
    return { game, scene, cubes, counts };
  };

  const waitForLoadingScreenUnload = () =>
    new Promise((resolve) => setTimeout(resolve, 0));

  /** @param {gdjs.RuntimeGame} game */
  const playFrame = (game) => {
    // Like the game loop does.
    if (!game._warmUpCurrentSceneIfNeeded(16)) game.getSceneStack().step(16);
  };

  /** @param {gdjs.RuntimeGame} game */
  const playHiddenFrames = (game) => {
    playFrame(game);
    playFrame(game);
  };

  /**
   * @param {gdjs.RuntimeGame} game
   * @returns {string} The color of the pixel at the center of the canvas.
   */
  const getCanvasColor = (game) => {
    const canvas = game.getRenderer().getCanvas();
    const copy = document.createElement('canvas');
    const context = copy.getContext('2d');
    if (!canvas || !context) throw new Error('There is no canvas.');
    copy.width = canvas.width;
    copy.height = canvas.height;
    context.drawImage(canvas, 0, 0);
    return Array.from(
      context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data
    ).join(';');
  };

  it('draws all the objects once before showing the scene', async () => {
    const { game, cubes, counts } = await startScene({
      warmUpScenes: true,
      cubesCount: 50,
    });
    playHiddenFrames(game);
    expect(counts).to.eql({ steps: 2, drawnCubes: 0 });
    playFrame(game);
    expect(counts).to.eql({ steps: 2, drawnCubes: 50 });
    // It was fast.
    expect(game._displayedLoadingScreen).to.be(null);

    // The cubes are not drawn anymore as they are out of the screen.
    playFrame(game);
    expect(counts).to.eql({ steps: 3, drawnCubes: 50 });
    for (const cube of cubes) {
      expect(cube.layers.mask).to.be(1);
      expect(cube.frustumCulled).to.be(true);
    }
  });

  it('displays a loading screen when it takes time, without running events', async () => {
    const { game, counts } = await startScene({
      warmUpScenes: true,
      cubesCount: 4,
      drawingDuration: 60,
    });
    /** @type {number[]} */
    const percents = [];
    playHiddenFrames(game);
    // The loading screen is displayed after 100 ms, then updated for each cube.
    for (const drawnCubes of [2, 3]) {
      playFrame(game);
      expect(counts).to.eql({ steps: 2, drawnCubes });
      const { _displayedLoadingScreen } = game;
      if (!(_displayedLoadingScreen instanceof gdjs.LoadingScreenRenderer)) {
        throw new Error('The loading screen should be displayed.');
      }
      percents.push(_displayedLoadingScreen._progressPercent);
    }
    expect(percents).to.eql([90, 95]);

    playFrame(game);
    expect(counts).to.eql({ steps: 2, drawnCubes: 4 });
    await waitForLoadingScreenUnload();
    expect(game._displayedLoadingScreen).to.be(null);
    playFrame(game);
    expect(counts.steps).to.be(3);
  });

  it('keeps the loading screen of the assets until the scene is warmed up', async () => {
    const { game, counts } = await startScene({
      warmUpScenes: true,
      cubesCount: 4,
      drawingDuration: 60,
    });
    await game.loadSceneAssets('Scene');
    const loadingScreen = game._displayedLoadingScreen;
    if (!(loadingScreen instanceof gdjs.LoadingScreenRenderer)) {
      throw new Error('The loading screen should be displayed.');
    }
    playHiddenFrames(game);
    expect(game._displayedLoadingScreen).to.be(loadingScreen);
    for (let i = 0; i < 3; i++) {
      playFrame(game);
      expect(game._displayedLoadingScreen).to.be(loadingScreen);
      expect(loadingScreen._progressPercent).to.be(85 + 5 * i);
    }
    playFrame(game);
    await waitForLoadingScreenUnload();
    expect(game._displayedLoadingScreen).to.be(null);
    expect(counts).to.eql({ steps: 2, drawnCubes: 4 });

    // The assets are loaded again by a hot-reload: the scene is already started.
    await game.loadSceneAssets('Scene');
    expect(game._displayedLoadingScreen).not.to.be(null);
    playFrame(game);
    await waitForLoadingScreenUnload();
    expect(game._displayedLoadingScreen).to.be(null);
    playFrame(game);
    expect(counts.steps).to.be(3);
  });

  it('does not change what is displayed on the canvas', async () => {
    const { game, scene, counts } = await startScene({
      warmUpScenes: true,
      cubesCount: 4,
      drawingDuration: 60,
    });
    const threeRenderer = game.getRenderer().getThreeRenderer();
    if (!threeRenderer) throw new Error('There is no 3D renderer.');
    threeRenderer.setClearColor('#00ff00', 1);
    threeRenderer.clear();
    expect(getCanvasColor(game)).to.be('0;255;0;255');

    scene.setBackgroundColor(255, 0, 0);
    scene.renderAndStep(16, { skipDrawing: true });
    scene.renderAndStep(16, { skipDrawing: true });
    const warmUp = new gdjs.SceneWarmUp(
      scene.getRenderer().createWarmUpTasks()
    );
    expect(warmUp.getProgress()).to.be(0);
    warmUp.run(10000);
    expect(counts.drawnCubes).to.be(4);
    expect(warmUp.getProgress()).to.be(1);
    expect(getCanvasColor(game)).to.be('0;255;0;255');

    scene.render();
    expect(getCanvasColor(game)).to.be('255;0;0;255');
  });

  it('uses the loading indicator of the in-game editor', async () => {
    const game = new gdjs.RuntimeGame(
      gdjs.createProjectData({ layouts: [createSceneWithSun()] }),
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
          isRealTime2DEditorEnabled: false,
        },
      }
    );
    startedGame = game;
    game._data.properties.loadingScreen.warmUpScenes = true;
    game.getRenderer().createStandardCanvas(document.createElement('div'));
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
    const scene = inGameEditor.getCurrentScene();
    if (!scene) throw new Error('The scene should be edited.');
    let drawnCubesCount = 0;
    for (let i = 0; i < 4; i++) {
      const cube = new THREE.Mesh(
        new THREE.BoxGeometry(10, 10, 10),
        new THREE.MeshStandardMaterial()
      );
      cube.position.set(100000, 0, 0);
      cube.onBeforeRender = () => {
        drawnCubesCount++;
        time += 60;
      };
      scene.getLayer('').getRenderer().add3DRendererObject(cube);
    }

    expect(
      game._displayedLoadingScreen instanceof gdjs.InGameEditor.LoadingIndicator
    ).to.be(true);
    playHiddenFrames(game);
    expect(drawnCubesCount).to.be(0);
    expect(game._warmUpCurrentSceneIfNeeded(16)).to.be(true);
    expect(drawnCubesCount).to.be(2);
    expect(
      game._displayedLoadingScreen instanceof gdjs.InGameEditor.LoadingIndicator
    ).to.be(true);
    expect(game._warmUpCurrentSceneIfNeeded(16)).to.be(true);
    expect(drawnCubesCount).to.be(4);
    // The objects of the editor itself (like the grid) are drawn too.
    expect(game._warmUpCurrentSceneIfNeeded(16)).to.be(true);
    await waitForLoadingScreenUnload();
    expect(game._displayedLoadingScreen).to.be(null);
    expect(game._warmUpCurrentSceneIfNeeded(16)).to.be(false);
  });

  it('stops when the game is paused', async () => {
    const { game, counts } = await startScene({
      warmUpScenes: true,
      cubesCount: 4,
      drawingDuration: 60,
    });
    playHiddenFrames(game);
    playFrame(game);
    expect(game._displayedLoadingScreen).not.to.be(null);
    game.pause(true);
    await waitForLoadingScreenUnload();
    expect(game._displayedLoadingScreen).to.be(null);

    game.pause(false);
    playFrame(game);
    expect(counts).to.eql({ steps: 3, drawnCubes: 2 });
  });

  it('is disabled for games saved without the setting', async () => {
    const { game, counts } = await startScene({ cubesCount: 5 });
    playFrame(game);
    playFrame(game);
    expect(counts).to.eql({ steps: 2, drawnCubes: 0 });
  });

  it('starts the captures and the session once the scene is shown', async () => {
    const { game } = await startScene({
      warmUpScenes: true,
      cubesCount: 0,
    });
    /** @type {((elapsedTime: number) => boolean) | null} */
    let gameLoop = null;
    game.getRenderer().startGameLoop = (callback) => {
      gameLoop = callback;
    };
    let captureSetupsCount = 0;
    const captureManager = new gdjs.CaptureManager(game, {});
    captureManager.setupCaptureOptions = () => {
      captureSetupsCount++;
    };
    game._captureManager = captureManager;
    game.startGameLoop();
    const playGameLoopFrame = () => {
      if (!gameLoop) throw new Error('The game loop should be started.');
      gameLoop(16);
    };

    // 2 hidden frames, and the warm-up tasks.
    for (let i = 0; i < 3; i++) {
      playGameLoopFrame();
      expect(captureSetupsCount).to.be(0);
      expect(game._firstSceneStartTime).to.be(null);
      expect(game._loadingDurationInSeconds).to.be(null);
    }
    time = 5000;
    for (let i = 0; i < 2; i++) {
      playGameLoopFrame();
      expect(captureSetupsCount).to.be(1);
      expect(game._firstSceneStartTime).not.to.be(null);
      expect(game._loadingDurationInSeconds).to.be(5);
    }
  });

  it('does not take a screenshot of a loading screen', async () => {
    const { game } = await startScene({ cubesCount: 0 });
    const captureManager = new gdjs.CaptureManager(game, {
      screenshots: [
        { delayTimeInSeconds: 3000, signedUrl: 'url', publicUrl: '' },
      ],
    });
    let screenshotsCount = 0;
    captureManager.takeAndUploadScreenshot = async () => {
      screenshotsCount++;
    };
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      captureManager.setupCaptureOptions(/* isPreview= */ true);
      game._displayedLoadingScreen = new gdjs.LoadingScreenRenderer(
        game.getRenderer(),
        game.getImageManager(),
        game._data.properties.loadingScreen,
        false,
        false
      );
      clock.tick(4000);
      expect(screenshotsCount).to.be(0);
      game._displayedLoadingScreen = null;
      clock.tick(100);
      expect(screenshotsCount).to.be(1);
      clock.tick(5000);
      expect(screenshotsCount).to.be(1);
    } finally {
      clock.restore();
    }
  });

  it('does not delay the scenes of games without a 3D renderer', async () => {
    const { game, scene } = await startScene({
      warmUpScenes: true,
      cubesCount: 0,
    });
    game.getRenderer().getThreeRenderer = () => null;
    expect(game._warmUpCurrentSceneIfNeeded(16)).to.be(false);
    expect(scene.getTimeManager().getTimeFromStart()).to.be(0);
  });
});
