// @ts-check

describe('gdjs.InGameEditor rotation pivot', function () {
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

  // A model of 100x100x100 pixels with a center point that is not at the
  // center of the object.
  /** @type {ObjectData} */
  const modelObjectData = {
    name: 'Model',
    type: 'Scene3D::Model3DObject',
    variables: [],
    behaviors: [],
    effects: [],
    // @ts-ignore - the content is not fully typed.
    content: {
      width: 100,
      height: 100,
      depth: 100,
      modelResourceName: '',
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      keepAspectRatio: false,
      materialType: 'Basic',
      originLocation: 'TopLeft',
      centerLocation: 'BottomCenterZ',
      animations: [],
      crossfadeDuration: 0,
      isCastingShadow: false,
      isReceivingShadow: false,
    },
  };

  /**
   * @param {string} persistentUuid
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @returns {InstanceData}
   */
  const createModelInstanceData = (persistentUuid, x, y, z) => ({
    name: 'Model',
    persistentUuid,
    x,
    y,
    z,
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
  });

  /**
   * @param {Array<InstanceData>} instances
   * @returns {LayoutData}
   */
  const createSceneData = (instances) => ({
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
    objects: [modelObjectData],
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
    },
  });

  /** @param {gdjs.InGameEditor} inGameEditor */
  const runFrame = (inGameEditor) => {
    inGameEditor.updateAndRender();
    inGameEditor.getRuntimeGame().getInputManager().onFrameEnded();
  };

  /**
   * Create an editor with all the instances selected and the rotation gizmo
   * shown.
   * @param {Array<InstanceData>} instances
   * @returns {Promise<gdjs.InGameEditor>}
   */
  const createInGameEditorRotatingSelection = async (instances) => {
    const projectData = gdjs.createProjectData({
      layouts: [createSceneData(instances)],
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
    inGameEditor.zoomToInitialPosition({ minX: 0, minY: 0, maxX: 1, maxY: 1 });
    runFrame(inGameEditor);
    inGameEditor.setSelectedObjects(
      instances.map((instance) => instance.persistentUuid)
    );
    getSelectionControls(inGameEditor).setTransformControlsMode('rotate');
    runFrame(inGameEditor);
    return inGameEditor;
  };

  /**
   * @param {gdjs.InGameEditor} inGameEditor
   * @returns {any}
   */
  const getSelectionControls = (inGameEditor) =>
    // @ts-ignore - the selection controls are private.
    inGameEditor._selectionControls;

  /**
   * @param {gdjs.InGameEditor} inGameEditor
   * @returns {Array<number>}
   */
  const getGizmoPosition = (inGameEditor) =>
    getSelectionControls(inGameEditor).dummyThreeObject.position.toArray();

  /**
   * Rotate the selection as a drag of the rotation gizmo does.
   * @param {gdjs.InGameEditor} inGameEditor
   * @param {THREE.Vector3} axis
   * @param {number} angle
   * @returns {Promise<void>}
   */
  const dragRotationGizmo = async (inGameEditor, axis, angle) => {
    const { threeTransformControls, dummyThreeObject } =
      getSelectionControls(inGameEditor);
    // The gizmo notifies the editor when it's hovered.
    threeTransformControls.dispatchEvent({ type: 'change' });
    // Changing `dragging` also notifies the editor.
    threeTransformControls.dragging = true;
    runFrame(inGameEditor);
    // The editor ignores the very short drags as they are likely miss-clicks.
    await new Promise((resolve) => setTimeout(resolve, 160));
    dummyThreeObject.quaternion.premultiply(
      new THREE.Quaternion().setFromAxisAngle(axis, gdjs.toRad(angle))
    );
    threeTransformControls.dispatchEvent({ type: 'change' });
    runFrame(inGameEditor);
    threeTransformControls.dragging = false;
    runFrame(inGameEditor);
  };

  /**
   * @param {Array<number>} actual
   * @param {Array<number>} expected
   * @param {number} tolerance
   */
  const expectPositionCloseTo = (actual, expected, tolerance) => {
    for (let index = 0; index < 3; index++) {
      expect(actual[index]).to.be.within(
        expected[index] - tolerance,
        expected[index] + tolerance
      );
    }
  };

  it('keeps the gizmo on the center point of an object rotated several times', async () => {
    const inGameEditor = await createInGameEditorRotatingSelection([
      createModelInstanceData('model-1', 350, 250, 0),
    ]);
    const object = /** @type {gdjs.Model3DRuntimeObject} */ (
      inGameEditor.getSelectedObjects()[0]
    );
    expect(getGizmoPosition(inGameEditor)).to.eql([400, 300, 0]);

    await dragRotationGizmo(inGameEditor, new THREE.Vector3(1, 0, 0), 90);
    expect(object.getRotationX()).to.be(90);
    expect(getGizmoPosition(inGameEditor)).to.eql([400, 300, 0]);

    await dragRotationGizmo(inGameEditor, new THREE.Vector3(0, 1, 0), 90);
    expect(getGizmoPosition(inGameEditor)).to.eql([400, 300, 0]);
    expect([
      object.getCenterXInScene(),
      object.getCenterYInScene(),
      object.getCenterZInScene(),
    ]).to.eql([400, 300, 0]);
  });

  it('keeps the gizmo at the same place when several objects are rotated', async () => {
    const inGameEditor = await createInGameEditorRotatingSelection([
      createModelInstanceData('model-1', 100, 100, 0),
      createModelInstanceData('model-2', 500, 200, 0),
      createModelInstanceData('model-3', 300, 600, 400),
    ]);
    const initialGizmoPosition = getGizmoPosition(inGameEditor);

    await dragRotationGizmo(inGameEditor, new THREE.Vector3(1, 0, 0), 60);
    // Instances positions are rounded.
    expectPositionCloseTo(
      getGizmoPosition(inGameEditor),
      initialGizmoPosition,
      1
    );

    await dragRotationGizmo(inGameEditor, new THREE.Vector3(0, 1, 0), 60);
    expectPositionCloseTo(
      getGizmoPosition(inGameEditor),
      initialGizmoPosition,
      2
    );
  });
});
