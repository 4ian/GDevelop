/*
 * GDevelop JS Platform
 * Copyright 2013-present Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  interface InterfaceElementBehaviorData extends BehaviorData {
    blocksPointer?: boolean;
    isModal?: boolean;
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
    private _manager: gdjs.InputFocusManager;

    constructor(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      behaviorData: InterfaceElementBehaviorData,
      owner: gdjs.RuntimeObject
    ) {
      super(instanceContainer, behaviorData, owner);
      this._blocksPointer = behaviorData.blocksPointer !== false;
      this._isModal = !!behaviorData.isModal;
      this._manager = instanceContainer.getScene().getInputFocusManager();
      this._register();
    }

    override applyBehaviorOverriding(
      behaviorData: InterfaceElementBehaviorData
    ): boolean {
      if (behaviorData.blocksPointer !== undefined) {
        this.setBlockingPointer(behaviorData.blocksPointer);
      }
      if (behaviorData.isModal !== undefined) {
        this._isModal = behaviorData.isModal;
        if (this.activated()) {
          this._manager.setModal(this.owner, this._isModal);
        }
      }
      return true;
    }

    private _register() {
      this._manager.setBlockingPointer(this.owner, this._blocksPointer);
      this._manager.setModal(this.owner, this._isModal);
    }

    override onActivate(): void {
      this._register();
    }

    override onDeActivate(): void {
      this._manager.removeObject(this.owner);
    }

    override onDestroy(): void {
      this._manager.removeObject(this.owner);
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
        this._manager.takeFocus(this.owner);
      }
    }

    /**
     * Give the focus back to the object that had it before this one took it
     * (a modal object releases it automatically when hidden).
     */
    releaseFocus(): void {
      this._manager.releaseFocus(this.owner);
    }

    /** Check if the object is the one having the keyboard and gamepad focus. */
    isFocused(): boolean {
      return this._manager.getFocusedObject() === this.owner;
    }

    hasJustGainedFocus(): boolean {
      return this._manager.hasJustGainedFocus(this.owner);
    }

    hasJustLostFocus(): boolean {
      return this._manager.hasJustLostFocus(this.owner);
    }
  }
  gdjs.registerBehavior(
    'InterfaceElement::InterfaceElement',
    gdjs.InterfaceElementRuntimeBehavior
  );
}
