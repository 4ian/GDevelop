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
   * @param {{sealed?: boolean, layer?: string}} options
   * @returns {InstanceData}
   */
  const createInstanceDataAtCenter = (name, { sealed, layer = '' } = {}) => ({
    name,
    persistentUuid: name + '-1',
    // Center of the default 800x600 game area.
    x: 350,
    y: 250,
    z: 0,
    angle: 0,
    rotationX: 0,
    rotationY: 0,
    layer,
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
      {
        name: 'UI',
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
        isLocked: false,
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

  for (const editorMode of /** @type {const} */ (['2d-editor', '3d-editor'])) {
    it(`selects the 2D object of a layer above a 3D object in the ${editorMode}`, async () => {
      const inGameEditor = await createInGameEditor(
        [
          createInstanceDataAtCenter('Cube'),
          createInstanceDataAtCenter('Sprite', { layer: 'UI' }),
        ],
        { editorMode }
      );

      clickAtCenter(inGameEditor);

      expect(getSelectedObjectNames(inGameEditor)).to.eql(['Sprite']);
    });
  }

  it('selects the 3D object over a 2D object of the same layer', async () => {
    const inGameEditor = await createInGameEditor([
      createInstanceDataAtCenter('Cube'),
      createInstanceDataAtCenter('Sprite'),
    ]);

    clickAtCenter(inGameEditor);

    expect(getSelectedObjectNames(inGameEditor)).to.eql(['Cube']);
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

  it('draws the 3D selection box over transparent objects', async () => {
    const inGameEditor = await createInGameEditor([
      createInstanceDataAtCenter('Cube'),
    ]);
    clickAtCenter(inGameEditor);
    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('No scene is edited.');
    const threeGroup = editedInstanceContainer
      .getLayer('')
      .getRenderer()
      .getThreeGroup();
    if (!threeGroup) throw new Error('The layer has no 3D rendering.');

    /** @type {Array<string>} */
    const drawnObjects = [];
    // Like a road with soft edges or water.
    const transparentMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1000, 1000, 1),
      new THREE.MeshBasicMaterial({ transparent: true })
    );
    transparentMesh.renderOrder = 10;
    transparentMesh.frustumCulled = false;
    transparentMesh.onBeforeRender = () => drawnObjects.push('transparent');
    threeGroup.add(transparentMesh);
    const cube3DObject = editedInstanceContainer
      .getObjects('Cube')[0]
      .get3DRendererObject();
    threeGroup.traverse((object3D) => {
      if (
        object3D instanceof THREE.BoxHelper &&
        object3D.object === cube3DObject
      ) {
        object3D.onBeforeRender = () => drawnObjects.push('selection box');
      }
    });
    runFrame(inGameEditor);

    expect(drawnObjects).to.eql(['transparent', 'selection box']);
  });

  it('draws the selection of a 2D object without the fog of its layer', async () => {
    const inGameEditor = await createInGameEditor(
      [createInstanceDataAtCenter('Sprite')],
      { editorMode: '2d-editor' }
    );
    // The selection is drawn in the top visible layer.
    const topVisibleLayer = inGameEditor.getTopVisibleLayer();
    if (!topVisibleLayer) throw new Error('No layer is visible.');
    const threeScene = topVisibleLayer.getRenderer().getThreeScene();
    if (!threeScene) throw new Error('The layer has no 3D rendering.');
    // Like a fog effect on the layer.
    threeScene.fog = new THREE.FogExp2(0x8ef0c1, 0.0012);
    const getFoggedObjects = () => {
      /** @type {Array<string>} */
      const foggedObjects = [];
      threeScene.traverseVisible((object3D) => {
        const material = /** @type {THREE.Mesh} */ (object3D).material;
        if (
          material &&
          (Array.isArray(material) ? material : [material]).some(
            (material) => /** @type {THREE.MeshBasicMaterial} */ (material).fog
          )
        ) {
          foggedObjects.push(object3D.type + ' ' + object3D.uuid);
        }
      });
      return foggedObjects;
    };
    runFrame(inGameEditor);
    const foggedObjectsBeforeSelection = getFoggedObjects();

    clickAtCenter(inGameEditor);

    expect(getSelectedObjectNames(inGameEditor)).to.eql(['Sprite']);
    expect(getFoggedObjects()).to.eql(foggedObjectsBeforeSelection);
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

  it('adds an instance at the center of the view part not covered by the editor panels', async () => {
    const inGameEditor = await createInGameEditor([], {
      editorMode: '2d-editor',
    });
    const runtimeGame = inGameEditor.getRuntimeGame();
    const inputManager = runtimeGame.getInputManager();
    const width = runtimeGame.getGameResolutionWidth();
    const height = runtimeGame.getGameResolutionHeight();
    // Like a panel covering the right half of the game frame.
    inGameEditor.setVisibleScreenArea({ minX: 0, minY: 0, maxX: 0.5, maxY: 1 });
    inputManager.onMouseMove(width / 4, height / 2);
    const visibleAreaCenter = inGameEditor._getProjectedCursor();
    if (!visibleAreaCenter) throw new Error('The center is not on the plane.');
    // Like the cursor over the objects list, outside the game frame.
    inputManager.onMouseMove(width, 0);

    inGameEditor.addNewInstanceInVisibleArea('Sprite', 'center');
    runFrame(inGameEditor);

    const [sprite] = inGameEditor.getSelectedObjects();
    expect(sprite.getName()).to.be('Sprite');
    expect(sprite.getX()).to.be(Math.round(visibleAreaCenter[0]));
    expect(sprite.getY()).to.be(Math.round(visibleAreaCenter[1]));
    expect([inputManager.getCursorX(), inputManager.getCursorY()]).to.eql([
      width,
      0,
    ]);
  });

  it('draws a 2D grid covering the view when its cells are not square', async () => {
    const inGameEditor = await createInGameEditor([], {
      editorMode: '2d-editor',
    });
    const sceneData = createSceneData([], { editorMode: '2d-editor' });
    inGameEditor.updateInstancesEditorSettings({
      ...sceneData.uiSettings,
      grid: true,
      gridWidth: 10,
      gridHeight: 100,
    });
    runFrame(inGameEditor);

    const runtimeGame = inGameEditor.getRuntimeGame();
    const editorGrid = inGameEditor.getEditorGrid();
    const gridWidthOnScreen =
      editorGrid.divisionsCount *
      editorGrid.gridWidth *
      inGameEditor.getZoomFactor();
    expect(gridWidthOnScreen).to.be.greaterThan(
      runtimeGame.getGameResolutionWidth()
    );
  });

  describe('with the mouse released outside of the canvas', () => {
    /** @param {gdjs.InGameEditor} inGameEditor */
    const bindMouseEvents = (inGameEditor) => {
      const runtimeGame = inGameEditor.getRuntimeGame();
      runtimeGame
        .getRenderer()
        .bindStandardEvents(runtimeGame.getInputManager(), window, document);
    };

    /** @param {string} type */
    const dispatchMouseEventOnPageButton = (type) => {
      const pageButton = document.createElement('button');
      document.body.appendChild(pageButton);
      pageButton.dispatchEvent(
        new MouseEvent(type, { bubbles: true, button: 0 })
      );
      pageButton.remove();
    };

    it('keeps the selection when a button outside of the canvas is clicked', async () => {
      const inGameEditor = await createInGameEditor([
        createInstanceDataAtCenter('Cube'),
      ]);
      bindMouseEvents(inGameEditor);
      clickAtCenter(inGameEditor);
      const inputManager = inGameEditor.getRuntimeGame().getInputManager();
      inputManager.onMouseMove(10, 10);
      runFrame(inGameEditor);

      dispatchMouseEventOnPageButton('mousedown');
      dispatchMouseEventOnPageButton('mouseup');
      runFrame(inGameEditor);

      expect(getSelectedObjectNames(inGameEditor)).to.eql(['Cube']);
    });

    it('ends a drag released outside of the canvas', async () => {
      const inGameEditor = await createInGameEditor([]);
      bindMouseEvents(inGameEditor);
      const inputManager = inGameEditor.getRuntimeGame().getInputManager();
      inputManager.onMouseButtonPressed(0);
      runFrame(inGameEditor);

      dispatchMouseEventOnPageButton('mouseup');

      expect(inputManager.isMouseButtonPressed(0)).to.be(false);
    });
  });

  /**
   * @param {gdjs.InGameEditor} inGameEditor
   * @returns {Array<unknown>} The context menus opened by the editor.
   */
  const recordOpenedContextMenus = (inGameEditor) => {
    /** @type {Array<unknown>} */
    const openedContextMenus = [];
    class TestDebuggerClient extends gdjs.AbstractDebuggerClient {
      /** @param {string} message */
      _sendMessage(message) {
        const parsedMessage = JSON.parse(message);
        if (parsedMessage.command === 'openContextMenu') {
          openedContextMenus.push(parsedMessage.payload);
        }
      }
    }
    const runtimeGame = inGameEditor.getRuntimeGame();
    // Not loaded in the tests: the client creates one.
    const InGameDebugger = gdjs.InGameDebugger;
    // @ts-ignore
    gdjs.InGameDebugger = class {};
    runtimeGame._debuggerClient = new TestDebuggerClient(runtimeGame);
    gdjs.InGameDebugger = InGameDebugger;
    return openedContextMenus;
  };

  /**
   * @param {gdjs.InGameEditor} inGameEditor
   * @param {() => void} whilePressed
   */
  const rightClickAtCenter = (inGameEditor, whilePressed) => {
    const runtimeGame = inGameEditor.getRuntimeGame();
    const inputManager = runtimeGame.getInputManager();
    inputManager.onMouseMove(
      runtimeGame.getGameResolutionWidth() / 2,
      runtimeGame.getGameResolutionHeight() / 2
    );
    runFrame(inGameEditor);
    inputManager.onMouseButtonPressed(1);
    runFrame(inGameEditor);
    whilePressed();
    inputManager.onMouseButtonReleased(1);
    runFrame(inGameEditor);
  };

  for (const editorMode of /** @type {const} */ (['2d-editor', '3d-editor'])) {
    it(`opens the context menu on a right click (${editorMode})`, async () => {
      const inGameEditor = await createInGameEditor([], { editorMode });
      const openedContextMenus = recordOpenedContextMenus(inGameEditor);

      rightClickAtCenter(inGameEditor, () => {});

      expect(openedContextMenus.length).to.be(1);
    });
  }

  it('does not open the context menu after rotating the camera back to where it was with the right button', async () => {
    const inGameEditor = await createInGameEditor([], {
      editorMode: '3d-editor',
    });
    const openedContextMenus = recordOpenedContextMenus(inGameEditor);
    const runtimeGame = inGameEditor.getRuntimeGame();
    const inputManager = runtimeGame.getInputManager();
    const centerX = runtimeGame.getGameResolutionWidth() / 2;
    const centerY = runtimeGame.getGameResolutionHeight() / 2;

    rightClickAtCenter(inGameEditor, () => {
      for (const offsetX of [50, 100, 150, 100, 50, 0]) {
        inputManager.onMouseMove(centerX + offsetX, centerY);
        runFrame(inGameEditor);
      }
    });

    expect(openedContextMenus.length).to.be(0);
  });

  it('does not open the context menu after the camera moved while the right button was held', async () => {
    const inGameEditor = await createInGameEditor([], {
      editorMode: '3d-editor',
    });
    const openedContextMenus = recordOpenedContextMenus(inGameEditor);
    const inputManager = inGameEditor.getRuntimeGame().getInputManager();

    rightClickAtCenter(inGameEditor, () => {
      // Like flying with the keyboard: the camera moves, not the cursor.
      inputManager.onMouseWheel(-100, 0, 0);
      runFrame(inGameEditor);
    });

    expect(openedContextMenus.length).to.be(0);
  });

  describe('with fingers', () => {
    /** @type {any} */
    let clock = null;

    beforeEach(() => {
      clock = sinon.useFakeTimers({ toFake: ['Date'] });
    });

    afterEach(() => {
      clock.restore();
      clock = null;
    });

    it('unselects the objects with a tap on an empty space', async () => {
      const inGameEditor = await createInGameEditor(
        [createInstanceDataAtCenter('Sprite')],
        { editorMode: '2d-editor' }
      );
      clickAtCenter(inGameEditor);
      const inputManager = inGameEditor.getRuntimeGame().getInputManager();

      inputManager.onTouchStart(0, 20, 20);
      runFrame(inGameEditor);
      runFrame(inGameEditor);
      inputManager.onTouchEnd(0);
      runFrame(inGameEditor);

      expect(getSelectedObjectNames(inGameEditor)).to.eql([]);
    });

    it('keeps the selection after moving the view with 2 fingers', async () => {
      const inGameEditor = await createInGameEditor(
        [createInstanceDataAtCenter('Sprite')],
        { editorMode: '2d-editor' }
      );
      clickAtCenter(inGameEditor);
      const inputManager = inGameEditor.getRuntimeGame().getInputManager();

      inputManager.onMouseMove(20, 20);
      runFrame(inGameEditor);

      // Fingers spreading then coming back where they started.
      inputManager.onTouchStart(0, 120, 20);
      inputManager.onTouchStart(1, 20, 20);
      runFrame(inGameEditor);
      inputManager.onTouchMove(0, 140, 20);
      inputManager.onTouchMove(1, 0, 20);
      runFrame(inGameEditor);
      inputManager.onTouchMove(0, 120, 20);
      inputManager.onTouchMove(1, 20, 20);
      runFrame(inGameEditor);
      inputManager.onTouchEnd(1);
      runFrame(inGameEditor);
      inputManager.onTouchEnd(0);
      runFrame(inGameEditor);
      runFrame(inGameEditor);

      expect(getSelectedObjectNames(inGameEditor)).to.eql(['Sprite']);
    });

    it('stops moving the dragged object when a 2nd finger moves the view', async () => {
      const inGameEditor = await createInGameEditor(
        [createInstanceDataAtCenter('Sprite')],
        { editorMode: '2d-editor' }
      );
      const runtimeGame = inGameEditor.getRuntimeGame();
      const inputManager = runtimeGame.getInputManager();
      const centerX = runtimeGame.getGameResolutionWidth() / 2;
      const centerY = runtimeGame.getGameResolutionHeight() / 2;

      inputManager.onTouchStart(0, centerX, centerY);
      runFrame(inGameEditor);
      clock.tick(200);
      inputManager.onTouchMove(0, centerX + 100, centerY);
      runFrame(inGameEditor);
      const draggedSpriteX = getSpriteX(inGameEditor);
      inputManager.onTouchStart(1, centerX - 200, centerY);
      runFrame(inGameEditor);
      inputManager.onTouchMove(0, centerX + 120, centerY);
      inputManager.onTouchMove(1, centerX - 180, centerY);
      runFrame(inGameEditor);
      inputManager.onTouchEnd(1);
      inputManager.onTouchEnd(0);
      runFrame(inGameEditor);

      expect(draggedSpriteX).to.be.greaterThan(350);
      expect(getSpriteX(inGameEditor)).to.be(draggedSpriteX);
    });
  });
});
