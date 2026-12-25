namespace gdjs {
  /**
   * What is drawn by a visual helper. It gives the color, so that the helpers
   * of all the extensions look the same.
   * @category Visual Helpers
   */
  export type VisualHelperStyle = 'collision' | 'wheel' | 'range' | 'center';

  /**
   * A position in pixels, from the center of the object.
   * @category Visual Helpers
   */
  export type VisualHelperPoint = [x: float, y: float, z: float];

  const styleColors: Record<VisualHelperStyle, string> = {
    collision: '#00e5ff',
    wheel: '#ff4fd8',
    range: '#ffe14d',
    center: '#ff3b30',
  };
  const hiddenPartOpacity = 0.4;
  const circleSegmentsCount = 32;

  const materials = new Map<
    VisualHelperStyle,
    Array<THREE.LineBasicMaterial>
  >();

  /** The parts in front of the other 3D objects, then the ones behind them. */
  const getMaterials = (
    style: VisualHelperStyle
  ): Array<THREE.LineBasicMaterial> => {
    let styleMaterials = materials.get(style);
    if (!styleMaterials) {
      const parameters: THREE.LineBasicMaterialParameters = {
        color: styleColors[style],
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      };
      styleMaterials = [
        new THREE.LineBasicMaterial(parameters),
        new THREE.LineBasicMaterial({
          ...parameters,
          opacity: hiddenPartOpacity,
          depthFunc: THREE.GreaterDepth,
        }),
      ];
      materials.set(style, styleMaterials);
    }
    return styleMaterials;
  };

  /** The edges of the triangles given to painters, slow to compute. */
  const trianglesEdges = new WeakMap<Float32Array, ArrayLike<float>>();

  const getTrianglesEdges = (vertices: Float32Array): ArrayLike<float> => {
    let edges = trianglesEdges.get(vertices);
    if (!edges) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
      // It doesn't keep the edges inside flat faces.
      edges = new THREE.EdgesGeometry(geometry).getAttribute('position').array;
      trianglesEdges.set(vertices, edges);
    }
    return edges;
  };

  /** All the lines of a style, drawn at once. */
  class StyleLines {
    readonly threeObjects: Array<THREE.LineSegments>;
    private _geometry = new THREE.BufferGeometry();
    private _attribute = new THREE.BufferAttribute(new Float32Array(0), 3);
    private _coordinates: Array<float> = [];

    constructor(style: VisualHelperStyle) {
      this.threeObjects = getMaterials(style).map((material) => {
        const threeObject = new THREE.LineSegments(this._geometry, material);
        // Never picked by the cursor.
        threeObject.raycast = () => {};
        threeObject.frustumCulled = false;
        // Drawn after transparent objects, like roads or water, which would
        // hide the lines otherwise.
        threeObject.renderOrder = Number.MAX_SAFE_INTEGER;
        return threeObject;
      });
    }

    clear(): void {
      this._coordinates.length = 0;
    }

    addLine(start: VisualHelperPoint, end: VisualHelperPoint): void {
      this._coordinates.push(...start, ...end);
    }

    addLines(coordinates: ArrayLike<float>): void {
      for (let index = 0; index < coordinates.length; index++) {
        this._coordinates.push(coordinates[index]);
      }
    }

    updateGeometry(): void {
      const { length } = this._coordinates;
      if (length > this._attribute.array.length) {
        // Free the previous buffer, as buffers can't be resized.
        this._geometry.dispose();
        this._attribute = new THREE.BufferAttribute(
          new Float32Array(length),
          3
        );
        this._geometry.setAttribute('position', this._attribute);
      }
      this._attribute.set(this._coordinates);
      this._attribute.needsUpdate = true;
      this._geometry.setDrawRange(0, length / 3);
    }

    dispose(): void {
      this._geometry.dispose();
    }
  }

  /**
   * Draws the visual helpers of an object over the 3D scene (see
   * {@link gdjs.registerVisualHelper}).
   *
   * Everything is in pixels, from the center of the object, and follows its
   * rotation: X, Y and Z are the ones of the scene when it isn't rotated.
   * @category Visual Helpers
   */
  export class VisualHelperPainter {
    private _object: gdjs.RuntimeObject3D;
    private _threeGroup = new THREE.Group();
    private _linesByStyle = new Map<VisualHelperStyle, StyleLines>();

    constructor(object: gdjs.RuntimeObject3D) {
      this._object = object;
    }

    /** Draw lines from each point to the next one. */
    lines(points: Array<VisualHelperPoint>, style: VisualHelperStyle): void {
      const styleLines = this._getLines(style);
      for (let index = 1; index < points.length; index++) {
        styleLines.addLine(points[index - 1], points[index]);
      }
    }

    /** @param size The width, height and depth of the box. */
    box(
      center: VisualHelperPoint,
      size: [width: float, height: float, depth: float],
      style: VisualHelperStyle
    ): void {
      const getCorner = (
        signX: float,
        signY: float,
        signZ: float
      ): VisualHelperPoint => [
        center[0] + (signX * size[0]) / 2,
        center[1] + (signY * size[1]) / 2,
        center[2] + (signZ * size[2]) / 2,
      ];
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          this.lines([getCorner(-1, a, b), getCorner(1, a, b)], style);
          this.lines([getCorner(a, -1, b), getCorner(a, 1, b)], style);
          this.lines([getCorner(a, b, -1), getCorner(a, b, 1)], style);
        }
      }
    }

    sphere(
      center: VisualHelperPoint,
      radius: float,
      style: VisualHelperStyle
    ): void {
      this._circle(center, 'X', radius, style);
      this._circle(center, 'Y', radius, style);
      this._circle(center, 'Z', radius, style);
    }

    /** @param length The distance between the 2 circles, along the axis. */
    cylinder(
      center: VisualHelperPoint,
      axis: 'X' | 'Y' | 'Z',
      radius: float,
      length: float,
      style: VisualHelperStyle
    ): void {
      const axisIndex = 'XYZ'.indexOf(axis);
      const getEnd = (side: float): VisualHelperPoint => {
        const end: VisualHelperPoint = [...center];
        end[axisIndex] += (side * length) / 2;
        return end;
      };
      const starts = this._circle(getEnd(-1), axis, radius, style);
      const ends = this._circle(getEnd(1), axis, radius, style);
      for (let index = 0; index < starts.length; index += 4) {
        this.lines([starts[index], ends[index]], style);
      }
    }

    /**
     * Draw the edges of triangles.
     * @param vertices The coordinates of the vertices, 9 by triangle. Give the
     * same array while they don't change: it's faster.
     */
    triangles(vertices: Float32Array, style: VisualHelperStyle): void {
      this._getLines(style).addLines(getTrianglesEdges(vertices));
    }

    /** Draw a cross, sized according to the object. */
    point(center: VisualHelperPoint, style: VisualHelperStyle): void {
      const halfSize =
        0.06 *
        Math.max(
          this._object.getWidth(),
          this._object.getHeight(),
          this._object.getDepth()
        );
      for (let axisIndex = 0; axisIndex < 3; axisIndex++) {
        const start: VisualHelperPoint = [...center];
        const end: VisualHelperPoint = [...center];
        start[axisIndex] -= halfSize;
        end[axisIndex] += halfSize;
        this.lines([start, end], style);
      }
    }

    /**
     * Replace what was drawn, and follow the object.
     * @param draw Calls the visual helpers.
     * @internal
     */
    redraw(draw: () => void): void {
      this._linesByStyle.forEach((lines) => lines.clear());
      draw();
      this._linesByStyle.forEach((lines) => lines.updateGeometry());

      const object = this._object;
      const objectThreeObject = object.get3DRendererObject();
      this._threeGroup.position.set(
        object.getCenterXInScene(),
        object.getCenterYInScene(),
        object.getCenterZInScene()
      );
      this._threeGroup.quaternion.copy(objectThreeObject.quaternion);
      // Next to the object, and not inside, to not change its size.
      const { parent } = objectThreeObject;
      if (parent && this._threeGroup.parent !== parent) {
        parent.add(this._threeGroup);
      }
    }

    /** @internal */
    dispose(): void {
      this._threeGroup.removeFromParent();
      this._linesByStyle.forEach((lines) => lines.dispose());
    }

    private _getLines(style: VisualHelperStyle): StyleLines {
      let lines = this._linesByStyle.get(style);
      if (!lines) {
        lines = new StyleLines(style);
        this._linesByStyle.set(style, lines);
        this._threeGroup.add(...lines.threeObjects);
      }
      return lines;
    }

    private _circle(
      center: VisualHelperPoint,
      axis: 'X' | 'Y' | 'Z',
      radius: float,
      style: VisualHelperStyle
    ): Array<VisualHelperPoint> {
      const axisIndex = 'XYZ'.indexOf(axis);
      const points: Array<VisualHelperPoint> = [];
      for (let index = 0; index <= circleSegmentsCount; index++) {
        const angle = (2 * Math.PI * index) / circleSegmentsCount;
        const point: VisualHelperPoint = [...center];
        point[(axisIndex + 1) % 3] += radius * Math.cos(angle);
        point[(axisIndex + 2) % 3] += radius * Math.sin(angle);
        points.push(point);
      }
      this.lines(points, style);
      return points;
    }
  }
}
