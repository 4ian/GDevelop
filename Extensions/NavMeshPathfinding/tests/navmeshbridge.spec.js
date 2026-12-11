// @ts-check
describe('NavMesh bridges (gdjs.NavMeshObstacleBridge)', function () {
  const characterBehaviorName = 'NavMeshCharacter';
  const frameDuration = 1000 / 60;
  const delay = (ms) => new Promise((res) => setTimeout(res, ms));

  before(async function () {
    // Give some time for the Recast navigation library (WASM) to be loaded.
    this.timeout(30000);
    await gdjs.getAllAsynchronouslyLoadingLibraryPromise();
  });

  /** @type {Array<gdjs.RuntimeScene>} */
  const createdScenes = [];

  afterEach(() => {
    // Free the memory of the navigation meshes and physics worlds.
    for (const runtimeScene of createdScenes) {
      runtimeScene.unloadScene();
    }
    createdScenes.length = 0;
  });

  const createScene = () => {
    const runtimeScene = new gdjs.RuntimeScene(gdjs.getPixiRuntimeGame());
    createdScenes.push(runtimeScene);
    runtimeScene.loadFromScene({
      sceneData: {
        layers: [
          {
            name: '',
            visibility: true,
            effects: [],
            cameras: [],
            ambientLightColorR: 0,
            ambientLightColorG: 0,
            ambientLightColorB: 0,
            isLightingLayer: false,
            followBaseLayerCamera: true,
          },
        ],
        variables: [],
        r: 0,
        v: 0,
        b: 0,
        renderer3DWorldScale: 100,
        mangledName: 'Scene1',
        name: 'Scene1',
        stopSoundsOnStartup: false,
        title: '',
        behaviorsSharedData: [],
        objects: [],
        objectsGroups: [],
        instances: [],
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
      },
      usedExtensionsWithVariablesData: [],
    });
    const characterSharedData = {
      name: characterBehaviorName,
      type: 'NavMeshPathfinding::NavMeshCharacterBehavior',
      cellSize: 10,
      cellDepth: 10,
      slopeMaxAngle: 50,
      stairHeightMax: 20,
      walkableRadius: -1,
      walkableDepth: 150,
      speedScaleY: 1,
    };
    runtimeScene.setInitialSharedDataForBehavior(
      characterBehaviorName,
      characterSharedData
    );
    const physics3DSharedData = {
      name: 'Physics3D',
      type: 'Physics3D::Physics3DBehavior',
      gravityX: 0,
      gravityY: 0,
      gravityZ: -9.8,
      worldScale: 100,
    };
    runtimeScene.setInitialSharedDataForBehavior(
      'Physics3D',
      physics3DSharedData
    );
    runtimeScene._timeManager.getElapsedTime = function () {
      return frameDuration;
    };
    return runtimeScene;
  };

  const addCube = (
    runtimeScene,
    name,
    behaviors,
    { width = 20, height = 20, depth = 20 } = {}
  ) => {
    const object = new gdjs.Cube3DRuntimeObject(runtimeScene, {
      name,
      type: 'Scene3D::Cube3DObject',
      effects: [],
      variables: [],
      behaviors,
      // @ts-ignore - the content is not fully typed.
      content: { width, height, depth },
    });
    runtimeScene.addObject(object);
    return object;
  };

  const obstacleBehaviorData = () => ({
    type: 'NavMeshPathfinding::NavMeshObstacleBehavior',
    name: 'NavMeshObstacle',
    shape: 'Box',
    meshShapeResourceName: '',
    obstacleOnly: false,
  });

  const characterBehaviorData = () => ({
    type: 'NavMeshPathfinding::NavMeshCharacterBehavior',
    name: characterBehaviorName,
    acceleration: 400,
    maxSpeed: 200,
    angularMaxSpeed: 180,
    rotateObject: false,
    angleOffset: 0,
    radius: 0,
    avoidanceSightRange: 120,
  });

  const physics3DBehaviorData = (overrides) => ({
    name: 'Physics3D',
    type: 'Physics3D::Physics3DBehavior',
    bodyType: 'Static',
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
    ...overrides,
  });

  const physicsCharacterBehaviorData = () => ({
    name: 'PhysicsCharacter3D',
    type: 'Physics3D::PhysicsCharacter3D',
    physics3D: 'Physics3D',
    jumpHeight: 200,
    jumpSustainTime: 0.2,
    gravity: 1000,
    fallingSpeedMax: 700,
    forwardAcceleration: 1200,
    forwardDeceleration: 1200,
    forwardSpeedMax: 600,
    sidewaysAcceleration: 800,
    sidewaysDeceleration: 800,
    sidewaysSpeedMax: 400,
    slopeMaxAngle: 50,
    stairHeightMax: 20,
    shouldBindObjectAndForwardAngle: true,
    canBePushed: true,
  });

  /**
   * Two platforms of 400 x 400 pixels, with their top at Z=20, separated by
   * a gap of 200 pixels on the X axis.
   */
  const addPlatforms = (runtimeScene, { withPhysics = false } = {}) => {
    const platforms = [];
    for (const x of [0, 600]) {
      const platform = addCube(
        runtimeScene,
        'Platform',
        // @ts-ignore - properties are not typed
        withPhysics
          ? [obstacleBehaviorData(), physics3DBehaviorData()]
          : [obstacleBehaviorData()],
        { width: 400, height: 400, depth: 20 }
      );
      platform.setPosition(x, 0);
      platform.setZ(0);
      platforms.push(platform);
    }
    return platforms;
  };

  const addCharacter = (runtimeScene, { withPhysics = false } = {}) => {
    const character = addCube(
      runtimeScene,
      'Character',
      // @ts-ignore - properties are not typed
      withPhysics
        ? [
            physics3DBehaviorData({ bodyType: 'Dynamic', shape: 'Capsule' }),
            physicsCharacterBehaviorData(),
            characterBehaviorData(),
          ]
        : [characterBehaviorData()],
      withPhysics
        ? { width: 40, height: 40, depth: 80 }
        : { width: 20, height: 20, depth: 20 }
    );
    character.setPosition(
      100 - character.getWidth() / 2,
      200 - character.getHeight() / 2
    );
    character.setZ(20);
    return character;
  };

  /** @returns {gdjs.NavMeshObstacleRuntimeBehavior} */
  const getObstacleBehavior = (object) =>
    // @ts-ignore - the behavior is from this extension.
    object.getBehavior('NavMeshObstacle');

  /** The platform at X 0: the bridges start on it. */
  const getWestPlatform = (runtimeScene) =>
    runtimeScene
      .getObjects('Platform')
      .find((platform) => platform.getX() === 0);

  /**
   * Add a bridge over the gap, stored on the west platform: from X 360 on
   * the west platform to X 640 on the east one. The west platform is at the
   * origin: the start relative to it is also its position in the scene.
   * @param {gdjs.RuntimeScene} runtimeScene
   * @param {{name?: string, direction?: gdjs.NavMeshBridgeDirection, jumpHeight?: number, startY?: number, endY?: number}} options
   * @returns {gdjs.NavMeshObstacleRuntimeBehavior} the obstacle behavior of the west platform.
   */
  const addBridge = (
    runtimeScene,
    {
      name = 'Bridge',
      direction = 'BothWays',
      jumpHeight = 50,
      startY = 200,
      endY = 200,
    } = {}
  ) => {
    const westObstacle = getObstacleBehavior(getWestPlatform(runtimeScene));
    westObstacle.setBridges([
      ...westObstacle.getBridges(),
      {
        name,
        startX: 360,
        startY,
        startZ: 20,
        endX: 640,
        endY,
        endZ: 20,
        direction,
        jumpHeight,
      },
    ]);
    return westObstacle;
  };

  /** @returns {gdjs.NavMeshCharacterRuntimeBehavior} */
  const getCharacterBehavior = (character) =>
    // @ts-ignore - the behavior is from this extension.
    character.getBehavior(characterBehaviorName);

  /** @returns {gdjs.PhysicsCharacter3DRuntimeBehavior} */
  const getPhysicsCharacterBehavior = (character) =>
    // @ts-ignore - the behavior is from another extension.
    character.getBehavior('PhysicsCharacter3D');

  /** Let the nav mesh be built (it's rebuilt at most every second). */
  const stepOneSecond = (runtimeScene) => {
    for (let stepIndex = 0; stepIndex < 62; stepIndex++) {
      runtimeScene.renderAndStep(frameDuration);
    }
  };

  /**
   * @param {gdjs.RuntimeScene} runtimeScene
   * @param {(stepIndex: number) => void} [onStep]
   */
  const stepUntilDestinationIsReached = (runtimeScene, character, onStep) => {
    const behavior = getCharacterBehavior(character);
    for (
      let stepIndex = 0;
      stepIndex < 600 && !behavior.destinationReached();
      stepIndex++
    ) {
      runtimeScene.renderAndStep(frameDuration);
      if (onStep) onStep(stepIndex);
    }
  };

  /**
   * Move the character to the other platform, and record what happened on
   * the way.
   */
  const crossTheGap = (runtimeScene, character, destinationX = 900) => {
    const behavior = getCharacterBehavior(character);
    behavior.moveTo(destinationX, 200, 20);
    const crossing = {
      pathFound: behavior.pathFound(),
      hasCrossedBridge: false,
      hasJumpedOverBridge: false,
      bridgeName: '',
      maxZ: 0,
      /** The position of the character when it left the bridge. */
      landingX: 0,
      landingY: 0,
      startX: 0,
      endX: 0,
    };
    let wasCrossingBridge = false;
    stepUntilDestinationIsReached(runtimeScene, character, () => {
      crossing.maxZ = Math.max(crossing.maxZ, character.getZ());
      const isCrossingBridge = behavior.isCrossingBridge();
      if (isCrossingBridge) {
        crossing.hasCrossedBridge = true;
        crossing.bridgeName = behavior.getBridgeName();
        crossing.startX = behavior.getBridgeStartX();
        crossing.endX = behavior.getBridgeEndX();
        if (behavior.isJumpingOverBridge()) {
          crossing.hasJumpedOverBridge = true;
        }
      } else if (wasCrossingBridge) {
        crossing.landingX = character.getCenterXInScene();
        crossing.landingY = character.getCenterYInScene();
      }
      wasCrossingBridge = isCrossingBridge;
    });
    return crossing;
  };

  it("can't reach the other platform without a bridge", function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    const character = addCharacter(runtimeScene);
    stepOneSecond(runtimeScene);

    const crossing = crossTheGap(runtimeScene, character);
    expect(getCharacterBehavior(character).destinationReached()).to.be(false);
    expect(crossing.hasCrossedBridge).to.be(false);
    // The character stays on the first platform.
    expect(character.getCenterXInScene()).to.be.below(420);
  });

  it('crosses a bridge over the gap, with an arc as high as the jump', function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    addBridge(runtimeScene, { jumpHeight: 50 });
    const character = addCharacter(runtimeScene);
    stepOneSecond(runtimeScene);

    const crossing = crossTheGap(runtimeScene, character);
    expect(crossing.pathFound).to.be(true);
    expect(getCharacterBehavior(character).destinationReached()).to.be(true);
    expect(crossing.hasCrossedBridge).to.be(true);
    expect(crossing.hasJumpedOverBridge).to.be(false);
    expect(crossing.bridgeName).to.be('Bridge');
    expect(crossing.startX).to.be.within(350, 370);
    expect(crossing.endX).to.be.within(630, 650);
    // The character jumped 50 pixels above the platforms...
    expect(crossing.maxZ).to.be.within(60, 72);
    // ...and landed on the end of the bridge.
    expect(crossing.landingX).to.be.within(620, 660);
    expect(crossing.landingY).to.be.within(185, 215);
    expect(getCharacterBehavior(character).isCrossingBridge()).to.be(false);
    expect(getCharacterBehavior(character).getBridgeName()).to.be('');
  });

  it('crosses a bridge back and forth when it can be crossed both ways', function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    addBridge(runtimeScene);
    const character = addCharacter(runtimeScene);
    stepOneSecond(runtimeScene);

    expect(crossTheGap(runtimeScene, character, 900).hasCrossedBridge).to.be(
      true
    );
    const crossingBack = crossTheGap(runtimeScene, character, 100);
    expect(crossingBack.hasCrossedBridge).to.be(true);
    expect(crossingBack.startX).to.be.within(630, 650);
    expect(crossingBack.endX).to.be.within(350, 370);
    expect(getCharacterBehavior(character).destinationReached()).to.be(true);
    expect(character.getCenterXInScene()).to.be.within(90, 110);
  });

  it('only enters a one-way bridge from its start', function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    addBridge(runtimeScene, { direction: 'StartToEnd' });
    const character = addCharacter(runtimeScene);
    stepOneSecond(runtimeScene);

    expect(crossTheGap(runtimeScene, character, 900).hasCrossedBridge).to.be(
      true
    );
    expect(getCharacterBehavior(character).destinationReached()).to.be(true);

    const crossingBack = crossTheGap(runtimeScene, character, 100);
    expect(crossingBack.hasCrossedBridge).to.be(false);
    expect(getCharacterBehavior(character).destinationReached()).to.be(false);
    expect(character.getCenterXInScene()).to.be.above(600);
  });

  it('only enters a bridge from its end when it goes from its end to its start', function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    const westObstacle = addBridge(runtimeScene, { direction: 'EndToStart' });
    const character = addCharacter(runtimeScene);
    stepOneSecond(runtimeScene);

    // The bridge goes from the east platform to the west one.
    expect(crossTheGap(runtimeScene, character, 900).hasCrossedBridge).to.be(
      false
    );

    // Changed at runtime, the bridge goes from the west platform.
    westObstacle.setBridges(
      westObstacle
        .getBridges()
        .map((bridge) => ({ ...bridge, direction: 'StartToEnd' }))
    );
    stepOneSecond(runtimeScene);
    character.setPosition(100 - 10, 200 - 10);
    character.setZ(20);
    const crossing = crossTheGap(runtimeScene, character, 900);
    expect(crossing.hasCrossedBridge).to.be(true);
    expect(crossing.startX).to.be.within(350, 370);
  });

  it('builds the navigation mesh again when the end of a bridge changes', function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    const westObstacle = addBridge(runtimeScene);
    const character = addCharacter(runtimeScene);
    stepOneSecond(runtimeScene);
    expect(crossTheGap(runtimeScene, character, 900).landingY).to.be.within(
      185,
      215
    );

    // The end of the bridge is moved on the other platform.
    westObstacle.setBridges(
      westObstacle.getBridges().map((bridge) => ({ ...bridge, endY: 300 }))
    );
    stepOneSecond(runtimeScene);
    character.setPosition(100 - 10, 200 - 10);
    character.setZ(20);
    const crossing = crossTheGap(runtimeScene, character, 900);
    expect(crossing.hasCrossedBridge).to.be(true);
    expect(crossing.landingX).to.be.within(620, 660);
    expect(crossing.landingY).to.be.within(285, 315);
    expect(getCharacterBehavior(character).destinationReached()).to.be(true);
  });

  it('moves the start of a bridge with its obstacle', function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    addBridge(runtimeScene);
    const character = addCharacter(runtimeScene);
    stepOneSecond(runtimeScene);

    // The west platform moves 100 pixels south: so does the start.
    getWestPlatform(runtimeScene).setY(100);
    stepOneSecond(runtimeScene);
    character.setPosition(100 - 10, 300 - 10);
    character.setZ(20);
    const behavior = getCharacterBehavior(character);
    behavior.moveTo(900, 300, 20);
    let startY = 0;
    stepUntilDestinationIsReached(runtimeScene, character, () => {
      if (behavior.isCrossingBridge()) {
        startY = behavior.getBridgeStartY();
      }
    });
    expect(startY).to.be.within(290, 310);
  });

  it('removes the bridges of an obstacle', function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    const westObstacle = addBridge(runtimeScene);
    const character = addCharacter(runtimeScene);
    stepOneSecond(runtimeScene);
    expect(crossTheGap(runtimeScene, character, 900).hasCrossedBridge).to.be(
      true
    );

    westObstacle.setBridges([]);
    stepOneSecond(runtimeScene);
    character.setPosition(100 - 10, 200 - 10);
    character.setZ(20);
    const crossing = crossTheGap(runtimeScene, character, 900);
    expect(crossing.hasCrossedBridge).to.be(false);
    expect(getCharacterBehavior(character).destinationReached()).to.be(false);
  });

  it('reads the bridges overridden on an instance, as JSON', function () {
    const runtimeScene = createScene();
    addPlatforms(runtimeScene);
    const westObstacle = getObstacleBehavior(getWestPlatform(runtimeScene));
    westObstacle.applyBehaviorOverriding({
      name: 'NavMeshObstacle',
      type: 'NavMeshPathfinding::NavMeshObstacleBehavior',
      // @ts-ignore - properties are not typed
      bridges: JSON.stringify([
        {
          name: 'North',
          startX: 360,
          startY: 100,
          startZ: 20,
          endX: 640,
          endY: 100,
          endZ: 20,
          direction: 'BothWays',
          jumpHeight: 50,
        },
        {
          name: 'South',
          startX: 360,
          startY: 300,
          startZ: 20,
          endX: 640,
          endY: 300,
          endZ: 20,
          direction: 'BothWays',
          jumpHeight: 50,
        },
      ]),
    });
    expect(westObstacle.getBridges().length).to.be(2);
    const character = addCharacter(runtimeScene);
    character.setPosition(100 - 10, 300 - 10);
    stepOneSecond(runtimeScene);

    const crossing = crossTheGap(runtimeScene, character, 900);
    expect(crossing.hasCrossedBridge).to.be(true);
    expect(crossing.bridgeName).to.be('South');
    expect(crossing.landingY).to.be.within(285, 315);
    expect(getCharacterBehavior(character).destinationReached()).to.be(true);
  });

  it('ignores invalid bridges', function () {
    expect(gdjs.parseNavMeshObstacleBridges('')).to.eql([]);
    expect(gdjs.parseNavMeshObstacleBridges('not JSON')).to.eql([]);
    expect(gdjs.parseNavMeshObstacleBridges('{}')).to.eql([]);
    const bridges = gdjs.parseNavMeshObstacleBridges(
      JSON.stringify([null, { name: 'Bridge', endX: 'far', direction: 'Up' }])
    );
    expect(bridges.length).to.be(1);
    expect(bridges[0].endX).to.be(0);
    expect(bridges[0].direction).to.be('BothWays');
  });

  describe('with a 3D physics character', function () {
    beforeEach(async function () {
      // Wait for the Jolt library to be loaded.
      for (let index = 0; index < 400 && !window.Jolt; index++) {
        await delay(5);
      }
      if (!window.Jolt) {
        throw new Error('Timeout loading Jolt.');
      }
    });

    it('jumps over the gap with the physics engine and lands on the other platform', function () {
      const runtimeScene = createScene();
      addPlatforms(runtimeScene, { withPhysics: true });
      addBridge(runtimeScene, { jumpHeight: 100 });
      const character = addCharacter(runtimeScene, { withPhysics: true });
      const physicsCharacter = getPhysicsCharacterBehavior(character);
      stepOneSecond(runtimeScene);
      expect(physicsCharacter.isOnFloor()).to.be(true);

      const crossing = crossTheGap(runtimeScene, character);
      expect(crossing.pathFound).to.be(true);
      expect(crossing.hasCrossedBridge).to.be(true);
      expect(crossing.hasJumpedOverBridge).to.be(true);
      expect(crossing.bridgeName).to.be('Bridge');
      // The character jumped at least as high as the bridge...
      expect(crossing.maxZ).to.be.above(100);
      // ...landed on the other platform...
      expect(crossing.landingX).to.be.within(600, 700);
      expect(crossing.landingY).to.be.within(170, 230);
      expect(physicsCharacter.isOnFloor()).to.be(true);
      // ...and walked to the destination.
      expect(getCharacterBehavior(character).destinationReached()).to.be(true);
      expect(character.getCenterXInScene()).to.be.within(880, 920);
      expect(character.getZ()).to.be.within(15, 25);
      // The character slows down again as usual once it landed.
      expect(physicsCharacter.getForwardDeceleration()).to.be(1200);
      expect(physicsCharacter.getSidewaysDeceleration()).to.be(800);
    });

    it('gives back its usual deceleration to the physics character when stopped in the air', function () {
      const runtimeScene = createScene();
      addPlatforms(runtimeScene, { withPhysics: true });
      addBridge(runtimeScene, { jumpHeight: 100 });
      const character = addCharacter(runtimeScene, { withPhysics: true });
      const physicsCharacter = getPhysicsCharacterBehavior(character);
      const behavior = getCharacterBehavior(character);
      stepOneSecond(runtimeScene);

      behavior.moveTo(900, 200, 20);
      for (
        let stepIndex = 0;
        stepIndex < 600 && !behavior.isJumpingOverBridge();
        stepIndex++
      ) {
        runtimeScene.renderAndStep(frameDuration);
      }
      expect(behavior.isJumpingOverBridge()).to.be(true);
      expect(physicsCharacter.getForwardDeceleration()).to.be(0);

      behavior.stop();
      expect(behavior.isCrossingBridge()).to.be(false);
      expect(physicsCharacter.getForwardDeceleration()).to.be(1200);
      expect(physicsCharacter.getSidewaysDeceleration()).to.be(800);
    });
  });
});
