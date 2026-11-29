/*
 * GDevelop JS Platform
 * Copyright 2013-present Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  interface InterfaceElementBehaviorData extends BehaviorData {
    blocksPointer?: boolean;
    isModal?: boolean;
    focusParentCustomObject?: boolean;
  }

  /**
   * Make an object part of the interface: it blocks the pointer for the
   * objects drawn under it and, if it's modal, it takes the keyboard and
   * gamepad focus while it's visible.
   *
   * The objects are registered in the `gdjs.InputFocusManager` of the scene,
   * which forgets them as soon as they are deleted.
   *
   * @category Behaviors > Interface element
   */
  export class InterfaceElementRuntimeBehavior extends gdjs.RuntimeBehavior {
    private _blocksPointer: boolean;
    private _isModal: boolean;
    private _focusParentCustomObject: boolean;
    /** Target currently registered as modal by this behavior instance, if any. */
    private _registeredModalTarget: gdjs.RuntimeObject | null = null;
    /** Whether a non-modal `takeFocus()` call was made on `this.owner`. */
    private _tookManualFocusOnSelf: boolean = false;
    private _manager: gdjs.InputFocusManager;

    constructor(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      behaviorData: InterfaceElementBehaviorData,
      owner: gdjs.RuntimeObject
    ) {
      super(instanceContainer, behaviorData, owner);
      this._blocksPointer = behaviorData.blocksPointer !== false;
      this._isModal = !!behaviorData.isModal;
      this._focusParentCustomObject = !!behaviorData.focusParentCustomObject;
      this._manager = instanceContainer.getScene().getInputFocusManager();
      this._register();
    }

    override applyBehaviorOverriding(
      behaviorData: InterfaceElementBehaviorData
    ): boolean {
      if (behaviorData.blocksPointer !== undefined) {
        this.setBlockingPointer(behaviorData.blocksPointer);
      }
      const focusTargetChanged =
        behaviorData.focusParentCustomObject !== undefined &&
        behaviorData.focusParentCustomObject !== this._focusParentCustomObject;
      if (focusTargetChanged) {
        if (this._registeredModalTarget) {
          this._manager.removeModalRegistration(this._registeredModalTarget);
          this._registeredModalTarget = null;
        }
        this._focusParentCustomObject = !!behaviorData.focusParentCustomObject;
      }
      if (behaviorData.isModal !== undefined) {
        this._isModal = behaviorData.isModal;
      }
      if (
        (focusTargetChanged || behaviorData.isModal !== undefined) &&
        this.activated()
      ) {
        if (this._isModal && !this._registeredModalTarget) {
          const focusTarget = this._getFocusTarget();
          this._registeredModalTarget = focusTarget;
          this._manager.addModalRegistration(focusTarget);
        } else if (!this._isModal && this._registeredModalTarget) {
          this._manager.removeModalRegistration(this._registeredModalTarget);
          this._registeredModalTarget = null;
        }
      }
      return true;
    }

    private _getFocusTarget(): gdjs.RuntimeObject {
      if (this._focusParentCustomObject) {
        const container = this.owner.getInstanceContainer();
        if (container instanceof gdjs.CustomRuntimeObjectInstanceContainer) {
          return container.getOwner();
        }
      }
      return this.owner;
    }

    private _register() {
      this._manager.setBlockingPointer(this.owner, this._blocksPointer);
      if (this._isModal && !this._registeredModalTarget) {
        const focusTarget = this._getFocusTarget();
        this._registeredModalTarget = focusTarget;
        this._manager.addModalRegistration(focusTarget);
      }
    }

    private _unregister() {
      this._manager.setBlockingPointer(this.owner, false);
      if (this._registeredModalTarget) {
        this._manager.removeModalRegistration(this._registeredModalTarget);
        this._registeredModalTarget = null;
      }
      if (this._tookManualFocusOnSelf) {
        this._manager.removeFocusObject(this.owner);
        this._tookManualFocusOnSelf = false;
      }
    }

    override onActivate(): void {
      this._register();
    }

    override onDeActivate(): void {
      this._unregister();
    }

    override onDestroy(): void {
      this._unregister();
    }

    /**
     * Make the object block (or not) the pointer for the objects drawn under it.
     */
    setBlockingPointer(enable: boolean): void {
      this._blocksPointer = enable;
      if (this.activated()) {
        this._manager.setBlockingPointer(this.owner, enable);
      }
    }

    isBlockingPointer(): boolean {
      return this.activated() && this._blocksPointer;
    }

    /**
     * Give the keyboard and gamepad focus to the object, above the objects
     * having it before (a modal object takes it automatically when shown).
     */
    takeFocus(): void {
      if (this.activated()) {
        const focusTarget = this._getFocusTarget();
        if (focusTarget === this.owner) {
          this._tookManualFocusOnSelf = true;
        }
        this._manager.takeFocus(focusTarget);
      }
    }

    /**
     * Give the focus back to the object that had it before this one took it
     * (a modal object releases it automatically when hidden).
     */
    releaseFocus(): void {
      this._manager.releaseFocus(this._getFocusTarget());
    }

    /** Check if the object is the one having the keyboard and gamepad focus. */
    isFocused(): boolean {
      return this._manager.getFocusedObject() === this._getFocusTarget();
    }

    hasJustGainedFocus(): boolean {
      return this._manager.hasJustGainedFocus(this._getFocusTarget());
    }

    hasJustLostFocus(): boolean {
      return this._manager.hasJustLostFocus(this._getFocusTarget());
    }
  }
  gdjs.registerBehavior(
    'InterfaceElement::InterfaceElement',
    gdjs.InterfaceElementRuntimeBehavior
  );
}
