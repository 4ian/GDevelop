// @ts-check

describe('Size of instances edited in the in-game editor', function () {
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

  /** @type {LayerData} */
  const baseLayer = {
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
  };

  /** @type {InstancesEditorSettings} */
  const editionSettings = {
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
  };

  /** @type {ObjectData} */
  const boxObjectData = {
    name: 'Box',
    type: 'Scene3D::Cube3DObject',
    variables: [],
    behaviors: [],
    effects: [],
    // @ts-ignore - the content is not fully typed.
    content: { width: 160, height: 160, depth: 160 },
  };

  /**
   * Like objects whose events create their children, instead of having
   * instances in their area (like the multitouch joystick).
   */
  class ObjectWithChildrenCreatedByEvents extends gdjs.CustomRuntimeObject3D {
    /**
     * @param {gdjs.RuntimeInstanceContainer} parentInstanceContainer
     * @param {ObjectData & gdjs.CustomObjectConfiguration} objectData
     */
    constructor(parentInstanceContainer, objectData) {
      super(parentInstanceContainer, objectData);
      // Like the generated code of custom objects.
      this.onCreated();
    }

    onCreated() {
      this._instanceContainer.createObject('Box');
      super.onCreated();
    }
  }

  /** @type {EventsBasedObjectData} */
  const objectWithChildrenCreatedByEventsData = {
    name: 'ObjectWithChildrenCreatedByEvents',
    variables: [],
    instances: [],
    objects: [boxObjectData],
    objectsGroups: [],
    layers: [baseLayer],
    behaviorsSharedData: [],
    // Smaller than its children.
    areaMinX: 0,
    areaMinY: 0,
    areaMinZ: 0,
    areaMaxX: 100,
    areaMaxY: 100,
    areaMaxZ: 100,
    _initialInnerArea: null,
    isInnerAreaFollowingParentSize: false,
    variants: [],
    usedResources: [],
    editionSettings,
  };

  /**
   * @param {Partial<InstanceData>} instanceData
   * @returns {InstanceData}
   */
  const createInstanceData = (instanceData) => ({
    name: 'MyObject',
    persistentUuid: 'my-object-1',
    x: 0,
    y: 0,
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
    layers: [baseLayer],
    objects: [
      {
        name: 'MyObject',
        type: 'Kit::ObjectWithChildrenCreatedByEvents',
        variables: [],
        behaviors: [],
        effects: [],
        // @ts-ignore - the content is not fully typed.
        content: {},
        variant: '',
        isInnerAreaFollowingParentSize: false,
      },
    ],
    instances: [createInstanceData({})],
    uiSettings: editionSettings,
  };

  /** @returns {Promise<gdjs.InGameEditor>} */
  const createInGameEditor = async () => {
    const projectData = gdjs.createProjectData({ layouts: [sceneData] });
    projectData.eventsFunctionsExtensions.push({
      name: 'Kit',
      eventsBasedObjects: [objectWithChildrenCreatedByEventsData],
      globalVariables: [],
      sceneVariables: [],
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
    return inGameEditor;
  };

  /**
   * @param {gdjs.InGameEditor} inGameEditor
   * @returns {[number, number, number]}
   */
  const getInstanceSize = (inGameEditor) => {
    const editedInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!editedInstanceContainer) throw new Error('Nothing is edited.');
    const object = editedInstanceContainer.getAdhocListOfAllInstances()[0];
    if (!(object instanceof gdjs.CustomRuntimeObject3D)) {
      throw new Error('The instance is not a 3D custom object.');
    }
    return [object.getWidth(), object.getHeight(), object.getDepth()];
  };

  it('keeps the size of a custom object made by its events, when its instance is edited', async () => {
    gdjs.registerObject(
      'Kit::ObjectWithChildrenCreatedByEvents',
      ObjectWithChildrenCreatedByEvents
    );
    const inGameEditor = await createInGameEditor();
    expect(getInstanceSize(inGameEditor)).to.eql([160, 160, 160]);

    inGameEditor.reloadInstances(
      [createInstanceData({ locked: true })],
      () => {}
    );
    expect(getInstanceSize(inGameEditor)).to.eql([160, 160, 160]);

    inGameEditor.reloadInstances(
      [
        createInstanceData({
          customSize: true,
          width: 320,
          height: 320,
          depth: 320,
        }),
      ],
      () => {}
    );
    expect(getInstanceSize(inGameEditor)).to.eql([320, 320, 320]);

    inGameEditor.reloadInstances([createInstanceData({})], () => {});
    expect(getInstanceSize(inGameEditor)).to.eql([160, 160, 160]);
  });
});
