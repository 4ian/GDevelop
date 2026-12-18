/// <reference path="helper/TileMapHelper.d.ts" />
namespace gdjs {
  export class SimpleTileMapEditor {
    inGameEditor: gdjs.InGameEditor;
    object: gdjs.SimpleTileMapRuntimeObject | null = null;
    tilesRestorer: gdjs.SimpleTileMapEditor.TilesRestorer;
    private currentTool: gdjs.SimpleTileMapEditor.SimpleTileMapEditorTool | null =
      null;
    /**
     * The tool used on an object destroyed by a reload of the scene, to use it
     * again on the object of the same instance, created by the reload.
     */
    private toolOfDestroyedObject: gdjs.SimpleTileMapEditor.SimpleTileMapEditorTool | null =
      null;
    private persistentUuidOfDestroyedObject: string | null = null;
    private freeHandTool: gdjs.SimpleTileMapEditor.FreeHandTool;
    private rectangleTool: gdjs.SimpleTileMapEditor.RectangleTool;
    private floodFillTool: gdjs.SimpleTileMapEditor.FloodFillTool;
    private eraserTool: gdjs.SimpleTileMapEditor.EraserTool;
    private pickerTool: gdjs.SimpleTileMapEditor.PickerTool;

    pickedTilesMinX: integer = 0;
    pickedTilesMinY: integer = 0;
    pickedTilesMaxX: integer = 0;
    pickedTilesMaxY: integer = 0;
    arePickedTilesFlippedHorizontally = false;
    arePickedTilesFlippedVertically = false;

    cursor: gdjs.InGameEditor.ThreeSquare;
    isCursorVisible: boolean = false;
    private emptyTileMapPlaceholders =
      new gdjs.SimpleTileMapEditor.EmptyTileMapPlaceholders();

    constructor(inGameEditor: gdjs.InGameEditor) {
      this.inGameEditor = inGameEditor;
      this.tilesRestorer = new gdjs.SimpleTileMapEditor.TilesRestorer(this);
      this.freeHandTool = new gdjs.SimpleTileMapEditor.FreeHandTool(this);
      this.rectangleTool = new gdjs.SimpleTileMapEditor.RectangleTool(this);
      this.floodFillTool = new gdjs.SimpleTileMapEditor.FloodFillTool(this);
      this.eraserTool = new gdjs.SimpleTileMapEditor.EraserTool(this);
      this.pickerTool = new gdjs.SimpleTileMapEditor.PickerTool(this);

      this.cursor = new gdjs.InGameEditor.ThreeSquare(
        0xffd200,
        0.5,
        0xffd200,
        1
      );

      if (gdjs.registerInGameEditorPostStepCallback) {
        gdjs.registerInGameEditorPostStepCallback((editor) =>
          this.update(editor)
        );
      }
    }

    update(editor: InGameEditor): void {
      this.emptyTileMapPlaceholders.update(
        editor,
        this.currentTool ? this.object : null
      );
      const selectedObjects = editor.getSelectedObjects();
      const object =
        selectedObjects.length === 1 &&
        selectedObjects[0] instanceof gdjs.SimpleTileMapRuntimeObject
          ? selectedObjects[0]
          : null;
      if (!object) {
        return;
      }
      if (object !== this.object) {
        const isObjectOfDestroyedInstance =
          !this.object &&
          object.persistentUuid !== null &&
          object.persistentUuid === this.persistentUuidOfDestroyedObject;
        const toolToKeep = isObjectOfDestroyedInstance
          ? this.currentTool || this.toolOfDestroyedObject
          : null;
        this.switchToNoTool();
        this.setObject(object);
        this.switchTool(toolToKeep);
      }

      const inputManager = editor.getRuntimeGame().getInputManager();
      if (
        inputManager.wasKeyJustPressed(
          gdjs.evtTools.input.keysNameToCode.Escape
        )
      ) {
        if (this.currentTool && this.currentTool.isDrawing()) {
          this.currentTool.abort();
        } else {
          this.switchToNoTool();
          const game = editor.getRuntimeGame();
          const debuggerClient = game._debuggerClient;
          if (debuggerClient) {
            debuggerClient.sendExtensionMessage('TileMap::SimpleTileMap', {
              command: 'setTool',
              payload: { tool: '' },
            });
          }
        }
      }
      if (!this.currentTool) {
        return;
      }
      editor.captureInputsForCustomEditor();
      this.currentTool.update(this);
    }

    private setObject(object: gdjs.SimpleTileMapRuntimeObject | null): void {
      if (this.object) {
        this.object.unregisterDestroyCallback(this.onObjectDestroyed);
      }
      this.object = object;
      this.toolOfDestroyedObject = null;
      this.persistentUuidOfDestroyedObject = null;
      if (object) {
        object.registerDestroyCallback(this.onObjectDestroyed);
      }
    }

    /**
     * Forget the object before stopping the tool, so that the tool doesn't
     * change it: it's being deleted, or its scene unloaded, and its renderer
     * will be destroyed.
     */
    private onObjectDestroyed = (): void => {
      const destroyedObject = this.object;
      const tool = this.currentTool;
      this.setObject(null);
      this.switchToNoTool();
      this.toolOfDestroyedObject = tool;
      this.persistentUuidOfDestroyedObject = destroyedObject
        ? destroyedObject.persistentUuid
        : null;
    };

    switchToNoTool(): void {
      this.switchTool(null);
    }

    switchToFreeHand(): void {
      this.switchTool(this.freeHandTool);
    }

    switchToRectangle(): void {
      this.switchTool(this.rectangleTool);
    }

    switchToFloodFill(): void {
      this.switchTool(this.floodFillTool);
    }

    switchToPicker(): void {
      this.switchTool(this.pickerTool);
    }

    switchToEraser(): void {
      this.switchTool(this.eraserTool);
    }

    private switchTool(
      tool: gdjs.SimpleTileMapEditor.SimpleTileMapEditorTool | null
    ) {
      if (this.currentTool) {
        this.currentTool.onStopBeingUsed();
        this.tilesRestorer.clear();
        this.setCursorVisible(false);
      }
      this.currentTool = tool;
      if (this.currentTool) {
        this.setCursorVisible(true);
        this.currentTool.onStartBeingUsed();
      }
    }

    setPickedTiles(
      minX: integer,
      minY: integer,
      maxX: integer,
      maxY: integer
    ): void {
      this.pickedTilesMinX = minX;
      this.pickedTilesMinY = minY;
      this.pickedTilesMaxX = maxX;
      this.pickedTilesMaxY = maxY;
    }

    getPickedTilesDimX() {
      return this.pickedTilesMaxX - this.pickedTilesMinX + 1;
    }

