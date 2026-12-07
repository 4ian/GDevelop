namespace gdjs {
  const obstacleBehaviorType = 'NavMeshPathfinding::NavMeshObstacleBehavior';
  const toolbarId = 'NavMeshPathfinding::Bridges';
  const arcColor = 0x4fc3f7;
  const arcSegmentCount = 24;
  /** The opacity of the arcs of the bridges that are not the current one. */
  const otherArcOpacity = 0.45;
  /** The diameter of the cursor: where the floor is searched around an end. */
  const cursorDiameter = 80;
  const newBridgeJumpHeight = 50;
  /** The diameters of the handles on the ends of the selected bridges. */
  const handleDiameter = 36;
  const highlightedHandleDiameter = 60;
  /** How close to a handle the cursor must be to hover it, on the screen. */
  const handleHoverScreenDistance = 24;
  const selectedHandleColor = 0xffffff;
  /** How far the cursor must move, in pixels on the screen, to drag an end. */
  const dragDistanceMin = 4;

  const makeIconUrl = (svgContent: string) =>
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${svgContent}</svg>`
    );

  // Icons are drawn with the color of texts by the toolbar.

  // An arc between two dots, with an arrow above.
  const addBridgeIconUrl = makeIconUrl(
    `<path d="M4 18 Q12 4 20 18" fill="none" stroke="#000" stroke-width="2"/>` +
      `<circle cx="4" cy="18" r="2.5" fill="#000"/>` +
      `<circle cx="20" cy="18" r="2.5" fill="#000"/>` +
      `<path d="M12 9.5V3M9.5 5.5 12 3l2.5 2.5" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  );

  const iconStroke = `fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;

  /**
   * The icons of the button cycling the direction of the current bridge,
   * showing how it's crossed: up to its higher end, down to its lower end
   * (the dot is where characters arrive), or both ways (a dot at each end).
   * Bridges between ends at the same height have horizontal arrows.
   */
  const directionIconUrls = {
    bothWaysVertical: makeIconUrl(
      `<circle cx="12" cy="3" r="2.5" fill="#000"/>` +
        `<circle cx="12" cy="21" r="2.5" fill="#000"/>` +
        `<path d="M12 7v10M8 10l4-4 4 4M8 14l4 4 4-4" ${iconStroke}/>`
    ),
    up: makeIconUrl(
      `<circle cx="12" cy="3" r="2.5" fill="#000"/>` +
        `<path d="M12 21V7M8 11l4-4 4 4" ${iconStroke}/>`
    ),
    down: makeIconUrl(
      `<circle cx="12" cy="21" r="2.5" fill="#000"/>` +
        `<path d="M12 3v14M8 13l4 4 4-4" ${iconStroke}/>`
    ),
    bothWaysHorizontal: makeIconUrl(
      `<circle cx="3" cy="12" r="2.5" fill="#000"/>` +
        `<circle cx="21" cy="12" r="2.5" fill="#000"/>` +
        `<path d="M7 12h10M10 8l-4 4 4 4M14 8l4 4-4 4" ${iconStroke}/>`
    ),
    forward: makeIconUrl(
      `<circle cx="21" cy="12" r="2.5" fill="#000"/>` +
        `<path d="M3 12h14M13 8l4 4-4 4" ${iconStroke}/>`
    ),
    backward: makeIconUrl(
      `<circle cx="3" cy="12" r="2.5" fill="#000"/>` +
        `<path d="M21 12H7M11 8l-4 4 4 4" ${iconStroke}/>`
    ),
  };

  /**
   * The icon of the direction of a bridge, from the heights of its ends.
   */
  const getDirectionIcon = (
    direction: gdjs.NavMeshBridgeDirection,
    startZ: float,
    endZ: float
  ): keyof typeof directionIconUrls => {
    const isFlat = Math.abs(endZ - startZ) < 1;
    if (direction === 'BothWays') {
      return isFlat ? 'bothWaysHorizontal' : 'bothWaysVertical';
    }
    if (isFlat) {
      return direction === 'StartToEnd' ? 'forward' : 'backward';
    }
    const arrivalZ = direction === 'StartToEnd' ? endZ : startZ;
    const departureZ = direction === 'StartToEnd' ? startZ : endZ;
    return arrivalZ > departureZ ? 'up' : 'down';
  };

  /** The direction after a click on the button cycling the direction. */
  const nextDirection: {
    [direction in gdjs.NavMeshBridgeDirection]: gdjs.NavMeshBridgeDirection;
  } = {
    BothWays: 'StartToEnd',
    StartToEnd: 'EndToStart',
    EndToStart: 'BothWays',
  };

  const directionDescriptions: {
    [direction in gdjs.NavMeshBridgeDirection]: string;
  } = {
    BothWays: 'crossed both ways',
    StartToEnd: 'one way, from its start to its end',
    EndToStart: 'one way, from its end to its start',
  };

  // A trash can.
  const deleteBridgeIconUrl = makeIconUrl(
    `<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  );

  /** Where the arrows are drawn on an arc, from its start (0) to its end (1). */
  const arrowProgresses = [0.4, 0.6];
  /** The vertices of an arrow: 2 wings seen from above, 2 seen from the side. */
  const verticesPerArrow = 8;

  /** An instance with the obstacle behavior, where bridges are stored. */
  type Obstacle = {
    object: gdjs.RuntimeObject;
    behavior: gdjs.NavMeshObstacleRuntimeBehavior;
  };

  /** A bridge stored on an obstacle, with its index in its list. */
  type EditedBridge = {
    obstacle: Obstacle;
    index: integer;
    bridge: gdjs.NavMeshObstacleBridge;
  };

  /** The handles of a bridge: its ends, and the top of its arc. */
  type BridgeHandleKind = 'start' | 'end' | 'top';

  /**
   * The highest point of the arc of a bridge (see `BridgeArc.update`): the
   * arc is a parabola reaching the jump height above its highest end.
   */
  const getArcTop = (
    from: { x: float; y: float; z: float },
    to: { x: float; y: float; z: float },
    jumpHeight: float
  ): { x: float; y: float; z: float } => {
    const deltaZ = to.z - from.z;
    const arcHeight = jumpHeight + Math.abs(deltaZ) / 2;
    const progress =
      arcHeight > 0
        ? Math.min(1, Math.max(0, (deltaZ + 4 * arcHeight) / (8 * arcHeight)))
        : 0.5;
    return {
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
      z: from.z + deltaZ * progress + 4 * arcHeight * progress * (1 - progress),
    };
  };

  /** The start of a bridge being added: a point on an obstacle. */
  type PendingStart = {
    obstacle: Obstacle;
    x: float;
    y: float;
    z: float;
  };

  const cursorSegmentCount = 48;

  /**
   * The disc shown under the cursor while adding a bridge: about the area
   * where the floor is searched around the new end. Its diameter is 1: it's
   * scaled to the size of the area.
   */
  class BridgeCursor extends THREE.Object3D {
    private color: number = arcColor;

    /** Change the color of the disc and of its contour. */
    setColor(color: number): void {
      if (color === this.color) {
        return;
      }
      this.color = color;
      this.fill.material.color.setHex(color);
      this.contour.material.color.setHex(color);
    }

    private fill: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
    private contour: THREE.LineLoop<
      THREE.BufferGeometry,
      THREE.LineBasicMaterial
    >;

    constructor() {
      super();
      this.fill = new THREE.Mesh(
        new THREE.CircleGeometry(0.5, cursorSegmentCount),
        new THREE.MeshBasicMaterial({
          color: arcColor,
          opacity: 0.4,
          toneMapped: false,
          depthTest: false,
          transparent: true,
        })
      );
      this.fill.renderOrder = Number.MAX_SAFE_INTEGER;
      this.add(this.fill);

      const positions = new Float32Array(cursorSegmentCount * 3);
      for (let index = 0; index < cursorSegmentCount; index++) {
        const angle = (2 * Math.PI * index) / cursorSegmentCount;
        positions[index * 3] = 0.5 * Math.cos(angle);
        positions[index * 3 + 1] = 0.5 * Math.sin(angle);
      }
      const contourGeometry = new THREE.BufferGeometry();
      contourGeometry.setAttribute(
        'position',
        new THREE.BufferAttribute(positions, 3)
      );
      this.contour = new THREE.LineLoop(
        contourGeometry,
        new THREE.LineBasicMaterial({
          color: arcColor,
          toneMapped: false,
          depthTest: false,
          transparent: true,
        })
      );
      this.contour.renderOrder = Number.MAX_SAFE_INTEGER;
      this.add(this.contour);
    }
  }

  /**
   * An arc drawn between the two ends of a bridge, with arrows showing the
   * direction(s) in which characters can cross it.
   */
  class BridgeArc {
    line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    private arrows: THREE.LineSegments<
      THREE.BufferGeometry,
      THREE.LineBasicMaterial
    >;
    private positions: Float32Array;
    private arrowPositions: Float32Array;
    /** The last drawn coordinates, to update the geometry only when needed. */
    private key = '';

    constructor() {
      this.positions = new Float32Array((arcSegmentCount + 1) * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(this.positions, 3)
      );
      const material = new THREE.LineBasicMaterial({
        color: arcColor,
        toneMapped: false,
        depthTest: false,
        transparent: true,
      });
      this.line = new THREE.Line(geometry, material);
      this.line.renderOrder = Number.MAX_SAFE_INTEGER;
      this.line.frustumCulled = false;

      this.arrowPositions = new Float32Array(
        arrowProgresses.length * verticesPerArrow * 3
      );
      const arrowsGeometry = new THREE.BufferGeometry();
      arrowsGeometry.setAttribute(
        'position',
        new THREE.BufferAttribute(this.arrowPositions, 3)
      );
      // The arrows share the material of the arc: same color and opacity.
      this.arrows = new THREE.LineSegments(arrowsGeometry, material);
      this.arrows.renderOrder = Number.MAX_SAFE_INTEGER;
      this.arrows.frustumCulled = false;
      this.line.add(this.arrows);
    }

    /**
     * Draw the arc between two points of the scene, with a parabola as high
     * as the jump of the characters (see
     * `NavMeshCharacterRuntimeBehavior`). One-way bridges have two arrows
     * pointing to their end, bridges crossed both ways have an arrow in each
     * direction.
     */
    update(
      fromX: float,
      fromY: float,
      fromZ: float,
      toX: float,
      toY: float,
      toZ: float,
      jumpHeight: float,
      isBidirectional: boolean,
      opacity: float
    ): void {
      const key = `${fromX},${fromY},${fromZ},${toX},${toY},${toZ},${jumpHeight},${isBidirectional}`;
      if (key !== this.key) {
        this.key = key;
        const arcHeight = jumpHeight + Math.abs(toZ - fromZ) / 2;
        const getPoint = (progress: float, point: THREE.Vector3) =>
          point.set(
            fromX + (toX - fromX) * progress,
            fromY + (toY - fromY) * progress,
            fromZ +
              (toZ - fromZ) * progress +
              4 * arcHeight * progress * (1 - progress)
          );
        const point = new THREE.Vector3();
        const positions = this.positions;
        for (let index = 0; index <= arcSegmentCount; index++) {
          getPoint(index / arcSegmentCount, point);
          positions[index * 3] = point.x;
          positions[index * 3 + 1] = point.y;
          positions[index * 3 + 2] = point.z;
        }
        this.line.geometry.getAttribute('position').needsUpdate = true;

        const arcLength = Math.hypot(toX - fromX, toY - fromY, toZ - fromZ);
        const arrowSize = Math.min(24, Math.max(8, arcLength * 0.06));
        const tangent = new THREE.Vector3();
        const side = new THREE.Vector3();
        const normal = new THREE.Vector3();
        const nextPoint = new THREE.Vector3();
        const up = new THREE.Vector3(0, 0, 1);
        let offset = 0;
        const addVertex = (vertex: THREE.Vector3) => {
          this.arrowPositions[offset++] = vertex.x;
          this.arrowPositions[offset++] = vertex.y;
          this.arrowPositions[offset++] = vertex.z;
        };
        arrowProgresses.forEach((progress, arrowIndex) => {
          // With both ways, the first arrow points back to the start.
          const isPointingToStart = isBidirectional && arrowIndex === 0;
          getPoint(progress, point);
          getPoint(progress + 0.01, nextPoint);
          tangent.subVectors(nextPoint, point).normalize();
          if (isPointingToStart) {
            tangent.negate();
          }
          side.crossVectors(tangent, up);
          if (side.lengthSq() < 0.000001) {
            side.set(1, 0, 0);
          }
          side.normalize();
          normal.crossVectors(side, tangent).normalize();
          for (const wingDirection of [side, normal]) {
            for (const sign of [1, -1]) {
              addVertex(point);
              addVertex(
                nextPoint
                  .copy(point)
                  .addScaledVector(tangent, -arrowSize)
                  .addScaledVector(wingDirection, sign * arrowSize * 0.6)
              );
            }
          }
        });
        this.arrows.geometry.getAttribute('position').needsUpdate = true;
      }
      if (this.line.material.opacity !== opacity) {
        this.line.material.opacity = opacity;
        this.line.material.needsUpdate = true;
      }
    }

    /** Change the color of the arc and of its arrows (they share it). */
    setColor(color: number): void {
      if (this.line.material.color.getHex() !== color) {
        this.line.material.color.setHex(color);
      }
    }

    dispose(): void {
      this.line.removeFromParent();
      this.line.geometry.dispose();
      this.arrows.geometry.dispose();
      this.line.material.dispose();
    }
  }

  /**
   * The tool of the in-game editor for the bridges stored on obstacles (see
   * `NavMeshObstacleBridge`): when an obstacle is selected, a toolbar adds a
   * bridge starting on an obstacle (two clicks: its start, then its end), and
   * changes or deletes the bridges of the selected obstacle. The bridges of
   * the edited scene are drawn as arcs.
   *
   * Changes are made with `InGameEditor.updateInstancesBehaviorOverridings`:
   * the `bridges` property is overridden on the instance, like in the
   * properties panel.
   * @category Behaviors > NavMesh pathfinding
   */
  export class NavMeshBridgeEditor {
    private editor: gdjs.InGameEditor;
    private isAddingBridge = false;
    private wasLeftMouseButtonPressed = false;
    private pendingStart: PendingStart | null = null;
    /** The arc from the pending start to the cursor. */
    private pendingArc: BridgeArc | null = null;
    private cursor: BridgeCursor;
    private isCursorVisible = false;
    /** The arcs of the bridges, by obstacle and bridge name. */
    private arcs: Map<string, BridgeArc> = new Map();
    /**
     * The name of the bridge of the selected obstacles changed by the
     * toolbar (the first one when it doesn't exist).
     */
    private currentBridgeKey: string | null = null;
    /** The handles on the ends of the bridges of the selected obstacles. */
    private endHandles: Map<string, BridgeCursor> = new Map();
    /** The end being dragged with its handle, if any. */
    private draggedEnd: {
      obstacle: Obstacle;
      bridgeName: string;
      kind: BridgeHandleKind;
      /** The height of the jump when the top of the arc was pressed. */
      pressJumpHeight: float;
      /** Where the cursor was pressed, on the screen. */
      pressX: float;
      pressY: float;
      /** False until the cursor moved enough to start dragging. */
      hasMoved: boolean;
    } | null = null;
    private wasMouseButtonPressedForHandles = false;

    constructor(editor: gdjs.InGameEditor) {
      this.editor = editor;
      this.cursor = new BridgeCursor();
      this.cursor.scale.set(cursorDiameter, cursorDiameter, 1);
    }

    /**
     * Called at every frame of the in-game editor.
     */
    update(): void {
      const editedInstanceContainer = this.editor.getEditedInstanceContainer();
      if (!editedInstanceContainer) {
        this.cancelAddingBridge();
        this.removeArcs();
        this.removeEndHandles();
        return;
      }
      const obstacles = findObstacles(editedInstanceContainer);
      const bridges: Array<EditedBridge> = [];
      for (const obstacle of obstacles) {
        obstacle.behavior.getBridges().forEach((bridge, index) => {
          bridges.push({ obstacle, index, bridge });
        });
      }
      const currentBridge = this.updateToolbar(obstacles, bridges);
      this.updateArcs(bridges, currentBridge);
      if (this.isAddingBridge) {
        this.removeEndHandles();
        this.updateAddingBridge(obstacles, bridges);
      } else {
        this.updateEndHandles(obstacles, bridges);
      }
    }

    /**
     * Show handles on the ends of the bridges, and on the top of the arc of
     * the selected bridge. A first click on a handle selects its bridge; then
     * dragging an end moves it, and dragging the top changes the height of
     * the jump. A click elsewhere unselects the bridge. Changes are saved on
     * the instance when released.
     */
    private updateEndHandles(
      obstacles: Array<Obstacle>,
      bridges: Array<EditedBridge>
    ): void {
      const editor = this.editor;
      const runtimeGame = editor.getRuntimeGame();
      const draggedEnd = this.draggedEnd;
      const handles: Array<{
        key: string;
        obstacle: Obstacle;
        bridgeName: string;
        kind: BridgeHandleKind;
        position: { x: float; y: float; z: float };
      }> = [];
      // The handles of the ends of all the bridges are always shown: bridges
      // often end on another obstacle than theirs.
      for (const { obstacle, bridge } of bridges) {
        const bridgeKey = getBridgeKey(obstacle, bridge.name);
        const start = obstacle.behavior.getBridgeStartInScene(bridge);
        const end = { x: bridge.endX, y: bridge.endY, z: bridge.endZ };
        handles.push(
          {
            key: `${bridgeKey};start`,
            obstacle,
            bridgeName: bridge.name,
            kind: 'start',
            position: start,
          },
          {
            key: `${bridgeKey};end`,
            obstacle,
            bridgeName: bridge.name,
            kind: 'end',
            position: end,
          }
        );
        if (bridgeKey === this.currentBridgeKey) {
          handles.push({
            key: `${bridgeKey};top`,
            obstacle,
            bridgeName: bridge.name,
            kind: 'top',
            position: getArcTop(start, end, bridge.jumpHeight),
          });
        }
      }
      if (handles.length === 0 && !draggedEnd) {
        this.removeEndHandles();
        this.wasMouseButtonPressedForHandles = false;
        return;
      }

      // Draw the handles.
      const drawnKeys = new Set<string>();
      const handleCameras = new Map<string, THREE.Camera>();
      for (const handleData of handles) {
        const layer = editor.getEditorLayer(
          handleData.obstacle.object.getLayer()
        );
        const layerRenderer = layer && layer.getRenderer();
        const threeGroup = layerRenderer && layerRenderer.getThreeGroup();
        const threeCamera = layerRenderer && layerRenderer.getThreeCamera();
        if (!threeGroup || !threeCamera) {
          continue;
        }
        let handle = this.endHandles.get(handleData.key);
        if (!handle) {
          handle = new BridgeCursor();
          this.endHandles.set(handleData.key, handle);
        }
        if (handle.parent !== threeGroup) {
          threeGroup.add(handle);
        }
        const { x, y, z } = handleData.position;
        handle.position.set(x, y, z + 1);
        // The handles of the selected bridge are white.
        handle.setColor(
          getBridgeKey(handleData.obstacle, handleData.bridgeName) ===
            this.currentBridgeKey
            ? selectedHandleColor
            : arcColor
        );
        handleCameras.set(handleData.key, threeCamera);
        drawnKeys.add(handleData.key);
      }
      for (const [key, handle] of this.endHandles) {
        if (!drawnKeys.has(key)) {
          handle.removeFromParent();
          this.endHandles.delete(key);
        }
      }

      // The hovered handle is the closest one to the cursor on the screen:
      // the top of an arc is in the air, where the ray hits nothing.
      const inputManager = runtimeGame.getInputManager();
      const cursorX = inputManager.getCursorX();
      const cursorY = inputManager.getCursorY();
      const screenPoint = new THREE.Vector3();
      let hoveredHandle: (typeof handles)[number] | null = null;
      if (!draggedEnd) {
        let closestDistance = handleHoverScreenDistance;
        for (const handleData of handles) {
          const handle = this.endHandles.get(handleData.key);
          const threeCamera = handleCameras.get(handleData.key);
          if (!handle || !threeCamera) {
            continue;
          }
          handle.updateWorldMatrix(true, false);
          handle.getWorldPosition(screenPoint).project(threeCamera);
          if (screenPoint.z > 1) {
            // Behind the camera.
            continue;
          }
          const distance = Math.hypot(
            ((screenPoint.x + 1) / 2) * runtimeGame.getGameResolutionWidth() -
              cursorX,
            ((1 - screenPoint.y) / 2) * runtimeGame.getGameResolutionHeight() -
              cursorY
          );
          if (distance < closestDistance) {
            closestDistance = distance;
            hoveredHandle = handleData;
          }
        }
      }
      for (const handleData of handles) {
        const handle = this.endHandles.get(handleData.key);
        if (!handle) {
          continue;
        }
        const isHighlighted =
          handleData === hoveredHandle ||
          (!!draggedEnd &&
            draggedEnd.obstacle === handleData.obstacle &&
            draggedEnd.bridgeName === handleData.bridgeName &&
            draggedEnd.kind === handleData.kind);
        const diameter = isHighlighted
          ? highlightedHandleDiameter
          : handleDiameter;
        handle.scale.set(diameter, diameter, 1);
      }

      // Click and drag the handles. Clicks on the toolbar don't reach the
      // game canvas: they are not seen here.
      const isMouseButtonPressed = inputManager.isMouseButtonPressed(0);
      const isClick =
        isMouseButtonPressed && !this.wasMouseButtonPressedForHandles;
      this.wasMouseButtonPressedForHandles = isMouseButtonPressed;
      if (hoveredHandle || draggedEnd) {
        // Clicks on the handles must not change the selection.
        editor.captureInputsForCustomEditor();
      }
      if (isClick) {
        if (!hoveredHandle) {
          // A click elsewhere unselects the bridge.
          this.currentBridgeKey = null;
          return;
        }
        const hoveredBridgeKey = getBridgeKey(
          hoveredHandle.obstacle,
          hoveredHandle.bridgeName
        );
        if (hoveredBridgeKey !== this.currentBridgeKey) {
          // A first click only selects the bridge: it's not changed.
          this.currentBridgeKey = hoveredBridgeKey;
          return;
        }
        const hoveredBridge = hoveredHandle.obstacle.behavior
          .getBridges()
          .find((bridge) => bridge.name === hoveredHandle!.bridgeName);
        // The handles of the selected bridge can be dragged.
        this.draggedEnd = {
          obstacle: hoveredHandle.obstacle,
          bridgeName: hoveredHandle.bridgeName,
          kind: hoveredHandle.kind,
          pressX: cursorX,
          pressY: cursorY,
          pressJumpHeight: hoveredBridge ? hoveredBridge.jumpHeight : 0,
          hasMoved: false,
        };
        return;
      }
      if (!draggedEnd) {
        return;
      }
      const { obstacle, bridgeName, kind } = draggedEnd;
      if (!isMouseButtonPressed) {
        this.draggedEnd = null;
        if (draggedEnd.hasMoved) {
          // Save the change on the instance.
          this.setBridges(obstacle, [...obstacle.behavior.getBridges()]);
        }
        return;
      }
      if (
        !draggedEnd.hasMoved &&
        Math.hypot(cursorX - draggedEnd.pressX, cursorY - draggedEnd.pressY) <
          dragDistanceMin
      ) {
        return;
      }
      draggedEnd.hasMoved = true;
      // The bridge is only changed on the runtime behavior while dragging.
      if (kind === 'top') {
        // Moving the cursor up raises the jump, a pixel per pixel.
        const jumpHeight = Math.max(
          0,
          Math.round(draggedEnd.pressJumpHeight + (draggedEnd.pressY - cursorY))
        );
        obstacle.behavior.setBridges(
          obstacle.behavior
            .getBridges()
            .map((bridge) =>
              bridge.name === bridgeName ? { ...bridge, jumpHeight } : bridge
            )
        );
        return;
      }
      const cursor = this.withHelpersHidden(() => editor._getCursorIn3D());
      if (!cursor) {
        return;
      }
      const owner = obstacle.object;
      obstacle.behavior.setBridges(
        obstacle.behavior.getBridges().map((bridge) => {
          if (bridge.name !== bridgeName) {
            return bridge;
          }
          return kind === 'start'
            ? {
                ...bridge,
                startX: cursor[0] - owner.getX(),
                startY: cursor[1] - owner.getY(),
                startZ: gdjs.Base3DHandler.is3D(owner)
                  ? cursor[2] - owner.getZ()
                  : 0,
              }
            : { ...bridge, endX: cursor[0], endY: cursor[1], endZ: cursor[2] };
        })
      );
    }

    private removeEndHandles(): void {
      for (const handle of this.endHandles.values()) {
        handle.removeFromParent();
      }
      this.endHandles.clear();
      this.draggedEnd = null;
    }

    /**
     * Show the toolbar while adding a bridge, or when obstacles are selected.
     * @returns the bridge changed by the toolbar, if any.
     */
    private updateToolbar(
      obstacles: Array<Obstacle>,
      bridges: Array<EditedBridge>
    ): EditedBridge | null {
      const selectedObjects = this.editor.getSelectedObjects();
      const selectedObstacles = obstacles.filter(({ object }) =>
        selectedObjects.includes(object)
      );
      // The toolbar is also shown for a bridge whose handle was clicked.
      const hasCurrentBridge = bridges.some(
        ({ obstacle, bridge }) =>
          getBridgeKey(obstacle, bridge.name) === this.currentBridgeKey
      );
      if (
        !this.isAddingBridge &&
        selectedObstacles.length === 0 &&
        !hasCurrentBridge
      ) {
        return null;
      }

      const toolbarItems: Array<gdjs.InGameEditorToolbarItem> = [
        {
          type: 'button',
          id: 'add-bridge',
          tooltip:
            'Add a bridge: click where it starts, on a floor or an obstacle, then where it ends',
          iconUrl: addBridgeIconUrl,
          isActive: this.isAddingBridge,
          onClick: () => {
            if (this.isAddingBridge) {
              this.cancelAddingBridge();
            } else {
              this.isAddingBridge = true;
              this.wasLeftMouseButtonPressed = true;
            }
          },
        },
      ];

      // The bridges of the selected obstacles, and the one whose handle was
      // clicked last (it can be stored on another obstacle).
      const selectedBridges = this.isAddingBridge
        ? []
        : bridges.filter(
            ({ obstacle, bridge }) =>
              selectedObstacles.includes(obstacle) ||
              getBridgeKey(obstacle, bridge.name) === this.currentBridgeKey
          );
      const currentBridge =
        selectedBridges.find(
          ({ obstacle, bridge }) =>
            getBridgeKey(obstacle, bridge.name) === this.currentBridgeKey
        ) ||
        selectedBridges[0] ||
        null;
      if (currentBridge) {
        const { name, direction } = currentBridge.bridge;
        toolbarItems.push({ type: 'divider', id: 'current-bridge-divider' });
        const newDirection = nextDirection[direction];
        const directionIcon = getDirectionIcon(
          direction,
          currentBridge.obstacle.behavior.getBridgeStartInScene(
            currentBridge.bridge
          ).z,
          currentBridge.bridge.endZ
        );
        toolbarItems.push({
          type: 'button',
          // The id changes with the icon, for the button to be created again.
          id: `bridge-direction-${directionIcon}`,
          tooltip: `${name}: ${directionDescriptions[direction]}. Click to make it ${directionDescriptions[newDirection]}.`,
          iconUrl: directionIconUrls[directionIcon],
          onClick: () =>
            this.changeBridge(currentBridge, (bridge) => ({
              ...bridge,
              direction: newDirection,
            })),
        });
        toolbarItems.push({
          type: 'button',
          id: 'delete-bridge',
          tooltip: `Delete ${name}`,
          iconUrl: deleteBridgeIconUrl,
          onClick: () => this.changeBridge(currentBridge, () => null),
        });
      }
      this.editor.showToolbar(toolbarId, toolbarItems);
      return currentBridge;
    }

    /**
     * Replace the bridges stored on an obstacle, on its instance.
     */
    private setBridges(
      obstacle: Obstacle,
      bridges: Array<gdjs.NavMeshObstacleBridge>
    ): void {
      this.editor.updateInstancesBehaviorOverridings([
        {
          object: obstacle.object,
          behaviorOverridings: [
            {
              name: obstacle.behavior.getName(),
              type: obstacleBehaviorType,
              bridges: bridges.length > 0 ? JSON.stringify(bridges) : '',
            },
          ],
        },
      ]);
    }

    /**
     * Change a bridge of an obstacle, or delete it when the change gives null.
     */
    private changeBridge(
      { obstacle, index }: EditedBridge,
      change: (
        bridge: gdjs.NavMeshObstacleBridge
      ) => gdjs.NavMeshObstacleBridge | null
    ): void {
      const bridges: Array<gdjs.NavMeshObstacleBridge> = [];
      obstacle.behavior.getBridges().forEach((bridge, bridgeIndex) => {
        const newBridge = bridgeIndex === index ? change(bridge) : bridge;
        if (newBridge) {
          bridges.push(newBridge);
        }
      });
      this.setBridges(obstacle, bridges);
    }

    private updateAddingBridge(
      obstacles: Array<Obstacle>,
      bridges: Array<EditedBridge>
    ): void {
      const editor = this.editor;
      const inputManager = editor.getRuntimeGame().getInputManager();
      if (
        inputManager.wasKeyJustPressed(
          gdjs.evtTools.input.keysNameToCode.Escape
        )
      ) {
        if (this.pendingStart) {
          this.pendingStart = null;
          this.removePendingArc();
        } else {
          this.cancelAddingBridge();
        }
        return;
      }
      editor.captureInputsForCustomEditor();

      const cursor = this.withHelpersHidden(() => editor._getCursorIn3D());
      if (!cursor) {
        this.setCursorVisible(false);
        this.wasLeftMouseButtonPressed =
          editor.isCapturedLeftMouseButtonPressed();
        return;
      }
      const [cursorX, cursorY, cursorZ] = cursor;
      this.setCursorVisible(true);
      this.cursor.position.set(cursorX, cursorY, cursorZ + 0.5);
      const pendingStart = this.pendingStart;
      if (pendingStart) {
        this.updatePendingArc(pendingStart, cursorX, cursorY, cursorZ);
      }

      const isLeftMouseButtonPressed =
        editor.isCapturedLeftMouseButtonPressed();
      const isClick =
        isLeftMouseButtonPressed && !this.wasLeftMouseButtonPressed;
      this.wasLeftMouseButtonPressed = isLeftMouseButtonPressed;
      if (!isClick) {
        return;
      }
      if (!pendingStart) {
        // The bridge starts on the obstacle under the cursor, or on the
        // selected one.
        const objectUnderCursor = this.withHelpersHidden(() =>
          editor.getObjectUnderCursor()
        );
        const selectedObjects = editor.getSelectedObjects();
        const obstacle =
          obstacles.find(({ object }) => object === objectUnderCursor) ||
          obstacles.find(({ object }) => selectedObjects.includes(object));
        if (obstacle) {
          this.pendingStart = {
            obstacle,
            x: cursorX,
            y: cursorY,
            z: cursorZ,
          };
        }
        return;
      }
      const { obstacle } = pendingStart;
      const owner = obstacle.object;
      const name = findUnusedBridgeName(bridges);
      this.setBridges(obstacle, [
        ...obstacle.behavior.getBridges(),
        {
          name,
          startX: pendingStart.x - owner.getX(),
          startY: pendingStart.y - owner.getY(),
          startZ: gdjs.Base3DHandler.is3D(owner)
            ? pendingStart.z - owner.getZ()
            : 0,
          endX: cursorX,
          endY: cursorY,
          endZ: cursorZ,
          direction: 'BothWays',
          jumpHeight: newBridgeJumpHeight,
        },
      ]);
      this.currentBridgeKey = getBridgeKey(obstacle, name);
      this.cancelAddingBridge();
    }

    /**
     * Run a function using the ray under the cursor, with the cursor and the
     * arcs drawn by this tool hidden: hit by the ray, they would move the
     * cursor at every frame (raycasting skips hidden Three.js objects).
     */
    private withHelpersHidden<Result>(callback: () => Result): Result {
      const helpers: Array<THREE.Object3D> = [this.cursor];
      if (this.pendingArc) {
        helpers.push(this.pendingArc.line);
      }
      for (const arc of this.arcs.values()) {
        helpers.push(arc.line);
      }
      for (const handle of this.endHandles.values()) {
        helpers.push(handle);
      }
      const visibilities = helpers.map((helper) => helper.visible);
      for (const helper of helpers) {
        helper.visible = false;
      }
      try {
        return callback();
      } finally {
        helpers.forEach((helper, index) => {
          helper.visible = visibilities[index];
        });
      }
    }

    private cancelAddingBridge(): void {
      this.pendingStart = null;
      this.removePendingArc();
      this.setCursorVisible(false);
      this.isAddingBridge = false;
    }

    private setCursorVisible(visible: boolean): void {
      if (visible === this.isCursorVisible) {
        return;
      }
      this.isCursorVisible = visible;
      if (visible) {
        const layer =
          this.editor.getSelectedLayer() || this.editor.getTopVisibleLayer();
        const threeGroup = layer && layer.getRenderer().getThreeGroup();
        if (!threeGroup) {
          this.isCursorVisible = false;
          return;
        }
        threeGroup.add(this.cursor);
      } else {
        this.cursor.removeFromParent();
      }
    }

    private updatePendingArc(
      pendingStart: PendingStart,
      cursorX: float,
      cursorY: float,
      cursorZ: float
    ): void {
      const layer = this.editor.getEditorLayer(
        pendingStart.obstacle.object.getLayer()
      );
      const threeGroup = layer && layer.getRenderer().getThreeGroup();
      if (!threeGroup) {
        this.removePendingArc();
        return;
      }
      if (!this.pendingArc) {
        this.pendingArc = new BridgeArc();
      }
      if (this.pendingArc.line.parent !== threeGroup) {
        threeGroup.add(this.pendingArc.line);
      }
      this.pendingArc.update(
        pendingStart.x,
        pendingStart.y,
        pendingStart.z,
        cursorX,
        cursorY,
        cursorZ,
        newBridgeJumpHeight,
        true,
        0.6
      );
    }

    private removePendingArc(): void {
      if (this.pendingArc) {
        this.pendingArc.dispose();
        this.pendingArc = null;
      }
    }

    /**
     * Draw an arc for each bridge, from where it's entered (both ends for
     * bridges crossed both ways). The current bridge of the toolbar is
     * brighter.
     */
    private updateArcs(
      bridges: Array<EditedBridge>,
      currentBridge: EditedBridge | null
    ): void {
      const drawnKeys = new Set<string>();
      for (const editedBridge of bridges) {
        const { obstacle, bridge } = editedBridge;
        const key = `${obstacle.object.getUniqueId()};${bridge.name}`;
        if (drawnKeys.has(key)) {
          continue;
        }
        const layer = this.editor.getEditorLayer(obstacle.object.getLayer());
        const threeGroup = layer && layer.getRenderer().getThreeGroup();
        if (!threeGroup) {
          continue;
        }
        let arc = this.arcs.get(key);
        if (!arc) {
          arc = new BridgeArc();
          this.arcs.set(key, arc);
        }
        if (arc.line.parent !== threeGroup) {
          threeGroup.add(arc.line);
        }
        const start = obstacle.behavior.getBridgeStartInScene(bridge);
        const end = { x: bridge.endX, y: bridge.endY, z: bridge.endZ };
        const [from, to] =
          bridge.direction === 'EndToStart' ? [end, start] : [start, end];
        arc.update(
          from.x,
          from.y,
          from.z,
          to.x,
          to.y,
          to.z,
          bridge.jumpHeight,
          bridge.direction === 'BothWays',
          !currentBridge || editedBridge === currentBridge ? 1 : otherArcOpacity
        );
        // The arc of the current (selected) bridge is white, like its ends.
        arc.setColor(
          getBridgeKey(obstacle, bridge.name) === this.currentBridgeKey
            ? selectedHandleColor
            : arcColor
        );
        drawnKeys.add(key);
      }
      for (const [key, arc] of this.arcs) {
        if (!drawnKeys.has(key)) {
          arc.dispose();
          this.arcs.delete(key);
        }
      }
    }

    private removeArcs(): void {
      for (const arc of this.arcs.values()) {
        arc.dispose();
      }
      this.arcs.clear();
    }
  }

  /**
   * The instances of the edited scene with the obstacle behavior.
   */
  const findObstacles = (
    editedInstanceContainer: gdjs.RuntimeInstanceContainer
  ): Array<Obstacle> => {
    // The name of the obstacle behavior of each object, or null without it.
    const obstacleBehaviorNames = new Map<string, string | null>();
    const obstacles: Array<Obstacle> = [];
    for (const object of editedInstanceContainer.getAdhocListOfAllInstances()) {
      const objectName = object.getName();
      let behaviorName = obstacleBehaviorNames.get(objectName);
      if (behaviorName === undefined) {
        const objectData = editedInstanceContainer._objects.get(objectName);
        const behaviorData =
          objectData &&
          objectData.behaviors.find(
            (behaviorData) => behaviorData.type === obstacleBehaviorType
          );
        const foundBehaviorName = behaviorData ? behaviorData.name : null;
        obstacleBehaviorNames.set(objectName, foundBehaviorName);
        behaviorName = foundBehaviorName;
      }
      if (!behaviorName) {
        continue;
      }
      const behavior = object.getBehavior(behaviorName);
      if (behavior instanceof gdjs.NavMeshObstacleRuntimeBehavior) {
        obstacles.push({ object, behavior });
      }
    }
    return obstacles;
  };

  /** Identify a bridge in the scene: names can be repeated on obstacles. */
  const getBridgeKey = (obstacle: Obstacle, bridgeName: string): string =>
    `${obstacle.object.getUniqueId()};${bridgeName}`;

  const findUnusedBridgeName = (bridges: Array<EditedBridge>): string => {
    const usedNames = new Set<string>();
    for (const { bridge } of bridges) {
      usedNames.add(bridge.name);
    }
    for (let index = 1; ; index++) {
      const name = `Bridge ${index}`;
      if (!usedNames.has(name)) {
        return name;
      }
    }
  };

  let navMeshBridgeEditor: NavMeshBridgeEditor | null = null;
  if (gdjs.registerInGameEditorPostStepCallback) {
    gdjs.registerInGameEditorPostStepCallback((editor) => {
      if (!navMeshBridgeEditor || navMeshBridgeEditor['editor'] !== editor) {
        navMeshBridgeEditor = new NavMeshBridgeEditor(editor);
      }
      navMeshBridgeEditor.update();
    });
  }
}
