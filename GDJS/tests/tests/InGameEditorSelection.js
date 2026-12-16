// @ts-check

describe('gdjs.InGameEditor selection', function () {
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

  /** @type {ObjectData} */
  const cubeObjectData = {
    name: 'Cube',
    type: 'Scene3D::Cube3DObject',
    variables: [],
    behaviors: [],
    effects: [],
    // @ts-ignore - the content is not fully typed.
    content: { width: 100, height: 100, depth: 100 },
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
                image: '',
                originPoint: { name: 'Origin', x: 0, y: 0 },
                centerPoint: { name: 'Center', x: 50, y: 50, automatic: false },
                points: [],
                hasCustomCollisionMask: true,
                customCollisionMask: [
                  [
                    { x: 0, y: 0 },
                    { x: 100, y: 0 },
                    { x: 100, y: 100 },
                    { x: 0, y: 100 },
                  ],
                ],
              },
            ],
            timeBetweenFrames: 0,
            looping: false,
          },
        ],
      },
    ],
  };

  /**
   * @param {string} name An object of 100x100 pixels.
   * @param {{sealed?: boolean}} options
   * @returns {InstanceData}
   */
  const createInstanceDataAtCenter = (name, { sealed } = {}) => ({
    name,
    persistentUuid: name + '-1',
    // Center of the default 800x600 game area.
    x: 350,
    y: 250,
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
    sealed,
  });

  /**
   * @typedef {{editorMode?: '2d-editor' | '3d-editor', isLayerLocked?: boolean}} EditorOptions
   */

  /**
   * @param {Array<InstanceData>} instances
   * @param {EditorOptions} options
   * @returns {LayoutData}
   */
  const createSceneData = (instances, { editorMode, isLayerLocked }) => ({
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
        isLocked: isLayerLocked,
      },
    ],
    objects: [cubeObjectData, spriteObjectData],
    instances,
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
      editorMode,
    },
  });

  /**
   * Create an editor showing the game area.
   * @param {Array<InstanceData>} instances
   * @param {EditorOptions} options
   * @returns {Promise<gdjs.InGameEditor>}
   */
  const createInGameEditor = async (instances, options = {}) => {
    const projectData = gdjs.createProjectData({
      layouts: [createSceneData(instances, options)],
    });
    runtimeGame = new gdjs.RuntimeGame(projectData, {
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
        isRealTime2DEditorEnabled: options.editorMode === '2d-editor',
      },
    });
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
    inGameEditor.zoomToInitialPosition({ minX: 0, minY: 0, maxX: 1, maxY: 1 });
    runFrame(inGameEditor);
    return inGameEditor;
  };

  /** @param {gdjs.InGameEditor} inGameEditor */
  const runFrame = (inGameEditor) => {
    inGameEditor.updateAndRender();
    inGameEditor.getRuntimeGame().getInputManager().onFrameEnded();
  };

  /** @param {gdjs.InGameEditor} inGameEditor */
  const getSelectedObjectNames = (inGameEditor) =>
    inGameEditor.getSelectedObjects().map((object) => object.getName());

  it('selects the objects inside a rectangle drawn with the mouse', async () => {
    const inGameEditor = await createInGameEditor([
      createInstanceDataAtCenter('Cube'),
    ]);
    const runtimeGame = inGameEditor.getRuntimeGame();
    const inputManager = runtimeGame.getInputManager();
    const width = runtimeGame.getGameResolutionWidth();
    const height = runtimeGame.getGameResolutionHeight();

    inputManager.onMouseMove(width * 0.2, height * 0.2);
    inputManager.onMouseButtonPressed(0);
    runFrame(inGameEditor);
    inputManager.onMouseMove(width * 0.5, height * 0.5);
    runFrame(inGameEditor);
    inputManager.onMouseMove(width * 0.8, height * 0.8);
    runFrame(inGameEditor);
    inputManager.onMouseButtonReleased(0);
    runFrame(inGameEditor);

    expect(getSelectedObjectNames(inGameEditor)).to.eql(['Cube']);
  });

  /** @param {gdjs.InGameEditor} inGameEditor */
  const clickAtCenter = (inGameEditor) => {
    const runtimeGame = inGameEditor.getRuntimeGame();
    const inputManager = runtimeGame.getInputManager();
    inputManager.onMouseMove(
      runtimeGame.getGameResolutionWidth() / 2,
      runtimeGame.getGameResolutionHeight() / 2
    );
    runFrame(inGameEditor);
    inputManager.onMouseButtonPressed(0);
    runFrame(inGameEditor);
    inputManager.onMouseButtonReleased(0);
    runFrame(inGameEditor);
  };

  ['Cube', 'Sprite'].forEach((objectName) => {
    it(`selects the ${objectName} clicked`, async () => {
      const inGameEditor = await createInGameEditor([
        createInstanceDataAtCenter(objectName),
      ]);

      clickAtCenter(inGameEditor);

      expect(getSelectedObjectNames(inGameEditor)).to.eql([objectName]);
    });
  });

  it('selects the 2D object clicked over a sealed 3D object', async () => {
    const inGameEditor = await createInGameEditor([
      createInstanceDataAtCenter('Cube', { sealed: true }),
      createInstanceDataAtCenter('Sprite'),
    ]);

    clickAtCenter(inGameEditor);

    expect(getSelectedObjectNames(inGameEditor)).to.eql(['Sprite']);
  });

  /**
   * Drag from the center of the game area, without selecting anything first.
   * @param {gdjs.InGameEditor} inGameEditor
   */
  const dragFromCenter = (inGameEditor) => {
    const runtimeGame = inGameEditor.getRuntimeGame();
    const inputManager = runtimeGame.getInputManager();
    const centerX = runtimeGame.getGameResolutionWidth() / 2;
    const centerY = runtimeGame.getGameResolutionHeight() / 2;
    inputManager.onMouseMove(centerX, centerY);
    runFrame(inGameEditor);
    inputManager.onMouseButtonPressed(0);
    runFrame(inGameEditor);
    inputManager.onMouseMove(centerX + 100, centerY + 100);
    runFrame(inGameEditor);
    inputManager.onMouseButtonReleased(0);
    runFrame(inGameEditor);
  };

  /** @param {gdjs.InGameEditor} inGameEditor */
  const getSpriteX = (inGameEditor) => {
    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('No scene is edited.');
    return editedInstanceContainer.getObjects('Sprite')[0].getX();
  };

  it('moves the 2D object dragged in the 2D editor', async () => {
    const inGameEditor = await createInGameEditor(
      [createInstanceDataAtCenter('Sprite')],
      { editorMode: '2d-editor' }
    );

    dragFromCenter(inGameEditor);

    expect(getSpriteX(inGameEditor)).to.be.greaterThan(350);
  });

  it('moves no 2D object of a locked layer dragged in the 2D editor', async () => {
    const inGameEditor = await createInGameEditor(
      [createInstanceDataAtCenter('Sprite')],
      { editorMode: '2d-editor', isLayerLocked: true }
    );

    dragFromCenter(inGameEditor);

    expect(getSpriteX(inGameEditor)).to.be(350);
    expect(getSelectedObjectNames(inGameEditor)).to.eql([]);
  });

  it('selects the object dragged in from the objects list', async () => {
    const inGameEditor = await createInGameEditor(
      [createInstanceDataAtCenter('Sprite')],
      { editorMode: '2d-editor' }
    );
    clickAtCenter(inGameEditor);

    for (const dropped of [false, true]) {
      inGameEditor.dragNewInstance({
        name: 'Cube',
        dropped,
        isAltPressed: false,
      });
      runFrame(inGameEditor);
    }

    expect(getSelectedObjectNames(inGameEditor)).to.eql(['Cube']);
  });

  it('shows the 3D selection box of an object selected in the 2D editor after switching to the 3D editor', async () => {
    const inGameEditor = await createInGameEditor(
      [createInstanceDataAtCenter('Cube')],
      { editorMode: '2d-editor' }
    );
    clickAtCenter(inGameEditor);

    // Move the cursor away from the cube to not hover it.
    inGameEditor.getRuntimeGame().getInputManager().onMouseMove(0, 0);
    runFrame(inGameEditor);
    const sceneData = createSceneData([], { editorMode: '3d-editor' });
    inGameEditor.updateInstancesEditorSettings(sceneData.uiSettings);
    runFrame(inGameEditor);

    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('No scene is edited.');
    const cube3DObject = editedInstanceContainer
      .getObjects('Cube')[0]
      .get3DRendererObject();
    const threeGroup = editedInstanceContainer
      .getLayer('')
      .getRenderer()
      .getThreeGroup();
    if (!threeGroup) throw new Error('The layer has no 3D rendering.');
    let cubeBoxes3DCount = 0;
    let boxes2DCount = 0;
    threeGroup.traverse((object3D) => {
      if (
        object3D instanceof THREE.BoxHelper &&
        object3D.object === cube3DObject
      ) {
        cubeBoxes3DCount++;
      }
      if (object3D instanceof gdjs.InGameEditor.ThreeSquare) boxes2DCount++;
    });
    expect(cubeBoxes3DCount).to.be(1);
    expect(boxes2DCount).to.be(0);
  });

  it('adds no placeholder when an object unknown to the game is dragged in', async () => {
    const inGameEditor = await createInGameEditor(
      [createInstanceDataAtCenter('Sprite')],
      { editorMode: '2d-editor' }
    );

    // Like an object just created or renamed in the editor, before the game
    // is reloaded with it.
    for (const dropped of [false, true]) {
      inGameEditor.dragNewInstance({
        name: 'NotReloadedYet',
        dropped,
        isAltPressed: false,
      });
      runFrame(inGameEditor);
    }

    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('No scene is edited.');
    expect(
      editedInstanceContainer
        .getAdhocListOfAllInstances()
        .map((object) => object.getName())
    ).to.eql(['Sprite']);
  });
});
