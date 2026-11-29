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
    private _pointerBlockingObjectsSet = new Set<gdjs.RuntimeObject>();
    /**
     * Objects blocking the pointer, kept in insertion order and iterated from
     * the end so newly created (typically topmost) dialogs hit first.
     */
    private _pointerBlockingObjects: gdjs.RuntimeObject[] = [];
    /** The objects taking the focus while they are visible. */
    private _modalObjects = new Set<gdjs.RuntimeObject>();
    /** The modal objects that were visible at the last update. */
    private _shownModalObjects = new Set<gdjs.RuntimeObject>();
    /** The objects that took the focus, the last one having it. */
    private _focusStack: gdjs.RuntimeObject[] = [];
    private _previousFocusedObject: gdjs.RuntimeObject | null = null;
    private _justFocusedObject: gdjs.RuntimeObject | null = null;
    private _justUnfocusedObject: gdjs.RuntimeObject | null = null;
    /**
     * Set when the currently focused object is removed mid-frame so the object
     * underneath does not also react to the keypress that closed it on the same
     * frame. Cleared on the next `updateFocus()` (or an explicit `takeFocus`).
     */
    private _focusBlockedUntilNextUpdate: boolean = false;

    setBlockingPointer(object: gdjs.RuntimeObject, enable: boolean): void {
      if (enable) {
        if (!this._pointerBlockingObjectsSet.has(object)) {
          this._pointerBlockingObjectsSet.add(object);
          this._pointerBlockingObjects.push(object);
        }
      } else if (this._pointerBlockingObjectsSet.delete(object)) {
        const index = this._pointerBlockingObjects.indexOf(object);
        if (index !== -1) {
          this._pointerBlockingObjects.splice(index, 1);
        }
      }
    }

    isBlockingPointer(object: gdjs.RuntimeObject): boolean {
      return this._pointerBlockingObjectsSet.has(object);
    }

    hasPointerBlockingObjects(): boolean {
      return this._pointerBlockingObjects.length > 0;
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
     * Remove an object from modal tracking and the focus stack without touching
     * its pointer-blocking registration.
     */
    removeFocusObject(object: gdjs.RuntimeObject): void {
      if (
        this._modalObjects.size === 0 &&
        this._focusStack.length === 0 &&
        !this._previousFocusedObject &&
        !this._justFocusedObject &&
        !this._justUnfocusedObject
      ) {
        return;
      }
      const wasFocused =
        !this._focusBlockedUntilNextUpdate &&
        this._focusStack.length > 0 &&
        this._focusStack[this._focusStack.length - 1] === object;
      this.setModal(object, false);
      if (wasFocused) {
        this._focusBlockedUntilNextUpdate = true;
      }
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

    /**
     * Forget an object: it doesn't block the pointer anymore and gives the
     * focus back. Called when it's deleted or its behavior is deactivated.
     */
    removeObject(object: gdjs.RuntimeObject): void {
      if (this._pointerBlockingObjects.length > 0) {
        this.setBlockingPointer(object, false);
      }
      this.removeFocusObject(object);
    }

    clear(): void {
      this._pointerBlockingObjectsSet.clear();
      this._pointerBlockingObjects.length = 0;
      this._modalObjects.clear();
      this._shownModalObjects.clear();
      this._focusStack.length = 0;
      this._previousFocusedObject = null;
      this._justFocusedObject = null;
      this._justUnfocusedObject = null;
      this._focusBlockedUntilNextUpdate = false;
    }

    /**
     * Give the focus to the modal objects that were shown and take it back
     * from the ones that were hidden, then remember which object gained or
     * lost the focus since the last update. Called at the beginning of each
     * frame, before the behaviors and the events.
     */
    updateFocus(): void {
      this._focusBlockedUntilNextUpdate = false;
      if (this._modalObjects.size > 0) {
        let newlyShown: gdjs.RuntimeObject[] | null = null;
        for (const object of this._modalObjects) {
          const isShown = isVisible(object);
          const wasShown = this._shownModalObjects.has(object);
          if (isShown && !wasShown) {
            this._shownModalObjects.add(object);
            if (!newlyShown) {
              newlyShown = [object];
            } else {
              newlyShown.push(object);
            }
          } else if (!isShown && wasShown) {
            this._shownModalObjects.delete(object);
            this.releaseFocus(object);
          }
        }
        if (newlyShown) {
          if (newlyShown.length > 1) {
            // When several modal objects become visible on the same frame
            // (for example at scene start), the one drawn on top gets focus.
            newlyShown.sort(compareDrawOrder);
          }
          for (let i = 0; i < newlyShown.length; ++i) {
            this.takeFocus(newlyShown[i]);
          }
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
      const blockingObjects = this._pointerBlockingObjects;
      for (let i = blockingObjects.length - 1; i >= 0; --i) {
        const blockingObject = blockingObjects[i];
        if (
          blockingObject !== object &&
          isVisible(blockingObject) &&
          isDrawnAboveAndUnrelated(blockingObject, object) &&
          isUnderCanvasPosition(blockingObject, canvasX, canvasY)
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
      const blockingObjects = this._pointerBlockingObjects;
      for (let i = blockingObjects.length - 1; i >= 0; --i) {
        const blockingObject = blockingObjects[i];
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
      if (this._pointerBlockingObjects.length === 0) {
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
      this._focusBlockedUntilNextUpdate = false;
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
      if (this._focusBlockedUntilNextUpdate || this._focusStack.length === 0) {
        return null;
      }
      return this._focusStack[this._focusStack.length - 1];
    }

    /**
     * Check if an object can react to the keyboard and the gamepad: no object
     * has the focus, or the object having it is this object or contains it
     * (like a dialog containing its buttons).
     */
    hasFocus(object: gdjs.RuntimeObject): boolean {
      if (this._focusBlockedUntilNextUpdate) {
        return false;
      }
      const focusedObject = this.getFocusedObject();
      if (focusedObject) {
        return focusedObject === object || isAncestorOf(focusedObject, object);
      }
      // A modal object that was just created or shown has not been pushed by
      // `updateFocus()` yet: do not let it react on the same frame to the key
      // that opened it.
      if (this._modalObjects.size > 0) {
        for (const modalObject of this._modalObjects) {
          if (
            !this._shownModalObjects.has(modalObject) &&
            (modalObject === object || isAncestorOf(modalObject, object))
          ) {
            return false;
          }
        }
      }
      return true;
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
  const workingAncestorsA: gdjs.RuntimeObject[] = [];
  const workingAncestorsB: gdjs.RuntimeObject[] = [];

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

  /**
   * Check if an object, its layer and the custom objects containing it are
   * visible and rendered by their layer.
   */
  const isVisible = (object: gdjs.RuntimeObject): boolean => {
    for (
      let current: gdjs.RuntimeObject | null = object;
      current;
      current = getParentObject(current)
    ) {
      if (current.isHidden()) {
        return false;
      }
      const layer = current.getInstanceContainer().getLayer(current.getLayer());
      if (!layer.isVisible()) {
        return false;
      }
      const renderingType = layer.getRenderingType();
      if (
        renderingType === gdjs.RuntimeLayerRenderingType.THREE_D &&
        !current.get3DRendererObject()
      ) {
        return false;
      }
      if (
        renderingType === gdjs.RuntimeLayerRenderingType.TWO_D &&
        current.get3DRendererObject()
      ) {
        return false;
      }
    }
    return true;
  };

  /**
   * Same test as the condition "The cursor/touch is on an object". For a
   * custom object, checks its visible children after the parent bounding box
   * fast-reject so empty gaps and hidden children do not block the pointer.
   */
  const isUnderCanvasPosition = (
    object: gdjs.RuntimeObject,
    canvasX: float,
    canvasY: float
  ): boolean => {
    const position = object
      .getInstanceContainer()
      .getLayer(object.getLayer())
      .convertCoords(canvasX, canvasY, 0, workingPoint);
    if (!object.insideObject(position[0], position[1])) {
      return false;
    }
    if (object instanceof gdjs.CustomRuntimeObject) {
      const children = object
        .getChildrenContainer()
        .getAdhocListOfAllInstances();
      for (let i = 0; i < children.length; ++i) {
        const child = children[i];
        if (
          !child.isHidden() &&
          child.getInstanceContainer().getLayer(child.getLayer()).isVisible() &&
          isUnderCanvasPosition(child, canvasX, canvasY)
        ) {
          return true;
        }
      }
      return false;
    }
    return true;
  };

  interface SortableDisplayObject {
    parent?: { children?: SortableDisplayObject[] } | null;
    zIndex?: float;
  }

  /**
   * Compare the drawing order of two distinct sibling objects in the same
   * container: layer order, then Z order, then renderer order (matching
   * Pixi's stable sort on equal Z), falling back to creation order (`id`).
   */
  const compareSiblingsDrawOrder = (
    a: gdjs.RuntimeObject,
    b: gdjs.RuntimeObject
  ): float => {
    const container = a.getInstanceContainer();
    const layerIndexA = container.getLayerIndex(a.getLayer());
    const layerIndexB = container.getLayerIndex(b.getLayer());
    if (layerIndexA !== layerIndexB) {
      return layerIndexA - layerIndexB;
    }
    const zOrderA = a.getZOrder();
    const zOrderB = b.getZOrder();
    if (zOrderA !== zOrderB) {
      return zOrderA - zOrderB;
    }
    const rendererA = a.getRendererObject() as SortableDisplayObject | null;
    const rendererB = b.getRendererObject() as SortableDisplayObject | null;
    if (
      rendererA &&
      rendererB &&
      rendererA.parent &&
      rendererA.parent === rendererB.parent &&
      rendererA.parent.children
    ) {
      if (
        rendererA.zIndex !== undefined &&
        rendererB.zIndex !== undefined &&
        rendererA.zIndex !== rendererB.zIndex
      ) {
        return rendererA.zIndex - rendererB.zIndex;
      }
      return (
        rendererA.parent.children.indexOf(rendererA) -
        rendererA.parent.children.indexOf(rendererB)
      );
    }
    return a.id - b.id;
  };

  /** Fill a reusable array with `object` and its ancestors from leaf to root. */
  const collectAncestors = (
    object: gdjs.RuntimeObject,
    out: gdjs.RuntimeObject[]
  ): void => {
    out.length = 0;
    for (
      let current: gdjs.RuntimeObject | null = object;
      current;
      current = getParentObject(current)
    ) {
      out.push(current);
    }
  };

  /**
   * Check if `object` is drawn above `otherObject` and neither is an ancestor
   * or descendant of the other, in a single zero-allocation pass.
   */
  const isDrawnAboveAndUnrelated = (
    object: gdjs.RuntimeObject,
    otherObject: gdjs.RuntimeObject
  ): boolean => {
    if (object.getInstanceContainer() === otherObject.getInstanceContainer()) {
      return compareSiblingsDrawOrder(object, otherObject) > 0;
    }
    collectAncestors(object, workingAncestorsA);
    collectAncestors(otherObject, workingAncestorsB);
    let iA = workingAncestorsA.length - 1;
    let iB = workingAncestorsB.length - 1;
    while (
      iA >= 0 &&
      iB >= 0 &&
      workingAncestorsA[iA] === workingAncestorsB[iB]
    ) {
      iA--;
      iB--;
    }
    // One object is an ancestor or descendant of the other.
    if (iA < 0 || iB < 0) {
      return false;
    }
    return (
      compareSiblingsDrawOrder(workingAncestorsA[iA], workingAncestorsB[iB]) > 0
    );
  };

  /**
   * Total drawing order comparator for sorting objects from bottom to top.
   */
  const compareDrawOrder = (
    a: gdjs.RuntimeObject,
    b: gdjs.RuntimeObject
  ): float => {
    if (a === b) {
      return 0;
    }
    if (a.getInstanceContainer() === b.getInstanceContainer()) {
      return compareSiblingsDrawOrder(a, b);
    }
    collectAncestors(a, workingAncestorsA);
    collectAncestors(b, workingAncestorsB);
    let iA = workingAncestorsA.length - 1;
    let iB = workingAncestorsB.length - 1;
    while (
      iA >= 0 &&
      iB >= 0 &&
      workingAncestorsA[iA] === workingAncestorsB[iB]
    ) {
      iA--;
      iB--;
    }
    if (iA < 0) {
      // `a` is an ancestor of `b`: `b` is drawn above `a`.
      return -1;
    }
    if (iB < 0) {
      // `b` is an ancestor of `a`: `a` is drawn above `b`.
      return 1;
    }
    return compareSiblingsDrawOrder(
      workingAncestorsA[iA],
      workingAncestorsB[iB]
    );
  };
}
