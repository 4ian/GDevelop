// @ts-check

describe('Preparation of the 3D objects of a scene before showing it', () => {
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
   * Start a scene creating cubes, out of the screen, in its first frame.
   * @param {{prepare3DRendering?: boolean, cubesCount: number, drawingDuration?: number}} options
   */
  const startScene = async ({
    prepare3DRendering,
    cubesCount,
    drawingDuration,
  }) => {
    const game = gdjs.getPixiRuntimeGame({ layouts: [createSceneWithSun()] });
    startedGame = game;
    const { loadingScreen } = game._data.properties;
    loadingScreen.prepare3DRendering = prepare3DRendering;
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
      if (counts.steps > 1) return;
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

  /** @param {gdjs.RuntimeGame} game */
  const playFrame = (game) => {
    // Like the game loop does.
    if (!game._prepareSceneIfNeeded(16)) game.getSceneStack().step(16);
  };

  it('draws all the objects once during the first frame', async () => {
    const { game, cubes, counts } = await startScene({
      prepare3DRendering: true,
      cubesCount: 50,
    });
    playFrame(game);
    expect(counts).to.eql({ steps: 1, drawnCubes: 50 });
    expect(game._scenePreparation).to.be(null);

    // The cubes are not drawn anymore as they are out of the screen.
    playFrame(game);
    expect(counts).to.eql({ steps: 2, drawnCubes: 50 });
    for (const cube of cubes) {
      expect(cube.layers.mask).to.be(1);
      expect(cube.frustumCulled).to.be(true);
    }
  });

  it('displays a loading screen when it takes time, without running events', async () => {
    const { game, counts } = await startScene({
      prepare3DRendering: true,
      cubesCount: 4,
      drawingDuration: 60,
    });
    // The loading screen is displayed after 100 ms, then updated for each cube.
    for (const drawnCubes of [2, 3]) {
      playFrame(game);
      expect(counts).to.eql({ steps: 1, drawnCubes });
      const { _scenePreparation } = game;
      if (!_scenePreparation) throw new Error('It should not be finished.');
      expect(_scenePreparation.loadingScreen).not.to.be(null);
      expect(_scenePreparation.preparation.getProgress()).to.be(drawnCubes / 4);
    }

    playFrame(game);
    expect(counts).to.eql({ steps: 1, drawnCubes: 4 });
    expect(game._scenePreparation).to.be(null);
    playFrame(game);
    expect(counts.steps).to.be(2);
  });

  it('stops when the game is paused', async () => {
    const { game, counts } = await startScene({
      prepare3DRendering: true,
      cubesCount: 4,
      drawingDuration: 60,
    });
    playFrame(game);
    expect(game._scenePreparation).not.to.be(null);
    game.pause(true);
    expect(game._scenePreparation).to.be(null);

    game.pause(false);
    playFrame(game);
    expect(counts).to.eql({ steps: 2, drawnCubes: 2 });
  });

  it('is disabled for games saved without the setting', async () => {
    const { game, counts } = await startScene({ cubesCount: 5 });
    playFrame(game);
    playFrame(game);
    expect(counts).to.eql({ steps: 2, drawnCubes: 0 });
  });
});