    getPickedTilesDimY() {
      return this.pickedTilesMaxY - this.pickedTilesMinY + 1;
    }

    setPickedTilesFlippedHorizontally(flipHorizontally: boolean): void {
      this.arePickedTilesFlippedHorizontally = flipHorizontally;
    }

    setPickedTilesFlippedVertically(flipVertically: boolean): void {
      this.arePickedTilesFlippedVertically = flipVertically;
    }

    expandTileMapToCamera(): FloatPoint {
      if (!this.object) {
        return [0, 0];
      }
      const tileMap = this.object.getTileMap();
      if (!tileMap) {
        return [0, 0];
      }
      const game = this.inGameEditor.getRuntimeGame();

      const tileWidth = tileMap.getTileWidth() * this.object.getScaleX();
      const tileHeight = tileMap.getTileHeight() * this.object.getScaleY();

      const zoomFactor = this.inGameEditor.getZoomFactor();
      const cameraTilesRadius =
        Math.floor(
          Math.max(
            game.getGameResolutionWidth() / Math.max(8, tileWidth * zoomFactor),
            game.getGameResolutionHeight() /
              Math.max(8, tileHeight * zoomFactor)
          )
        ) /
          2 +
        1;
      const cameraCenter = this.inGameEditor.getCameraCenterFor2D();

      const tileOffsetX =
        (cameraCenter ? cameraCenter[0] - this.object.getX() : 0) / tileWidth;
      const tileOffsetY =
        (cameraCenter ? cameraCenter[1] - this.object.getY() : 0) / tileHeight;

      const tileMinX = Math.floor(tileOffsetX - cameraTilesRadius);
      const tileMinY = Math.floor(tileOffsetY - cameraTilesRadius);
      const tileMaxX = Math.ceil(tileOffsetX + cameraTilesRadius);
      const tileMaxY = Math.ceil(tileOffsetY + cameraTilesRadius);

      const columnsToUnshift = Math.min(1000, Math.abs(Math.min(tileMinX, 0)));
      const rowsToUnshift = Math.min(1000, Math.abs(Math.min(tileMinY, 0)));
      const columnsToAppend = Math.min(
        1000,
        Math.max(0, tileMaxX - tileMap.getDimensionX())
      );
      const rowsToAppend = Math.min(
        1000,
        Math.max(0, tileMaxY - tileMap.getDimensionY())
      );

      tileMap.increaseDimensions(
        columnsToAppend,
        columnsToUnshift,
        rowsToAppend,
        rowsToUnshift
      );
      this.applyOffsetToObject(columnsToUnshift, rowsToUnshift);
      this.tilesRestorer.handleTileOffset(columnsToUnshift, rowsToUnshift);
      return [columnsToUnshift, rowsToUnshift];
    }

    trimTileMap(): FloatPoint {
      if (!this.object) {
        return [0, 0];
      }
      const tileMap = this.object.getTileMap();
      if (!tileMap) {
        return [0, 0];
      }
      const result = tileMap.trimEmptyColumnsAndRowToFitLayer(0);
      if (!result) {
        return [0, 0];
      }
      const shiftedColumns = result.shiftedColumns;
      const shiftedRows = result.shiftedRows;
      this.applyOffsetToObject(-shiftedColumns, -shiftedRows);
      this.tilesRestorer.handleTileOffset(-shiftedColumns, -shiftedRows);
      return [-shiftedColumns, -shiftedRows];
    }

    private applyOffsetToObject(tileOffsetX: integer, tileOffsetY: integer) {
      if (!this.object) {
        return;
      }
      const tileMap = this.object.getTileMap();
      if (!tileMap) {
        return;
      }
      const deltaX =
        -tileOffsetX * tileMap.getTileWidth() * this.object.getScaleX();
      const deltaY =
        -tileOffsetY * tileMap.getTileHeight() * this.object.getScaleY();
      this.object.setX(this.object.getX() + deltaX);
      this.object.setY(this.object.getY() + deltaY);
    }

    setCursorPosition(
      tileMinX: integer,
      tileMinY: integer,
      tileDimX: integer,
      tileDimY: integer
    ): void {
      if (!this.object) {
        return;
      }
      const tileMap = this.object.getTileMap();
      if (!tileMap) {
        return;
      }
      const centerTileX = tileMinX + tileDimX / 2;
      const centerTileY = tileMinY + tileDimY / 2;
      const centerX = this.object.getSceneXCoordinateOfTileCenter(
        centerTileX - 0.5,
        centerTileY - 0.5
      );
      const centerY = this.object.getSceneYCoordinateOfTileCenter(
        centerTileX - 0.5,
        centerTileY - 0.5
      );
      this.cursor.position.x = centerX;
      this.cursor.position.y = centerY;
      this.cursor.scale.x =
        tileDimX * tileMap.getTileWidth() * this.object.getScaleX();
      this.cursor.scale.y =
        tileDimY * tileMap.getTileHeight() * this.object.getScaleY();
      this.cursor.rotation.z = gdjs.toRad(this.object.getAngle());
    }

    setCursorVisible(visible: boolean): void {
      if (visible === this.isCursorVisible) {
        return;
      }
      this.isCursorVisible = visible;
      if (visible) {
        const currentScene = this.inGameEditor.getCurrentScene();
        if (!currentScene) return;

        const topVisibleLayer = this.inGameEditor.getTopVisibleLayer();
        if (!topVisibleLayer) return;

        const threeGroup = topVisibleLayer.getRenderer().getThreeGroup();
        if (!threeGroup) return;
        threeGroup.add(this.cursor);
      } else {
        this.cursor.removeFromParent();
      }
    }
  }

  /** @internal */
  export namespace SimpleTileMapEditor {
    const placeholderWidth = 200;
    const placeholderHeight = 120;
    const placeholderCanvasScale = 2;

    const drawPlaceholder = (text: string): HTMLCanvasElement => {
      const canvas = document.createElement('canvas');
      canvas.width = placeholderWidth * placeholderCanvasScale;
      canvas.height = placeholderHeight * placeholderCanvasScale;
      const context = canvas.getContext('2d');
      if (!context) return canvas;
      context.scale(placeholderCanvasScale, placeholderCanvasScale);

      // A tile map icon, at the center of the tile map (where its selection
      // handles are), and the text below.
      const tileSize = 10;
      const iconX = (placeholderWidth - 3 * tileSize) / 2;
      const iconY = (placeholderHeight - 3 * tileSize) / 2;
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 3; x++) {
          context.fillStyle = (x + y) % 2 === 0 ? '#24328a' : '#2c7ea1';
          context.fillRect(
            iconX + x * tileSize,
            iconY + y * tileSize,
            tileSize,
            tileSize
          );
        }
      }

