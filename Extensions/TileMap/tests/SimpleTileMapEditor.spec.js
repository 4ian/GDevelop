// @ts-check

describe('gdjs.SimpleTileMapEditor', function () {
  /** @type {gdjs.RuntimeGame | null} */
  let runtimeGame = null;
  /** @type {HTMLDivElement | null} */
  let gameContainer = null;
  /** @type {((editor: gdjs.InGameEditor) => void) | null} */
  let tileMapEditorCallback = null;

  afterEach(() => {
    if (tileMapEditorCallback) gdjs._unregisterCallback(tileMapEditorCallback);
    if (runtimeGame) runtimeGame.dispose(true);
    if (gameContainer) gameContainer.remove();
    tileMapEditorCallback = null;
    runtimeGame = null;
    gameContainer = null;
  });

  const atlasImage = 'base/GDJS/tests/tests-utils/assets/64x64.jpg';

  /** @type {ObjectData & gdjs.SimpleTileMapObjectDataType} */
  const tileMapObjectData = {
    name: 'TileMap',
    type: 'TileMap::SimpleTileMap',
    variables: [],
    behaviors: [],
    effects: [],
    content: {
      atlasImage,
      rowCount: 2,
      columnCount: 2,
      tileSize: 32,
      tilesWithHitBox: '',
    },
  };

  /** @type {InstanceData} */
  const tileMapInstanceData = {
    name: 'TileMap',
    persistentUuid: 'tile-map-1',
    x: 100,
    y: 100,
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
    stringProperties: [
      {
        name: 'tilemap',
        value: JSON.stringify({
          tileWidth: 32,
          tileHeight: 32,
          dimX: 2,
          dimY: 1,
          layers: [{ id: 0, alpha: 1, tiles: [[0, 1]] }],
        }),
      },
    ],
    initialVariables: [],
  };

  /** @type {InstanceData} */
  const emptyTileMapInstanceData = {
    ...tileMapInstanceData,
    persistentUuid: 'empty-tile-map-1',
    // At the center of the game area, as an empty tile map is a single tile.
    x: 400 - 16,
    y: 300 - 16,
    stringProperties: [],
  };

  /** @type {LayoutData} */
  const sceneData = {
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
    usedResources: [{ name: atlasImage }],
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
    objects: [tileMapObjectData],
    instances: [tileMapInstanceData],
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
  };

  /** @param {gdjs.InGameEditor} inGameEditor */
  const reloadScene = (inGameEditor) =>
    inGameEditor.switchToSceneOrVariant(
      'scene-editor',
      'Scene',
      null,
      null,
      null,
      null
    );

  /**
   * Create an editor of a scene with tile maps, and the tile map editor,
   * with the non-empty tile map selected.
   * @param {{instances?: Array<InstanceData>}} options
   */
  const createTileMapEditor = async ({
    instances = [tileMapInstanceData],
  } = {}) => {
    runtimeGame = new gdjs.RuntimeGame(
      gdjs.createProjectData({
        layouts: [{ ...sceneData, instances }],
        resources: {
          resources: [
            {
              kind: 'image',
              name: atlasImage,
              metadata: '',
              file: atlasImage,
              userAdded: true,
            },
          ],
        },
      }),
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
      }
    );
    // The loading screen needs images: only the atlas is loaded.
    runtimeGame.loadFirstAssetsAndStartBackgroundLoading = async () => {};
    await runtimeGame._resourcesLoader.loadResources([atlasImage], () => {});
    gameContainer = document.createElement('div');
    document.body.appendChild(gameContainer);
    runtimeGame.getRenderer().createStandardCanvas(gameContainer);
    const inGameEditor = runtimeGame.getInGameEditor();
    if (!inGameEditor) throw new Error('The game has no in-game editor.');
    await reloadScene(inGameEditor);

    const tileMapEditor = new gdjs.SimpleTileMapEditor(inGameEditor);
    tileMapEditorCallback =
      gdjs.callbacksInGameEditorPostStep[
        gdjs.callbacksInGameEditorPostStep.length - 1
      ];
    inGameEditor.zoomToInitialPosition({ minX: 0, minY: 0, maxX: 1, maxY: 1 });
    inGameEditor.setSelectedObjects([tileMapInstanceData.persistentUuid]);
    inGameEditor.updateAndRender();
    return { inGameEditor, tileMapEditor };
  };

  /** @param {gdjs.InGameEditor} inGameEditor */
  const getTileMapObject = (inGameEditor) => {
    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('No edited scene.');
    return editedInstanceContainer.getObjects('TileMap')[0];
  };

  it('keeps its tool on the tile map recreated by a reload of the scene', async () => {
    const { inGameEditor, tileMapEditor } = await createTileMapEditor();
    tileMapEditor.switchToRectangle();
    inGameEditor.updateAndRender();
    /** @type {unknown[]} */
    const reportedErrors = [];
    inGameEditor.getRuntimeGame().reportInGameEditorExtensionError = (
      error
    ) => {
      reportedErrors.push(error);
    };

    await reloadScene(inGameEditor);
    inGameEditor.updateAndRender();

    expect(reportedErrors).to.eql([]);
    expect(tileMapEditor.object).to.be(getTileMapObject(inGameEditor));
    expect(tileMapEditor.isCursorVisible).to.be(true);
    tileMapEditor.switchToEraser();
    expect(tileMapEditor.isCursorVisible).to.be(true);
  });

  it('can switch tool after its tile map is deleted', async () => {
    const { inGameEditor, tileMapEditor } = await createTileMapEditor();
    tileMapEditor.switchToRectangle();
    inGameEditor.updateAndRender();

    inGameEditor.deleteSelection();
    inGameEditor.updateAndRender();

    expect(tileMapEditor.object).to.be(null);
    expect(tileMapEditor.isCursorVisible).to.be(false);
    tileMapEditor.switchToEraser();
    expect(tileMapEditor.isCursorVisible).to.be(true);
  });

  it('selects an empty tile map when its placeholder is clicked', async () => {
    const { inGameEditor } = await createTileMapEditor({
      instances: [emptyTileMapInstanceData],
    });
    const runtimeGame = inGameEditor.getRuntimeGame();
    const inputManager = runtimeGame.getInputManager();
    /** @param {gdjs.InGameEditor} inGameEditor */
    const runFrame = (inGameEditor) => {
      inGameEditor.updateAndRender();
      inputManager.onFrameEnded();
    };
    runFrame(inGameEditor);

    // On the placeholder text, but outside of the single tile.
    inputManager.onMouseMove(
      runtimeGame.getGameResolutionWidth() / 2 + 60,
      runtimeGame.getGameResolutionHeight() / 2
    );
    runFrame(inGameEditor);
    inputManager.onMouseButtonPressed(0);
    runFrame(inGameEditor);
    inputManager.onMouseButtonReleased(0);
    runFrame(inGameEditor);

    expect(
      inGameEditor.getSelectedObjects().map((object) => object.persistentUuid)
    ).to.eql([emptyTileMapInstanceData.persistentUuid]);
  });
});
