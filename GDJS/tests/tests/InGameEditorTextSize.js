// @ts-check

describe('Size of text instances edited in the in-game editor', function () {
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

  const LEFT_CTRL_KEY = 17;

  /** @type {gdjs.TextObjectData} */
  const textObjectData = {
    name: 'Title',
    type: 'TextObject::Text',
    variables: [],
    behaviors: [],
    effects: [],
    content: {
      characterSize: 20,
      font: '',
      bold: false,
      italic: false,
      underlined: false,
      color: '0;0;0',
      text: 'Title',
      textAlignment: 'center',
      verticalTextAlignment: 'top',
      lineHeight: 0,
      isOutlineEnabled: false,
      outlineThickness: 0,
      outlineColor: '0;0;0',
      isShadowEnabled: false,
      shadowColor: '0;0;0',
      shadowOpacity: 0,
      shadowDistance: 0,
      shadowAngle: 0,
      shadowBlurRadius: 0,
    },
  };

  /**
   * @param {Partial<InstanceData>} instanceData
   * @returns {InstanceData}
   */
  const createInstanceData = (instanceData) => ({
    name: 'Title',
    persistentUuid: 'title-1',
    // Over the center of the default 800x600 game area.
    x: 300,
    y: 290,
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
    ...instanceData,
  });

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
    objects: [textObjectData],
    instances: [createInstanceData({})],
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

  /** @param {gdjs.InGameEditor} inGameEditor */
  const runFrame = (inGameEditor) => {
    inGameEditor.updateAndRender();
    inGameEditor.getRuntimeGame().getInputManager().onFrameEnded();
  };

  /**
   * @param {gdjs.RuntimeGame} runtimeGame
   * @returns {{updatedInstances: Array<InstanceData>, addedInstances: Array<InstanceData>}}
   * The instances sent to the editor.
   */
  const recordInstanceChanges = (runtimeGame) => {
    /** @type {Array<InstanceData>} */
    const updatedInstances = [];
    /** @type {Array<InstanceData>} */
    const addedInstances = [];
    class TestDebuggerClient extends gdjs.AbstractDebuggerClient {
      /** @param {string} message */
      _sendMessage(message) {
        const parsedMessage = JSON.parse(message);
        if (parsedMessage.command === 'updateInstances') {
          updatedInstances.push(...parsedMessage.payload.updatedInstances);
          addedInstances.push(...parsedMessage.payload.addedInstances);
        }
      }
    }
    // Not loaded in the tests: the client creates one.
    const InGameDebugger = gdjs.InGameDebugger;
    // @ts-ignore
    gdjs.InGameDebugger = class {};
    runtimeGame._debuggerClient = new TestDebuggerClient(runtimeGame);
    gdjs.InGameDebugger = InGameDebugger;
    return { updatedInstances, addedInstances };
  };

  /** @returns {Promise<gdjs.InGameEditor>} */
  const createInGameEditor = async () => {
    const projectData = gdjs.createProjectData({ layouts: [sceneData] });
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
        isRealTime2DEditorEnabled: true,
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

  /**
   * Like a text stretched only horizontally with the resize handles, to
   * center it: its height is still the height of its text.
   * @param {gdjs.InGameEditor} inGameEditor
   */
  const stretchTextHorizontally = (inGameEditor) => {
    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('No scene is edited.');
    const textHeight = editedInstanceContainer
      .getObjects('Title')[0]
      .getHeight();
    inGameEditor.reloadInstances(
      [
        createInstanceData({
          customSize: true,
          width: 200,
          height: textHeight,
        }),
      ],
      () => {}
    );
    runFrame(inGameEditor);
  };

  /** @param {gdjs.InGameEditor} inGameEditor */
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

  it('keeps the size of a text stretched only horizontally when it is moved', async () => {
    const inGameEditor = await createInGameEditor();
    stretchTextHorizontally(inGameEditor);
    const { updatedInstances } = recordInstanceChanges(
      inGameEditor.getRuntimeGame()
    );

    dragFromCenter(inGameEditor);

    const movedInstance = updatedInstances[updatedInstances.length - 1];
    expect(movedInstance.x).to.be.greaterThan(300);
    expect(movedInstance.customSize).to.be(true);
    expect(movedInstance.width).to.be(200);
  });

  it('keeps the size of a text stretched only horizontally when it is duplicated', async () => {
    const inGameEditor = await createInGameEditor();
    stretchTextHorizontally(inGameEditor);
    const { addedInstances } = recordInstanceChanges(
      inGameEditor.getRuntimeGame()
    );

    inGameEditor.getRuntimeGame().getInputManager().onKeyPressed(LEFT_CTRL_KEY);
    dragFromCenter(inGameEditor);

    expect(addedInstances.length).to.be(1);
    expect(addedInstances[0].customSize).to.be(true);
    expect(addedInstances[0].width).to.be(200);
  });

  it('stops wrapping a text whose width is reset while its height stays custom', async () => {
    const inGameEditor = await createInGameEditor();
    stretchTextHorizontally(inGameEditor);

    // The width reset button of the properties panel sets the default width,
    // which is 0 for a text that wraps.
    inGameEditor.reloadInstances(
      [createInstanceData({ customSize: true, width: 0, height: 100 })],
      () => {}
    );
    runFrame(inGameEditor);

    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('No scene is edited.');
    const text = editedInstanceContainer.getObjects('Title')[0];
    if (!(text instanceof gdjs.TextRuntimeObject)) {
      throw new Error('The instance is not a text.');
    }
    expect(text.isWrapping()).to.be(false);
  });
});