      context.font = '600 16px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.lineJoin = 'round';
      context.lineWidth = 4;
      context.strokeStyle = '#ffffff';
      context.fillStyle = '#1d1d26';
      text.split('\n').forEach((line, index) => {
        const y = 92 + index * 20;
        context.strokeText(line, placeholderWidth / 2, y);
        context.fillText(line, placeholderWidth / 2, y);
      });
      return canvas;
    };

    /**
     * Show where the empty tile maps are, and how to start painting them:
     * they have no tile to be seen or clicked.
     *
     * The placeholders are linked to their object, so that clicking them
     * selects it.
     */
    export class EmptyTileMapPlaceholders {
      private placeholders = new Map<
        gdjs.SimpleTileMapRuntimeObject,
        THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
      >();
      private textures = new Map<string, THREE.CanvasTexture>();
      private geometry = new THREE.PlaneGeometry(1, 1);

      /**
       * @param objectBeingPainted The object for which a tool is used: it
       * doesn't need a placeholder.
       */
      update(
        editor: gdjs.InGameEditor,
        objectBeingPainted: gdjs.SimpleTileMapRuntimeObject | null
      ): void {
        const editedInstanceContainer = editor.getEditedInstanceContainer();
        const topVisibleLayer = editor.getTopVisibleLayer();
        const threeGroup = topVisibleLayer
          ? topVisibleLayer.getRenderer().getThreeGroup()
          : null;
        const selectedObjects = editor.getSelectedObjects();

        const objectsWithPlaceholder = new Set<gdjs.RuntimeObject>();
        if (editedInstanceContainer && threeGroup) {
          for (const object of editedInstanceContainer.getAdhocListOfAllInstances()) {
            if (
              !(object instanceof gdjs.SimpleTileMapRuntimeObject) ||
              object === objectBeingPainted ||
              !editedInstanceContainer.getLayer(object.getLayer()).isVisible()
            ) {
              continue;
            }
            const tileMap = object.getTileMap();
            if (tileMap && !tileMap.isEmpty()) continue;

            const text = !object._atlasImage
              ? 'Set up an atlas image\nin the tile map object'
              : selectedObjects.includes(object)
                ? 'Choose a tile in the\nTilemap painter'
                : 'Select this instance\nto start painting';
            const placeholder = this.getOrCreatePlaceholder(object);
            placeholder.material.map = this.getOrCreateTexture(text);
            if (placeholder.parent !== threeGroup) threeGroup.add(placeholder);
            placeholder.position.set(
              object.getCenterXInScene(),
              object.getCenterYInScene(),
              0
            );
            objectsWithPlaceholder.add(object);
          }
        }

        for (const [object, placeholder] of this.placeholders) {
          if (objectsWithPlaceholder.has(object)) continue;
          placeholder.removeFromParent();
          placeholder.material.dispose();
          this.placeholders.delete(object);
        }
      }

      private getOrCreatePlaceholder(
        object: gdjs.SimpleTileMapRuntimeObject
      ): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
        const existingPlaceholder = this.placeholders.get(object);
        if (existingPlaceholder) return existingPlaceholder;

        const placeholder = new THREE.Mesh(
          this.geometry,
          new THREE.MeshBasicMaterial({
            transparent: true,
            depthTest: false,
            toneMapped: false,
          })
        );
        // The scene Y axis goes down.
        placeholder.scale.set(placeholderWidth, -placeholderHeight, 1);
        placeholder.renderOrder = Number.MAX_SAFE_INTEGER;
        // Clicking the placeholder selects its object.
        // @ts-ignore - the editor finds the object of a Three.js object this way.
        placeholder.gdjsRuntimeObject = object;
        this.placeholders.set(object, placeholder);
        return placeholder;
      }

      private getOrCreateTexture(text: string): THREE.CanvasTexture {
        const existingTexture = this.textures.get(text);
        if (existingTexture) return existingTexture;

        const texture = new THREE.CanvasTexture(drawPlaceholder(text));
        texture.colorSpace = THREE.SRGBColorSpace;
        this.textures.set(text, texture);
        return texture;
      }
    }

    export interface SimpleTileMapEditorTool {
      onStartBeingUsed(): void;
      update(tileMapEditor: SimpleTileMapEditor): void;
      isDrawing(): boolean;
      abort(): void;
      onStopBeingUsed(): void;
    }

    export class FreeHandTool implements SimpleTileMapEditorTool {
      tileMapEditor: SimpleTileMapEditor;
      private oldCursorTileX: integer = Number.NaN;
      private oldCursorTileY: integer = Number.NaN;
      private wasLeftMouseButtonPressed = false;
      private drawnTileRestorers: Array<TilesRestorer> = [];
      private _isDrawing = false;

      constructor(tileMapEditor: SimpleTileMapEditor) {
        this.tileMapEditor = tileMapEditor;
      }

      isDrawing(): boolean {
        return this._isDrawing;
      }

      abort(): void {
        this.restoreTilesUnderCursor();
        this.tileMapEditor.tilesRestorer.clear();
        for (
          let tileRestorer = this.drawnTileRestorers.pop();
          tileRestorer;
          tileRestorer = this.drawnTileRestorers.pop()
        ) {
          tileRestorer.restoreTilesUnderCursor();
        }
        this.drawnTileRestorers.length = 0;
        this._isDrawing = false;
      }

      onStartBeingUsed(): void {
        this.tileMapEditor.inGameEditor.setSelectionVisible(false);
      }

      onStopBeingUsed() {
        this.abort();
        this.tileMapEditor.trimTileMap();
        this.tileMapEditor.inGameEditor.setSelectionVisible(true);
      }

      update(): void {
        const object = this.tileMapEditor.object;
        const editor = this.tileMapEditor.inGameEditor;
        if (!object) {
          return;
        }
        const inputManager = editor.getRuntimeGame().getInputManager();

        const cursor = editor._getProjectedCursor();
        if (!cursor) {
          return;
        }

        const [cursorX, cursorY] = cursor;
        let [cursorTileX, cursorTileY] =
          object.getGridCoordinatesFromSceneCoordinates(cursorX, cursorY);

        const hasCursorMoved =
          cursorTileX !== this.oldCursorTileX ||
          cursorTileY !== this.oldCursorTileY;
        const isLeftMouseButtonPressed =
          editor.isCapturedLeftMouseButtonPressed();
        const isLeftMouseButtonReleased = inputManager.isMouseButtonReleased(0);

        this.tileMapEditor.setCursorPosition(
          cursorTileX,
          cursorTileY,
          this.tileMapEditor.getPickedTilesDimX(),
          this.tileMapEditor.getPickedTilesDimY()
        );

        if (hasCursorMoved) {
          this.restoreTilesUnderCursor();
        }

        {
          const [tileOffsetX, tileOffsetY] =
            this.tileMapEditor.expandTileMapToCamera();
          cursorTileX += tileOffsetX;
          cursorTileY += tileOffsetY;
          this.oldCursorTileX += tileOffsetX;
          this.oldCursorTileY += tileOffsetY;
          for (const drawnTileRestorer of this.drawnTileRestorers) {
            drawnTileRestorer.handleTileOffset(tileOffsetX, tileOffsetY);
          }
        }
        if (isLeftMouseButtonPressed && !this.wasLeftMouseButtonPressed) {
          this.drawnTileRestorers.length = 0;
          this._isDrawing = true;
        }
        if (
          isLeftMouseButtonPressed &&
          (!this.wasLeftMouseButtonPressed || hasCursorMoved) &&
          this._isDrawing
        ) {
          this.restoreTilesUnderCursor();

          const pickedTilesDimX = this.tileMapEditor.getPickedTilesDimX();
          const pickedTilesDimY = this.tileMapEditor.getPickedTilesDimY();
          const tilesRestorer = new gdjs.SimpleTileMapEditor.TilesRestorer(
            this.tileMapEditor
          );
          // Paint tiles
          if (this.oldCursorTileY === cursorTileY) {
            const minX = Math.min(this.oldCursorTileX, cursorTileX);
            const maxX = Math.max(this.oldCursorTileX, cursorTileX);
            tilesRestorer.saveTilesUnderCursor(
              minX,
              cursorTileY,
              pickedTilesDimX + maxX - minX,
              pickedTilesDimY
            );
            for (let x = minX; x <= maxX; x++) {
              this.displayCursorTiles(x, cursorTileY);
            }
          } else if (this.oldCursorTileX === cursorTileX) {
            const minY = Math.min(this.oldCursorTileY, cursorTileY);
            const maxY = Math.max(this.oldCursorTileY, cursorTileY);
            tilesRestorer.saveTilesUnderCursor(
              cursorTileX,
              minY,
              pickedTilesDimX,
              pickedTilesDimY + maxY - minY
            );
            for (let y = minY; y <= maxY; y++) {
              // Paint tiles
              this.displayCursorTiles(cursorTileX, y);
            }
          } else {
            tilesRestorer.saveTilesUnderCursor(
              cursorTileX,
              cursorTileY,
              pickedTilesDimX,
              pickedTilesDimY
            );
            // TODO Handle oblique lines.
            this.displayCursorTiles(cursorTileX, cursorTileY);
          }
          this.drawnTileRestorers.push(tilesRestorer);
          // Avoid to revert the changes when the cursor moves.
          this.tileMapEditor.tilesRestorer.clear();
        }
        if (isLeftMouseButtonReleased) {
          this._isDrawing = false;
          this.drawnTileRestorers.length = 0;
          const tileMap = object.getTileMap();
          if (tileMap) {
            const [tileOffsetX, tileOffsetY] = this.tileMapEditor.trimTileMap();
            cursorTileX += tileOffsetX;
            cursorTileY += tileOffsetY;
            editor._sendSelectionUpdate({
              hasSelectedObjectBeenModified: true,
            });
          }
        }
        if (hasCursorMoved) {
          this.saveTilesUnderCursor(cursorTileX, cursorTileY);
          this.displayCursorTiles(cursorTileX, cursorTileY);
        }
        this.oldCursorTileX = cursorTileX;
        this.oldCursorTileY = cursorTileY;
        this.wasLeftMouseButtonPressed = isLeftMouseButtonPressed;
      }

      /**
       * Save the tiles under the cursor to be able to restore them when the
       * cursor moves.
       */
      private saveTilesUnderCursor(cursorTileX: integer, cursorTileY: integer) {
        this.tileMapEditor.tilesRestorer.saveTilesUnderCursor(
          cursorTileX,
          cursorTileY,
          this.tileMapEditor.getPickedTilesDimX(),
          this.tileMapEditor.getPickedTilesDimY()
        );
      }

      /**
       * Revert displaying picked tiles at the cursor
       */
      private restoreTilesUnderCursor() {
        this.tileMapEditor.tilesRestorer.restoreTilesUnderCursor();
      }

      /**
       * Display picked tiles at the cursor
       */
      private displayCursorTiles(cursorTileX: integer, cursorTileY: integer) {
        const object = this.tileMapEditor.object;
        if (!object) {
          return;
        }
        const pickedTilesMinX = this.tileMapEditor.pickedTilesMinX;
        const pickedTilesMinY = this.tileMapEditor.pickedTilesMinY;
        const pickedTilesDimX = this.tileMapEditor.getPickedTilesDimX();
        const pickedTilesDimY = this.tileMapEditor.getPickedTilesDimY();
        const isFlippedOnX =
          this.tileMapEditor.arePickedTilesFlippedHorizontally;
        const isFlippedOnY = this.tileMapEditor.arePickedTilesFlippedVertically;

        for (let offsetY = 0; offsetY < pickedTilesDimY; offsetY++) {
          for (let offsetX = 0; offsetX < pickedTilesDimX; offsetX++) {
            const tileX = cursorTileX + offsetX;
            const tileY = cursorTileY + offsetY;
            const pickedTileX =
              pickedTilesMinX +
              (isFlippedOnX ? pickedTilesDimX - 1 - offsetX : offsetX);
            const pickedTileY =
              pickedTilesMinY +
              (isFlippedOnY ? pickedTilesDimY - 1 - offsetY : offsetY);
            const tileId =
              object.getTileSetColumnCount() * pickedTileY + pickedTileX;
            object.setTileAtGridCoordinates(tileId, tileX, tileY);
            object.flipTileOnXAtGridCoordinates(tileX, tileY, isFlippedOnX);
            object.flipTileOnYAtGridCoordinates(tileX, tileY, isFlippedOnY);
          }
        }
      }
    }

    /** @internal */
    export class RectangleTool implements SimpleTileMapEditorTool {
      tileMapEditor: SimpleTileMapEditor;
      private oldCursorTileX: integer = Number.NaN;
      private oldCursorTileY: integer = Number.NaN;
      private wasLeftMouseButtonPressed = false;

      private _isDrawing = false;
      private startTileX: integer = 0;
      private startTileY: integer = 0;

      constructor(tileMapEditor: SimpleTileMapEditor) {
        this.tileMapEditor = tileMapEditor;
      }

      isDrawing(): boolean {
        return this._isDrawing;
      }

      abort(): void {
        this.restoreTilesUnderCursor();
        this.tileMapEditor.tilesRestorer.clear();
        this._isDrawing = false;
      }

      onStartBeingUsed(): void {
        this.tileMapEditor.inGameEditor.setSelectionVisible(false);
      }

      onStopBeingUsed() {
        this.abort();
        this.tileMapEditor.trimTileMap();
        this.tileMapEditor.inGameEditor.setSelectionVisible(true);
      }

      update(): void {
        const object = this.tileMapEditor.object;
        const editor = this.tileMapEditor.inGameEditor;
        if (!object) {
          return;
        }
        const inputManager = editor.getRuntimeGame().getInputManager();

        const cursor = editor._getProjectedCursor();
        if (!cursor) {
          return;
        }

        const [cursorX, cursorY] = cursor;
        let [cursorTileX, cursorTileY] =
          object.getGridCoordinatesFromSceneCoordinates(cursorX, cursorY);

        const hasCursorMoved =
          cursorTileX !== this.oldCursorTileX ||
          cursorTileY !== this.oldCursorTileY;
        const isLeftMouseButtonPressed =
          editor.isCapturedLeftMouseButtonPressed();
        const isLeftMouseButtonReleased = inputManager.isMouseButtonReleased(0);

        this.setCursorPosition(cursorTileX, cursorTileY);

        if (hasCursorMoved) {
          this.restoreTilesUnderCursor();
        }

        {
          const [tileOffsetX, tileOffsetY] =
            this.tileMapEditor.expandTileMapToCamera();
          cursorTileX += tileOffsetX;
          cursorTileY += tileOffsetY;
          this.oldCursorTileX += tileOffsetX;
          this.oldCursorTileY += tileOffsetY;
          this.startTileX += tileOffsetX;
          this.startTileY += tileOffsetY;
        }

        if (isLeftMouseButtonPressed && !this.wasLeftMouseButtonPressed) {
          this._isDrawing = true;
          this.startTileX = cursorTileX;
          this.startTileY = cursorTileY;
        }
        if (isLeftMouseButtonReleased && this._isDrawing) {
          // Avoid to revert the changes when the cursor moves.
          this.tileMapEditor.tilesRestorer.clear();
          this._isDrawing = false;
          const tileMap = object.getTileMap();
          if (tileMap) {
            const [tileOffsetX, tileOffsetY] = this.tileMapEditor.trimTileMap();
            cursorTileX += tileOffsetX;
            cursorTileY += tileOffsetY;
            editor._sendSelectionUpdate({
              hasSelectedObjectBeenModified: true,
            });
          }
        }
        if (hasCursorMoved) {
          this.saveTilesUnderCursor(cursorTileX, cursorTileY);
          this.displayCursorTiles(cursorTileX, cursorTileY);
        }
        this.oldCursorTileX = cursorTileX;
        this.oldCursorTileY = cursorTileY;
        this.wasLeftMouseButtonPressed = isLeftMouseButtonPressed;
      }

      private setCursorPosition(cursorTileX: integer, cursorTileY: integer) {
        let rectangleMinX: integer;
        let rectangleMinY: integer;
        let rectangleDimX: integer;
        let rectangleDimY: integer;
        if (this._isDrawing) {
          rectangleMinX = Math.min(cursorTileX, this.startTileX);
          rectangleMinY = Math.min(cursorTileY, this.startTileY);
          rectangleDimX = Math.abs(cursorTileX - this.startTileX) + 1;
          rectangleDimY = Math.abs(cursorTileY - this.startTileY) + 1;
        } else {
          rectangleMinX = cursorTileX;
          rectangleMinY = cursorTileY;
          rectangleDimX = this.tileMapEditor.getPickedTilesDimX();
          rectangleDimY = this.tileMapEditor.getPickedTilesDimY();
        }
        this.tileMapEditor.setCursorPosition(
          rectangleMinX,
          rectangleMinY,
          rectangleDimX,
          rectangleDimY
        );
      }

      /**
       * Save the tiles under the cursor to be able to restore them when the
       * cursor moves.
       */
      private saveTilesUnderCursor(cursorTileX: integer, cursorTileY: integer) {
        let rectangleMinX: integer;
        let rectangleMinY: integer;
        let rectangleDimX: integer;
        let rectangleDimY: integer;
        if (this._isDrawing) {
          rectangleMinX = Math.min(cursorTileX, this.startTileX);
          rectangleMinY = Math.min(cursorTileY, this.startTileY);
          rectangleDimX = Math.abs(cursorTileX - this.startTileX) + 1;
          rectangleDimY = Math.abs(cursorTileY - this.startTileY) + 1;
        } else {
          rectangleMinX = cursorTileX;
          rectangleMinY = cursorTileY;
          rectangleDimX = this.tileMapEditor.getPickedTilesDimX();
          rectangleDimY = this.tileMapEditor.getPickedTilesDimY();
        }
        this.tileMapEditor.tilesRestorer.saveTilesUnderCursor(
          rectangleMinX,
          rectangleMinY,
          rectangleDimX,
          rectangleDimY
        );
      }

      /**
       * Revert displaying picked tiles at the cursor
       */
      private restoreTilesUnderCursor() {
        this.tileMapEditor.tilesRestorer.restoreTilesUnderCursor();
      }

      /**
       * Display picked tiles at the cursor
       */
      private displayCursorTiles(cursorTileX: integer, cursorTileY: integer) {
        const object = this.tileMapEditor.object;
        if (!object) {
          return;
        }
        let rectangleMinX: integer;
        let rectangleMinY: integer;
        let rectangleDimX: integer;
        let rectangleDimY: integer;
        if (this._isDrawing) {
          rectangleMinX = Math.min(cursorTileX, this.startTileX);
          rectangleMinY = Math.min(cursorTileY, this.startTileY);
          rectangleDimX = Math.abs(cursorTileX - this.startTileX) + 1;
          rectangleDimY = Math.abs(cursorTileY - this.startTileY) + 1;
        } else {
          rectangleMinX = cursorTileX;
          rectangleMinY = cursorTileY;
          rectangleDimX = this.tileMapEditor.getPickedTilesDimX();
          rectangleDimY = this.tileMapEditor.getPickedTilesDimY();
        }
        const pickedTilesMinX = this.tileMapEditor.pickedTilesMinX;
        const pickedTilesMinY = this.tileMapEditor.pickedTilesMinY;
        const pickedTilesDimX = this.tileMapEditor.getPickedTilesDimX();
        const pickedTilesDimY = this.tileMapEditor.getPickedTilesDimY();
        const isFlippedOnX =
          this.tileMapEditor.arePickedTilesFlippedHorizontally;
        const isFlippedOnY = this.tileMapEditor.arePickedTilesFlippedVertically;

        for (let offsetY = 0; offsetY < rectangleDimY; offsetY++) {
          for (let offsetX = 0; offsetX < rectangleDimX; offsetX++) {
            const tileX = rectangleMinX + offsetX;
            const tileY = rectangleMinY + offsetY;

            // Tiling
            let pickedTileX =
              offsetX === 0 || pickedTilesDimX < 2
                ? 0
                : offsetX === rectangleDimX - 1 || pickedTilesDimX < 3
                  ? pickedTilesDimX - 1
                  : 1 + ((offsetX - 1) % (pickedTilesDimX - 2));
            let pickedTileY =
              offsetY === 0 || pickedTilesDimY < 2
                ? 0
                : offsetY === rectangleDimY - 1 || pickedTilesDimY < 3
                  ? pickedTilesDimY - 1
                  : 1 + ((offsetY - 1) % (pickedTilesDimY - 2));

            // Flipping
            pickedTileX =
              pickedTilesMinX +
              (isFlippedOnX ? pickedTilesDimX - 1 - pickedTileX : pickedTileX);
            pickedTileY =
              pickedTilesMinY +
              (isFlippedOnY ? pickedTilesDimY - 1 - pickedTileY : pickedTileY);
            const tileId =
              object.getTileSetColumnCount() * pickedTileY + pickedTileX;

            object.setTileAtGridCoordinates(tileId, tileX, tileY);
            object.flipTileOnXAtGridCoordinates(tileX, tileY, isFlippedOnX);
            object.flipTileOnYAtGridCoordinates(tileX, tileY, isFlippedOnY);
          }
        }
      }
    }

    /** @internal */
    export class FloodFillTool implements SimpleTileMapEditorTool {
      tileMapEditor: SimpleTileMapEditor;
      private oldCursorTileX: integer = Number.NaN;
      private oldCursorTileY: integer = Number.NaN;
      private queue: Array<integer> = [];

      constructor(tileMapEditor: SimpleTileMapEditor) {
        this.tileMapEditor = tileMapEditor;
      }

      isDrawing(): boolean {
        return false;
      }

      abort(): void {
        // Can't be aborted
      }

      onStartBeingUsed(): void {
        this.tileMapEditor.inGameEditor.setSelectionVisible(false);
      }

      onStopBeingUsed() {
        this.restoreTilesUnderCursor();
        this.tileMapEditor.inGameEditor.setSelectionVisible(true);
      }

      update(): void {
        const editor = this.tileMapEditor.inGameEditor;
        const object = this.tileMapEditor.object;
        if (!object) {
          return;
        }
        const inputManager = editor.getRuntimeGame().getInputManager();

        const cursor = editor._getProjectedCursor();
        if (!cursor) {
          return;
        }

        const [cursorX, cursorY] = cursor;
        let [cursorTileX, cursorTileY] =
          object.getGridCoordinatesFromSceneCoordinates(cursorX, cursorY);

        const hasCursorMoved =
          cursorTileX !== this.oldCursorTileX ||
          cursorTileY !== this.oldCursorTileY;
        const isLeftMouseButtonReleased = inputManager.isMouseButtonReleased(0);

        this.tileMapEditor.setCursorPosition(
          cursorTileX,
          cursorTileY,
          this.tileMapEditor.getPickedTilesDimX(),
          this.tileMapEditor.getPickedTilesDimY()
        );

        if (hasCursorMoved) {
          this.restoreTilesUnderCursor();
        }

        if (isLeftMouseButtonReleased) {
          this.restoreTilesUnderCursor();
          this.tileMapEditor.tilesRestorer.clear();
          this.floodFillAt(cursorTileX, cursorTileY);
          const tileMap = object.getTileMap();
          if (tileMap) {
            editor._sendSelectionUpdate({
              hasSelectedObjectBeenModified: true,
            });
          }
        }
        if (hasCursorMoved) {
          this.saveTilesUnderCursor(cursorTileX, cursorTileY);
          this.displayCursorTiles(cursorTileX, cursorTileY);
        }
        this.oldCursorTileX = cursorTileX;
        this.oldCursorTileY = cursorTileY;
      }

      private floodFillAt(cursorTileX: integer, cursorTileY: integer): void {
        const object = this.tileMapEditor.object;
        if (!object) {
          return;
        }
        const targetTileId = object.getTileAtGridCoordinates(
          cursorTileX,
          cursorTileY
        );

        const newTileId =
          object.getTileSetColumnCount() * this.tileMapEditor.pickedTilesMinY +
          this.tileMapEditor.pickedTilesMinX;

        if (targetTileId === newTileId) {
          return;
        }

        const tileMap = object.getTileMap();
        if (!tileMap) {
          return;
        }
        const dimX = tileMap.getDimensionX();
        const dimY = tileMap.getDimensionY();

        this.queue.length = 0;
        this.queue.push(cursorTileX);
        this.queue.push(cursorTileY);
        while (this.queue.length >= 2) {
          const tileY = this.queue.pop() || 0;
          const tileX = this.queue.pop() || 0;
          if (tileX < 0 || tileX >= dimX || tileY < 0 || tileY >= dimY) {
            continue;
          }
          const currentTileId = object.getTileAtGridCoordinates(tileX, tileY);
          if (currentTileId !== targetTileId) {
            continue;
          }

          tileMap.setTile(tileX, tileY, 0, newTileId);
          if (tileMap.getTileId(tileX, tileY, 0) !== newTileId) {
            // Avoid an infinite loop if setTile failed for some reason.
            break;
          }
          tileMap.flipTileOnX(
            tileX,
            tileY,
            0,
            this.tileMapEditor.arePickedTilesFlippedHorizontally
          );
          tileMap.flipTileOnY(
            tileX,
            tileY,
            0,
            this.tileMapEditor.arePickedTilesFlippedVertically
          );

          this.queue.push(tileX - 1);
          this.queue.push(tileY);

          this.queue.push(tileX + 1);
          this.queue.push(tileY);

          this.queue.push(tileX);
          this.queue.push(tileY - 1);

          this.queue.push(tileX);
          this.queue.push(tileY + 1);
        }
      }

      /**
       * Save the tiles under the cursor to be able to restore them when the
       * cursor moves.
       */
      private saveTilesUnderCursor(cursorTileX: integer, cursorTileY: integer) {
        this.tileMapEditor.tilesRestorer.saveTilesUnderCursor(
          cursorTileX,
          cursorTileY,
          this.tileMapEditor.getPickedTilesDimX(),
          this.tileMapEditor.getPickedTilesDimY()
        );
      }

      /**
       * Revert displaying picked tiles at the cursor
       */
      private restoreTilesUnderCursor() {
        this.tileMapEditor.tilesRestorer.restoreTilesUnderCursor();
      }

      /**
       * Display picked tiles at the cursor
       */
      private displayCursorTiles(cursorTileX: integer, cursorTileY: integer) {
        const object = this.tileMapEditor.object;
        if (!object) {
          return;
        }
        const pickedTilesMinX = this.tileMapEditor.pickedTilesMinX;
        const pickedTilesMinY = this.tileMapEditor.pickedTilesMinY;
        const pickedTilesDimX = this.tileMapEditor.getPickedTilesDimX();
        const pickedTilesDimY = this.tileMapEditor.getPickedTilesDimY();
        const isFlippedOnX =
          this.tileMapEditor.arePickedTilesFlippedHorizontally;
        const isFlippedOnY = this.tileMapEditor.arePickedTilesFlippedVertically;

        for (let offsetY = 0; offsetY < pickedTilesDimY; offsetY++) {
          for (let offsetX = 0; offsetX < pickedTilesDimX; offsetX++) {
            const tileX = cursorTileX + offsetX;
            const tileY = cursorTileY + offsetY;
            const pickedTileX =
              pickedTilesMinX +
              (isFlippedOnX ? pickedTilesDimX - 1 - offsetX : offsetX);
            const pickedTileY =
              pickedTilesMinY +
              (isFlippedOnY ? pickedTilesDimY - 1 - offsetY : offsetY);
            const tileId =
              object.getTileSetColumnCount() * pickedTileY + pickedTileX;
            object.setTileAtGridCoordinates(tileId, tileX, tileY);
            object.flipTileOnXAtGridCoordinates(tileX, tileY, isFlippedOnX);
            object.flipTileOnYAtGridCoordinates(tileX, tileY, isFlippedOnY);
          }
        }
      }
    }

    /** @internal */
    export class EraserTool implements SimpleTileMapEditorTool {
      tileMapEditor: SimpleTileMapEditor;
      private wasLeftMouseButtonPressed = false;

      private _isDrawing = false;
      private startTileX: integer = 0;
      private startTileY: integer = 0;

      constructor(tileMapEditor: SimpleTileMapEditor) {
        this.tileMapEditor = tileMapEditor;
      }

      isDrawing(): boolean {
        return this._isDrawing;
      }

      abort(): void {
        this._isDrawing = false;
      }

      onStartBeingUsed(): void {
        this.tileMapEditor.inGameEditor.setSelectionVisible(false);
      }

      onStopBeingUsed() {
        this._isDrawing = false;
        this.tileMapEditor.trimTileMap();
        this.tileMapEditor.inGameEditor.setSelectionVisible(true);
      }

      update(): void {
        const object = this.tileMapEditor.object;
        const editor = this.tileMapEditor.inGameEditor;
        if (!object) {
          return;
        }
        const inputManager = editor.getRuntimeGame().getInputManager();

        const cursor = editor._getProjectedCursor();
        if (!cursor) {
          return;
        }

        const [cursorX, cursorY] = cursor;
        let [cursorTileX, cursorTileY] =
          object.getGridCoordinatesFromSceneCoordinates(cursorX, cursorY);

        const isLeftMouseButtonPressed =
          editor.isCapturedLeftMouseButtonPressed();
        const isLeftMouseButtonReleased = inputManager.isMouseButtonReleased(0);

        this.setCursorPosition(cursorTileX, cursorTileY);

        {
          const [tileOffsetX, tileOffsetY] =
            this.tileMapEditor.expandTileMapToCamera();
          cursorTileX += tileOffsetX;
          cursorTileY += tileOffsetY;
          this.startTileX += tileOffsetX;
          this.startTileY += tileOffsetY;
        }

        if (isLeftMouseButtonPressed && !this.wasLeftMouseButtonPressed) {
          this._isDrawing = true;
          this.startTileX = cursorTileX;
          this.startTileY = cursorTileY;
        }
        if (isLeftMouseButtonReleased && this._isDrawing) {
          this._isDrawing = false;
          const tileMap = object.getTileMap();
          if (tileMap) {
            this.eraseTiles(cursorTileX, cursorTileY);
            const [tileOffsetX, tileOffsetY] = this.tileMapEditor.trimTileMap();
            cursorTileX += tileOffsetX;
            cursorTileY += tileOffsetY;
            editor._sendSelectionUpdate({
              hasSelectedObjectBeenModified: true,
            });
          }
        }
        this.wasLeftMouseButtonPressed = isLeftMouseButtonPressed;
      }

      private setCursorPosition(cursorTileX: integer, cursorTileY: integer) {
        let rectangleMinX: integer;
        let rectangleMinY: integer;
        let rectangleDimX: integer;
        let rectangleDimY: integer;
        if (this._isDrawing) {
          rectangleMinX = Math.min(cursorTileX, this.startTileX);
          rectangleMinY = Math.min(cursorTileY, this.startTileY);
          rectangleDimX = Math.abs(cursorTileX - this.startTileX) + 1;
          rectangleDimY = Math.abs(cursorTileY - this.startTileY) + 1;
        } else {
          rectangleMinX = cursorTileX;
          rectangleMinY = cursorTileY;
          rectangleDimX = 1;
          rectangleDimY = 1;
        }
        this.tileMapEditor.setCursorPosition(
          rectangleMinX,
          rectangleMinY,
          rectangleDimX,
          rectangleDimY
        );
      }

      private eraseTiles(cursorTileX: integer, cursorTileY: integer) {
        const object = this.tileMapEditor.object;
        if (!object) {
          return;
        }
        const rectangleMinX = Math.min(cursorTileX, this.startTileX);
        const rectangleMinY = Math.min(cursorTileY, this.startTileY);
        const rectangleDimX = Math.abs(cursorTileX - this.startTileX) + 1;
        const rectangleDimY = Math.abs(cursorTileY - this.startTileY) + 1;
        for (let offsetY = 0; offsetY < rectangleDimY; offsetY++) {
          for (let offsetX = 0; offsetX < rectangleDimX; offsetX++) {
            const tileX = rectangleMinX + offsetX;
            const tileY = rectangleMinY + offsetY;
            object.removeTileAtGridCoordinates(tileX, tileY);
          }
        }
      }
    }

    /** @internal */
    export class PickerTool implements SimpleTileMapEditorTool {
      tileMapEditor: SimpleTileMapEditor;

      constructor(tileMapEditor: SimpleTileMapEditor) {
        this.tileMapEditor = tileMapEditor;
      }

      isDrawing(): boolean {
        return false;
      }

      abort(): void {
        // Can't be aborted
      }

      onStartBeingUsed(): void {
        this.tileMapEditor.inGameEditor.setSelectionVisible(false);
      }

      onStopBeingUsed() {
        this.tileMapEditor.inGameEditor.setSelectionVisible(true);
      }

      update(): void {
        const object = this.tileMapEditor.object;
        const editor = this.tileMapEditor.inGameEditor;
        if (!object) {
          return;
        }
        const inputManager = editor.getRuntimeGame().getInputManager();

        const cursor = editor._getProjectedCursor();
        if (!cursor) {
          return;
        }

        const [cursorX, cursorY] = cursor;
        let [cursorTileX, cursorTileY] =
          object.getGridCoordinatesFromSceneCoordinates(cursorX, cursorY);

        const isLeftMouseButtonReleased = inputManager.isMouseButtonReleased(0);

        this.tileMapEditor.setCursorPosition(cursorTileX, cursorTileY, 1, 1);

        if (isLeftMouseButtonReleased) {
          const game = this.tileMapEditor.inGameEditor.getRuntimeGame();
          const debuggerClient = game._debuggerClient;
          if (!debuggerClient) return;

          const tileId = object.getTileAtGridCoordinates(
            cursorTileX,
            cursorTileY
          );
          if (tileId !== -1) {
            debuggerClient.sendExtensionMessage('TileMap::SimpleTileMap', {
              command: 'setPickedTile',
              payload: { tileId },
            });
          }
        }
      }
    }

    /** @internal */
    export class TilesRestorer {
      tileMapEditor: SimpleTileMapEditor;
      underCursorTiles: Array<integer> = [];
      private savedTileMap: TileMapHelper.EditableTileMap | null = null;
      dimX: integer = 0;
      minX: integer = 0;
      minY: integer = 0;

      constructor(tileMapEditor: SimpleTileMapEditor) {
        this.tileMapEditor = tileMapEditor;
      }

      clear() {
        this.underCursorTiles.length = 0;
      }

      handleTileOffset(tileOffsetX: number, tileOffsetY: number) {
        this.minX += tileOffsetX;
        this.minY += tileOffsetY;
      }

      /**
       * Save the tiles under the cursor to be able to restore them when the
       * cursor moves.
       */
      saveTilesUnderCursor(
        minX: integer,
        minY: integer,
        dimX: integer,
        dimY: integer
      ) {
        const object = this.tileMapEditor.object;
        if (!object) {
          return;
        }
        this.savedTileMap = object.getTileMap();
        this.underCursorTiles.length = dimX * dimY;
        this.dimX = dimX;
        this.minX = minX;
        this.minY = minY;
        for (let offsetY = 0; offsetY < dimY; offsetY++) {
          for (let offsetX = 0; offsetX < dimX; offsetX++) {
            const tileX = minX + offsetX;
            const tileY = minY + offsetY;
            const tileId = object.getTileAtGridCoordinates(tileX, tileY);
            const isFlippedOnX = object.isTileFlippedOnXAtGridCoordinates(
              tileX,
              tileY
            );
            const isFlippedOnY = object.isTileFlippedOnYAtGridCoordinates(
              tileX,
              tileY
            );
            const flippedTileId =
              tileId === -1
                ? -1
                : TileMapHelper.FlippingHelper.setFlippedHorizontally(
                    TileMapHelper.FlippingHelper.setFlippedVertically(
                      tileId,
                      isFlippedOnY
                    ),
                    isFlippedOnX
                  );
            this.underCursorTiles[offsetY * dimX + offsetX] = flippedTileId;
          }
        }
      }

      /**
       * Revert displaying picked tiles at the cursor
       */
      restoreTilesUnderCursor() {
        const object = this.tileMapEditor.object;
        if (!object) {
          return;
        }
        // The saved tiles are from a tile map that was replaced by a reload.
        if (object.getTileMap() !== this.savedTileMap) {
          this.clear();
          return;
        }
        const dimX = this.dimX;
        if (dimX === 0) {
          return;
        }
        const dimY = Math.round(this.underCursorTiles.length / dimX);

        for (let offsetY = 0; offsetY < dimY; offsetY++) {
          for (let offsetX = 0; offsetX < dimX; offsetX++) {
            const tileX = this.minX + offsetX;
            const tileY = this.minY + offsetY;
            const flippedTileId =
              this.underCursorTiles[offsetY * dimX + offsetX];
            if (flippedTileId === -1) {
              object.removeTileAtGridCoordinates(tileX, tileY);
            } else {
              const tileId =
                TileMapHelper.FlippingHelper.getTileId(flippedTileId);
              const isFlippedOnX =
                TileMapHelper.FlippingHelper.isFlippedHorizontally(
                  flippedTileId
                );
              const isFlippedOnY =
                TileMapHelper.FlippingHelper.isFlippedVertically(flippedTileId);
              object.setTileAtGridCoordinates(tileId, tileX, tileY);
              object.flipTileOnXAtGridCoordinates(tileX, tileY, isFlippedOnX);
              object.flipTileOnYAtGridCoordinates(tileX, tileY, isFlippedOnY);
            }
          }
        }
      }
    }

    class SimpleTileMapMessageListener extends gdjs.AbstractDebuggerClient
      .ExtensionMessageListener {
      simpleTileMapEditor: SimpleTileMapEditor;

      constructor(inGameEditor: gdjs.InGameEditor) {
        super(inGameEditor);
        this.simpleTileMapEditor = new SimpleTileMapEditor(inGameEditor);
      }

      override handleCommand(
        data: gdjs.AbstractDebuggerClient.ExtensionMessage
      ): void {
        if (data.command === 'setTool') {
          if (!data.payload) {
            this.simpleTileMapEditor.switchToNoTool();
            return;
          }
          const tool = data.payload.kind;
          switch (tool) {
            case 'freehand':
              this.simpleTileMapEditor.switchToFreeHand();
              this.setPickedTiles(data.payload);
              break;

            case 'rectangle':
              this.simpleTileMapEditor.switchToRectangle();
              this.setPickedTiles(data.payload);
              break;

            case 'floodfill':
              this.simpleTileMapEditor.switchToFloodFill();
              this.setPickedTiles(data.payload);
              break;

            case 'picker':
              this.simpleTileMapEditor.switchToPicker();
              break;

            case 'erase':
              this.simpleTileMapEditor.switchToEraser();
              break;

            default:
              break;
          }
        }
      }

      private setPickedTiles(payload: any): void {
        this.simpleTileMapEditor.setPickedTiles(
          payload.coordinates[0].x,
          payload.coordinates[0].y,
          payload.coordinates[1].x,
          payload.coordinates[1].y
        );
        this.simpleTileMapEditor.setPickedTilesFlippedHorizontally(
          payload.flipHorizontally
        );
        this.simpleTileMapEditor.setPickedTilesFlippedVertically(
          payload.flipVertically
        );
      }
    }
    gdjs.AbstractDebuggerClient.registerExtensionMessageListener(
      'TileMap::SimpleTileMap',
      SimpleTileMapMessageListener
    );
  }
}
