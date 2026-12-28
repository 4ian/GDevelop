// @ts-check

describe('Events of custom objects in the in-game editor', function () {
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

  /** A custom object whose events move its children up, like generated code would. */
  class MovingChildrenCustomObject extends gdjs.CustomRuntimeObject2D {
    /**
     * @param {gdjs.RuntimeInstanceContainer} parent
     * @param {ObjectData & gdjs.CustomObjectConfiguration} objectData
     * @param {InstanceData | undefined} instanceData
     */
    constructor(parent, objectData, instanceData) {
      super(parent, objectData, instanceData);
      if (!objectData.isFakeObjectForVariantEditor) this.onCreated();
    }
    /** @param {gdjs.RuntimeInstanceContainer} parent */
    doStepPostEvents(parent) {
      for (const child of this.getChildrenContainer().getAdhocListOfAllInstances()) {
        child.setY(child.getY() - 10);
      }
    }
  }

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

  /**
   * @param {string} name
   * @param {string} persistentUuid
   * @returns {InstanceData}
   */
  const createInstanceData = (name, persistentUuid) => ({
    name,
    persistentUuid,
    x: 0,
    y: 50,
    angle: 0,
    layer: '',
    zOrder: 0,
    customSize: false,
    width: 0,
    height: 0,
    locked: false,
    numberProperties: [],
    stringProperties: [],
    initialVariables: [],
  });

  /** @returns {ObjectData} */
  const createChildObjectData = () => ({
    name: 'Child',
    type: 'Sprite',
    variables: [],
    behaviors: [],
    effects: [],
    // @ts-ignore - The content of a sprite.
    animations: [],
    updateIfNotVisible: false,
  });

  /** @returns {ProjectData} */
  const createProjectData = () => {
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
          layers: [baseLayer],
          objects: [
            /** @type {ObjectData & gdjs.CustomObjectConfiguration} */ ({
              name: 'MyCustomObject',
              type: 'MyExtension::MyMovingChildrenObject',
              variant: '',
              variables: [],
              behaviors: [],
              effects: [],
              content: {},
              isInnerAreaFollowingParentSize: false,
            }),
          ],
          instances: [createInstanceData('MyCustomObject', 'custom-object-1')],
          uiSettings: editionSettings,
        },
      ],
    });
    projectData.eventsFunctionsExtensions.push({
      name: 'MyExtension',
      eventsBasedObjects: [
        {
          name: 'MyMovingChildrenObject',
          variables: [],
          instances: [createInstanceData('Child', 'child-1')],
          objects: [createChildObjectData()],
          objectsGroups: [],
          layers: [baseLayer],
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
        },
      ],
      globalVariables: [],
      sceneVariables: [],
    });
    // Like in exported projects: the anchor behavior runs in the editor.
    projectData.activatedByDefaultInEditorBehaviors = [
      'AnchorBehavior::AnchorBehavior',
    ];
    projectData.eventsFunctionsExtensions[0].eventsBasedObjects.push({
      name: 'MyAnchoredChildrenObject',
      variables: [],
      instances: [
        { ...createInstanceData('Child', 'child-1'), x: 10 },
        // Out of the area, so that the children bounds differ from the area.
        { ...createInstanceData('Other', 'other-1'), y: -40 },
      ],
      objects: [
        {
          ...createChildObjectData(),
          behaviors: [
            {
              name: 'Anchor',
              type: 'AnchorBehavior::AnchorBehavior',
              // @ts-ignore - The properties of the anchor behavior.
              leftEdgeAnchor: 1,
              rightEdgeAnchor: 0,
              topEdgeAnchor: 1,
              bottomEdgeAnchor: 0,
              relativeToOriginalWindowSize: true,
              useLegacyBottomAndRightAnchors: false,
            },
          ],
        },
        { ...createChildObjectData(), name: 'Other' },
      ],
      objectsGroups: [],
      layers: [baseLayer],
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
    });
    return projectData;
  };

  /** @returns {Promise<gdjs.InGameEditor>} */
  const createInGameEditor = async () => {
    gdjs.registerObject(
      'MyExtension::MyMovingChildrenObject',
      MovingChildrenCustomObject
    );
    gdjs.registerObject(
      'MyExtension::MyAnchoredChildrenObject',
      gdjs.CustomRuntimeObject2D
    );
    runtimeGame = new gdjs.RuntimeGame(createProjectData(), {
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
    return inGameEditor;
  };

  /**
   * @param {gdjs.RuntimeInstanceContainer} instanceContainer
   * @returns {number}
   */
  const getChildY = (instanceContainer) => {
    const children = instanceContainer.getInstancesOf('Child');
    expect(children.length).to.be(1);
    return children[0].getY();
  };

  it("doesn't run the events of the object whose variant is edited, which would move the edited instances", async () => {
    const inGameEditor = await createInGameEditor();
    await inGameEditor.switchToSceneOrVariant(
      'variant-editor',
      null,
      null,
      'MyExtension::MyMovingChildrenObject',
      '',
      null
    );
    const variantInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!variantInstanceContainer) throw new Error('No variant is edited.');

    inGameEditor.updateAndRender();
    inGameEditor.updateAndRender();

    expect(getChildY(variantInstanceContainer)).to.be(50);
  });

  it("doesn't move anchored instances of the edited variant", async () => {
    const inGameEditor = await createInGameEditor();
    await inGameEditor.switchToSceneOrVariant(
      'variant-editor',
      null,
      null,
      'MyExtension::MyAnchoredChildrenObject',
      '',
      null
    );
    const variantInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!variantInstanceContainer) throw new Error('No variant is edited.');

    inGameEditor.updateAndRender();
    inGameEditor.updateAndRender();

    expect(getChildY(variantInstanceContainer)).to.be(50);
  });

  it('still runs the events of the custom objects of a scene', async () => {
    const inGameEditor = await createInGameEditor();
    await inGameEditor.switchToSceneOrVariant(
      'scene-editor',
      'Scene',
      null,
      null,
      null,
      null
    );
    const sceneInstanceContainer = inGameEditor.getEditedInstanceContainer();
    if (!sceneInstanceContainer) throw new Error('No scene is edited.');
    const customObject =
      sceneInstanceContainer.getInstancesOf('MyCustomObject')[0];
    if (!(customObject instanceof gdjs.CustomRuntimeObject)) {
      throw new Error("Couldn't instantiate a custom object for testing.");
    }

    inGameEditor.updateAndRender();

    expect(getChildY(customObject.getChildrenContainer())).to.be(40);
  });
});
