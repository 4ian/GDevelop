// @ts-check

describe('gdjs.InputFocusManager and the Interface element behavior', () => {
  /**
   * @param {string} name
   * @returns {LayerData}
   */
  const layer = (name) =>
    // The other layer properties are not needed.
    /** @type {LayerData} */ (
      /** @type {unknown} */ ({ name, visibility: true, effects: [] })
    );

  /**
   * @param {gdjs.RuntimeGame} runtimeGame
   */
  const createSceneWithLayers = (runtimeGame) => {
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    runtimeScene.loadFromScene({
      // @ts-ignore The other scene properties are not needed.
      sceneData: {
        layers: [layer(''), layer('UI')],
        variables: [],
        behaviorsSharedData: [],
        objects: [],
        instances: [],
      },
      usedExtensionsWithVariablesData: [],
    });
    return runtimeScene;
  };

  /**
   * @param {{blocksPointer?: boolean, isModal?: boolean, focusParentCustomObject?: boolean}} properties
   * @returns {BehaviorData}
   */
  const interfaceElement = ({
    blocksPointer,
    isModal,
    focusParentCustomObject,
  }) => ({
    name: 'InterfaceElement',
    type: 'InterfaceElement::InterfaceElement',
    // @ts-ignore The properties of the behavior.
    blocksPointer: blocksPointer !== false,
    isModal: !!isModal,
    focusParentCustomObject: !!focusParentCustomObject,
  });

  /**
   * A 100x100 object, with the "Interface element" behavior if the options of
   * the behavior are given.
   * @param {gdjs.RuntimeScene} instanceContainer
   * @param {{x: number, y: number, layer?: string, zOrder?: number, blocksPointer?: boolean, isModal?: boolean}} options
   */
  const createObject = (instanceContainer, options) => {
    const isInterfaceElement =
      options.blocksPointer !== undefined || options.isModal !== undefined;
    const object = new gdjs.TestRuntimeObject(instanceContainer, {
      name: 'Object',
      type: '',
      behaviors: isInterfaceElement ? [interfaceElement(options)] : [],
      effects: [],
      variables: [],
    });
    object.setCustomWidthAndHeight(100, 100);
    object.setPosition(options.x, options.y);
    object.setLayer(options.layer || '');
    object.setZOrder(options.zOrder || 0);
    instanceContainer.addObject(object);
    return object;
  };

  /**
   * @param {gdjs.RuntimeObject} object
   * @returns {gdjs.InterfaceElementRuntimeBehavior}
   */
  const getBehavior = (object) =>
    /** @type {gdjs.InterfaceElementRuntimeBehavior} */ (
      object.getBehavior('InterfaceElement')
    );

  describe('pointer', () => {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const inputManager = runtimeGame.getInputManager();

    afterEach(() => {
      inputManager.onMouseMove(0, 0);
    });

    it('covers the objects drawn under an object blocking the pointer', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const button = createObject(runtimeScene, { x: 0, y: 0, zOrder: 1 });
      const dialog = createObject(runtimeScene, {
        x: 50,
        y: 0,
        zOrder: 2,
        blocksPointer: true,
      });
      expect(getBehavior(dialog).isBlockingPointer()).to.be(true);

      // Where the dialog is over the button.
      inputManager.onMouseMove(75, 50);
      expect(button.cursorOnObject()).to.be(true);
      expect(button.cursorOnObject(true)).to.be(false);
      expect(dialog.cursorOnObject(true)).to.be(true);
      // Where the button is not covered.
      inputManager.onMouseMove(25, 50);
      expect(button.cursorOnObject(true)).to.be(true);

      // Not drawn above anymore.
      inputManager.onMouseMove(75, 50);
      dialog.setZOrder(0);
      expect(button.cursorOnObject(true)).to.be(true);
      // Same Z order: dialog was created after button so it is drawn above it.
      dialog.setZOrder(1);
      expect(button.cursorOnObject(true)).to.be(false);
      // A blocking object created before another at the same Z is drawn under it.
      const buttonCreatedAfter = createObject(runtimeScene, {
        x: 50,
        y: 0,
        zOrder: 1,
      });
      expect(buttonCreatedAfter.cursorOnObject(true)).to.be(true);
      dialog.setZOrder(2);
      expect(button.cursorOnObject(true)).to.be(false);
      expect(buttonCreatedAfter.cursorOnObject(true)).to.be(false);

      // A hidden object, or an object on a hidden layer, doesn't block the
      // pointer.
      dialog.hide(true);
      expect(button.cursorOnObject(true)).to.be(true);
      dialog.hide(false);
      expect(button.cursorOnObject(true)).to.be(false);
      dialog.setLayer('UI');
      runtimeScene.getLayer('UI').show(false);
      expect(button.cursorOnObject(true)).to.be(true);
      runtimeScene.getLayer('UI').show(true);
      expect(button.cursorOnObject(true)).to.be(false);

      getBehavior(dialog).setBlockingPointer(false);
      expect(getBehavior(dialog).isBlockingPointer()).to.be(false);
      expect(button.cursorOnObject(true)).to.be(true);
    });

    it('stops blocking when the behavior is deactivated or the object deleted', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const button = createObject(runtimeScene, { x: 0, y: 0 });
      const dialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        zOrder: 1,
        blocksPointer: true,
      });
      inputManager.onMouseMove(50, 50);
      expect(button.cursorOnObject(true)).to.be(false);

      dialog.activateBehavior('InterfaceElement', false);
      expect(getBehavior(dialog).isBlockingPointer()).to.be(false);
      expect(button.cursorOnObject(true)).to.be(true);
      // Changing the property of a deactivated behavior doesn't register it.
      getBehavior(dialog).setBlockingPointer(true);
      expect(getBehavior(dialog).isBlockingPointer()).to.be(false);
      expect(button.cursorOnObject(true)).to.be(true);
      dialog.activateBehavior('InterfaceElement', true);
      expect(getBehavior(dialog).isBlockingPointer()).to.be(true);
      expect(button.cursorOnObject(true)).to.be(false);

      dialog.deleteFromScene();
      expect(button.cursorOnObject(true)).to.be(true);
      expect(
        runtimeScene.getInputFocusManager().isBlockingPointer(dialog)
      ).to.be(false);

      // An object created in the same frame blocks the pointer at once.
      createObject(runtimeScene, {
        x: 0,
        y: 0,
        zOrder: 1,
        blocksPointer: true,
      });
      expect(button.cursorOnObject(true)).to.be(false);
    });

    it('registers again a recycled object only if it has the behavior', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const object = createObject(runtimeScene, {
        x: 0,
        y: 0,
        blocksPointer: true,
        isModal: true,
      });
      object.deleteFromScene();
      expect(manager.isBlockingPointer(object)).to.be(false);

      object.reinitialize({
        name: 'Object',
        type: '',
        behaviors: [],
        effects: [],
        variables: [],
      });
      expect(manager.isBlockingPointer(object)).to.be(false);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(null);

      object.deleteFromScene();
      object.reinitialize({
        name: 'Object',
        type: '',
        behaviors: [interfaceElement({ blocksPointer: true })],
        effects: [],
        variables: [],
      });
      expect(manager.isBlockingPointer(object)).to.be(true);
    });

    it('compares the layers before the Z orders', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const button = createObject(runtimeScene, {
        x: 0,
        y: 0,
        zOrder: 10,
        blocksPointer: false,
      });
      const dialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        layer: 'UI',
        zOrder: 0,
        blocksPointer: true,
      });
      inputManager.onMouseMove(50, 50);
      expect(button.cursorOnObject(true)).to.be(false);

      runtimeScene.setLayerIndex('UI', 0);
      expect(button.cursorOnObject(true)).to.be(true);
      getBehavior(button).setBlockingPointer(true);
      expect(dialog.cursorOnObject(true)).to.be(false);
    });

    it('tells if an area of the canvas is covered', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const input = createObject(runtimeScene, { x: 0, y: 0, zOrder: 1 });
      // A small button over the middle of the area of the input, between any
      // positions that would be sampled.
      const button = createObject(runtimeScene, {
        x: 45,
        y: 45,
        zOrder: 2,
        blocksPointer: true,
      });
      button.setCustomWidthAndHeight(10, 10);
      expect(manager.isAreaCovered(input, 0, 0, 100, 100)).to.be(true);
      // Next to the area, or drawn under it: not covered.
      expect(manager.isAreaCovered(input, 0, 0, 40, 40)).to.be(false);
      button.setZOrder(0);
      expect(manager.isAreaCovered(input, 0, 0, 100, 100)).to.be(false);
    });

    it('handles the touches', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const button = createObject(runtimeScene, { x: 0, y: 0 });
      createObject(runtimeScene, {
        x: 0,
        y: 0,
        zOrder: 1,
        blocksPointer: true,
      });
      inputManager.touchSimulateMouse(false);
      inputManager.onTouchStart(1, 50, 50);
      expect(button.cursorOnObject()).to.be(true);
      expect(button.cursorOnObject(true)).to.be(false);
      inputManager.onTouchEnd(1);
      inputManager.onFrameEnded();
      inputManager.onFrameEnded();
      inputManager.touchSimulateMouse(true);
    });

    it('tells if the cursor is on an object blocking the pointer', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const dialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        blocksPointer: false,
      });
      inputManager.onMouseMove(50, 50);
      expect(
        gdjs.evtTools.input.isCursorOnPointerBlockingObject(runtimeScene)
      ).to.be(false);
      getBehavior(dialog).setBlockingPointer(true);
      expect(
        gdjs.evtTools.input.isCursorOnPointerBlockingObject(runtimeScene)
      ).to.be(true);
      inputManager.onMouseMove(150, 50);
      expect(
        gdjs.evtTools.input.isCursorOnPointerBlockingObject(runtimeScene)
      ).to.be(false);

      inputManager.onMouseMove(50, 50);
      dialog.deleteFromScene();
      expect(
        gdjs.evtTools.input.isCursorOnPointerBlockingObject(runtimeScene)
      ).to.be(false);
    });

    it('filters the objects of the condition only when asked', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const button = createObject(runtimeScene, { x: 0, y: 0 });
      const otherButton = createObject(runtimeScene, { x: 0, y: 0 });
      createObject(runtimeScene, {
        x: 0,
        y: 50,
        zOrder: 1,
        blocksPointer: true,
      });
      otherButton.setZOrder(2);
      inputManager.onMouseMove(50, 75);

      // Like an event made before the parameter existed (it's "no").
      let objectsLists = Hashtable.newFrom({
        Object: [button, otherButton],
      });
      expect(
        gdjs.evtTools.input.cursorOnObject(
          objectsLists,
          runtimeScene,
          true,
          false,
          false
        )
      ).to.be(true);
      expect(objectsLists.get('Object')).to.eql([button, otherButton]);

      // Like a new event (it's "yes" by default).
      objectsLists = Hashtable.newFrom({
        Object: [button, otherButton],
      });
      expect(
        gdjs.evtTools.input.cursorOnObject(
          objectsLists,
          runtimeScene,
          true,
          false,
          true
        )
      ).to.be(true);
      expect(objectsLists.get('Object')).to.eql([otherButton]);
    });
  });

  describe('pointer with custom objects', () => {
    const instancesSideBySide = [0, 64].map((x) => ({
      angle: 0,
      customSize: true,
      height: 64,
      layer: '',
      name: 'MySprite',
      persistentUuid: '668db48d-4e12-4b6f-aa6b-f73b74bf608e',
      width: 64,
      x,
      y: 0,
      zOrder: 1,
      numberProperties: [],
      stringProperties: [],
      initialVariables: [],
      behaviorOverridings: [],
    }));

    /**
     * @param {{blocksPointer?: boolean, isModal?: boolean}=} customObjectBehavior
     */
    const makeCustomObjectWith2Children = async (customObjectBehavior) => {
      const runtimeGame = await gdjs.getPixiRuntimeGameWithAssets({
        customObjectInstances: instancesSideBySide,
      });
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const customObject = new gdjs.CustomRuntimeObject2D(runtimeScene, {
        name: 'MyCustomObject',
        type: 'MyExtension::MyEventsBasedObject',
        variant: '',
        isInnerAreaFollowingParentSize: false,
        variables: [],
        behaviors: customObjectBehavior
          ? [interfaceElement(customObjectBehavior)]
          : [],
        effects: [],
        content: {},
      });
      runtimeScene.addObject(customObject);
      const children = customObject
        .getChildrenContainer()
        .getInstancesOf('MySprite');
      return {
        runtimeGame,
        runtimeScene,
        customObject,
        leftChild: children[0],
        rightChild: children[1],
      };
    };

    it("doesn't cover the objects inside an object blocking the pointer", async () => {
      const { runtimeGame, runtimeScene, customObject, leftChild } =
        await makeCustomObjectWith2Children({ blocksPointer: true });
      const inputManager = runtimeGame.getInputManager();
      customObject.setZOrder(5);
      const objectUnder = createObject(runtimeScene, { x: 0, y: 0 });

      inputManager.onMouseMove(32, 32);
      expect(leftChild.cursorOnObject(true)).to.be(true);
      expect(customObject.cursorOnObject(true)).to.be(true);
      expect(objectUnder.cursorOnObject(true)).to.be(false);
    });

    it('compares the children of different custom objects with their parents', async () => {
      const { runtimeGame, runtimeScene, customObject, leftChild } =
        await makeCustomObjectWith2Children();
      const inputManager = runtimeGame.getInputManager();
      customObject.setZOrder(1);
      // A child blocking the pointer, in a custom object drawn under another
      // object: it doesn't cover it, even if its Z order is greater.
      leftChild.setZOrder(100);
      leftChild.addNewBehavior(interfaceElement({ blocksPointer: true }));
      const objectAbove = createObject(runtimeScene, {
        x: 0,
        y: 0,
        zOrder: 2,
      });
      inputManager.onMouseMove(32, 32);
      expect(objectAbove.cursorOnObject(true)).to.be(true);

      objectAbove.setZOrder(0);
      expect(objectAbove.cursorOnObject(true)).to.be(false);
    });

    it('compares the children of a custom object with their Z orders', async () => {
      const { runtimeGame, customObject, leftChild, rightChild } =
        await makeCustomObjectWith2Children();
      const inputManager = runtimeGame.getInputManager();
      // The right child is moved over the right half of the left one.
      rightChild.setX(32);
      rightChild.addNewBehavior(interfaceElement({ blocksPointer: true }));
      inputManager.onMouseMove(48, 32);

      rightChild.setZOrder(2);
      expect(leftChild.cursorOnObject(true)).to.be(false);
      rightChild.setZOrder(0);
      expect(leftChild.cursorOnObject(true)).to.be(true);
      // Equal Z order: rightChild was created after leftChild so it is drawn above.
      rightChild.setZOrder(1);
      expect(leftChild.cursorOnObject(true)).to.be(false);

      // A hidden custom object doesn't block the pointer with its children.
      rightChild.setZOrder(2);
      customObject.hide(true);
      expect(leftChild.cursorOnObject(true)).to.be(true);
    });

    it('tells if a position is covered, for the children of a custom object', async () => {
      const { runtimeScene, customObject, leftChild, rightChild } =
        await makeCustomObjectWith2Children();
      customObject.setPosition(100, 50);
      customObject.setZOrder(1);
      // No object blocks the pointer.
      expect(leftChild.isCoveredAt(32, 32)).to.be(false);

      // A dialog over the left child: the positions are the ones of the
      // layer of the child (inside the custom object).
      createObject(runtimeScene, {
        x: 100,
        y: 50,
        zOrder: 2,
        blocksPointer: true,
      });
      expect(leftChild.isCoveredAt(32, 32)).to.be(true);
      expect(rightChild.isCoveredAt(96, 32)).to.be(true);
      // Outside of the dialog.
      expect(rightChild.isCoveredAt(110, 32)).to.be(false);

      // A child doesn't cover its siblings drawn above it, and its parent
      // doesn't cover it.
      customObject.setZOrder(3);
      leftChild.addNewBehavior(interfaceElement({ blocksPointer: true }));
      rightChild.setZOrder(2);
      expect(rightChild.isCoveredAt(32, 32)).to.be(false);
      customObject.addNewBehavior(interfaceElement({ blocksPointer: true }));
      expect(rightChild.isCoveredAt(96, 32)).to.be(false);
    });

    it('blocks only over visible children of a custom object, not empty gaps or hidden children', async () => {
      const { runtimeGame, runtimeScene, customObject, leftChild, rightChild } =
        await makeCustomObjectWith2Children({ blocksPointer: true });
      const inputManager = runtimeGame.getInputManager();
      customObject.setZOrder(5);
      // Separate the two children to leave an empty gap at x in [64..128].
      rightChild.setX(128);
      const objectUnder = createObject(runtimeScene, { x: 0, y: 0 });
      objectUnder.setCustomWidthAndHeight(200, 100);

      // Over leftChild: covered.
      inputManager.onMouseMove(32, 32);
      expect(objectUnder.cursorOnObject(true)).to.be(false);
      // In the empty gap between leftChild and rightChild: not covered.
      inputManager.onMouseMove(96, 32);
      expect(objectUnder.cursorOnObject(true)).to.be(true);
      // Over rightChild: covered.
      inputManager.onMouseMove(150, 32);
      expect(objectUnder.cursorOnObject(true)).to.be(false);
      // Hiding leftChild unblocks the area over it.
      leftChild.hide(true);
      inputManager.onMouseMove(32, 32);
      expect(objectUnder.cursorOnObject(true)).to.be(true);
    });

    it('ignores a 2D blocking object placed on a 3D-only layer', () => {
      const runtimeGame = gdjs.getPixiRuntimeGame();
      const inputManager = runtimeGame.getInputManager();
      const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
      runtimeScene.loadFromScene({
        // @ts-ignore The other scene properties are not needed.
        sceneData: {
          layers: [
            layer(''),
            // @ts-ignore renderingType is part of LayerData
            {
              name: 'Only3D',
              visibility: true,
              effects: [],
              renderingType: '3d',
            },
          ],
          variables: [],
          behaviorsSharedData: [],
          objects: [],
          instances: [],
        },
        usedExtensionsWithVariablesData: [],
      });
      const button = createObject(runtimeScene, { x: 0, y: 0 });
      createObject(runtimeScene, {
        x: 0,
        y: 0,
        layer: 'Only3D',
        blocksPointer: true,
      });
      inputManager.onMouseMove(50, 50);
      expect(button.cursorOnObject(true)).to.be(true);
    });

    it('forgets the children of a deleted custom object', async () => {
      const { runtimeScene, customObject, rightChild } =
        await makeCustomObjectWith2Children();
      const manager = runtimeScene.getInputFocusManager();
      rightChild.addNewBehavior(
        interfaceElement({ blocksPointer: true, isModal: true })
      );
      manager.updateFocus();
      expect(manager.isBlockingPointer(rightChild)).to.be(true);
      expect(manager.getFocusedObject()).to.be(rightChild);

      customObject.deleteFromScene();
      expect(manager.isBlockingPointer(rightChild)).to.be(false);
      expect(manager.getFocusedObject()).to.be(null);
    });
  });

  describe('keyboard and gamepad focus', () => {
    const runtimeGame = gdjs.getPixiRuntimeGame();

    it('gives the focus to the modal objects while they are shown', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const menu = createObject(runtimeScene, { x: 0, y: 0 });
      const dialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        isModal: true,
      });
      const nestedDialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        isModal: true,
      });
      nestedDialog.hide(true);

      // No modal object is shown yet: every object has the focus.
      expect(menu.hasInputFocus()).to.be(true);

      // Shown objects take the focus at the beginning of the next frame.
      runtimeScene.renderAndStep(1000 / 60);
      expect(menu.hasInputFocus()).to.be(false);
      expect(dialog.hasInputFocus()).to.be(true);
      expect(getBehavior(dialog).isFocused()).to.be(true);
      expect(getBehavior(dialog).hasJustGainedFocus()).to.be(true);
      runtimeScene.renderAndStep(1000 / 60);
      expect(getBehavior(dialog).hasJustGainedFocus()).to.be(false);

      // A dialog shown above another one.
      nestedDialog.hide(false);
      manager.updateFocus();
      expect(getBehavior(nestedDialog).isFocused()).to.be(true);
      expect(getBehavior(nestedDialog).hasJustGainedFocus()).to.be(true);
      expect(getBehavior(dialog).isFocused()).to.be(false);
      expect(getBehavior(dialog).hasJustLostFocus()).to.be(true);
      expect(dialog.hasInputFocus()).to.be(false);

      // Closing it gives the focus back.
      nestedDialog.hide(true);
      manager.updateFocus();
      expect(getBehavior(dialog).isFocused()).to.be(true);
      expect(getBehavior(dialog).hasJustGainedFocus()).to.be(true);
      expect(getBehavior(nestedDialog).hasJustLostFocus()).to.be(true);
      manager.updateFocus();
      expect(getBehavior(dialog).hasJustGainedFocus()).to.be(false);
      expect(getBehavior(nestedDialog).hasJustLostFocus()).to.be(false);

      // A hidden layer hides the dialog.
      dialog.setLayer('UI');
      runtimeScene.getLayer('UI').show(false);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(null);
      expect(menu.hasInputFocus()).to.be(true);
    });

    it('releases the focus of deleted and deactivated objects', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const dialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        isModal: true,
      });
      const middleDialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        isModal: true,
      });
      const topDialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        isModal: true,
      });
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(topDialog);

      // Deleting an object in the middle of the stack.
      middleDialog.deleteFromScene();
      expect(manager.getFocusedObject()).to.be(topDialog);
      // Deleting the object having the focus: it is forgotten immediately and
      // the dialog under it waits until the next frame so it does not also
      // react to the same keypress.
      topDialog.deleteFromScene();
      expect(manager.getFocusedObject()).to.be(null);
      expect(dialog.hasInputFocus()).to.be(false);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(dialog);
      expect(dialog.hasInputFocus()).to.be(true);
      expect(getBehavior(dialog).hasJustGainedFocus()).to.be(true);
      // The deleted object is not remembered as having lost the focus.
      expect(manager.hasJustLostFocus(topDialog)).to.be(false);

      // Deactivating the behavior releases the focus, activating it takes it
      // again (the object is visible).
      dialog.activateBehavior('InterfaceElement', false);
      expect(manager.getFocusedObject()).to.be(null);
      dialog.activateBehavior('InterfaceElement', true);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(dialog);
    });

    it('does not give focus to a newly created or shown modal on the same frame', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const firstDialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        isModal: true,
      });
      // Created mid-frame: must not react to the key that opened it yet.
      expect(firstDialog.hasInputFocus()).to.be(false);
      manager.updateFocus();
      expect(firstDialog.hasInputFocus()).to.be(true);

      // Hide and show again later: also waits until the next frame.
      firstDialog.hide(true);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(null);
      firstDialog.hide(false);
      expect(firstDialog.hasInputFocus()).to.be(false);
      manager.updateFocus();
      expect(firstDialog.hasInputFocus()).to.be(true);
    });

    it('gives focus to the topmost drawn modal when several become visible on the same frame', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      // Created first, but drawn above (higher Z order).
      const topDialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        zOrder: 20,
        isModal: true,
      });
      // Created second, but drawn below (lower Z order).
      const lowerDialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        zOrder: 5,
        isModal: true,
      });
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(topDialog);
      expect(topDialog.hasInputFocus()).to.be(true);
      expect(lowerDialog.hasInputFocus()).to.be(false);

      // Hiding the top one falls back to the lower one.
      topDialog.hide(true);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(lowerDialog);
    });

    it('lets the events take and release the focus', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const dialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        isModal: true,
      });
      const panel = createObject(runtimeScene, {
        x: 0,
        y: 0,
        blocksPointer: true,
      });
      manager.updateFocus();
      expect(getBehavior(dialog).isFocused()).to.be(true);

      // A non modal object can take the focus too.
      getBehavior(panel).takeFocus();
      expect(getBehavior(panel).isFocused()).to.be(true);
      getBehavior(panel).releaseFocus();
      expect(getBehavior(dialog).isFocused()).to.be(true);

      // A released modal object doesn't take it back while it stays visible.
      getBehavior(dialog).releaseFocus();
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(null);
      // It takes it when it's shown again.
      dialog.hide(true);
      manager.updateFocus();
      dialog.hide(false);
      manager.updateFocus();
      expect(getBehavior(dialog).isFocused()).to.be(true);
    });

    it('gives the focus to the children of a custom object', async () => {
      const runtimeGame = await gdjs.getPixiRuntimeGameWithAssets();
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const customObject = new gdjs.CustomRuntimeObject2D(runtimeScene, {
        name: 'MyCustomObject',
        type: 'MyExtension::MyEventsBasedObject',
        variant: '',
        isInnerAreaFollowingParentSize: false,
        variables: [],
        behaviors: [interfaceElement({ isModal: true })],
        effects: [],
        content: {},
      });
      runtimeScene.addObject(customObject);
      const child = customObject
        .getChildrenContainer()
        .getInstancesOf('MySprite')[0];
      const otherObject = createObject(runtimeScene, { x: 0, y: 0 });

      runtimeScene.getInputFocusManager().updateFocus();
      expect(child.hasInputFocus()).to.be(true);
      expect(otherObject.hasInputFocus()).to.be(false);
    });

    it('gives the focus to the parent custom object and all its children when focusParentCustomObject is enabled', async () => {
      const runtimeGame = await gdjs.getPixiRuntimeGameWithAssets({
        customObjectInstances: [0, 64].map((x) => ({
          angle: 0,
          customSize: true,
          height: 64,
          layer: '',
          name: 'MySprite',
          persistentUuid: '668db48d-4e12-4b6f-aa6b-f73b74bf608e',
          width: 64,
          x,
          y: 0,
          zOrder: 1,
          numberProperties: [],
          stringProperties: [],
          initialVariables: [],
          behaviorOverridings: [],
        })),
      });
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const customObject = new gdjs.CustomRuntimeObject2D(runtimeScene, {
        name: 'MyCustomObject',
        type: 'MyExtension::MyEventsBasedObject',
        variant: '',
        isInnerAreaFollowingParentSize: false,
        variables: [],
        behaviors: [interfaceElement({ blocksPointer: true, isModal: false })],
        effects: [],
        content: {},
      });
      runtimeScene.addObject(customObject);
      const children = customObject
        .getChildrenContainer()
        .getInstancesOf('MySprite');
      const panelChild = children[0];
      const siblingButton = children[1];
      const otherObject = createObject(runtimeScene, { x: 0, y: 0 });

      // The panel of a dialog is modal and gives focus to the parent dialog:
      // the dialog and all its children (including sibling buttons) have focus.
      panelChild.addNewBehavior(
        interfaceElement({ isModal: true, focusParentCustomObject: true })
      );

      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(customObject);
      expect(getBehavior(panelChild).isFocused()).to.be(true);
      expect(getBehavior(panelChild).hasJustGainedFocus()).to.be(true);
      expect(customObject.hasInputFocus()).to.be(true);
      expect(panelChild.hasInputFocus()).to.be(true);
      expect(siblingButton.hasInputFocus()).to.be(true);
      expect(otherObject.hasInputFocus()).to.be(false);

      // Deactivating the child's behavior releases the parent's focus without
      // clearing the parent's own pointer-blocking registration.
      panelChild.activateBehavior('InterfaceElement', false);
      expect(manager.getFocusedObject()).to.be(null);
      expect(manager.isBlockingPointer(customObject)).to.be(true);
    });

    it('does not leak focus upward to the parent custom object when focusParentCustomObject is false', async () => {
      const runtimeGame = await gdjs.getPixiRuntimeGameWithAssets();
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const customObject = new gdjs.CustomRuntimeObject2D(runtimeScene, {
        name: 'MyCustomObject',
        type: 'MyExtension::MyEventsBasedObject',
        variant: '',
        isInnerAreaFollowingParentSize: false,
        variables: [],
        behaviors: [],
        effects: [],
        content: {},
      });
      runtimeScene.addObject(customObject);
      const child = customObject
        .getChildrenContainer()
        .getInstancesOf('MySprite')[0];
      child.addNewBehavior(
        interfaceElement({ isModal: true, focusParentCustomObject: false })
      );

      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(child);
      expect(child.hasInputFocus()).to.be(true);
      expect(customObject.hasInputFocus()).to.be(false);
    });

    it('keeps a parent custom object modal while at least one child registers it, even if another child is deleted', async () => {
      const runtimeGame = await gdjs.getPixiRuntimeGameWithAssets({
        customObjectInstances: [0, 64].map((x) => ({
          angle: 0,
          customSize: true,
          height: 64,
          layer: '',
          name: 'MySprite',
          persistentUuid: '668db48d-4e12-4b6f-aa6b-f73b74bf608e',
          width: 64,
          x,
          y: 0,
          zOrder: 1,
          numberProperties: [],
          stringProperties: [],
          initialVariables: [],
          behaviorOverridings: [],
        })),
      });
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const customObject = new gdjs.CustomRuntimeObject2D(runtimeScene, {
        name: 'MyCustomObject',
        type: 'MyExtension::MyEventsBasedObject',
        variant: '',
        isInnerAreaFollowingParentSize: false,
        variables: [],
        behaviors: [],
        effects: [],
        content: {},
      });
      runtimeScene.addObject(customObject);
      const children = customObject
        .getChildrenContainer()
        .getInstancesOf('MySprite');
      const panelA = children[0];
      const panelB = children[1];

      panelA.addNewBehavior(
        interfaceElement({ isModal: true, focusParentCustomObject: true })
      );
      panelB.addNewBehavior(
        interfaceElement({ isModal: true, focusParentCustomObject: true })
      );
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(customObject);

      // Deleting one modal child keeps the parent focused via the other child.
      panelB.deleteFromScene();
      expect(manager.getFocusedObject()).to.be(customObject);
      expect(customObject.hasInputFocus()).to.be(true);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(customObject);

      // Deactivating the last modal child releases the parent's focus.
      panelA.activateBehavior('InterfaceElement', false);
      expect(manager.getFocusedObject()).to.be(null);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(null);
    });

    it('does not unregister a modal parent when a non-modal child called takeFocus and is deleted', async () => {
      const runtimeGame = await gdjs.getPixiRuntimeGameWithAssets({
        customObjectInstances: [0, 64].map((x) => ({
          angle: 0,
          customSize: true,
          height: 64,
          layer: '',
          name: 'MySprite',
          persistentUuid: '668db48d-4e12-4b6f-aa6b-f73b74bf608e',
          width: 64,
          x,
          y: 0,
          zOrder: 1,
          numberProperties: [],
          stringProperties: [],
          initialVariables: [],
          behaviorOverridings: [],
        })),
      });
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const customObject = new gdjs.CustomRuntimeObject2D(runtimeScene, {
        name: 'MyCustomObject',
        type: 'MyExtension::MyEventsBasedObject',
        variant: '',
        isInnerAreaFollowingParentSize: false,
        variables: [],
        behaviors: [],
        effects: [],
        content: {},
      });
      runtimeScene.addObject(customObject);
      const children = customObject
        .getChildrenContainer()
        .getInstancesOf('MySprite');
      const modalPanel = children[0];
      const helperChild = children[1];

      modalPanel.addNewBehavior(
        interfaceElement({ isModal: true, focusParentCustomObject: true })
      );
      helperChild.addNewBehavior(
        interfaceElement({ isModal: false, focusParentCustomObject: true })
      );
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(customObject);

      getBehavior(helperChild).takeFocus();
      helperChild.deleteFromScene();
      expect(manager.getFocusedObject()).to.be(customObject);
      manager.updateFocus();
      expect(manager.getFocusedObject()).to.be(customObject);
    });

    it('pauses TopDownMovement default keyboard controls while a modal dialog is shown', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const inputManager = runtimeGame.getInputManager();
      const player = new gdjs.TestRuntimeObject(runtimeScene, {
        name: 'Player',
        type: '',
        behaviors: [
          {
            name: 'TopDownMovement',
            type: 'TopDownMovementBehavior::TopDownMovementBehavior',
            // @ts-ignore - properties are not typed
            allowDiagonals: true,
            acceleration: 1000,
            maxSpeed: 200,
            deceleration: 1000,
            rotateObject: false,
            angleOffset: 0,
            ignoreDefaultControls: false,
            viewpoint: 'TopDown',
            customIsometryAngle: 30,
            movementAngleOffset: 0,
          },
        ],
        effects: [],
        variables: [],
      });
      player.setPosition(100, 100);
      runtimeScene.addObject(player);

      const modalDialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        isModal: true,
      });

      // Step once so the modal takes focus.
      runtimeScene.renderAndStep(1000 / 60);
      inputManager.onKeyPressed(39); // Right arrow
      runtimeScene.renderAndStep(1000 / 60);
      expect(player.getX()).to.be(100);

      // Hide the modal: on the next frame, the player moves again.
      modalDialog.hide(true);
      runtimeScene.renderAndStep(1000 / 60);
      expect(player.getX()).to.be.above(100);

      inputManager.onKeyReleased(39);
      inputManager.onFrameEnded();
    });

    it('forgets everything when the scene is unloaded', () => {
      const runtimeScene = createSceneWithLayers(runtimeGame);
      const manager = runtimeScene.getInputFocusManager();
      const dialog = createObject(runtimeScene, {
        x: 0,
        y: 0,
        blocksPointer: true,
        isModal: true,
      });
      manager.updateFocus();
      runtimeScene.unloadScene();
      expect(manager.isBlockingPointer(dialog)).to.be(false);
      expect(manager.getFocusedObject()).to.be(null);
    });
  });
});
