/// <reference path="./jolt-physics.d.ts" />

namespace gdjs {
  /** Shapes with more triangles are shown as a box. */
  const maxTrianglesCount = 10000;

  type ShapeDrawing = {
    dependencies: Array<unknown>;
    /** Not set when the shape has too many triangles. */
    vertices?: Float32Array;
    massCenter?: gdjs.VisualHelperPoint;
  };

  const shapeDrawings = new WeakMap<
    gdjs.Physics3DRuntimeBehavior,
    ShapeDrawing
  >();

  /** Creating a big shape would be slow and could use all the memory of Jolt. */
  const getTrianglesCount = (
    behavior: gdjs.Physics3DRuntimeBehavior
  ): integer => {
    const { owner } = behavior;
    const surface = owner.getSurface();
    if (surface) {
      const heightField = surface.getHeightField();
      if (heightField) return 2 * heightField.columns * heightField.rows;
      const triangles = surface.getTriangles();
      if (triangles) return triangles.indices.length / 3;
    }
    let count = 0;
    if (behavior._isMeshShape(owner)) {
      behavior._getMeshShapeModel(owner).scene.traverse((threeObject) => {
        const mesh = threeObject as THREE.Mesh;
        if (!mesh.isMesh) return;
        const { index, attributes } = mesh.geometry;
        count += (index || attributes.position).count / 3;
      });
    }
    return count;
  };

  /** Get the shape built by the physics engine, in pixels. */
  const readShape = (
    behavior: gdjs.Physics3DRuntimeBehavior
  ): { vertices: Float32Array; massCenter: gdjs.VisualHelperPoint } => {
    const sharedData = behavior._sharedData;
    const { worldScale } = sharedData;
    const shape = behavior.createShape();
    shape.AddRef();
    const center = shape.GetCenterOfMass();
    const massCenter: gdjs.VisualHelperPoint = [
      center.GetX() * worldScale,
      center.GetY() * worldScale,
      center.GetZ() * worldScale,
    ];
    const scale = new Jolt.Vec3(1, 1, 1);
    const triangles = new Jolt.ShapeGetTriangles(
      shape,
      Jolt.AABox.prototype.sBiggest(),
      // Triangles are relative to the center of mass.
      center,
      sharedData.getQuat(0, 0, 0, 1),
      scale
    );
    const vertices = new Float32Array(
      Jolt.HEAPF32.buffer,
      triangles.GetVerticesData(),
      triangles.GetVerticesSize() / Float32Array.BYTES_PER_ELEMENT
    ).map((coordinate) => coordinate * worldScale);
    Jolt.destroy(triangles);
    Jolt.destroy(scale);
    shape.Release();
    return { vertices, massCenter };
  };

  const drawShape = (
    painter: gdjs.VisualHelperPainter,
    behavior: gdjs.Physics3DRuntimeBehavior
  ): void => {
    const dependencies = behavior._getShapeDependencies();
    let drawing = shapeDrawings.get(behavior);
    if (
      !drawing ||
      drawing.dependencies.some((value, index) => value !== dependencies[index])
    ) {
      const isTooBig = getTrianglesCount(behavior) > maxTrianglesCount;
      drawing = {
        dependencies,
        ...(isTooBig ? null : readShape(behavior)),
      };
      shapeDrawings.set(behavior, drawing);
    }
    const { vertices, massCenter } = drawing;
    if (vertices && massCenter) {
      painter.triangles(vertices, 'collision');
      painter.point(massCenter, 'center');
    } else {
      const { owner3D } = behavior;
      painter.box(
        [0, 0, 0],
        [owner3D.getWidth(), owner3D.getHeight(), owner3D.getDepth()],
        'collision'
      );
    }
  };

  const drawWheels = (
    painter: gdjs.VisualHelperPainter,
    car: gdjs.PhysicsCar3DRuntimeBehavior,
    behavior: gdjs.Physics3DRuntimeBehavior
  ): void => {
    const { worldScale } = behavior._sharedData;
    const layout = car._getWheelsLayout(behavior);
    const radius = layout.radius * worldScale;
    const width = layout.width * worldScale;
    for (const position of layout.suspensionPositions) {
      const [x, y, suspensionZ] = position.map((value) => value * worldScale);
      const topZ = suspensionZ - layout.suspensionMinLength * worldScale;
      const bottomZ = suspensionZ - layout.suspensionMaxLength * worldScale;
      // Where the wheel stops depends on the weight of the car: show the middle.
      const middleZ = (topZ + bottomZ) / 2;
      painter.cylinder([x, y, middleZ], 'Y', radius, width, 'wheel');

      const outerY = y + (Math.sign(y) * width) / 2;
      const left = x - radius / 4;
      const right = x + radius / 4;
      // An "I" as high as the travel of the center of the wheel.
      painter.lines(
        [
          [left, outerY, topZ],
          [right, outerY, topZ],
          [x, outerY, topZ],
          [x, outerY, bottomZ],
          [left, outerY, bottomZ],
          [right, outerY, bottomZ],
        ],
        'range'
      );
    }
  };

  gdjs.registerVisualHelper(
    'Physics3D::Physics3DBehavior',
    (painter, object, behavior) => {
      const physics3D = behavior as gdjs.Physics3DRuntimeBehavior;
      // Cars draw their shape themselves, as they can change it. Characters
      // place it differently: nothing is better than a wrong shape.
      if (!physics3D._hasBodyHandlingBehavior()) {
        drawShape(painter, physics3D);
      }
    }
  );

  gdjs.registerVisualHelper(
    'Physics3D::PhysicsCar3D',
    (painter, object, behavior) => {
      const car = behavior as gdjs.PhysicsCar3DRuntimeBehavior;
      const physics3D = car._getPhysics3DBehavior();
      if (!physics3D) return;
      const initialShape = physics3D._shape;
      car._replaceUnsupportedShape(physics3D);
      drawShape(painter, physics3D);
      drawWheels(painter, car, physics3D);
      physics3D._shape = initialShape;
    }
  );
}
