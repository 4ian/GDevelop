// @ts-check
describe('gdjs.PhysicsCar3DRuntimeBehavior', () => {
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
    runtimeScenes.push(runtimeScene);
    return runtimeScene;
  };

  const physics3DBehaviorData = (bodyType) => ({
    name: 'Physics3D',
    type: 'Physics3D::Physics3DBehavior',
    bodyType,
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
  });

  const physicsCar3DBehaviorData = {
    name: 'PhysicsCar3D',
    type: 'Physics3D::PhysicsCar3D',
    physics3D: 'Physics3D',
    steerAngleMax: 70,
    beginningSteerSpeed: 140,
    endSteerSpeed: 10,
    engineTorqueMax: 4500,
    engineSpeedMax: 6000,
    engineInertia: 0.5,
    reverseGearRatio1: -2.9,
    gearRatio1: 2.66,
    gearRatio2: 1.78,
    gearRatio3: 1.3,
    gearRatio4: 1,
    gearRatio5: 0.74,
    gearRatio6: 0,
    backWheelOffsetX: 0,
    frontWheelOffsetX: 0,
    wheelOffsetY: 0,
    wheelOffsetZ: 0,
    wheelRadius: 10,
    wheelWidth: 5,
    brakeTorqueMax: 1500,
    handBrakeTorqueMax: 4000,
    hasBackWheelDrive: false,
    hasFrontWheelDrive: true,
    pitchRollAngleMax: 90,
  };

  const physicsCharacter3DBehaviorData = {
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
  };

  const addCube = (runtimeScene, name, behaviors, size) => {
    const object = new gdjs.Cube3DRuntimeObject(runtimeScene, {
      name,
      type: 'Scene3D::Cube3DObject',
      effects: [],
      variables: [],
      behaviors,
      // @ts-ignore - the content is not fully typed.
      content: size,
    });
    runtimeScene.addObject(object);
    return object;
  };

  /** A 3000x1000 platform, with its top at Z = 100. */
  const addPlatform = (runtimeScene) => {
    const platform = addCube(
      runtimeScene,
      'Platform',
      [physics3DBehaviorData('Static')],
      { width: 3000, height: 1000, depth: 100 }
    );
    platform.setPosition(0, 0);
    platform.setZ(0);
    return platform;
  };

  /**
   * A car above the platform.
   * @param {gdjs.RuntimeScene} runtimeScene
   * @param {{z: number, isAlsoCharacter?: boolean}} options
   */
  const addCar = (runtimeScene, { z, isAlsoCharacter = false }) => {
    const car = addCube(
      runtimeScene,
      'Car',
      [
        // Heavy enough for the wheels to grip the ground.
        { ...physics3DBehaviorData('Dynamic'), massOverride: 1500 },
        physicsCar3DBehaviorData,
        ...(isAlsoCharacter ? [physicsCharacter3DBehaviorData] : []),
      ],
      { width: 100, height: 50, depth: 30 }
    );
    car.setCenterXInScene(500);
    car.setCenterYInScene(500);
    car.setZ(z);
    return car;
  };

  const getPhysics3D = (object) =>
    /** @type {gdjs.Physics3DRuntimeBehavior} */ (
      object.getBehavior('Physics3D')
    );

  const getPhysicsCar3D = (object) =>
    /** @type {gdjs.PhysicsCar3DRuntimeBehavior} */ (
      object.getBehavior('PhysicsCar3D')
    );

  const getPhysicsCharacter3D = (object) =>
    /** @type {gdjs.PhysicsCharacter3DRuntimeBehavior} */ (
      object.getBehavior('PhysicsCharacter3D')
    );

  const stepSeconds = (runtimeScene, seconds) => {
    for (let index = 0; index < seconds * 60; index++) {
      runtimeScene.renderAndStep(frameDuration);
    }
  };

  const expectToDriveForward = (runtimeScene, car) => {
    expect(getPhysicsCar3D(car).isOnFloor()).to.be(true);
    const xBeforeDriving = car.getCenterXInScene();
    for (let index = 0; index < 60; index++) {
      getPhysicsCar3D(car).simulateForwardKey();
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(car.getCenterXInScene()).to.be.above(xBeforeDriving + 50);
    expect(getPhysicsCar3D(car).isOnFloor()).to.be(true);
  };

  const getVehicleController = (car) =>
    /** @type {Jolt.WheeledVehicleController} */ (
      getPhysicsCar3D(car)._vehicleController
    );

  const getWheelSettings = (car, wheelIndex) =>
    Jolt.castObject(
      getVehicleController(car).GetConstraint().GetWheel(wheelIndex),
      Jolt.WheelWV
    ).GetSettings();

  const simulateSteeringStick = (runtimeScene, car, stickForce, frameCount) => {
    for (let index = 0; index < frameCount; index++) {
      getPhysicsCar3D(car).simulateSteeringStick(stickForce);
      runtimeScene.renderAndStep(frameDuration);
    }
  };

  it('turns the wheels at the steer speed with the keys', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120 });
    stepSeconds(runtimeScene, 1);
    const carBehavior = getPhysicsCar3D(car);

    // The beginning steer speed is 140°/s.
    carBehavior.simulateRightKey();
    runtimeScene.renderAndStep(frameDuration);
    expect(carBehavior.getSteerAngle()).to.be.within(2.3, 2.4);

    for (let index = 0; index < 30; index++) {
      carBehavior.simulateRightKey();
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(carBehavior.getSteerAngle()).to.be.within(20, 69);

    // The wheels go through the center when changing direction.
    carBehavior.simulateLeftKey();
    runtimeScene.renderAndStep(frameDuration);
    expect(carBehavior.getSteerAngle()).to.be.within(-2.4, -2.3);
  });

  it('makes the steering stick position set the steer angle', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120 });
    stepSeconds(runtimeScene, 1);

    simulateSteeringStick(runtimeScene, car, 0.3, 120);
    expect(getPhysicsCar3D(car).getSteerAngle()).to.be.within(20.9, 21.1);

    simulateSteeringStick(runtimeScene, car, -0.5, 120);
    expect(getPhysicsCar3D(car).getSteerAngle()).to.be.within(-35.1, -34.9);
  });

  it('straightens the wheels instantly unless a steer return speed is set', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120 });
    stepSeconds(runtimeScene, 1);

    simulateSteeringStick(runtimeScene, car, 0.5, 120);
    runtimeScene.renderAndStep(frameDuration);
    expect(getPhysicsCar3D(car).getSteerAngle()).to.be(0);

    getPhysicsCar3D(car).setSteerReturnSpeed(60);
    simulateSteeringStick(runtimeScene, car, 0.5, 120);
    runtimeScene.renderAndStep(frameDuration);
    expect(getPhysicsCar3D(car).getSteerAngle()).to.be.within(33.9, 34.1);
    stepSeconds(runtimeScene, 1);
    expect(getPhysicsCar3D(car).getSteerAngle()).to.be(0);
  });

  it('reduces the steer angle with the speed when a cornering force is set', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120 });
    getPhysicsCar3D(car).setCorneringForceMax(2);
    stepSeconds(runtimeScene, 1);

    simulateSteeringStick(runtimeScene, car, 1, 120);
    expect(getPhysicsCar3D(car).getSteerAngle()).to.be.within(69.9, 70.1);

    getPhysics3D(car).setLinearVelocityX(1000);
    getPhysicsCar3D(car).simulateSteeringStick(1);
    runtimeScene.renderAndStep(frameDuration);
    // At 10 m/s, the 0.8 m wheelbase allows atan(0.8 * 2 * 9.8 / 10²) + 1.5°.
    expect(getPhysicsCar3D(car).getSteerAngle()).to.be.within(10, 12);
  });

  it('applies the steering, suspension and gear settings to the vehicle', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120 });
    stepSeconds(runtimeScene, 1);
    const carBehavior = getPhysicsCar3D(car);

    // The wheel radius is 10 pixels and the world scale is 100 pixels per meter.
    expect(getWheelSettings(car, 0).mSuspensionMaxLength).to.be.within(
      0.149,
      0.151
    );
    expect(getWheelSettings(car, 0).mSuspensionSpring.mFrequency).to.be(1.5);

    carBehavior.setSteerAngleMax(30);
    carBehavior.setSuspensionTravel(20);
    carBehavior.setSuspensionFrequency(2);
    carBehavior.setGearSwitchDuration(0.25);

    expect(getWheelSettings(car, 0).mMaxSteerAngle).to.be.within(0.523, 0.524);
    expect(getWheelSettings(car, 2).mMaxSteerAngle).to.be(0);
    expect(getWheelSettings(car, 0).mSuspensionMaxLength).to.be.within(
      0.299,
      0.301
    );
    expect(getWheelSettings(car, 0).mSuspensionSpring.mFrequency).to.be(2);
    expect(getVehicleController(car).GetTransmission().mSwitchTime).to.be(0.25);
  });

  it('never changes the body type of an activated car', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120 });

    // Changed right after the car is created, like an action following the
    // creation of the object, before the car handles its body.
    getPhysics3D(car).setBodyType('Static');
    stepSeconds(runtimeScene, 1);
    getPhysics3D(car).setBodyType('Kinematic');

    expect(getPhysics3D(car).isDynamic()).to.be(true);
    expectToDriveForward(runtimeScene, car);
  });

  it('can change the body type while the car is deactivated, and uses its own body type once activated again', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120 });
    stepSeconds(runtimeScene, 1);

    getPhysicsCar3D(car).activate(false);
    getPhysics3D(car).setBodyType('Kinematic');
    expect(getPhysics3D(car).isKinematic()).to.be(true);
    car.setZ(300);
    stepSeconds(runtimeScene, 1);
    expect(car.getZ()).to.be.within(299.9, 300.1);

    getPhysicsCar3D(car).activate(true);
    expect(getPhysics3D(car).isDynamic()).to.be(true);
    stepSeconds(runtimeScene, 2);
    expect(car.getZ()).to.be.below(150);
    expectToDriveForward(runtimeScene, car);
  });

  it("doesn't take the body back when a deactivated car is changed", () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120 });
    stepSeconds(runtimeScene, 1);

    getPhysicsCar3D(car).activate(false);
    getPhysics3D(car).setBodyType('Kinematic');
    getPhysicsCar3D(car).setBackWheelDrive(true);
    car.setZ(300);
    stepSeconds(runtimeScene, 1);

    expect(getPhysics3D(car).isKinematic()).to.be(true);
    expect(car.getZ()).to.be.within(299.9, 300.1);
  });

  it('keeps the body type while a 3D car or a 3D character is activated on the same object', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCar(runtimeScene, { z: 120, isAlsoCharacter: true });
    const physics3D = getPhysics3D(car);
    const carBehavior = getPhysicsCar3D(car);
    const characterBehavior = getPhysicsCharacter3D(car);

    // Both are activated, for instance by mistake.
    stepSeconds(runtimeScene, 0.5);
    physics3D.setBodyType('Static');
    expect(physics3D.isDynamic()).to.be(true);

    // Only the character is activated.
    carBehavior.activate(false);
    physics3D.setBodyType('Static');
    expect(physics3D.isDynamic()).to.be(true);
    stepSeconds(runtimeScene, 0.5);
    expect(characterBehavior.isOnFloor()).to.be(true);
    const xBeforeWalking = car.getCenterXInScene();
    for (let index = 0; index < 30; index++) {
      characterBehavior.simulateForwardKey();
      runtimeScene.renderAndStep(frameDuration);
    }
    expect(car.getCenterXInScene()).to.be.above(xBeforeWalking + 50);

    // None is activated.
    characterBehavior.activate(false);
    physics3D.setBodyType('Kinematic');
    expect(physics3D.isKinematic()).to.be(true);
    car.setZ(300);
    stepSeconds(runtimeScene, 0.5);
    expect(car.getZ()).to.be.within(299.9, 300.1);

    // The physics behavior is deactivated too.
    physics3D.activate(false);
    physics3D.setBodyType('Static');
    expect(physics3D.isStatic()).to.be(true);

    // Only the car is activated, and the physics behavior is still deactivated.
    carBehavior.activate(true);
    expect(physics3D.isDynamic()).to.be(true);
    physics3D.setBodyType('Kinematic');
    expect(physics3D.isDynamic()).to.be(true);

    physics3D.activate(true);
    stepSeconds(runtimeScene, 2);
    expect(car.getZ()).to.be.below(150);
    expectToDriveForward(runtimeScene, car);
  });

  it('draws the wheels at the same place as the ones of the vehicle', () => {
    const runtimeScene = createScene();
    addPlatform(runtimeScene);
    const car = addCube(
      runtimeScene,
      'Car',
      [
        {
          ...physics3DBehaviorData('Dynamic'),
          massOverride: 1500,
          shapeDimensionA: 90,
          shapeDimensionB: 40,
          shapeDimensionC: 20,
          shapeOffsetZ: 8,
          massCenterOffsetX: 3,
          massCenterOffsetZ: -9,
        },
        {
          ...physicsCar3DBehaviorData,
          frontWheelOffsetX: -7,
          backWheelOffsetX: 4,
          wheelOffsetY: 2,
          wheelOffsetZ: -3,
          suspensionTravel: 12,
        },
      ],
      { width: 100, height: 50, depth: 30 }
    );
    car.setCenterXInScene(500);
    car.setCenterYInScene(500);
    car.setZ(200);
    car.setAngle(30);
    // The physics engine updates the suspensions when it steps.
    for (let index = 0; index < 5; index++) {
      runtimeScene.renderAndStep(frameDuration);
    }

    /** @type {Array<{center: gdjs.VisualHelperPoint, radius: float, width: float}>} */
    const drawnWheels = [];
    /** @type {Array<{topZ: float, bottomZ: float}>} */
    const drawnTravels = [];
    class PainterSpy extends gdjs.VisualHelperPainter {
      cylinder(center, axis, radius, width) {
        expect(axis).to.be('Y');
        drawnWheels.push({ center, radius, width });
      }
      lines(points, style) {
        if (style !== 'range') return;
        const allZ = points.map(([, , z]) => z);
        drawnTravels.push({
          topZ: Math.max(...allZ),
          bottomZ: Math.min(...allZ),
        });
      }
    }
    const drawWheels = () => {
      drawnWheels.length = 0;
      drawnTravels.length = 0;
      /** @type {gdjs.VisualHelper} */ (
        gdjs.visualHelpers.get('Physics3D::PhysicsCar3D')
      )(new PainterSpy(car), car, getPhysicsCar3D(car));
    };

    /** The position of a wheel in pixels, from the center of the car. */
    const getVehicleWheelPosition = (wheelIndex) => {
      const position = getVehicleController(car)
        .GetConstraint()
        .GetWheelWorldTransform(
          wheelIndex,
          new Jolt.Vec3(0, 1, 0),
          new Jolt.Vec3(0, 0, 1)
        )
        .GetTranslation();
      return new THREE.Vector3(
        position.GetX(),
        position.GetY(),
        position.GetZ()
      )
        .multiplyScalar(100)
        .sub(
          new THREE.Vector3(
            car.getCenterXInScene(),
            car.getCenterYInScene(),
            car.getCenterZInScene()
          )
        )
        .applyQuaternion(car.get3DRendererObject().quaternion.clone().invert());
    };

    const expectToBeNear = (value, expected) =>
      expect(value).to.be.within(expected - 0.05, expected + 0.05);

    // In the air, the suspensions are fully extended.
    drawWheels();
    expect(drawnWheels.length).to.be(4);
    for (let index = 0; index < 4; index++) {
      const { center, radius, width } = drawnWheels[index];
      const { topZ, bottomZ } = drawnTravels[index];
      const wheel = getVehicleWheelPosition(index);
      expectToBeNear(center[0], wheel.x);
      expectToBeNear(center[1], wheel.y);
      expectToBeNear(bottomZ, wheel.z);
      const settings = getWheelSettings(car, index);
      expectToBeNear(
        topZ - bottomZ,
        100 * (settings.mSuspensionMaxLength - settings.mSuspensionMinLength)
      );
      expectToBeNear(center[2], (topZ + bottomZ) / 2);
      expectToBeNear(radius, 100 * settings.mRadius);
      expectToBeNear(width, 100 * settings.mWidth);
    }

    // On the ground, the wheels are somewhere in the travel that is drawn.
    stepSeconds(runtimeScene, 3);
    expect(getPhysicsCar3D(car).isOnFloor()).to.be(true);
    drawWheels();
    for (let index = 0; index < 4; index++) {
      const { center } = drawnWheels[index];
      const { topZ, bottomZ } = drawnTravels[index];
      const wheel = getVehicleWheelPosition(index);
      expectToBeNear(center[0], wheel.x);
      expectToBeNear(center[1], wheel.y);
      expect(wheel.z).to.be.within(bottomZ + 0.1, topZ + 0.05);
    }
  });
});
