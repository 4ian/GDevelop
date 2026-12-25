// @ts-check

describe('Visual helpers in the in-game editor', function () {
  const helperType = 'TestExtension::BehaviorWithHelper';
  gdjs.registerBehavior(helperType, class extends gdjs.RuntimeBehavior {});

  const customObjectType = 'TestExtension::CustomObjectWithHelper';
  gdjs.registerObject(
    customObjectType,
    // @ts-ignore - constructors of custom objects have another parameter.
    class extends gdjs.CustomRuntimeObject3D {
      constructor(parent, objectData, instanceData) {
        super(parent, objectData, instanceData);
        if (!objectData.isFakeObjectForVariantEditor) this.onCreated();
      }
    }
  );

  /** @type {gdjs.RuntimeGame | null} */
  let runtimeGame = null;
  /** @type {HTMLDivElement | null} */
  let gameContainer = null;

  afterEach(() => {
    if (runtimeGame) runtimeGame.dispose(true);
    if (gameContainer) gameContainer.remove();
    runtimeGame = null;
    gameContainer = null;
    gdjs.visualHelpers.delete(helperType);
    gdjs.visualHelpers.delete(customObjectType);
  });

  /**
   * @param {string} name
   * @param {Array<BehaviorData>} behaviors
   */
  const createCubeData = (name, behaviors) => ({
    name,
    type: 'Scene3D::Cube3DObject',
    effects: [],
    variables: [],
    behaviors,
    content: { width: 100, height: 100, depth: 100 },
  });

  /**
   * @param {string} name
   * @param {float} x
   * @returns {InstanceData}
   */
  const createInstanceData = (name, x) => ({
    name,
    persistentUuid: name,
    x,
    y: 0,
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
  const uiSettings = {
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
   * A scene with cubes named "A", "B"... next to each other, and a custom
   * object.
   * @param {Array<Array<any>>} behaviorsOfCubes
   */
  const createInGameEditor = async (behaviorsOfCubes) => {
    const names = behaviorsOfCubes.map((_, index) => 'ABCDEF'[index]);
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
          behaviorsSharedData: [
            {
              name: 'Physics3D',
              type: 'Physics3D::Physics3DBehavior',
              // @ts-ignore - properties of the behavior.
              gravityX: 0,
              gravityY: 0,
              gravityZ: -9.8,
              worldScale: 100,
            },
          ],
          usedResources: [],
          objectsGroups: [],
          layers: [baseLayer],
          // @ts-ignore - the content is not fully typed.
          objects: [
            ...names.map((name, index) =>
              createCubeData(name, behaviorsOfCubes[index])
            ),
            /** @type {ObjectData & gdjs.CustomObjectConfiguration} */ ({
              name: 'Custom',
              type: customObjectType,
              variant: '',
              variables: [],
              behaviors: [],
              effects: [],
              content: {},
              isInnerAreaFollowingParentSize: false,
            }),
          ],
          instances: [
            ...names.map((name, index) =>
              createInstanceData(name, index * 200)
            ),
            createInstanceData('Custom', 5000),
          ],
          uiSettings,
        },
      ],
    });
    projectData.eventsFunctionsExtensions.push({
      name: 'TestExtension',
      eventsBasedObjects: [
        {
          name: 'CustomObjectWithHelper',
          variables: [],
          // @ts-ignore - the content is not fully typed.
          objects: [
            createCubeData('A', [{ name: 'MyBehavior', type: helperType }]),
          ],
          instances: [createInstanceData('A', 200)],
          objectsGroups: [],
          layers: [baseLayer],
          areaMinX: 0,
          areaMinY: 0,
          areaMinZ: 0,
          areaMaxX: 400,
          areaMaxY: 100,
          areaMaxZ: 100,
          _initialInnerArea: null,
          isInnerAreaFollowingParentSize: false,
          variants: [],
          usedResources: [],
          editionSettings: uiSettings,
        },
      ],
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
    const editor = runtimeGame.getInGameEditor();
    if (!editor) throw new Error('The game has no in-game editor.');
    await editor.switchToSceneOrVariant(
      'scene-editor',
      'Scene',
      null,
      null,
      null,
      null
    );
    return editor;
  };

  /**
   * @param {gdjs.InGameEditor} editor
   * @param {string} name
   */
  const getObject = (editor, name) => {
    const container = editor.getEditedInstanceContainer();
    const objects = container && container.getObjects(name);
    if (!objects) throw new Error('No object ' + name);
    return /** @type {gdjs.Cube3DRuntimeObject} */ (objects[0]);
  };

  /**
   * The lines drawn next to an object, except the box of the selection.
   * @param {gdjs.InGameEditor} editor
   * @returns {Array<THREE.LineSegments>}
   */
  const getDrawnLines = (editor) => {
    const { parent } = getObject(editor, 'A').get3DRendererObject();
    /** @type {Array<any>} */
    const lines = [];
    if (parent) {
      parent.traverse((threeObject) => {
        if (
          // @ts-ignore
          threeObject.isLineSegments &&
          !(threeObject instanceof THREE.BoxHelper)
        )
          lines.push(threeObject);
      });
    }
    return lines;
  };

  /**
   * The box around everything drawn, in pixels in the scene.
   * @param {gdjs.InGameEditor} editor
   */
  const getDrawnBox = (editor) => {
    const [lines] = getDrawnLines(editor);
    if (!lines) throw new Error('Nothing is drawn.');
    const group = lines.parent;
    if (!group) throw new Error('Lines are not in a group.');
    group.updateMatrix();
    const positions = lines.geometry.getAttribute('position');
    const { count } = lines.geometry.drawRange;
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    for (let index = 0; index < count; index++) {
      box.expandByPoint(
        point.fromBufferAttribute(positions, index).applyMatrix4(group.matrix)
      );
    }
    return box;
  };

  /**
   * @param {THREE.Box3} box
   * @param {number[]} min
   * @param {number[]} max
   */
  const expectBoxToBe = (box, min, max) => {
    [...box.min.toArray(), ...box.max.toArray()].forEach((value, index) => {
      const expected = [...min, ...max][index];
      expect(value).to.be.within(expected - 0.01, expected + 0.01);
    });
  };

  const behaviorWithHelper = { name: 'MyBehavior', type: helperType };

  it('calls helpers for the selected objects only, and removes what they drew', async () => {
    const editor = await createInGameEditor([
      [behaviorWithHelper],
      [behaviorWithHelper],
      [],
    ]);
    /** @type {Array<string>} */
    let calls = [];
    gdjs.registerVisualHelper(helperType, (painter, object, behavior) => {
      calls.push(object.getName() + (behavior ? behavior.getName() : ''));
      painter.box([0, 0, 0], [10, 20, 30], 'range');
    });

    editor.updateAndRender();
    expect(calls).to.eql([]);
    expect(getDrawnLines(editor).length).to.be(0);

    editor.setSelectedObjects(['B', 'C']);
    editor.updateAndRender();
    expect(calls).to.eql(['BMyBehavior']);
    // The parts in front, and behind, the other objects.
    expect(getDrawnLines(editor).length).to.be(2);
    expectBoxToBe(getDrawnBox(editor), [245, 40, 35], [255, 60, 65]);

    calls = [];
    editor.setSelectedObjects([]);
    editor.updateAndRender();
    expect(calls).to.eql([]);
    expect(getDrawnLines(editor).length).to.be(0);
  });

  it('follows the position and the rotation of the object', async () => {
    const editor = await createInGameEditor([[behaviorWithHelper]]);
    gdjs.registerVisualHelper(helperType, (painter) => {
      painter.box([20, 0, 0], [10, 20, 30], 'range');
    });
    editor.setSelectedObjects(['A']);
    const object = getObject(editor, 'A');
    object.setPosition(1000, 2000);
    object.setZ(500);
    object.setAngle(90);
    editor.updateAndRender();

    // The offset on X is now on Y, which goes down like in the scene.
    expectBoxToBe(getDrawnBox(editor), [1040, 2065, 535], [1060, 2075, 565]);
  });

  it('calls the helpers of custom objects', async () => {
    const editor = await createInGameEditor([[]]);
    /** @type {Array<any>} */
    const calls = [];
    gdjs.registerVisualHelper(customObjectType, (painter, object, behavior) =>
      calls.push([object.getName(), behavior])
    );
    editor.setSelectedObjects(['A', 'Custom']);
    editor.updateAndRender();
    expect(calls).to.eql([['Custom', null]]);
  });

  it('works for the objects inside a custom object', async () => {
    const editor = await createInGameEditor([]);
    gdjs.registerVisualHelper(helperType, (painter) => {
      painter.box([0, 0, 0], [10, 20, 30], 'range');
    });
    await editor.switchToSceneOrVariant(
      'variant-editor',
      null,
      null,
      customObjectType,
      '',
      null
    );
    editor.setSelectedObjects(['A']);
    editor.updateAndRender();
    expectBoxToBe(getDrawnBox(editor), [245, 40, 35], [255, 60, 65]);
  });

  it('can hide the helpers with the toolbar', async () => {
    const editor = await createInGameEditor([[behaviorWithHelper], []]);
    gdjs.registerVisualHelper(helperType, (painter) => {
      painter.sphere([0, 0, 0], 10, 'range');
    });
    const getButton = () =>
      /** @type {HTMLButtonElement | null} */ (
        document.querySelector(
          '.InGameEditor-Extension-Toolbars-Container button'
        )
      );

    editor.setSelectedObjects(['B']);
    editor.updateAndRender();
    expect(getButton()).to.be(null);

    editor.setSelectedObjects(['A']);
    editor.updateAndRender();
    expect(getDrawnLines(editor).length).to.be(2);
    const button = getButton();
    if (!button) throw new Error('The toolbar is not shown.');

    button.click();
    editor.updateAndRender();
    expect(getDrawnLines(editor).length).to.be(0);

    button.click();
    editor.updateAndRender();
    expect(getDrawnLines(editor).length).to.be(2);
  });

  it('reports the errors of a helper, and still draws the others', async () => {
    const editor = await createInGameEditor([
      [behaviorWithHelper],
      [behaviorWithHelper],
    ]);
    /** @type {Array<any>} */
    const reports = [];
    editor.getRuntimeGame().reportInGameEditorExtensionError = (
      error,
      origin
    ) => reports.push({ error, origin });
    const error = new Error('The helper failed');
    gdjs.registerVisualHelper(helperType, (painter, object) => {
      if (object.getName() === 'A') throw error;
      painter.sphere([0, 0, 0], 10, 'range');
    });

    editor.setSelectedObjects(['A', 'B']);
    editor.updateAndRender();

    expect(reports).to.eql([{ error, origin: { phase: 'visualHelper' } }]);
    expect(getDrawnLines(editor).length).to.be(2);
  });

  it('draws the helpers over transparent objects', async () => {
    const editor = await createInGameEditor([[behaviorWithHelper]]);
    gdjs.registerVisualHelper(helperType, (painter) => {
      painter.box([0, 0, 0], [10, 20, 30], 'range');
      painter.point([0, 0, 0], 'center');
    });
    editor.setSelectedObjects(['A']);
    editor.updateAndRender();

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
    const { parent } = getObject(editor, 'A').get3DRendererObject();
    if (!parent) throw new Error('The object is not in the scene.');
    parent.add(transparentMesh);
    getDrawnLines(editor).forEach((lines) => {
      lines.onBeforeRender = () => drawnObjects.push('lines');
    });
    editor.updateAndRender();

    // Both styles, with their parts in front of and behind objects.
    expect(drawnObjects).to.eql([
      'transparent',
      'lines',
      'lines',
      'lines',
      'lines',
    ]);
  });

  it('never picks the helpers under the cursor', async () => {
    const editor = await createInGameEditor([[behaviorWithHelper]]);
    const object = getObject(editor, 'A');
    // Lines everywhere around the object, in front of it.
    gdjs.registerVisualHelper(helperType, (painter) => {
      for (let size = 101; size < 300; size += 2) {
        painter.box([0, 0, 0], [size, size, size], 'range');
        painter.lines(
          [
            [-size, 0, size],
            [size, 0, size],
          ],
          'range'
        );
      }
    });
    editor.setSelectedObjects(['A']);
    editor.centerViewOnLastSelectedInstance();
    const inputManager = editor.getRuntimeGame().getInputManager();
    inputManager.onMouseMove(
      editor.getRuntimeGame().getGameResolutionWidth() / 2,
      editor.getRuntimeGame().getGameResolutionHeight() / 2
    );
    for (let index = 0; index < 3; index++) editor.updateAndRender();

    expect(getDrawnLines(editor).length).to.be(2);
    expect(editor.getObjectUnderCursor()).to.be(object);
  });

  describe('of the 3D physics behaviors', () => {
    before(async () => {
      // Wait for the Jolt library to be loaded.
      for (let index = 0; index < 400 && !window.Jolt; index++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    });

    const physics3DBehavior = {
      name: 'Physics3D',
      type: 'Physics3D::Physics3DBehavior',
      bodyType: 'Dynamic',
      bullet: false,
      fixedRotation: false,
      shape: 'Box',
      meshShapeResourceName: '',
      shapeOrientation: 'Z',
      shapeDimensionA: 0,
      shapeDimensionB: 0,
      shapeDimensionC: 0,
      shapeOffsetX: 0,
      shapeOffsetY: 0,
      shapeOffsetZ: 0,
      massCenterOffsetX: 0,
      massCenterOffsetY: 0,
      massCenterOffsetZ: 0,
      massOverride: 0,
      density: 1,
      friction: 0.3,
      restitution: 0.1,
      linearDamping: 0.1,
      angularDamping: 0.1,
      gravityScale: 1,
      layers: (1 << 4) | (1 << 0),
      masks: (1 << 4) | (1 << 0),
    };

    /**
     * Change properties like the properties panel does.
     * @param {gdjs.InGameEditor} editor
     * @param {Object} properties
     */
    const changeObjectBehavior = (editor, properties) => {
      const container = editor.getEditedInstanceContainer();
      if (!container) throw new Error('No scene is edited.');
      new gdjs.HotReloader(
        editor.getRuntimeGame()
      ).hotReloadRuntimeSceneObjects(
        [
          // @ts-ignore - the content is not fully typed.
          createCubeData('A', [{ ...physics3DBehavior, ...properties }]),
        ],
        container
      );
    };

    it('follow the properties of the object and of the instance, and its size', async () => {
      const editor = await createInGameEditor([[physics3DBehavior]]);
      editor.setSelectedObjects(['A']);
      editor.updateAndRender();
      expectBoxToBe(getDrawnBox(editor), [0, 0, 0], [100, 100, 100]);

      changeObjectBehavior(editor, {
        shapeDimensionC: 40,
        shapeOffsetX: 5,
        shapeOffsetZ: 30,
        massCenterOffsetZ: -20,
      });
      editor.updateAndRender();
      expectBoxToBe(getDrawnBox(editor), [5, 0, 60], [105, 100, 100]);

      getObject(editor, 'A').setWidth(300);
      editor.updateAndRender();
      expectBoxToBe(getDrawnBox(editor), [5, 0, 60], [305, 100, 100]);

      const behavior = /** @type {gdjs.RuntimeBehavior} */ (
        getObject(editor, 'A').getBehavior('Physics3D')
      );
      behavior.applyBehaviorOverriding({
        name: 'Physics3D',
        type: 'Physics3D::Physics3DBehavior',
        // @ts-ignore - properties of the behavior.
        shapeOffsetZ: 0,
      });
      editor.updateAndRender();
      expectBoxToBe(getDrawnBox(editor), [5, 0, 30], [305, 100, 70]);

      changeObjectBehavior(editor, {
        shape: 'Capsule',
        shapeOrientation: 'Y',
        shapeDimensionA: 10,
        shapeDimensionB: 80,
      });
      getObject(editor, 'A').setWidth(100);
      editor.updateAndRender();
      expectBoxToBe(getDrawnBox(editor), [40, 10, 40], [60, 90, 60]);
    });

    it('draw a box instead of a shape with too many triangles', async () => {
      const editor = await createInGameEditor([[physics3DBehavior]]);
      const behavior = /** @type {gdjs.Physics3DRuntimeBehavior} */ (
        getObject(editor, 'A').getBehavior('Physics3D')
      );
      const createShape = sinon.spy(behavior, 'createShape');
      const heightField = {
        columns: 1000,
        rows: 1000,
        heights: new Float32Array(1000 * 1000),
      };
      getObject(editor, 'A').getSurface = () => ({
        getVersion: () => 1,
        getChangedArea: () => null,
        getTriangles: () => null,
        getHeightField: () => heightField,
      });
      editor.setSelectedObjects(['A']);
      editor.updateAndRender();

      expect(createShape.callCount).to.be(0);
      expectBoxToBe(getDrawnBox(editor), [0, 0, 0], [100, 100, 100]);
    });

    it('create shapes only after a change, and free their memory', async () => {
      const editor = await createInGameEditor([[physics3DBehavior]]);
      const object = getObject(editor, 'A');
      const behavior = /** @type {gdjs.Physics3DRuntimeBehavior} */ (
        object.getBehavior('Physics3D')
      );
      const createShape = sinon.spy(behavior, 'createShape');
      // Only draw helpers, as rendering 1000 frames is slow.
      const updateHelpers = () =>
        gdjs.callbacksInGameEditorPostStep.forEach((callback) =>
          callback(editor)
        );
      const changeAndSelect = (/** @type {number} */ index) => {
        behavior.setShapeOffsetZ(index % 50);
        object.setWidth(100 + (index % 70));
        editor.setSelectedObjects(['A']);
        updateHelpers();
        updateHelpers();
        editor.setSelectedObjects([]);
        updateHelpers();
      };
      const getFreeMemory = () => behavior._sharedData.jolt.sGetFreeMemory();

      for (let index = 0; index < 10; index++) changeAndSelect(index);
      expect(createShape.callCount).to.be(10);
      const freeMemory = getFreeMemory();
      for (let index = 0; index < 1000; index++) changeAndSelect(index);
      expect(createShape.callCount).to.be(1010);
      // Shapes use hundreds of bytes each. The alignment of the last one can
      // change a few bytes.
      expect(getFreeMemory()).to.not.be.below(freeMemory - 100);
      expect(behavior._body).to.be(null);
    });
  });
});
