// @ts-check
describe('gdjs.PhysicsCharacter3DRuntimeBehavior', () => {
  const delay = (ms) => new Promise((res) => setTimeout(res, ms));
  const frameDuration = 1000 / 60;

  beforeEach(async function () {
    // Wait for the Jolt library to be loaded.
    for (let index = 0; index < 400 && !window.Jolt; index++) {
      await delay(5);
    }
    if (!window.Jolt) {
      throw new Error('Timeout loading Jolt.');
    }
  });

  /** @type {gdjs.RuntimeScene[]} */
  const runtimeScenes = [];
  afterEach(() => {
    // Free the memory of the physics engine.
    for (const runtimeScene of runtimeScenes) {
      runtimeScene.unloadScene();
    }
    runtimeScenes.length = 0;
  });

  const createScene = () => {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScenes.push(runtimeScene);
    runtimeScene.loadFromScene({
      sceneData: {
        layers: [
          {
            name: '',
            visibility: true,
            cameras: [],
            effects: [],
            ambientLightColorR: 127,
            ambientLightColorB: 127,
            ambientLightColorG: 127,
            isLightingLayer: false,
            followBaseLayerCamera: false,
          },
        ],
        variables: [],
        r: 0,
        v: 0,
        b: 0,
        mangledName: 'Scene1',
        name: 'Scene1',
        stopSoundsOnStartup: false,
        title: '',
        renderer3DWorldScale: 100,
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
    return runtimeScene;
  };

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

  const addCube = (runtimeScene, name, behaviors, size) => {
    const object = new gdjs.Cube3DRuntimeObject(runtimeScene, {
      name,
      type: 'Scene3D::Cube3DObject',
      effects: [],
      variables: [],
      behaviors,
      // @ts-ignore
      content: {
        width: size.width,
        height: size.height,
        depth: size.depth,
      },
    });
    runtimeScene.addObject(object);
    return object;
  };

  const addPlatform = (
    runtimeScene,
    { x, y, z, width, height, depth },
    physics3DOverrides
  ) => {
    const platform = addCube(
      runtimeScene,
      'Platform',
      [physics3DBehaviorData({ bodyType: 'Static', ...physics3DOverrides })],
      { width, height, depth }
    );
    platform.setPosition(x, y);
    platform.setZ(z);
    return platform;
  };

  const addCharacter = (runtimeScene, { x, y, z }, physics3DOverrides) => {
    const character = addCube(
      runtimeScene,
      'Character',
      [
        physics3DBehaviorData({
          bodyType: 'Dynamic',
          shape: 'Capsule',
          ...physics3DOverrides,
        }),
        {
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
        },
      ],
      { width: 50, height: 50, depth: 100 }
    );
    character.setPosition(x, y);
    character.setZ(z);
    /** @type {gdjs.PhysicsCharacter3DRuntimeBehavior} */
    // @ts-ignore
    const behavior = character.getBehavior('PhysicsCharacter3D');
    return { character, behavior };
  };

  /**
   * A 500x500 platform, with its top at Z=100, and a character standing
   * on it, near its edge on the X axis.
   */
  const createSceneWithCharacterOnPlatform = (
    characterPhysics3DOverrides,
    platformPhysics3DOverrides
  ) => {
    const runtimeScene = createScene();
    const platform = addPlatform(
      runtimeScene,
      {
        x: 0,
        y: 0,
        z: 0,
        width: 500,
        height: 500,
        depth: 100,
      },
      platformPhysics3DOverrides
    );
    const { character, behavior } = addCharacter(
      runtimeScene,
      {
        x: 400,
        y: 225,
        z: 100,
      },
      characterPhysics3DOverrides
    );
    // Let the character land on the platform.
    for (let i = 0; i < 10; i++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isOnFloor()).to.be(true);
    expect(behavior.canJump()).to.be(true);
    return { runtimeScene, character, behavior, platform };
  };

  const walkOffThePlatform = (runtimeScene, character, behavior) => {
    for (let i = 0; i < 120 && behavior.isOnFloor(); i++) {
      behavior.simulateForwardKey();
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(character.getX()).to.be.greaterThan(500 - 25);
    expect(behavior.isOnFloor()).to.be(false);
    expect(behavior.isFallingWithoutJumping()).to.be(true);
    // Fall a bit more to be sure to be in the air.
    for (let i = 0; i < 5; i++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isFallingWithoutJumping()).to.be(true);
  };

  it('keeps the body of the character when the body type is changed', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene, {
      x: 0,
      y: 0,
      z: 0,
      width: 500,
      height: 500,
      depth: 100,
    });
    const { character, behavior } = addCharacter(runtimeScene, {
      x: 400,
      y: 225,
      z: 100,
    });
    /** @type {gdjs.Physics3DRuntimeBehavior} */
    // @ts-ignore
    const physics3D = character.getBehavior('Physics3D');

    // Changed right after the character is created, like an action following
    // the creation of the object, before the character handles its body.
    physics3D.setBodyType('Static');
    for (let i = 0; i < 10; i++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isOnFloor()).to.be(true);
    physics3D.setBodyType('Kinematic');
    walkOffThePlatform(runtimeScene, character, behavior);

    expect(physics3D.isDynamic()).to.be(true);
  });

  it('can change the body type while the character is deactivated, and uses its own body type once activated again', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    /** @type {gdjs.Physics3DRuntimeBehavior} */
    // @ts-ignore
    const physics3D = character.getBehavior('Physics3D');

    behavior.activate(false);
    physics3D.setBodyType('Kinematic');
    expect(physics3D.isKinematic()).to.be(true);
    character.setZ(300);
    for (let i = 0; i < 30; i++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(character.getZ()).to.be.within(299.9, 300.1);

    behavior.activate(true);
    expect(physics3D.isDynamic()).to.be(true);
    for (let i = 0; i < 60; i++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isOnFloor()).to.be(true);
    walkOffThePlatform(runtimeScene, character, behavior);
  });

  it('keeps its own body type when activated while the physics behavior is deactivated', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    /** @type {gdjs.Physics3DRuntimeBehavior} */
    // @ts-ignore
    const physics3D = character.getBehavior('Physics3D');

    behavior.activate(false);
    physics3D.activate(false);
    physics3D.setBodyType('Kinematic');
    expect(physics3D.isKinematic()).to.be(true);

    // Only the physics behavior is activated again.
    physics3D.activate(true);
    character.setZ(300);
    for (let i = 0; i < 30; i++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(character.getZ()).to.be.within(299.9, 300.1);
    physics3D.setBodyType('Static');
    expect(physics3D.isStatic()).to.be(true);

    // Only the character is activated again.
    physics3D.activate(false);
    behavior.activate(true);
    expect(physics3D.isDynamic()).to.be(true);
    physics3D.setBodyType('Kinematic');
    expect(physics3D.isDynamic()).to.be(true);

    physics3D.activate(true);
    for (let i = 0; i < 60; i++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isOnFloor()).to.be(true);
    walkOffThePlatform(runtimeScene, character, behavior);
  });

  it('can jump from the floor, but not a second time while in the air', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    const zBeforeJump = character.getZ();

    behavior.simulateJumpKey();
    runtimeScene.renderAndStep(frameDuration);
    expect(behavior.isJumping()).to.be(true);
    for (let i = 0; i < 5; i++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isJumping()).to.be(true);
    expect(character.getZ()).to.be.greaterThan(zBeforeJump);
    expect(behavior.canJump()).to.be(false);

    const jumpSpeedBeforeSecondJumpAttempt = behavior.getCurrentJumpSpeed();
    behavior.simulateJumpKey();
    runtimeScene.renderAndStep(frameDuration);
    expect(behavior.getCurrentJumpSpeed()).to.be.lessThan(
      jumpSpeedBeforeSecondJumpAttempt
    );
  });

  it('can not jump in the air after falling from a platform', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    walkOffThePlatform(runtimeScene, character, behavior);
    expect(behavior.canJump()).to.be(false);

    const fallSpeedBeforeJumpAttempt = behavior.getCurrentFallSpeed();
    behavior.simulateJumpKey();
    runtimeScene.renderAndStep(frameDuration);
    expect(behavior.isJumping()).to.be(false);
    expect(behavior.getCurrentJumpSpeed()).to.be(0);
    expect(behavior.getCurrentFallSpeed()).to.be.greaterThan(
      fallSpeedBeforeJumpAttempt
    );
    expect(behavior.isFallingWithoutJumping()).to.be(true);
  });

  it('can jump in the air after falling from a platform when allowed by an action', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    walkOffThePlatform(runtimeScene, character, behavior);
    expect(behavior.canJump()).to.be(false);

    // "Allow jumping again" action.
    behavior.setCanJump();
    expect(behavior.canJump()).to.be(true);
    behavior.simulateJumpKey();
    runtimeScene.renderAndStep(frameDuration);
    expect(behavior.isJumping()).to.be(true);
    expect(behavior.canJump()).to.be(false);
  });

  [
    {
      name: 'depth made smaller',
      resize: (character) => character.setDepth(60),
    },
    {
      name: 'depth made larger',
      resize: (character) => character.setDepth(250),
    },
    {
      name: 'width made larger',
      resize: (character) => character.setWidth(150),
    },
    {
      name: 'height made smaller',
      resize: (character) => character.setHeight(20),
    },
    {
      name: 'scale made smaller',
      resize: (character) => character.setScale(0.4),
    },
    { name: 'scale made larger', resize: (character) => character.setScale(2) },
  ].forEach(({ name, resize }) => {
    ['Capsule', 'Box', 'Cylinder'].forEach((shape) => {
      it(`stays on the floor and can jump after a resize (${shape}, ${name})`, () => {
        const { runtimeScene, character, behavior } =
          createSceneWithCharacterOnPlatform({ shape });

        resize(character);
        for (let i = 0; i < 30; i++) {
          runtimeScene.renderAndStep(frameDuration);
          expect(behavior.isOnFloor()).to.be(true);
        }
        expect(character.getZ()).to.be.within(99, 101);
        expect(behavior.isOnFloor()).to.be(true);
        expect(behavior.canJump()).to.be(true);

        const zBeforeJump = character.getZ();
        behavior.simulateJumpKey();
        runtimeScene.renderAndStep(frameDuration);
        expect(behavior.isJumping()).to.be(true);
        for (let i = 0; i < 5; i++) {
          runtimeScene.renderAndStep(frameDuration);
        }
        expect(character.getZ()).to.be.greaterThan(zBeforeJump);
      });
    });
  });

  it('stays on the floor while its depth is changed at every frame', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();

    for (let depth = 98; depth >= 60; depth -= 2) {
      character.setDepth(depth);
      runtimeScene.renderAndStep(frameDuration);
      expect(behavior.isOnFloor()).to.be(true);
      expect(behavior.getCurrentFallSpeed()).to.be(0);
    }
    expect(character.getZ()).to.be.within(99, 101);
  });

  it('keeps its speeds and its jump when resized in the air', () => {
    const jumpAndRecord = (resize) => {
      const { runtimeScene, character, behavior } =
        createSceneWithCharacterOnPlatform();
      character.setAngle(200);
      const frames = [];
      for (let frame = 0; frame < 90; frame++) {
        if (resize && frame === 8) character.setDepth(60);
        if (resize && frame === 20) character.setScale(1);
        if (frame < 40) {
          behavior.simulateForwardKey();
          behavior.simulateJumpKey();
        }
        runtimeScene.renderAndStep(frameDuration);
        frames.push({
          x: character.getX(),
          y: character.getY(),
          z: character.getZ(),
          forwardSpeed: behavior.getCurrentForwardSpeed(),
          jumpSpeed: behavior.getCurrentJumpSpeed(),
          fallSpeed: behavior.getCurrentFallSpeed(),
          forwardAngle: behavior.getForwardAngle(),
          isJumping: behavior.isJumping(),
          isFalling: behavior.isFalling(),
          isOnFloor: behavior.isOnFloor(),
        });
      }
      return frames;
    };
    const expectedFrames = jumpAndRecord(false);
    const frames = jumpAndRecord(true);
    expect(expectedFrames[10].isJumping).to.be(true);
    expect(expectedFrames[10].z).to.be.greaterThan(150);
    expect(expectedFrames[89].isOnFloor).to.be(true);
    for (let frame = 0; frame < 90; frame++) {
      const actual = frames[frame];
      const expected = expectedFrames[frame];
      for (const key of [
        'x',
        'y',
        'z',
        'forwardSpeed',
        'jumpSpeed',
        'fallSpeed',
        'forwardAngle',
      ]) {
        expect(Math.abs(actual[key] - expected[key])).to.be.lessThan(0.01);
      }
      expect(actual.isJumping).to.be(expected.isJumping);
      expect(actual.isFalling).to.be(expected.isFalling);
      expect(actual.isOnFloor).to.be(expected.isOnFloor);
    }
  });

  it('follows a moving platform while its size is changed at every frame', () => {
    const rideAndRecord = (resize) => {
      const { runtimeScene, character, behavior, platform } =
        createSceneWithCharacterOnPlatform({}, { bodyType: 'Kinematic' });
      const frames = [];
      for (let frame = 0; frame < 60; frame++) {
        platform.setX(platform.getX() + 2);
        platform.setY(platform.getY() - 1);
        platform.setZ(platform.getZ() + (frame < 30 ? 1 : -1));
        if (resize) character.setDepth(80 + 20 * Math.cos(frame / 5));
        runtimeScene.renderAndStep(frameDuration);
        frames.push({
          x: character.getX() - platform.getX(),
          y: character.getY() - platform.getY(),
          z: character.getZ() - platform.getZ(),
          isOnFloor: behavior.isOnFloor(),
        });
      }
      return frames;
    };
    const expectedFrames = rideAndRecord(false);
    const frames = rideAndRecord(true);
    for (let frame = 0; frame < 60; frame++) {
      const actual = frames[frame];
      const expected = expectedFrames[frame];
      expect(expected.isOnFloor).to.be(true);
      expect(Math.abs(expected.x - 400)).to.be.lessThan(3);
      expect(Math.abs(expected.z - 100)).to.be.lessThan(3);
      expect(actual.isOnFloor).to.be(true);
      expect(Math.abs(actual.x - expected.x)).to.be.lessThan(0.5);
      expect(Math.abs(actual.y - expected.y)).to.be.lessThan(0.5);
      expect(Math.abs(actual.z - expected.z)).to.be.lessThan(0.5);
    }
  });

  it('is still blocked by a wall and reports the same collisions after a resize', () => {
    const { runtimeScene, character, behavior, platform } =
      createSceneWithCharacterOnPlatform();
    const wall = addPlatform(runtimeScene, {
      x: 200,
      y: 0,
      z: 100,
      width: 50,
      height: 500,
      depth: 300,
    });
    character.setAngle(180);

    let collisionStartedWithPlatformCount = 0;
    let collisionStartedWithWallCount = 0;
    for (let frame = 0; frame < 120; frame++) {
      character.setDepth(80 + 20 * Math.cos(frame / 5));
      behavior.simulateForwardKey();
      runtimeScene.renderAndStep(frameDuration);
      expect(
        gdjs.Physics3DRuntimeBehavior.areObjectsColliding(
          character,
          platform,
          'Physics3D'
        )
      ).to.be(true);
      if (
        gdjs.Physics3DRuntimeBehavior.hasCollisionStartedBetween(
          character,
          platform,
          'Physics3D'
        )
      ) {
        collisionStartedWithPlatformCount++;
      }
      if (
        gdjs.Physics3DRuntimeBehavior.hasCollisionStartedBetween(
          character,
          wall,
          'Physics3D'
        )
      ) {
        collisionStartedWithWallCount++;
      }
    }
    expect(character.getX()).to.be.within(249, 252);
    expect(behavior.isOnFloor()).to.be(true);
    expect(collisionStartedWithPlatformCount).to.be(0);
    expect(collisionStartedWithWallCount).to.be(1);
    expect(
      gdjs.Physics3DRuntimeBehavior.areObjectsColliding(
        character,
        wall,
        'Physics3D'
      )
    ).to.be(true);
  });

  it('keeps its collision layers and masks after a resize', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    // A wall on a layer that the character doesn't collide with.
    addPlatform(
      runtimeScene,
      { x: 200, y: 0, z: 100, width: 50, height: 500, depth: 300 },
      { layers: 1 << 1, masks: 1 << 1 }
    );
    character.setAngle(180);
    character.setDepth(60);
    for (let frame = 0; frame < 35; frame++) {
      behavior.simulateForwardKey();
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(character.getX()).to.be.lessThan(240);
    expect(behavior.isOnFloor()).to.be(true);
  });

  it('can still push a dynamic object after a resize', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    const box = addCube(
      runtimeScene,
      'Box',
      [physics3DBehaviorData({ bodyType: 'Dynamic' })],
      { width: 50, height: 50, depth: 50 }
    );
    box.setPosition(300, 225);
    box.setZ(100);
    character.setAngle(180);
    character.setDepth(60);
    for (let frame = 0; frame < 60; frame++) {
      behavior.simulateForwardKey();
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(box.getX()).to.be.lessThan(280);
    expect(character.getX()).to.be.lessThan(340);
  });

  it('keeps a custom shape size and offset after a change of shape offset', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform({
        shapeDimensionA: 25,
        shapeDimensionB: 100,
      });
    /** @type {gdjs.Physics3DRuntimeBehavior} */
    // @ts-ignore
    const physics3D = character.getBehavior('Physics3D');

    // The size of the object is not used by the shape.
    character.setDepth(60);
    physics3D.setShapeOffsetX(10);
    for (let frame = 0; frame < 30; frame++) {
      runtimeScene.renderAndStep(frameDuration);
      expect(behavior.isOnFloor()).to.be(true);
    }
    expect(character.getZ()).to.be.within(99, 101);
    expect(physics3D._shapeHalfDepth).to.be(0.5);
  });

  it('stays on the floor when the object is made taller than its custom shape', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform({
        shapeDimensionA: 25,
        shapeDimensionB: 100,
      });
    /** @type {gdjs.Physics3DRuntimeBehavior} */
    // @ts-ignore
    const physics3D = character.getBehavior('Physics3D');

    character.setDepth(300);
    physics3D.setShapeOffsetX(10);
    for (let frame = 0; frame < 30; frame++) {
      runtimeScene.renderAndStep(frameDuration);
      expect(behavior.isOnFloor()).to.be(true);
    }
    expect(character.getZ()).to.be.within(99, 101);
    behavior.simulateJumpKey();
    runtimeScene.renderAndStep(frameDuration);
    expect(behavior.isJumping()).to.be(true);
  });

  it('stays on the floor when made taller under a ceiling and wider next to a wall', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    // A ceiling 20 pixels above the character and a wall 5 pixels next to it.
    addPlatform(runtimeScene, {
      x: 0,
      y: 0,
      z: 220,
      width: 500,
      height: 500,
      depth: 50,
    });
    addPlatform(runtimeScene, {
      x: 455,
      y: 0,
      z: 100,
      width: 50,
      height: 500,
      depth: 120,
    });
    character.setDepth(160);
    character.setWidth(120);
    for (let frame = 0; frame < 60; frame++) {
      runtimeScene.renderAndStep(frameDuration);
      expect(Number.isFinite(character.getX())).to.be(true);
      expect(Number.isFinite(character.getZ())).to.be(true);
      expect(character.getZ()).to.be.greaterThan(99);
    }
    expect(character.getX()).to.be.within(399, 401);
    expect(behavior.isOnFloor()).to.be(true);
  });

  it('can be resized at the frame it is created', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene, {
      x: 0,
      y: 0,
      z: 0,
      width: 500,
      height: 500,
      depth: 100,
    });
    const { character, behavior } = addCharacter(runtimeScene, {
      x: 400,
      y: 225,
      z: 100,
    });
    character.setDepth(60);
    for (let frame = 0; frame < 10; frame++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isOnFloor()).to.be(true);
    expect(character.getZ()).to.be.within(99, 101);
  });

  it('can be resized while deactivated', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    /** @type {gdjs.Physics3DRuntimeBehavior} */
    // @ts-ignore
    const physics3D = character.getBehavior('Physics3D');

    behavior.activate(false);
    physics3D.setBodyType('Kinematic');
    character.setDepth(60);
    for (let frame = 0; frame < 5; frame++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    behavior.activate(true);
    for (let frame = 0; frame < 30; frame++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isOnFloor()).to.be(true);
    expect(character.getZ()).to.be.within(99, 101);
  });

  it('can be deleted right after a resize', () => {
    const { runtimeScene, character } = createSceneWithCharacterOnPlatform();

    character.setDepth(60);
    runtimeScene.renderAndStep(frameDuration);
    character.setDepth(100);
    character.deleteFromScene();
    for (let frame = 0; frame < 5; frame++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(runtimeScene.getObjects('Character').length).to.be(0);
  });

  it('stays on the floor when its shape is changed by a hot-reload', () => {
    const { runtimeScene, character, behavior } =
      createSceneWithCharacterOnPlatform();
    /** @type {gdjs.Physics3DRuntimeBehavior} */
    // @ts-ignore
    const physics3D = character.getBehavior('Physics3D');

    character.setDepth(60);
    physics3D.updateFromBehaviorData(
      physics3DBehaviorData({ bodyType: 'Dynamic', shape: 'Capsule' }),
      physics3DBehaviorData({ bodyType: 'Dynamic', shape: 'Box' })
    );
    for (let frame = 0; frame < 30; frame++) {
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(behavior.isOnFloor()).to.be(true);
    expect(character.getZ()).to.be.within(99, 101);
  });
});
