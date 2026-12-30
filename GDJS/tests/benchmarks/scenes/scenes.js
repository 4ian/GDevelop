// @ts-check

/**
 * Scene benchmarks: scenes run like in a game (objects, behaviors, events
 * and rendering), measured by the gameplay test harness (`harness.benchmark`).
 * Events are written like the code generated for them.
 */
describe('Scene benchmarks', function () {
  const imageResourceName = 'base/GDJS/tests/tests-utils/assets/64x64.jpg';
  // A small resolution and small objects: on machines without GPU, pixels
  // are drawn by the CPU, which is slow and is not the work of the engine
  // being measured (it does not depend on the size of objects).
  const gameWidth = 320;
  const gameHeight = 240;

  /** @param {number} ms */
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /**
   * @param {gdjs.RuntimeScene} runtimeScene
   * @param {string} objectName
   */
  const getObjects = (runtimeScene, objectName) =>
    runtimeScene.getObjects(objectName) || [];

  /**
   * @param {string} name
   * @param {Array<BehaviorData & any>} behaviors
   * @returns {gdjs.SpriteObjectData}
   */
  const createSpriteObjectData = (name, behaviors = []) => ({
    name,
    type: 'Sprite',
    variables: [],
    behaviors,
    effects: [],
    updateIfNotVisible: false,
    animations: [
      {
        name: 'Idle',
        useMultipleDirections: false,
        directions: [
          {
            timeBetweenFrames: 0,
            looping: false,
            sprites: [
              {
                image: imageResourceName,
                points: [],
                originPoint: { name: 'origine', x: 0, y: 0 },
                centerPoint: { name: 'centre', x: 0, y: 0, automatic: true },
                hasCustomCollisionMask: false,
                customCollisionMask: [],
              },
            ],
          },
        ],
      },
    ],
  });

  const lightingLayerName = 'Lighting';

  /**
   * @param {string} name
   * @param {string} texture The image resource of the light, or '' for a
   * light drawn as a circle.
   * @returns {gdjs.LightObjectData}
   */
  const createLightObjectData = (name, texture) => ({
    name,
    type: 'Lighting::LightObject',
    variables: [],
    behaviors: [],
    effects: [],
    content: { radius: 80, color: '255;200;120', texture, debugMode: false },
  });

  /**
   * Lights placed at random in the scene, in the lighting layer.
   * @param {string} name
   * @param {number} count
   * @param {() => number} random
   * @returns {Array<InstanceData>}
   */
  const createRandomLightInstances = (name, count, random) =>
    createRandomInstances(name, count, { width: 0, height: 0 }, random).map(
      (instance) => ({ ...instance, layer: lightingLayerName })
    );

  /**
   * @param {string} name
   * @returns {gdjs.TextObjectData}
   */
  const createTextObjectData = (name) => ({
    name,
    type: 'TextObject::Text',
    variables: [],
    behaviors: [],
    effects: [],
    content: {
      characterSize: 12,
      font: '',
      bold: false,
      italic: false,
      underlined: false,
      color: '255;255;255',
      text: 'Score: 0',
      textAlignment: 'left',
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
  });

  /**
   * @param {string} name
   * @param {Array<BehaviorData & any>} behaviors
   * @param {{materialType?: 'Basic' | 'StandardWithoutMetalness', isCastingShadow?: boolean, isReceivingShadow?: boolean}} options
   * @returns {gdjs.Cube3DObjectData}
   */
  const createCubeObjectData = (name, behaviors, options = {}) =>
    /** @type {gdjs.Cube3DObjectData} */ ({
      name,
      type: 'Scene3D::Cube3DObject',
      variables: [],
      behaviors,
      effects: [],
      content: {
        width: 16,
        height: 16,
        depth: 16,
        enableTextureTransparency: false,
        facesOrientation: 'Y',
        frontFaceResourceName: imageResourceName,
        backFaceResourceName: imageResourceName,
        backFaceUpThroughWhichAxisRotation: 'X',
        leftFaceResourceName: imageResourceName,
        rightFaceResourceName: imageResourceName,
        topFaceResourceName: imageResourceName,
        bottomFaceResourceName: imageResourceName,
        frontFaceResourceRepeat: false,
        backFaceResourceRepeat: false,
        leftFaceResourceRepeat: false,
        rightFaceResourceRepeat: false,
        topFaceResourceRepeat: false,
        bottomFaceResourceRepeat: false,
        tileScale: 1,
        frontFaceVisible: true,
        backFaceVisible: true,
        leftFaceVisible: true,
        rightFaceVisible: true,
        topFaceVisible: true,
        bottomFaceVisible: true,
        tint: '255;255;255',
        isCastingShadow: false,
        isReceivingShadow: false,
        materialType: 'Basic',
        ...options,
      },
    });

  /**
   * @param {string} name
   * @param {{x: number, y: number, z?: number, width: number, height: number, depth?: number}} instance
   * @returns {InstanceData}
   */
  const createInstance = (name, { x, y, z, width, height, depth }) => ({
    persistentUuid: '',
    layer: '',
    name,
    x,
    y,
    z,
    angle: 0,
    zOrder: 0,
    customSize: true,
    width,
    height,
    depth,
    numberProperties: [],
    stringProperties: [],
    initialVariables: [],
  });

  /**
   * @param {string} name
   * @param {number} count
   * @param {{width: number, height: number, areaWidth?: number, areaHeight?: number, minY?: number}} options
   * @param {() => number} random
   */
  const createRandomInstances = (name, count, options, random) => {
    const areaWidth = options.areaWidth || gameWidth;
    const areaHeight = options.areaHeight || gameHeight;
    const instances = [];
    for (let i = 0; i < count; i++) {
      instances.push(
        createInstance(name, {
          x: random() * (areaWidth - options.width),
          y: (options.minY || 0) + random() * (areaHeight - options.height),
          width: options.width,
          height: options.height,
        })
      );
    }
    return instances;
  };

  /**
   * Run the scene with the gameplay test harness, and report the measures of
   * `harness.benchmark`.
   * @param {{
   *   name: string,
   *   objects: Array<ObjectData>,
   *   instances: Array<InstanceData>,
   *   behaviorsSharedData?: Array<BehaviorSharedData & any>,
   *   eventsBasedObjects?: Array<EventsBasedObjectData>,
   *   eventsFunction?: (runtimeScene: gdjs.RuntimeScene) => void,
   *   renderingType?: '' | '2d' | '3d' | '2d+3d',
   *   layerEffects?: Array<EffectData>,
   *   hasLightingLayer?: boolean,
   *   warmupFrames?: number,
   *   frames?: number,
   * }} scene
   */
  const runSceneBenchmark = async ({
    name,
    objects,
    instances,
    behaviorsSharedData,
    eventsBasedObjects,
    eventsFunction,
    renderingType,
    layerEffects,
    hasLightingLayer,
    warmupFrames,
    frames,
  }) => {
    // The physics engines are loaded asynchronously, and needed even by games
    // not using them (to dispose them).
    for (let i = 0; i < 400 && !(window.Box2D && window.Jolt); i++) {
      await delay(5);
    }
    const mangledName = 'SceneBenchmark' + name.replace(/[^A-Za-z0-9]/g, '');
    // Where the events of a scene are found (see `setEventsGeneratedCodeFunction`).
    // @ts-ignore
    gdjs[mangledName + 'Code'] = { func: eventsFunction || (() => {}) };
    const projectData = gdjs.createProjectData({
      layouts: [
        {
          r: 0,
          v: 0,
          b: 0,
          mangledName,
          name,
          stopSoundsOnStartup: false,
          title: '',
          behaviorsSharedData: behaviorsSharedData || [],
          objects,
          objectsGroups: [],
          instances,
          layers: [
            {
              name: '',
              renderingType,
              visibility: true,
              cameras: [],
              effects: layerEffects || [],
              ambientLightColorR: 200,
              ambientLightColorG: 200,
              ambientLightColorB: 200,
              isLightingLayer: false,
              followBaseLayerCamera: false,
            },
            ...(hasLightingLayer
              ? [
                  {
                    name: lightingLayerName,
                    visibility: true,
                    cameras: [],
                    effects: [],
                    ambientLightColorR: 40,
                    ambientLightColorG: 40,
                    ambientLightColorB: 60,
                    isLightingLayer: true,
                    followBaseLayerCamera: true,
                  },
                ]
              : []),
          ],
          variables: [],
          usedResources: [],
          renderer3DWorldScale: 100,
          uiSettings: {
            grid: false,
            gridType: 'rectangular',
            gridWidth: 10,
            gridHeight: 10,
            gridOffsetX: 0,
            gridOffsetY: 0,
            gridColor: 0,
            gridAlpha: 1,
            snap: false,
            windowMask: false,
          },
        },
      ],
      resources: {
        resources: [
          {
            kind: 'image',
            name: imageResourceName,
            metadata: '',
            file: imageResourceName,
            userAdded: true,
          },
        ],
      },
      propertiesOverrides: {
        windowWidth: gameWidth,
        windowHeight: gameHeight,
      },
    });
    if (eventsBasedObjects) {
      projectData.eventsFunctionsExtensions = [
        {
          name: customObjectsExtensionName,
          eventsBasedObjects,
          sceneVariables: [],
          globalVariables: [],
        },
      ];
    }
    const runtimeGame = new gdjs.RuntimeGame(projectData);
    // The assets of the scene are loaded by `harness.goToScene`.
    runtimeGame.getRenderer().createStandardCanvas(document.body);

    const result = await gdjs.gameplayTests.runGameplayTest(runtimeGame, {
      testName: name,
      timeoutMs: 120000,
      maxScreenshots: 0,
      source: [
        'harness.setRandomSeed(1);',
        `await harness.goToScene(${JSON.stringify(name)});`,
        `await harness.benchmark(${JSON.stringify(name)}, ${JSON.stringify({
          warmupFrames: warmupFrames || 30,
          frames: frames || 200,
        })});`,
      ].join('\n'),
    });
    runtimeGame.dispose(true);
    // @ts-ignore
    delete gdjs[mangledName + 'Code'];

    expect(result.errors).to.eql([]);
    expect(result.status).to.be('passed');
    const benchmarkResult = result.benchmarks[0];
    reportBenchmarkResult({
      name: 'Scene: ' + name,
      samplesMs: benchmarkResult.frameTimesMs,
      counters: {
        drawCallsPerFrame: benchmarkResult.drawCallsPerFrame,
        objectsCount: benchmarkResult.objectsCount,
        stateChecksum: benchmarkResult.stateChecksum,
      },
    });
    console.log(
      `${name}: ${benchmarkResult.medianFrameTimeMs}ms per frame (median), ` +
        `${benchmarkResult.drawCallsPerFrame} draw calls per frame, ` +
        `${benchmarkResult.objectsCount} objects. Slowest sections: ` +
        benchmarkResult.sections
          .slice(0, 4)
          .map((section) => `${section.name} ${section.avgTimeMs}ms`)
          .join(', ')
    );
  };

  it('benchmark static sprites', async function () {
    this.timeout(120000);
    await runSceneBenchmark({
      name: 'Static sprites (10000)',
      objects: [createSpriteObjectData('Tile')],
      instances: createRandomInstances(
        'Tile',
        10000,
        { width: 4, height: 4 },
        makeSeededRandom(1)
      ),
    });
  });

  it('benchmark moving and rotating sprites', async function () {
    this.timeout(120000);
    await runSceneBenchmark({
      name: 'Moving and rotating sprites (5000)',
      objects: [createSpriteObjectData('Ship')],
      instances: createRandomInstances(
        'Ship',
        5000,
        { width: 4, height: 4 },
        makeSeededRandom(1)
      ),
      eventsFunction: (runtimeScene) => {
        for (const ship of getObjects(runtimeScene, 'Ship')) {
          ship.rotate(90);
          ship.addPolarForce(ship.getAngle(), 60, 0);
          ship.setPosition(
            (ship.getX() + gameWidth) % gameWidth,
            (ship.getY() + gameHeight) % gameHeight
          );
        }
      },
    });
  });

  it('benchmark collisions and separation', async function () {
    this.timeout(120000);
    const random = makeSeededRandom(1);
    const area = { width: 10, height: 10, areaWidth: 640, areaHeight: 480 };
    const enemies = [];
    const obstacles = [];
    const enemiesLists = Hashtable.newFrom({ Enemy: enemies });
    const obstaclesLists = Hashtable.newFrom({ Obstacle: obstacles });
    await runSceneBenchmark({
      name: 'Collisions and separation (500 vs 500)',
      objects: [
        createSpriteObjectData('Enemy'),
        createSpriteObjectData('Obstacle'),
      ],
      instances: [
        ...createRandomInstances('Enemy', 500, area, random),
        ...createRandomInstances('Obstacle', 500, area, random),
      ],
      eventsFunction: (runtimeScene) => {
        gdjs.copyArray(getObjects(runtimeScene, 'Enemy'), enemies);
        for (const enemy of enemies) {
          enemy.addForceTowardPosition(320, 240, 40, 0);
        }
        gdjs.copyArray(getObjects(runtimeScene, 'Obstacle'), obstacles);
        if (
          gdjs.evtTools.object.hitBoxesCollisionTest(
            enemiesLists,
            obstaclesLists,
            false,
            runtimeScene,
            false
          )
        ) {
          for (const enemy of enemies) {
            enemy.separateFromObjectsList(obstaclesLists, false);
          }
        }
      },
      warmupFrames: 30,
      frames: 120,
    });
  });

  it('benchmark physics 2D bodies', async function () {
    this.timeout(120000);
    const physicsBehavior = {
      name: 'Physics2',
      type: 'Physics2::Physics2Behavior',
      bodyType: 'Dynamic',
      bullet: false,
      fixedRotation: false,
      canSleep: true,
      shape: 'Box',
      shapeDimensionA: 0,
      shapeDimensionB: 0,
      shapeOffsetX: 0,
      shapeOffsetY: 0,
      polygonOrigin: 'Center',
      vertices: [],
      density: 1,
      friction: 0.3,
      restitution: 0.1,
      linearDamping: 0,
      angularDamping: 0.1,
      gravityScale: 1,
      layers: 1,
      masks: 1,
    };
    await runSceneBenchmark({
      name: 'Physics 2D (500 bodies)',
      objects: [
        createSpriteObjectData('Box', [physicsBehavior]),
        createSpriteObjectData('Ground', [
          { ...physicsBehavior, bodyType: 'Static' },
        ]),
      ],
      instances: [
        ...createRandomInstances(
          'Box',
          500,
          { width: 8, height: 8, areaHeight: 400, minY: -400 },
          makeSeededRandom(1)
        ),
        createInstance('Ground', {
          x: 0,
          y: gameHeight - 16,
          width: gameWidth,
          height: 16,
        }),
      ],
      behaviorsSharedData: [
        {
          name: 'Physics2',
          type: 'Physics2::Physics2Behavior',
          gravityX: 0,
          gravityY: 9.8,
          scaleX: 100,
          scaleY: 100,
        },
      ],
    });
  });

  it('benchmark physics 3D bodies', async function () {
    this.timeout(120000);
    const physicsBehavior = {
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
    const random = makeSeededRandom(1);
    const boxes = [];
    for (let i = 0; i < 500; i++) {
      boxes.push(
        createInstance('Box', {
          x: random() * gameWidth,
          y: random() * gameHeight,
          z: 50 + random() * 800,
          width: 16,
          height: 16,
          depth: 16,
        })
      );
    }
    await runSceneBenchmark({
      name: 'Physics 3D (500 bodies)',
      objects: [
        createCubeObjectData('Box', [physicsBehavior]),
        createCubeObjectData('Ground', [
          { ...physicsBehavior, bodyType: 'Static' },
        ]),
      ],
      instances: [
        ...boxes,
        createInstance('Ground', {
          x: -100,
          y: -100,
          z: -16,
          width: gameWidth + 200,
          height: gameHeight + 200,
          depth: 16,
        }),
      ],
      renderingType: '3d',
      behaviorsSharedData: [
        {
          name: 'Physics3D',
          type: 'Physics3D::Physics3DBehavior',
          gravityX: 0,
          gravityY: 0,
          gravityZ: -9.8,
          worldScale: 100,
        },
      ],
    });
  });

  it('benchmark 3D scene with lights and shadows', async function () {
    this.timeout(120000);
    const levelWidth = gameWidth * 4;
    const levelHeight = gameHeight * 4;
    const random = makeSeededRandom(1);
    const walls = [];
    for (let i = 0; i < 1500; i++) {
      walls.push(
        createInstance('Wall', {
          x: random() * levelWidth,
          y: random() * levelHeight,
          z: 0,
          width: 16,
          height: 16,
          depth: 16 + random() * 48,
        })
      );
    }
    const crates = [];
    for (let i = 0; i < 300; i++) {
      crates.push(
        createInstance('Crate', {
          x: random() * levelWidth,
          y: random() * levelHeight,
          z: random() * 64,
          width: 8,
          height: 8,
          depth: 8,
        })
      );
    }
    const litCube = {
      materialType: /** @type {'StandardWithoutMetalness'} */ (
        'StandardWithoutMetalness'
      ),
      isCastingShadow: true,
      isReceivingShadow: true,
    };
    await runSceneBenchmark({
      name: '3D scene with lights and shadows (1800 cubes)',
      objects: [
        createCubeObjectData('Ground', [], litCube),
        createCubeObjectData('Wall', [], litCube),
        createCubeObjectData('Crate', [], litCube),
      ],
      instances: [
        createInstance('Ground', {
          x: 0,
          y: 0,
          z: -16,
          width: levelWidth,
          height: levelHeight,
          depth: 16,
        }),
        ...walls,
        ...crates,
      ],
      renderingType: '3d',
      layerEffects: [
        {
          name: 'Ambient',
          effectType: 'Scene3D::AmbientLight',
          doubleParameters: { intensity: 0.4 },
          stringParameters: { color: '255;255;255' },
          booleanParameters: {},
        },
        {
          name: 'Sun',
          effectType: 'Scene3D::DirectionalLight',
          doubleParameters: { intensity: 0.8, elevation: 45, rotation: 30 },
          stringParameters: {
            color: '255;255;255',
            top: 'Z+',
            shadowQuality: 'medium',
          },
          booleanParameters: { isCastingShadow: true },
        },
      ],
      // Like the camera of a 3D game: tilted, travelling through the level so
      // that objects enter and leave its view, and the shadows follow it.
      eventsFunction: (runtimeScene) => {
        const layer = runtimeScene.getLayer('');
        layer.setCameraRotationX(45, 0);
        layer.setCameraX((layer.getCameraX(0) + 2) % levelWidth, 0);
        layer.setCameraY(levelHeight / 2, 0);
        for (const crate of getObjects(runtimeScene, 'Crate')) {
          const crate3D = /** @type {gdjs.Cube3DRuntimeObject} */ (crate);
          crate3D.setAngle(crate3D.getAngle() + 3);
          crate3D.setRotationX(crate3D.getRotationX() + 2);
          crate3D.setX((crate3D.getX() + 1) % levelWidth);
        }
      },
    });
  });

  it('benchmark platformer characters', async function () {
    this.timeout(120000);
    const platforms = [];
    for (let x = 0; x < gameWidth; x += 32) {
      platforms.push(
        createInstance('Platform', {
          x,
          y: gameHeight - 16,
          width: 32,
          height: 16,
        })
      );
    }
    for (let x = 16; x < gameWidth; x += 96) {
      platforms.push(
        createInstance('Platform', {
          x,
          y: gameHeight - 80,
          width: 48,
          height: 8,
        })
      );
    }
    await runSceneBenchmark({
      name: 'Platformer characters (300)',
      objects: [
        createSpriteObjectData('Player', [
          {
            type: 'PlatformBehavior::PlatformerObjectBehavior',
            name: 'PlatformerObject',
            gravity: 1000,
            maxFallingSpeed: 700,
            acceleration: 1500,
            deceleration: 1500,
            maxSpeed: 150,
            jumpSpeed: 400,
            canGrabPlatforms: false,
            ignoreDefaultControls: true,
            slopeMaxAngle: 60,
            jumpSustainTime: 0.2,
            useLegacyTrajectory: false,
            useRepeatedJump: false,
          },
        ]),
        createSpriteObjectData('Platform', [
          {
            type: 'PlatformBehavior::PlatformBehavior',
            name: 'Platform',
            platformType: 'NormalPlatform',
            canBeGrabbed: false,
            yGrabOffset: 0,
          },
        ]),
      ],
      instances: [
        ...createRandomInstances(
          'Player',
          300,
          { width: 8, height: 16, areaHeight: gameHeight - 100 },
          makeSeededRandom(1)
        ),
        ...platforms,
      ],
      eventsFunction: (runtimeScene) => {
        const timeFromStart = runtimeScene.getTimeManager().getTimeFromStart();
        const isGoingRight = Math.floor(timeFromStart / 2000) % 2 === 0;
        const isJumping = Math.floor(timeFromStart / 500) % 3 === 0;
        for (const player of getObjects(runtimeScene, 'Player')) {
          const platformer =
            /** @type {gdjs.PlatformerObjectRuntimeBehavior} */ (
              player.getBehavior('PlatformerObject')
            );
          if (isGoingRight) platformer.simulateRightKey();
          else platformer.simulateLeftKey();
          if (isJumping && player.id % 2 === 0) platformer.simulateJumpKey();
          if (player.getY() > gameHeight) player.setPosition(player.getX(), 0);
        }
      },
    });
  });

  it('benchmark text updates', async function () {
    this.timeout(120000);
    await runSceneBenchmark({
      name: 'Text updates (1000)',
      objects: [createTextObjectData('Score')],
      instances: createRandomInstances(
        'Score',
        1000,
        { width: 60, height: 12 },
        makeSeededRandom(1)
      ),
      eventsFunction: (runtimeScene) => {
        const score = Math.floor(
          runtimeScene.getTimeManager().getTimeFromStart() / 10
        );
        const texts = getObjects(runtimeScene, 'Score');
        for (let i = 0; i < texts.length; i++) {
          /** @type {gdjs.TextRuntimeObject} */ (texts[i]).setText(
            'Score: ' + gdjs.evtTools.common.toString(score + i)
          );
        }
      },
      warmupFrames: 10,
      frames: 40,
    });
  });

  it('benchmark objects creation and deletion', async function () {
    this.timeout(120000);
    await runSceneBenchmark({
      name: 'Objects creation and deletion (100 per frame)',
      objects: [createSpriteObjectData('Bullet')],
      instances: [],
      eventsFunction: (runtimeScene) => {
        for (let i = 0; i < 100; i++) {
          const bullet = runtimeScene.createObject('Bullet');
          if (bullet) {
            bullet.setPosition(
              Math.random() * gameWidth,
              Math.random() * gameHeight
            );
            bullet.setWidth(8);
            bullet.setHeight(8);
          }
        }
        const bullets = getObjects(runtimeScene, 'Bullet');
        if (bullets.length > 2000) {
          for (const bullet of bullets.slice(0, 100)) {
            bullet.deleteFromScene();
          }
        }
      },
    });
  });

  // Custom objects (events-based objects): their transformation is composed
  // from their own position, angle, scales and center of rotation, and used
  // by everything that reads where their children are - the renderer, the hit
  // boxes, and the conversions of the cursor into their inside.
  const customObjectsExtensionName = 'BenchmarkExtension';

  /**
   * An events-based object made of sprites (2D) or cubes (3D), with an area
   * of its own: the size and the center of rotation a GDevelop editor saves
   * with it.
   * @param {string} name
   * @param {{is3D?: boolean, childrenCount?: number}} options
   * @returns {EventsBasedObjectData}
   */
  const createEventsBasedObjectData = (name, { is3D, childrenCount = 2 }) => {
    const childName = is3D ? 'ChildCube' : 'ChildSprite';
    const childInstances = [];
    for (let i = 0; i < childrenCount; i++) {
      childInstances.push(
        createInstance(childName, {
          x: 16 * i,
          y: 0,
          z: 0,
          width: 16,
          height: 16,
          depth: 16,
        })
      );
    }
    return /** @type {EventsBasedObjectData} */ ({
      name,
      isInnerAreaFollowingParentSize: false,
      objects: [
        is3D
          ? createCubeObjectData(childName, [])
          : createSpriteObjectData(childName),
      ],
      objectsGroups: [],
      instances: childInstances,
      layers: [],
      behaviorsSharedData: [],
      variables: [],
      usedResources: [{ name: imageResourceName }],
      editionSettings: {
        grid: false,
        gridType: 'rectangular',
        gridWidth: 10,
        gridHeight: 10,
        gridOffsetX: 0,
        gridOffsetY: 0,
        gridColor: 0,
        gridAlpha: 1,
        snap: false,
        windowMask: false,
      },
      areaMinX: 0,
      areaMinY: 0,
      areaMinZ: 0,
      areaMaxX: 16 * childrenCount,
      areaMaxY: 16,
      areaMaxZ: is3D ? 16 : 0,
      _initialInnerArea: null,
      variants: [],
    });
  };

  /**
   * @param {string} name
   * @param {{is3D?: boolean}} options
   * @returns {ObjectData}
   */
  const createCustomObjectData = (name, { is3D }) =>
    /** @type {ObjectData} */ ({
      name,
      type: customObjectsExtensionName + '::' + name,
      variables: [],
      behaviors: [],
      effects: [],
      variant: '',
      isInnerAreaFollowingParentSize: false,
      // Custom objects don't use these dimensions.
      content: is3D ? { width: 0, height: 0, depth: 0 } : {},
    });

  /**
   * Make the type of a custom object usable in a scene, like the code
   * generated for an events-based object does.
   * @param {string} name
   * @param {{is3D?: boolean}} options
   */
  const registerCustomObjectType = (name, { is3D }) =>
    gdjs.registerObject(
      customObjectsExtensionName + '::' + name,
      is3D ? gdjs.CustomRuntimeObject3D : gdjs.CustomRuntimeObject2D
    );

  it('benchmark custom objects moving and rotating', async function () {
    this.timeout(120000);
    registerCustomObjectType('Turret', {});
    await runSceneBenchmark({
      name: 'Custom objects moving and rotating (2000)',
      objects: [createCustomObjectData('Turret', {})],
      eventsBasedObjects: [createEventsBasedObjectData('Turret', {})],
      instances: createRandomInstances(
        'Turret',
        2000,
        { width: 8, height: 4 },
        makeSeededRandom(1)
      ),
      eventsFunction: (runtimeScene) => {
        for (const turret of getObjects(runtimeScene, 'Turret')) {
          turret.rotate(90);
          turret.setX((turret.getX() + 1) % gameWidth);
          turret.setY((turret.getY() + 0.5) % gameHeight);
        }
      },
    });
  });

  it('benchmark custom objects with moving children', async function () {
    this.timeout(120000);
    registerCustomObjectType('Carrier', {});
    await runSceneBenchmark({
      name: 'Custom objects with moving children (1000)',
      objects: [createCustomObjectData('Carrier', {})],
      eventsBasedObjects: [createEventsBasedObjectData('Carrier', {})],
      instances: createRandomInstances(
        'Carrier',
        1000,
        { width: 8, height: 4 },
        makeSeededRandom(1)
      ),
      eventsFunction: (runtimeScene) => {
        for (const object of getObjects(runtimeScene, 'Carrier')) {
          const carrier = /** @type {gdjs.CustomRuntimeObject2D} */ (object);
          const childrenContainer = carrier.getChildrenContainer();
          for (const child of childrenContainer.getObjects('ChildSprite') ||
            []) {
            child.setX((child.getX() + 1) % 32);
          }
          // What a game does with such an object: read where it is now.
          carrier.getHitBoxes();
        }
      },
    });
  });

  it('benchmark custom objects reading the cursor', async function () {
    this.timeout(120000);
    registerCustomObjectType('Button', {});
    await runSceneBenchmark({
      name: 'Custom objects reading the cursor (2000)',
      objects: [createCustomObjectData('Button', {})],
      eventsBasedObjects: [createEventsBasedObjectData('Button', {})],
      instances: createRandomInstances(
        'Button',
        2000,
        { width: 8, height: 4 },
        makeSeededRandom(1)
      ),
      eventsFunction: (runtimeScene) => {
        for (const object of getObjects(runtimeScene, 'Button')) {
          const button = /** @type {gdjs.CustomRuntimeObject2D} */ (object);
          button.setAngle(button.getAngle() + 1);
          // The events of the object read the cursor inside it, which is the
          // transformation of the object undone (`convertCoords`).
          const childrenContainer = button.getChildrenContainer();
          gdjs.evtTools.input.getCursorX(childrenContainer, '', 0);
          gdjs.evtTools.input.getCursorY(childrenContainer, '', 0);
        }
      },
    });
  });

  it('benchmark 3D custom objects moving and rotating', async function () {
    this.timeout(120000);
    registerCustomObjectType('Tank', { is3D: true });
    await runSceneBenchmark({
      name: '3D custom objects moving and rotating (500)',
      objects: [createCustomObjectData('Tank', { is3D: true })],
      // One cube per object: on a machine without GPU, drawing the faces of
      // the cubes would cost far more than the engine work being measured.
      eventsBasedObjects: [
        createEventsBasedObjectData('Tank', { is3D: true, childrenCount: 1 }),
      ],
      instances: createRandomInstances(
        'Tank',
        500,
        { width: 8, height: 4 },
        makeSeededRandom(1)
      ),
      renderingType: '2d+3d',
      eventsFunction: (runtimeScene) => {
        for (const tank of getObjects(runtimeScene, 'Tank')) {
          const tank3D = /** @type {gdjs.CustomRuntimeObject3D} */ (tank);
          tank3D.setAngle(tank3D.getAngle() + 3);
          tank3D.setRotationX(tank3D.getRotationX() + 1);
          tank3D.setX((tank3D.getX() + 1) % gameWidth);
          tank3D.setZ((tank3D.getZ() + 0.5) % 64);
          tank3D.getHitBoxes();
        }
      },
    });
  });

  /**
   * Lights, drawn as circles or with a texture, among sprites that are light
   * obstacles: the lights cast rays toward every vertex of the obstacles
   * around them each frame.
   * @param {{name: string, eventsFunction?: (runtimeScene: gdjs.RuntimeScene) => void}} options
   */
  const runLightsSceneBenchmark = ({ name, eventsFunction }) => {
    const random = makeSeededRandom(1);
    return runSceneBenchmark({
      name,
      objects: [
        createLightObjectData('Light', ''),
        createLightObjectData('TexturedLight', imageResourceName),
        createSpriteObjectData('Wall', [
          { type: 'Lighting::LightObstacleBehavior', name: 'LightObstacle' },
        ]),
      ],
      instances: [
        ...createRandomInstances('Wall', 200, { width: 8, height: 8 }, random),
        ...createRandomLightInstances('Light', 4, random),
        ...createRandomLightInstances('TexturedLight', 4, random),
      ],
      hasLightingLayer: true,
      eventsFunction,
    });
  };

  it('benchmark 2D lights among static obstacles', async function () {
    this.timeout(120000);
    await runLightsSceneBenchmark({
      name: '2D lights among static obstacles (8 lights, 200 obstacles)',
    });
  });

  it('benchmark 2D lights among moving obstacles', async function () {
    this.timeout(120000);
    await runLightsSceneBenchmark({
      name: '2D moving lights among moving obstacles (8 lights, 200 obstacles)',
      eventsFunction: (runtimeScene) => {
        const time = runtimeScene.getTimeManager().getTimeFromStart() / 1000;
        for (const light of [
          ...getObjects(runtimeScene, 'Light'),
          ...getObjects(runtimeScene, 'TexturedLight'),
        ]) {
          light.setPosition(
            light.getX() + Math.cos(time + light.id),
            light.getY() + Math.sin(time + light.id)
          );
          light.setAngle(light.getAngle() + 1);
        }
        for (const wall of getObjects(runtimeScene, 'Wall')) {
          if (wall.id % 2 === 0) wall.setAngle(wall.getAngle() + 2);
          else wall.setX(wall.getX() + Math.cos(time * 2 + wall.id) * 0.5);
        }
      },
    });
  });

  it('benchmark heavy events', async function () {
    this.timeout(120000);
    await runSceneBenchmark({
      name: 'Heavy events (variables, loops, strings)',
      objects: [createSpriteObjectData('Unit')],
      instances: createRandomInstances(
        'Unit',
        1000,
        { width: 8, height: 8 },
        makeSeededRandom(1)
      ),
      eventsFunction: (runtimeScene) => {
        const data = runtimeScene.getVariables().get('Data');
        for (let i = 0; i < 5000; i++) {
          const item = data.getChild('Item' + gdjs.evtTools.common.toString(i));
          item.setNumber(item.getAsNumber() * 0.99 + Math.sin(i));
        }
        const log = runtimeScene.getVariables().get('Log');
        log.pushValue(
          'Frame ' + gdjs.evtTools.common.toString(data.getChildrenCount())
        );
        if (log.getChildrenCount() > 100) log.removeAtIndex(0);
        for (const unit of getObjects(runtimeScene, 'Unit')) {
          const health = unit.getVariables().get('Health');
          health.add(1);
          if (health.getAsNumber() > 100) {
            health.setNumber(0);
            unit.setX((unit.getX() + 1) % gameWidth);
          }
          unit
            .getVariables()
            .get('Name')
            .setString('Unit ' + gdjs.evtTools.common.toString(unit.id));
        }
      },
    });
  });

  it('benchmark heavy scrolling dialog', async function () {
    this.timeout(120000);
    registerCustomObjectType('DialogItem', {});
    registerCustomObjectType('Dialog', {});

    const anchorBehavior = {
      name: 'Anchor',
      type: 'AnchorBehavior::AnchorBehavior',
      relativeToOriginalWindowSize: true,
      leftEdgeAnchor: 1,
      rightEdgeAnchor: 2,
      topEdgeAnchor: 1,
      bottomEdgeAnchor: 0,
      useLegacyBottomAndRightAnchors: false,
    };
    const itemTextData = {
      ...createTextObjectData('Label'),
      behaviors: [anchorBehavior],
    };
    const dialogItemData = /** @type {EventsBasedObjectData} */ ({
      name: 'DialogItem',
      isInnerAreaFollowingParentSize: false,
      objects: [
        createSpriteObjectData('Icon'),
        itemTextData,
        createTextObjectData('Price'),
      ],
      objectsGroups: [],
      instances: [
        createInstance('Icon', { x: 2, y: 2, width: 16, height: 16 }),
        createInstance('Label', { x: 22, y: 2, width: 80, height: 12 }),
        createInstance('Price', { x: 22, y: 14, width: 40, height: 10 }),
      ],
      layers: [],
      behaviorsSharedData: [],
      variables: [],
      usedResources: [{ name: imageResourceName }],
      editionSettings: {
        grid: false,
        gridType: 'rectangular',
        gridWidth: 10,
        gridHeight: 10,
        gridOffsetX: 0,
        gridOffsetY: 0,
        gridColor: 0,
        gridAlpha: 1,
        snap: false,
        windowMask: false,
      },
      areaMinX: 0,
      areaMinY: 0,
      areaMinZ: 0,
      areaMaxX: 110,
      areaMaxY: 26,
      areaMaxZ: 0,
      _initialInnerArea: null,
      variants: [],
    });

    const itemInstances = [];
    for (let i = 0; i < 100; i++) {
      itemInstances.push(
        createInstance('Item', {
          x: (i % 2) * 120,
          y: Math.floor(i / 2) * 30,
          width: 110,
          height: 26,
        })
      );
    }
    const dialogData = /** @type {EventsBasedObjectData} */ ({
      name: 'Dialog',
      isInnerAreaFollowingParentSize: false,
      objects: [createCustomObjectData('Item', {})],
      objectsGroups: [],
      instances: itemInstances,
      layers: [],
      behaviorsSharedData: [],
      variables: [],
      usedResources: [{ name: imageResourceName }],
      editionSettings: {
        grid: false,
        gridType: 'rectangular',
        gridWidth: 10,
        gridHeight: 10,
        gridOffsetX: 0,
        gridOffsetY: 0,
        gridColor: 0,
        gridAlpha: 1,
        snap: false,
        windowMask: false,
      },
      areaMinX: 0,
      areaMinY: 0,
      areaMinZ: 0,
      areaMaxX: 250,
      areaMaxY: 200,
      areaMaxZ: 0,
      _initialInnerArea: null,
      variants: [],
    });
    // Point the child object type at DialogItem.
    dialogData.objects[0].type = customObjectsExtensionName + '::DialogItem';

    let scroll = 0;
    await runSceneBenchmark({
      name: 'Heavy scrolling dialog (100 custom object items)',
      objects: [createCustomObjectData('Dialog', {})],
      eventsBasedObjects: [dialogItemData, dialogData],
      instances: [
        createInstance('Dialog', { x: 30, y: 20, width: 250, height: 200 }),
      ],
      eventsFunction: (runtimeScene) => {
        scroll = (scroll + 2) % 600;
        const dialog = /** @type {gdjs.CustomRuntimeObject2D} */ (
          getObjects(runtimeScene, 'Dialog')[0]
        );
        const items = dialog.getChildrenContainer().getObjects('Item') || [];
        for (let i = 0; i < items.length; i++) {
          const item = /** @type {gdjs.CustomRuntimeObject2D} */ (items[i]);
          const y = Math.floor(i / 2) * 30 - scroll;
          item.setPosition((i % 2) * 120, y);
          const isVisible = y > -26 && y < 200;
          item.hide(!isVisible);
          const itemContainer = item.getChildrenContainer();
          const icon = /** @type {gdjs.SpriteRuntimeObject} */ (
            (itemContainer.getObjects('Icon') || [])[0]
          );
          if (icon) icon.setAnimationName('Idle');
          const price = /** @type {gdjs.TextRuntimeObject} */ (
            (itemContainer.getObjects('Price') || [])[0]
          );
          if (price) price.setText('$' + gdjs.evtTools.common.toString(i * 10));
        }
      },
      warmupFrames: 20,
      frames: 100,
    });
  });

  it('benchmark hidden text objects creation and updates', async function () {
    this.timeout(120000);
    await runSceneBenchmark({
      name: 'Hidden text objects creation and updates (40 per frame)',
      objects: [createTextObjectData('HiddenLabel')],
      instances: [],
      eventsFunction: (runtimeScene) => {
        const frame = Math.floor(
          runtimeScene.getTimeManager().getTimeFromStart() / 16
        );
        for (let i = 0; i < 40; i++) {
          const text = /** @type {gdjs.TextRuntimeObject | null} */ (
            runtimeScene.createObject('HiddenLabel')
          );
          if (text) {
            text.hide(true);
            text.extraInitializationFromInitialInstance({
              angle: 0,
              customSize: true,
              width: 120,
              height: 20,
              layer: '',
              name: 'HiddenLabel',
              persistentUuid: '',
              x: 10,
              y: 10,
              zOrder: 1,
              numberProperties: [],
              stringProperties: [],
              initialVariables: [],
            });
            text.setText(
              'Item ' + gdjs.evtTools.common.toString(frame * 40 + i)
            );
            text.setColor('255;255;255');
          }
        }
        const texts = getObjects(runtimeScene, 'HiddenLabel');
        if (texts.length > 200) {
          for (const text of texts.slice(0, 40)) {
            text.deleteFromScene();
          }
        }
      },
      warmupFrames: 10,
      frames: 50,
    });
  });
});
