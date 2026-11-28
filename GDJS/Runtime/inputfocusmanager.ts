/*
 * GDevelop JS Platform
 * Copyright 2013-present Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  /**
   * Know which objects block the pointer (the cursor and the touches) and
   * which object has the keyboard and gamepad focus, so that only the
   * interface drawn on top (like a dialog opened over buttons or over another
   * dialog) reacts to the inputs.
   *
   * The objects are registered by the "Interface element" behavior, and are
   * forgotten as soon as they are deleted (or their behavior is deactivated):
   * no condition can be true for a deleted object.
   *
   * @category Core Engine > Input
   */
  export class InputFocusManager {
    private _pointerBlockingObjects = new Set<gdjs.RuntimeObject>();
    /** The objects taking the focus while they are visible. */
    private _modalObjects = new Set<gdjs.RuntimeObject>();
    /** The modal objects that were visible at the last update. */
    private _shownModalObjects = new Set<gdjs.RuntimeObject>();
    /** The objects that took the focus, the last one having it. */
    private _focusStack: gdjs.RuntimeObject[] = [];
    private _previousFocusedObject: gdjs.RuntimeObject | null = null;
    private _justFocusedObject: gdjs.RuntimeObject | null = null;
    private _justUnfocusedObject: gdjs.RuntimeObject | null = null;

    setBlockingPointer(object: gdjs.RuntimeObject, enable: boolean): void {
      if (enable) {
        this._pointerBlockingObjects.add(object);
      } else {
        this._pointerBlockingObjects.delete(object);
      }
    }

    isBlockingPointer(object: gdjs.RuntimeObject): boolean {
      return this._pointerBlockingObjects.has(object);
    }

    hasPointerBlockingObjects(): boolean {
      return this._pointerBlockingObjects.size > 0;
    }

    /**
     * Make an object take the focus when it's shown, and release it when it's
     * hidden (checked at the beginning of each frame).
     */
    setModal(object: gdjs.RuntimeObject, enable: boolean): void {
      if (enable) {
        this._modalObjects.add(object);
      } else {
        this._modalObjects.delete(object);
        this._shownModalObjects.delete(object);
        this.releaseFocus(object);
      }
    }

    /**
     * Forget an object: it doesn't block the pointer anymore and gives the
     * focus back. Called when it's deleted or its behavior is deactivated.
     */
    removeObject(object: gdjs.RuntimeObject): void {
      this._pointerBlockingObjects.delete(object);
      this.setModal(object, false);
      if (this._previousFocusedObject === object) {
        this._previousFocusedObject = null;
      }
      if (this._justFocusedObject === object) {
        this._justFocusedObject = null;
      }
      if (this._justUnfocusedObject === object) {
        this._justUnfocusedObject = null;
      }
    }

    clear(): void {
      this._pointerBlockingObjects.clear();
      this._modalObjects.clear();
      this._shownModalObjects.clear();
      this._focusStack.length = 0;
      this._previousFocusedObject = null;
      this._justFocusedObject = null;
      this._justUnfocusedObject = null;
    }

    /**
     * Give the focus to the modal objects that were shown and take it back
     * from the ones that were hidden, then remember which object gained or
     * lost the focus since the last update. Called at the beginning of each
     * frame, before the behaviors and the events.
     */
    updateFocus(): void {
      // Only the objects that are not visible anymore are removed while
      // iterating (deleting from a Set while iterating is safe).
      for (const object of this._modalObjects) {
        const isShown = isVisible(object);
        const wasShown = this._shownModalObjects.has(object);
        if (isShown && !wasShown) {
          this._shownModalObjects.add(object);
          this.takeFocus(object);
        } else if (!isShown && wasShown) {
          this._shownModalObjects.delete(object);
          this.releaseFocus(object);
        }
      }
      const focusedObject = this.getFocusedObject();
      if (focusedObject !== this._previousFocusedObject) {
        this._justFocusedObject = focusedObject;
        this._justUnfocusedObject = this._previousFocusedObject;
        this._previousFocusedObject = focusedObject;
      } else {
        this._justFocusedObject = null;
        this._justUnfocusedObject = null;
      }
    }

    /**
     * Check if an object is covered, at a position of the pointer on the
     * canvas, by a visible object blocking the pointer and drawn above it.
     * The objects containing it (custom objects) or contained by it don't
     * cover it: a dialog doesn't cover its own buttons.
     */
    isCoveredAt(
      object: gdjs.RuntimeObject,
      canvasX: float,
      canvasY: float
    ): boolean {
      for (const blockingObject of this._pointerBlockingObjects) {
        if (
          blockingObject !== object &&
          isVisible(blockingObject) &&
          isUnderCanvasPosition(blockingObject, canvasX, canvasY) &&
          !isAncestorOf(blockingObject, object) &&
          !isAncestorOf(object, blockingObject) &&
          isDrawnAbove(blockingObject, object)
        ) {
          return true;
        }
      }
      return false;
    }

    /**
     * Check if a visible object blocking the pointer is at a position of the
     * pointer on the canvas.
     */
    isBlockedAt(canvasX: float, canvasY: float): boolean {
      for (const blockingObject of this._pointerBlockingObjects) {
        if (
          isVisible(blockingObject) &&
          isUnderCanvasPosition(blockingObject, canvasX, canvasY)
        ) {
          return true;
        }
      }
      return false;
    }

    /**
     * Check if the cursor or a touch is on a visible object blocking the
     * pointer.
     */
    isPointerBlocked(inputManager: gdjs.InputManager): boolean {
      if (this._pointerBlockingObjects.size === 0) {
        return false;
      }
      if (
        this.isBlockedAt(inputManager.getCursorX(), inputManager.getCursorY())
      ) {
        return true;
      }
      const touchIds = inputManager.getAllTouchIdentifiers();
      for (let i = 0; i < touchIds.length; ++i) {
        if (
          this.isBlockedAt(
            inputManager.getTouchX(touchIds[i]),
            inputManager.getTouchY(touchIds[i])
          )
        ) {
          return true;
        }
      }
      return false;
    }

    /**
     * Give the keyboard and gamepad focus to an object, above the objects that
     * took it before.
     */
    takeFocus(object: gdjs.RuntimeObject): void {
      this.releaseFocus(object);
      this._focusStack.push(object);
    }

    /**
     * Give the focus back to the object that had it before this one took it.
     */
    releaseFocus(object: gdjs.RuntimeObject): void {
      const index = this._focusStack.indexOf(object);
      if (index !== -1) {
        this._focusStack.splice(index, 1);
      }
    }

    /** The object having the focus (the last one that took it), if any. */
    getFocusedObject(): gdjs.RuntimeObject | null {
      return this._focusStack.length === 0
        ? null
        : this._focusStack[this._focusStack.length - 1];
    }

    /**
     * Check if an object can react to the keyboard and the gamepad: no object
     * has the focus, or the object having it is this object, contains it (like
     * a dialog containing its buttons) or is inside it (like the panel of a
     * dialog, making the whole dialog modal).
     */
    hasFocus(object: gdjs.RuntimeObject): boolean {
      const focusedObject = this.getFocusedObject();
      return (
        !focusedObject ||
        focusedObject === object ||
        isAncestorOf(focusedObject, object) ||
        isAncestorOf(object, focusedObject)
      );
    }

    /** Check if an object got the focus at the last update. */
    hasJustGainedFocus(object: gdjs.RuntimeObject): boolean {
      return this._justFocusedObject === object;
    }

    /** Check if an object lost the focus at the last update. */
    hasJustLostFocus(object: gdjs.RuntimeObject): boolean {
      return this._justUnfocusedObject === object;
    }
  }

  const workingPoint: FloatPoint = [0, 0];

  /** The custom object containing an object, if any. */
  const getParentObject = (
    object: gdjs.RuntimeObject
  ): gdjs.RuntimeObject | null => {
    const container = object.getInstanceContainer();
    return container instanceof gdjs.CustomRuntimeObjectInstanceContainer
      ? container.getOwner()
      : null;
  };

  const isAncestorOf = (
    ancestor: gdjs.RuntimeObject,
    object: gdjs.RuntimeObject
  ): boolean => {
    for (
      let parent = getParentObject(object);
      parent;
      parent = getParentObject(parent)
    ) {
      if (parent === ancestor) {
        return true;
      }
    }
    return false;
  };

  /** Check if an object, its layer and the custom objects containing it are visible. */
  const isVisible = (object: gdjs.RuntimeObject): boolean => {
    for (
      let current: gdjs.RuntimeObject | null = object;
      current;
      current = getParentObject(current)
    ) {
      if (
        current.isHidden() ||
        !current.getInstanceContainer().getLayer(current.getLayer()).isVisible()
      ) {
        return false;
      }
    }
    return true;
  };

  /** Same test as the condition "The cursor/touch is on an object". */
  const isUnderCanvasPosition = (
    object: gdjs.RuntimeObject,
    canvasX: float,
    canvasY: float
  ): boolean => {
    const position = object
      .getInstanceContainer()
      .getLayer(object.getLayer())
      .convertCoords(canvasX, canvasY, 0, workingPoint);
    return object.insideObject(position[0], position[1]);
  };

  /** The object and the custom objects containing it, from the scene. */
  const getObjectsFromScene = (
    object: gdjs.RuntimeObject
  ): gdjs.RuntimeObject[] => {
    const objects: gdjs.RuntimeObject[] = [];
    for (
      let current: gdjs.RuntimeObject | null = object;
      current;
      current = getParentObject(current)
    ) {
      objects.unshift(current);
    }
    return objects;
  };

  /**
   * Check if an object is drawn above another one (that is neither its
   * ancestor nor its descendant): compare, in the container where they (or the
   * custom objects containing them) are siblings, their layers then their
   * Z orders.
   */
  const isDrawnAbove = (
    object: gdjs.RuntimeObject,
    otherObject: gdjs.RuntimeObject
  ): boolean => {
    const objects = getObjectsFromScene(object);
    const otherObjects = getObjectsFromScene(otherObject);
    let level = 0;
    while (objects[level] === otherObjects[level]) {
      level++;
    }
    const sibling = objects[level];
    const otherSibling = otherObjects[level];
    const container = sibling.getInstanceContainer();
    const layerIndex = container.getLayerIndex(sibling.getLayer());
    const otherLayerIndex = container.getLayerIndex(otherSibling.getLayer());
    if (layerIndex !== otherLayerIndex) {
      return layerIndex > otherLayerIndex;
    }
    return sibling.getZOrder() > otherSibling.getZOrder();
  };
}
