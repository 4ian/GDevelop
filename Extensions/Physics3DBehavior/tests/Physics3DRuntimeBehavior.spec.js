// @ts-check
describe('gdjs.Physics3DRuntimeBehavior', () => {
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

  /** @type {gdjs.RuntimeScene[]} */
  const runtimeScenes = [];
  afterEach(() => {
    // Free the memory of the physics engine.
    for (const runtimeScene of runtimeScenes) {
      runtimeScene.unloadScene();
    }
    runtimeScenes.length = 0;
  });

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
    friction: 0.5,
    restitution: 0,
    linearDamping: 0.1,
    angularDamping: 0.1,
    gravityScale: 1,
    layers: (1 << 4) | (1 << 0),
    masks: (1 << 4) | (1 << 0),
  });

  const addCube = (runtimeScene, name, bodyType, size) => {
    const object = new gdjs.Cube3DRuntimeObject(runtimeScene, {
      name,
      type: 'Scene3D::Cube3DObject',
      effects: [],
      variables: [],
      behaviors: [physics3DBehaviorData(bodyType)],
      // @ts-ignore - the content is not fully typed.
      content: size,
    });
    runtimeScene.addObject(object);
    return object;
  };

  /** @param {gdjs.RuntimeObject} object */
  const getPhysics3D = (object) =>
    /** @type {gdjs.Physics3DRuntimeBehavior} */ (
      object.getBehavior('Physics3D')
    );

  /**
   * A surface given as triangles or as a height field.
   * @param {'triangles' | 'heightField'} representation
   * @param {(x: number, y: number) => number} getHeight The height, from 0
   * to 1, for X and Y from 0 to 1 in the object box.
   */
  const createSurface = (representation, getHeight) => {
    const cellCount = 64;
    const rowSize = cellCount + 1;
    const getHeights = () => {
      const heights = new Float32Array(rowSize * rowSize);
      for (let index = 0; index < heights.length; index++) {
        heights[index] = surface.getHeight(
          (index % rowSize) / cellCount,
          Math.floor(index / rowSize) / cellCount
        );
      }
      return heights;
    };
    const surface = {
      version: 1,
      getHeight,
      /** @type {gdjs.SurfaceArea | null} */
      changedArea: null,
      getVersion: () => surface.version,
      getChangedArea: () => surface.changedArea,
      getHeightField: () =>
        representation === 'heightField'
          ? { columns: rowSize, rows: rowSize, heights: getHeights() }
          : null,
      getTriangles: () => {
        if (representation !== 'triangles') return null;
        const heights = getHeights();
        const positions = new Float32Array(heights.length * 3);
        for (let index = 0; index < heights.length; index++) {
          positions[index * 3] = (index % rowSize) / cellCount;
          positions[index * 3 + 1] = Math.floor(index / rowSize) / cellCount;
          positions[index * 3 + 2] = heights[index] || 0;
        }
        const indices = [];
        for (let row = 0; row < cellCount; row++) {
          for (let column = 0; column < cellCount; column++) {
            const a = row * rowSize + column;
            const b = a + 1;
            const c = a + rowSize;
            const d = c + 1;
            // Holes have no triangles.
            if (Number.isNaN(heights[a] + heights[b] + heights[c] + heights[d]))
              continue;
            indices.push(a, b, c, b, d, c);
          }
        }
        return { positions, indices: new Uint32Array(indices) };
      },
    };
    return surface;
  };

  /**
   * A static ground of 1000 x 1000 x 200 pixels, with its bottom at Z = 0,
   * giving its surface.
   */
  const addGround = (runtimeScene, surface, bodyType = 'Static') => {
    const ground = addCube(runtimeScene, 'Ground', bodyType, {
      width: 1000,
      height: 1000,
      depth: 200,
    });
    ground.setSurface(surface);
    return ground;
  };

  const dropBox = (runtimeScene, x, y) => {
    const box = addCube(runtimeScene, 'Box', 'Dynamic', {
      width: 20,
      height: 20,
      depth: 20,
    });
    box.setCenterXInScene(x);
    box.setCenterYInScene(y);
    box.setZ(250);
    return box;
  };

  const stepSeconds = (runtimeScene, seconds) => {
    for (let index = 0; index < seconds * 60; index++) {
      runtimeScene.renderAndStep(frameDuration);
    }
  };

  // A slope going up to the right, from Z = 50 to Z = 150.
  const getSlopeHeight = (x) => 0.25 + 0.5 * x;

  /** @type {Array<'triangles' | 'heightField'>} */
  const representations = ['triangles', 'heightField'];
  for (const representation of representations) {
    describe(`with surfaces given as ${representation}`, () => {
      it('collides with the surface of an object', () => {
        const runtimeScene = createScene();
        addGround(runtimeScene, createSurface(representation, getSlopeHeight));
        const box = dropBox(runtimeScene, 800, 500);
        stepSeconds(runtimeScene, 3);

        expect(box.getZ()).to.be.within(125, 135);
      });

      it('rotates the surface with the object', () => {
        const runtimeScene = createScene();
        const ground = addGround(
          runtimeScene,
          createSurface(representation, getSlopeHeight)
        );
        ground.setAngle(180);
        const box = dropBox(runtimeScene, 800, 500);
        stepSeconds(runtimeScene, 3);

        expect(box.getZ()).to.be.within(65, 75);
      });

      it('is static, even with a dynamic body type', () => {
        const runtimeScene = createScene();
        const ground = addGround(
          runtimeScene,
          createSurface(representation, () => 0.5),
          'Dynamic'
        );
        stepSeconds(runtimeScene, 1);

        expect(ground.getZ()).to.be(0);
      });

      it('falls through holes', () => {
        const runtimeScene = createScene();
        addGround(
          runtimeScene,
          createSurface(representation, (x) => (x > 0.6 ? NaN : 0.5))
        );
        const box = dropBox(runtimeScene, 800, 500);
        stepSeconds(runtimeScene, 3);

        expect(box.getZ()).to.be.below(0);
      });
    });
  }

  it('changes the heights of height fields in place', () => {
    const runtimeScene = createScene();
    const surface = createSurface('heightField', () => 0.5);
    const ground = addGround(runtimeScene, surface);
    const box = dropBox(runtimeScene, 800, 500);
    stepSeconds(runtimeScene, 3);
    expect(box.getZ()).to.be.within(98, 102);
    const shapePointer = Jolt.getPointer(
      getPhysics3D(ground).getBody().GetShape()
    );

    // The ground is lowered under the box, which was sleeping.
    surface.getHeight = (x, y) =>
      x > 0.7 && x < 0.9 && y > 0.4 && y < 0.6 ? 0.25 : 0.5;
    surface.changedArea = { minX: 0.7, minY: 0.4, maxX: 0.9, maxY: 0.6 };
    surface.version++;
    stepSeconds(runtimeScene, 2);

    expect(box.getZ()).to.be.within(48, 52);
    expect(Jolt.getPointer(getPhysics3D(ground).getBody().GetShape())).to.be(
      shapePointer
    );
  });

  it('recreates the shape when the changed area is unknown', () => {
    const runtimeScene = createScene();
    const surface = createSurface('heightField', () => 0.5);
    const ground = addGround(runtimeScene, surface);
    const box = dropBox(runtimeScene, 800, 500);
    stepSeconds(runtimeScene, 3);
    const shapePointer = Jolt.getPointer(
      getPhysics3D(ground).getBody().GetShape()
    );

    surface.getHeight = () => 0.25;
    surface.version++;
    stepSeconds(runtimeScene, 2);

    expect(box.getZ()).to.be.within(48, 52);
    expect(
      Jolt.getPointer(getPhysics3D(ground).getBody().GetShape())
    ).not.to.be(shapePointer);
  });

  describe('changing the body type', () => {
    /** A box in the air, at Z = 250. */
    const addBox = (runtimeScene, bodyType) => {
      const box = addCube(runtimeScene, 'Box', bodyType, {
        width: 20,
        height: 20,
        depth: 20,
      });
      box.setCenterXInScene(500);
      box.setCenterYInScene(500);
      box.setZ(250);
      return box;
    };

    it('lets a kinematic body fall when it is made dynamic', () => {
      const runtimeScene = createScene();
      const box = addBox(runtimeScene, 'Kinematic');
      stepSeconds(runtimeScene, 1);
      expect(box.getZ()).to.be.within(249.9, 250.1);

      getPhysics3D(box).setBodyType('Dynamic');
      stepSeconds(runtimeScene, 1);

      expect(getPhysics3D(box).isDynamic()).to.be(true);
      expect(box.getZ()).to.be.below(200);
    });

    it('keeps the velocity of the body', () => {
      const runtimeScene = createScene();
      const box = addBox(runtimeScene, 'Kinematic');
      getPhysics3D(box).setLinearVelocityX(200);
      stepSeconds(runtimeScene, 0.5);

      getPhysics3D(box).setBodyType('Dynamic');
      expect(getPhysics3D(box).getLinearVelocityX()).to.be.within(190, 200);
      stepSeconds(runtimeScene, 0.5);

      expect(box.getCenterXInScene()).to.be.above(680);
      expect(box.getZ()).to.be.below(240);
    });

    it('applies an impulse given right after the change', () => {
      const runtimeScene = createScene();
      const box = addBox(runtimeScene, 'Kinematic');
      stepSeconds(runtimeScene, 0.5);

      getPhysics3D(box).setBodyType('Dynamic');
      getPhysics3D(box).applyImpulseAtCenter(0.1, 0, 0);
      stepSeconds(runtimeScene, 0.5);

      expect(box.getCenterXInScene()).to.be.above(550);
    });

    it('collides with the same objects with the default layers', () => {
      const runtimeScene = createScene();
      const ground = addCube(runtimeScene, 'Ground', 'Kinematic', {
        width: 1000,
        height: 1000,
        depth: 200,
      });
      getPhysics3D(ground).setBodyType('Static');
      const box = addBox(runtimeScene, 'Static');
      stepSeconds(runtimeScene, 0.5);
      expect(box.getZ()).to.be.within(249.9, 250.1);

      getPhysics3D(box).setBodyType('Dynamic');
      stepSeconds(runtimeScene, 2);

      expect(box.getZ()).to.be.within(198, 202);
    });

    it('synchronizes the body type', () => {
      const runtimeScene = createScene();
      const box = addBox(runtimeScene, 'Kinematic');
      const otherBox = addBox(runtimeScene, 'Kinematic');
      otherBox.setCenterXInScene(800);
      stepSeconds(runtimeScene, 0.5);

      getPhysics3D(box).setBodyType('Dynamic');
      const syncData = getPhysics3D(box).getNetworkSyncData({});
      // The other box is moved where the box is: remove the box.
      box.deleteFromScene();
      getPhysics3D(otherBox).updateFromNetworkSyncData(syncData, {});
      stepSeconds(runtimeScene, 1);

      expect(getPhysics3D(otherBox).isDynamic()).to.be(true);
      expect(otherBox.getZ()).to.be.below(200);
    });
  });

  it('uses the box shape again when the surface is removed', () => {
    const runtimeScene = createScene();
    const ground = addGround(
      runtimeScene,
      createSurface('heightField', () => 0.5)
    );
    const box = dropBox(runtimeScene, 800, 500);
    stepSeconds(runtimeScene, 3);
    expect(box.getZ()).to.be.within(98, 102);

    ground.setSurface(null);
    box.setZ(250);
    stepSeconds(runtimeScene, 3);

    expect(box.getZ()).to.be.within(198, 202);
  });

  for (const shape of ['Sphere', 'Capsule', 'Cylinder']) {
    it(`can use a ${shape} shape on a flat object`, () => {
      const runtimeScene = createScene();
      addGround(
        runtimeScene,
        createSurface('heightField', () => 0.5)
      );
      const flatObject = new gdjs.Cube3DRuntimeObject(runtimeScene, {
        name: 'Flat',
        type: 'Scene3D::Cube3DObject',
        effects: [],
        variables: [],
        behaviors: [{ ...physics3DBehaviorData('Dynamic'), shape }],
        // @ts-ignore - the content is not fully typed.
        content: { width: 20, height: 20, depth: 20 },
      });
      runtimeScene.addObject(flatObject);
      flatObject.setHeight(0);
      flatObject.setDepth(0);
      flatObject.setCenterXInScene(500);
      flatObject.setCenterYInScene(500);
      flatObject.setZ(250);

      stepSeconds(runtimeScene, 3);

      expect(flatObject.getZ()).to.be.within(98, 102);
    });
  }

  /** The box around the shape drawn by the visual helper, in the scene. */
  const getDrawnBox = (object) => {
    const box = new THREE.Box3();
    class PainterSpy extends gdjs.VisualHelperPainter {
      triangles(vertices) {
        const point = new THREE.Vector3();
        for (let index = 0; index < vertices.length; index += 3) {
          point
            .fromArray(vertices, index)
            .applyQuaternion(object.get3DRendererObject().quaternion);
          box.expandByPoint(
            point.add(
              new THREE.Vector3(
                object.getCenterXInScene(),
                object.getCenterYInScene(),
                object.getCenterZInScene()
              )
            )
          );
        }
      }
    }
    /** @type {gdjs.VisualHelper} */ (
      gdjs.visualHelpers.get('Physics3D::Physics3DBehavior')
    )(new PainterSpy(object), object, getPhysics3D(object));
    return box;
  };

  [
    { shape: 'Box', angle: 30, tolerance: 0.1 },
    // The triangles of curved shapes are inside the real shape.
    { shape: 'Sphere', angle: 0, tolerance: 3 },
    { shape: 'Capsule', shapeOrientation: 'X', angle: 0, tolerance: 3 },
    { shape: 'Cylinder', shapeOrientation: 'Y', angle: 90, tolerance: 3 },
  ].forEach(({ shape, shapeOrientation, angle, tolerance }) => {
    it(`draws the ${shape} shape at the same place as the body`, () => {
      const runtimeScene = createScene();
      const object = addCube(runtimeScene, 'Object', 'Static', {
        width: 100,
        height: 60,
        depth: 140,
      });
      getPhysics3D(object).applyBehaviorOverriding({
        name: 'Physics3D',
        type: 'Physics3D::Physics3DBehavior',
        // @ts-ignore - properties of the behavior.
        shape,
        shapeOrientation: shapeOrientation || 'Z',
        shapeOffsetX: 15,
        shapeOffsetZ: 30,
        massCenterOffsetX: 7,
        massCenterOffsetZ: -20,
      });
      object.setPosition(1000, 2000);
      object.setZ(300);
      object.setAngle(angle);

      const bounds = getPhysics3D(object).getBody().GetWorldSpaceBounds();
      const { mMin, mMax } = bounds;
      const bodyBox = [
        ...[mMin.GetX(), mMin.GetY(), mMin.GetZ()],
        ...[mMax.GetX(), mMax.GetY(), mMax.GetZ()],
      ].map((coordinate) => coordinate * 100);
      const box = getDrawnBox(object);
      const drawnBox = [...box.min.toArray(), ...box.max.toArray()];
      drawnBox.forEach((coordinate, index) => {
        expect(coordinate).to.be.within(
          bodyBox[index] - tolerance,
          bodyBox[index] + tolerance
        );
      });
    });
  });
});
