namespace gdjs {
  const bridgeBehaviorType = 'NavMeshPathfinding::NavMeshBridgeBehavior';
  const toolbarId = 'NavMeshPathfinding::Bridges';
  const arcColor = 0x4fc3f7;
  const arcSegmentCount = 24;

  // An arc between two dots, with an arrow above: drawn with the color of
  // texts by the toolbar.
  const addBridgeIconUrl =
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">` +
        `<path d="M4 18 Q12 4 20 18" fill="none" stroke="#000" stroke-width="2"/>` +
        `<circle cx="4" cy="18" r="2.5" fill="#000"/>` +
        `<circle cx="20" cy="18" r="2.5" fill="#000"/>` +
        `<path d="M12 9.5V3M9.5 5.5 12 3l2.5 2.5" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
        `</svg>`
    );

  type BridgeEnd = {
    object: gdjs.RuntimeObject;
    behavior: gdjs.NavMeshBridgeRuntimeBehavior;
  };

  /**
   * An arc drawn between the two ends of a bridge.
   */
  class BridgeArc {
    line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    private positions: Float32Array;
    /** The last drawn coordinates, to update the geometry only when needed. */
    private key = '';

    constructor() {
      this.positions = new Float32Array((arcSegmentCount + 1) * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(this.positions, 3)
      );
      this.line = new THREE.Line(
        geometry,
        new THREE.LineBasicMaterial({
          color: arcColor,
          toneMapped: false,
          depthTest: false,
          transparent: true,
        })
      );
      this.line.renderOrder = Number.MAX_SAFE_INTEGER;
      this.line.frustumCulled = false;
    }

    /**
     * Draw the arc between two points of the scene, with a parabola as high
     * as the jump of the characters (see
     * `NavMeshCharacterRuntimeBehavior`).
     */
    update(
      fromX: float,
      fromY: float,
      fromZ: float,
      toX: float,
      toY: float,
      toZ: float,
      jumpHeight: float,
      opacity: float
    ): void {
      const key = `${fromX},${fromY},${fromZ},${toX},${toY},${toZ},${jumpHeight}`;
      if (key !== this.key) {
        this.key = key;
        const arcHeight = jumpHeight + Math.abs(toZ - fromZ) / 2;
        const positions = this.positions;
        for (let index = 0; index <= arcSegmentCount; index++) {
          const progress = index / arcSegmentCount;
          positions[index * 3] = fromX + (toX - fromX) * progress;
          positions[index * 3 + 1] = fromY + (toY - fromY) * progress;
          positions[index * 3 + 2] =
            fromZ +
            (toZ - fromZ) * progress +
            4 * arcHeight * progress * (1 - progress);
        }
        this.line.geometry.getAttribute('position').needsUpdate = true;
      }
      if (this.line.material.opacity !== opacity) {
        this.line.material.opacity = opacity;
        this.line.material.needsUpdate = true;
      }
    }

    dispose(): void {
      this.line.removeFromParent();
      this.line.geometry.dispose();
      this.line.material.dispose();
    }
  }

  /**
   * The tool of the in-game editor to add bridges (two instances of an
   * object with the `NavMeshBridgeBehavior` behavior), and the arcs drawn
   * between the ends of the bridges of the edited scene.
   * @category Behaviors > NavMesh pathfinding
   */
  export class NavMeshBridgeEditor {
    private editor: gdjs.InGameEditor;
    private isAddingBridge = false;
    private wasLeftMouseButtonPressed = false;
    /** The object placed by the first click, waiting for the second one. */
    private pendingStart: BridgeEnd | null = null;
    private pendingBridgeName = '';
    /** The arc from the pending start to the cursor. */
    private pendingArc: BridgeArc | null = null;
    private cursor: gdjs.InGameEditor.ThreeSquare;
    private isCursorVisible = false;
    private arcs: Map<string, BridgeArc> = new Map();
    private objectsWithBridgeBehavior: Array<string> = [];
    private objectsWithBridgeBehaviorContainer: gdjs.RuntimeInstanceContainer | null =
      null;
    private objectsWithBridgeBehaviorCount = 0;

    constructor(editor: gdjs.InGameEditor) {
      this.editor = editor;
      this.cursor = new gdjs.InGameEditor.ThreeSquare(
        arcColor,
        0.4,
        arcColor,
        1
      );
    }

    /**
     * Called at every frame of the in-game editor.
     */
    update(): void {
      const editor = this.editor;
      const editedInstanceContainer = editor.getEditedInstanceContainer();
      if (!editedInstanceContainer) {
        this.cancelAddingBridge();
        this.removeArcs();
        return;
      }
      const bridgeObjectNames = this.getObjectsWithBridgeBehavior(
        editedInstanceContainer
      );
      if (bridgeObjectNames.length === 0) {
        this.cancelAddingBridge();
        this.removeArcs();
        return;
      }

      editor.showToolbar(toolbarId, [
        {
          type: 'button',
          id: 'add-bridge',
          tooltip: 'Add a bridge: click where it starts, then where it ends',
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
      ]);

      const bridgeEnds = this.findBridgeEnds(editedInstanceContainer);
      this.updateArcs(editedInstanceContainer, bridgeEnds);

      if (this.isAddingBridge) {
        this.updateAddingBridge(
          editedInstanceContainer,
          bridgeObjectNames,
          bridgeEnds
        );
      }
    }

    private updateAddingBridge(
      editedInstanceContainer: gdjs.RuntimeInstanceContainer,
      bridgeObjectNames: Array<string>,
      bridgeEnds: Array<BridgeEnd>
    ): void {
      const editor = this.editor;
      const inputManager = editor.getRuntimeGame().getInputManager();
      if (
        inputManager.wasKeyJustPressed(
          gdjs.evtTools.input.keysNameToCode.Escape
        )
      ) {
        if (this.pendingStart) {
          this.deletePendingStart();
        } else {
          this.cancelAddingBridge();
        }
        return;
      }
      editor.captureInputsForCustomEditor();

      const pendingStart = this.pendingStart;
      const cursor = editor._getCursorIn3D(
        pendingStart ? [pendingStart.object] : undefined
      );
      if (!cursor) {
        this.setCursorVisible(false);
        this.wasLeftMouseButtonPressed =
          editor.isCapturedLeftMouseButtonPressed();
        return;
      }
      const [cursorX, cursorY, cursorZ] = cursor;
      this.setCursorVisible(true);
      this.updateCursor(cursorX, cursorY, cursorZ, bridgeObjectNames);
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
        const bridgeName = this.findUnusedBridgeName(bridgeEnds);
        const start = this.createBridgeEnd(
          editedInstanceContainer,
          bridgeObjectNames,
          cursorX,
          cursorY,
          cursorZ,
          bridgeName,
          true
        );
        if (!start) {
          this.cancelAddingBridge();
          return;
        }
        this.pendingStart = start;
        this.pendingBridgeName = bridgeName;
        return;
      }
      const end = this.createBridgeEnd(
        editedInstanceContainer,
        [pendingStart.object.getName()],
        cursorX,
        cursorY,
        cursorZ,
        this.pendingBridgeName,
        false
      );
      if (!end) {
        this.deletePendingStart();
        return;
      }
      const bridgeName = this.pendingBridgeName;
      this.pendingStart = null;
      this.removePendingArc();
      editor.addNewInstances([
        {
          object: pendingStart.object,
          behaviorOverridings: [
            {
              name: pendingStart.behavior.getName(),
              type: bridgeBehaviorType,
              bridgeName,
              end: 'Start',
            },
          ],
        },
        {
          object: end.object,
          behaviorOverridings: [
            {
              name: end.behavior.getName(),
              type: bridgeBehaviorType,
              bridgeName,
              end: 'End',
            },
          ],
        },
      ]);
      this.cancelAddingBridge();
    }

    /**
     * Create an instance of an object with the bridge behavior, centered on
     * the cursor.
     */
    private createBridgeEnd(
      editedInstanceContainer: gdjs.RuntimeInstanceContainer,
      bridgeObjectNames: Array<string>,
      x: float,
      y: float,
      z: float,
      bridgeName: string,
      isStart: boolean
    ): BridgeEnd | null {
      const editor = this.editor;
      const layer = editor.getSelectedLayer() || editor.getTopVisibleLayer();
      if (!layer) {
        return null;
      }
      const objectName = this.chooseObjectName(bridgeObjectNames);
      editedInstanceContainer._setLayerDefaultZOrders();
      const object = editedInstanceContainer.createObject(objectName);
      if (!object) {
        return null;
      }
      const behavior = findBridgeBehavior(object);
      if (!behavior) {
        object.deleteFromScene();
        return null;
      }
      object.persistentUuid = gdjs.makeUuid();
      object.setLayer(layer.getName());
      object.setZOrder(layer.getDefaultZOrder());
      object.setX(x - object.getWidth() / 2);
      object.setY(y - object.getHeight() / 2);
      if (gdjs.Base3DHandler.is3D(object)) {
        object.setZ(z);
      }
      // The runtime behavior is updated right away for the arc to be drawn:
      // the editor saves the same properties on the instance.
      behavior.applyBehaviorOverriding({
        bridgeName,
        end: isStart ? 'Start' : 'End',
      });
      return { object, behavior };
    }

    /**
     * The object used for the new bridge: the one of the selected instance
     * with the behavior, or the first one found.
     */
    private chooseObjectName(bridgeObjectNames: Array<string>): string {
      for (const selectedObject of this.editor.getSelectedObjects()) {
        if (bridgeObjectNames.includes(selectedObject.getName())) {
          return selectedObject.getName();
        }
      }
      return bridgeObjectNames[0];
    }

    private findUnusedBridgeName(bridgeEnds: Array<BridgeEnd>): string {
      const usedNames = new Set<string>();
      for (const { behavior } of bridgeEnds) {
        usedNames.add(behavior.getBridgeName());
      }
      for (let index = 1; ; index++) {
        const name = `Bridge ${index}`;
        if (!usedNames.has(name)) {
          return name;
        }
      }
    }

    private deletePendingStart(): void {
      if (this.pendingStart) {
        this.pendingStart.object.deleteFromScene();
        this.pendingStart = null;
      }
      this.removePendingArc();
    }

    private cancelAddingBridge(): void {
      this.deletePendingStart();
      this.setCursorVisible(false);
      this.isAddingBridge = false;
    }

    private updateCursor(
      x: float,
      y: float,
      z: float,
      bridgeObjectNames: Array<string>
    ): void {
      const editedInstanceContainer = this.editor.getEditedInstanceContainer();
      let size = 32;
      if (editedInstanceContainer) {
        // @ts-ignore - the list of objects is only read.
        const objectsData: Hashtable<ObjectData> =
          editedInstanceContainer._objects;
        const objectData = objectsData.get(
          this.chooseObjectName(bridgeObjectNames)
        ) as
          | (ObjectData & { content?: { width?: float; height?: float } })
          | null;
        // Objects give their size only once created: the cursor shows the
        // size of 3D boxes, or a default one.
        if (objectData && objectData.content) {
          const { width, height } = objectData.content;
          if (width && height) {
            size = Math.max(width, height);
          }
        }
      }
      this.cursor.position.set(x, y, z + 0.5);
      this.cursor.scale.set(size, size, 1);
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
      pendingStart: BridgeEnd,
      cursorX: float,
      cursorY: float,
      cursorZ: float
    ): void {
      const layer = this.editor.getEditorLayer(pendingStart.object.getLayer());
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
      const object = pendingStart.object;
      this.pendingArc.update(
        object.getCenterXInScene(),
        object.getCenterYInScene(),
        getBottomZ(object),
        cursorX,
        cursorY,
        cursorZ,
        pendingStart.behavior.getJumpHeight(),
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
     * The names of the objects of the edited scene with the bridge behavior.
     */
    private getObjectsWithBridgeBehavior(
      editedInstanceContainer: gdjs.RuntimeInstanceContainer
    ): Array<string> {
      const objectNames: Array<string> = [];
      // @ts-ignore - the list of objects is only read.
      const objectsData: Hashtable<ObjectData> =
        editedInstanceContainer._objects;
      objectsData.keys(objectNames);
      // Objects are rarely added or removed: the behaviors are only checked
      // again when the list changed.
      if (
        editedInstanceContainer === this.objectsWithBridgeBehaviorContainer &&
        objectNames.length === this.objectsWithBridgeBehaviorCount
      ) {
        return this.objectsWithBridgeBehavior;
      }
      this.objectsWithBridgeBehaviorContainer = editedInstanceContainer;
      this.objectsWithBridgeBehaviorCount = objectNames.length;
      objectNames.sort();
      this.objectsWithBridgeBehavior = objectNames.filter((objectName) => {
        const objectData = objectsData.get(objectName);
        return (
          objectData &&
          objectData.behaviors &&
          objectData.behaviors.some(
            (behaviorData) => behaviorData.type === bridgeBehaviorType
          )
        );
      });
      return this.objectsWithBridgeBehavior;
    }

    private findBridgeEnds(
      editedInstanceContainer: gdjs.RuntimeInstanceContainer
    ): Array<BridgeEnd> {
      const bridgeEnds: Array<BridgeEnd> = [];
      for (const object of editedInstanceContainer.getAdhocListOfAllInstances()) {
        const behavior = findBridgeBehavior(object);
        if (behavior) {
          bridgeEnds.push({ object, behavior });
        }
      }
      return bridgeEnds;
    }

    /**
     * Draw an arc for each bridge with its two ends, like
     * `NavMeshObstaclesManager` pairs them.
     */
    private updateArcs(
      editedInstanceContainer: gdjs.RuntimeInstanceContainer,
      bridgeEnds: Array<BridgeEnd>
    ): void {
      const endsByName = new Map<string, Array<BridgeEnd>>();
      for (const bridgeEnd of bridgeEnds) {
        const name = bridgeEnd.behavior.getBridgeName();
        let ends = endsByName.get(name);
        if (!ends) {
          ends = [];
          endsByName.set(name, ends);
        }
        ends.push(bridgeEnd);
      }
      const drawnNames = new Set<string>();
      for (const [name, ends] of endsByName) {
        if (ends.length < 2) {
          continue;
        }
        const start = ends.find((end) => end.behavior.isStart()) || ends[0];
        const end =
          ends.find((end) => end !== start && !end.behavior.isStart()) ||
          ends.find((end) => end !== start);
        if (!end) {
          continue;
        }
        const layer = this.editor.getEditorLayer(start.object.getLayer());
        const threeGroup = layer && layer.getRenderer().getThreeGroup();
        if (!threeGroup) {
          continue;
        }
        let arc = this.arcs.get(name);
        if (!arc) {
          arc = new BridgeArc();
          this.arcs.set(name, arc);
        }
        if (arc.line.parent !== threeGroup) {
          threeGroup.add(arc.line);
        }
        arc.update(
          start.object.getCenterXInScene(),
          start.object.getCenterYInScene(),
          getBottomZ(start.object),
          end.object.getCenterXInScene(),
          end.object.getCenterYInScene(),
          getBottomZ(end.object),
          Math.max(
            start.behavior.getJumpHeight(),
            end.behavior.getJumpHeight()
          ),
          1
        );
        drawnNames.add(name);
      }
      for (const [name, arc] of this.arcs) {
        if (!drawnNames.has(name)) {
          arc.dispose();
          this.arcs.delete(name);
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

  const findBridgeBehavior = (
    object: gdjs.RuntimeObject
  ): gdjs.NavMeshBridgeRuntimeBehavior | null => {
    // @ts-ignore - access to `_behaviors` is needed to find the behavior whatever its name.
    for (const behavior of object._behaviors) {
      if (behavior instanceof gdjs.NavMeshBridgeRuntimeBehavior) {
        return behavior;
      }
    }
    return null;
  };

  const getBottomZ = (object: gdjs.RuntimeObject): float =>
    gdjs.Base3DHandler.is3D(object) ? object.getZ() : 0;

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
