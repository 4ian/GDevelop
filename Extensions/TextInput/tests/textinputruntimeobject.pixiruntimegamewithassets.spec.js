// @ts-check

describe('gdjs.TextInputRuntimeObject (using a PixiJS RuntimeGame with DOM elements)', function () {
  /**
   * @param {gdjs.RuntimeScene} runtimeScene
   */
  const makeTextInputRuntimeObject = (runtimeScene) =>
    new gdjs.TextInputRuntimeObject(runtimeScene, {
      name: 'obj1',
      type: 'TextInput::TextInputObject',
      variables: [],
      behaviors: [],
      effects: [],
      content: {
        initialValue: 'My value',
        placeholder: 'The Placeholder',
        fontResourceName: '',
        fontSize: 30,
        inputType: 'text',
        textColor: '100,100,000',
        fillColor: '255,255,255',
        fillOpacity: 255,
        borderColor: '100,100,000',
        borderOpacity: 255,
        borderWidth: 2,
        disabled: false,
        readOnly: false,
        paddingX: 2,
        paddingY: 1,
        textAlign: 'left',
        maxLength: 20,
      },
    });

  /** @param {gdjs.RuntimeScene} runtimeScene */
  const loadScene = (runtimeScene) => {
    runtimeScene.loadFromScene({
      sceneData: {
        layers: [
          {
            name: '',
            visibility: true,
            effects: [],
            cameras: [],
            ambientLightColorR: 0,
            ambientLightColorG: 0,
            ambientLightColorB: 0,
            isLightingLayer: false,
            followBaseLayerCamera: true,
          },
        ],
        r: 0,
        v: 0,
        b: 0,
        mangledName: 'Scene1',
        name: 'Scene1',
        stopSoundsOnStartup: false,
        title: '',
        renderer3DWorldScale: 100,
        behaviorsSharedData: [],
        objects: [],
        objectsGroups: [],
        instances: [],
        variables: [],
        usedResources: [],
        uiSettings: {
          grid: false,
          gridType: 'rectangular',
          gridWidth: 10,
          gridHeight: 10,
          gridDepth: 10,
          gridOffsetX: 0,
          gridOffsetY: 0,
          gridOffsetZ: 0,
          gridColor: 0,
          gridAlpha: 1,
          snap: false,
          windowMask: false,
        },
      },
      usedExtensionsWithVariablesData: [],
    });
  };

  const setupObjectAndGetDomElementContainer = async () => {
    const runtimeGame = await gdjs.getPixiRuntimeGameWithAssets();
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    loadScene(runtimeScene);

    // Make sure the renderer is created (to test the real DOM element creation/update)
    const gameContainer = document.createElement('div');
    runtimeGame.getRenderer().createStandardCanvas(gameContainer);

    const object = makeTextInputRuntimeObject(runtimeScene);
    runtimeScene.addObject(object);

    // Check that the DOM element was created
    const gameDomElementContainer = runtimeGame
      .getRenderer()
      .getDomElementContainer();
    if (!gameDomElementContainer)
      throw new Error(
        'Expected getDomElementContainer to return a valid container.'
      );

    return { runtimeScene, gameDomElementContainer, object };
  };

  it('creates the DOM element', async () => {
    const { runtimeScene, gameDomElementContainer, object } =
      await setupObjectAndGetDomElementContainer();

    // Check the default size.
    expect(object.getWidth()).to.be(300);
    expect(object.getHeight()).to.be(30);

    expect(gameDomElementContainer.hasChildNodes()).to.be(true);

    const inputElement = gameDomElementContainer.querySelector('input');
    if (!inputElement)
      throw new Error(
        'Expected an input element to have been created by the object.'
      );

    expect(inputElement.value).to.be('My value');

    // Clean up - not mandatory but to avoid overloading the testing browser.
    runtimeScene.unloadScene();
  });

  it('destroys the DOM element when the scene is paused/resumed/stopped', async () => {
    const { runtimeScene, gameDomElementContainer } =
      await setupObjectAndGetDomElementContainer();

    expect(gameDomElementContainer.querySelector('input')).not.to.be(null);

    // Check that it is updated according to the lifecycle of the scene
    runtimeScene.onPause();
    expect(gameDomElementContainer.querySelector('input')).to.be(null);

    runtimeScene.onResume();
    expect(gameDomElementContainer.querySelector('input')).not.to.be(null);

    runtimeScene.unloadScene();
    expect(gameDomElementContainer.querySelector('input')).to.be(null);

    // Clean up - not mandatory but to avoid overloading the testing browser.
    runtimeScene.unloadScene();
  });

  it('changes the DOM element when the object type is updated', async () => {
    const { runtimeScene, gameDomElementContainer, object } =
      await setupObjectAndGetDomElementContainer();

    expect(gameDomElementContainer.querySelector('input')).not.to.be(null);

    object.setInputType('text area');
    expect(gameDomElementContainer.querySelector('input')).to.be(null);
    expect(gameDomElementContainer.querySelector('textarea')).not.to.be(null);

    object.setInputType('password');
    expect(gameDomElementContainer.querySelector('input')).not.to.be(null);
    expect(gameDomElementContainer.querySelector('textarea')).to.be(null);

    object.deleteFromScene();
    runtimeScene.renderAndStep(1000 / 60);
    expect(gameDomElementContainer.querySelector('input')).to.be(null);
    expect(gameDomElementContainer.querySelector('textarea')).to.be(null);

    // Clean up - not mandatory but to avoid overloading the testing browser.
    runtimeScene.unloadScene();
  });

  it('hides the DOM element when the object or layer is hidden', async () => {
    const { runtimeScene, gameDomElementContainer, object } =
      await setupObjectAndGetDomElementContainer();

    const formElement = gameDomElementContainer.querySelector('form');
    if (!formElement) throw new Error('Expected form element to be found');

    // Check visibility of the DOM element is visible by default, if it should be visible
    // on the screen.
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('initial');

    // Check visibility of the DOM element is updated at each frame,
    // according to the object visibility.
    object.hide(true);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('none');

    object.hide(false);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('initial');

    // Check visibility of the DOM element is updated at each frame,
    // according to the layer visibility.
    runtimeScene.getLayer('').show(false);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('none');

    runtimeScene.getLayer('').show(true);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('initial');

    // Clean up - not mandatory but to avoid overloading the testing browser.
    runtimeScene.unloadScene();
  });

  it('hides the DOM element when the object is far from the camera', async () => {
    const { runtimeScene, gameDomElementContainer, object } =
      await setupObjectAndGetDomElementContainer();

    const formElement = gameDomElementContainer.querySelector('form');
    if (!formElement) throw new Error('Expected input element to be found');

    // Check visibility of the DOM element is visible by default, if it should be visible
    // on the screen.
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('initial');

    // Check visibility of the DOM element is updated at each frame,
    // according to the object position of screen.
    object.setX(-500); // -500 + 300 (object default width) = -200, still outside the camera.
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('none');

    object.setWidth(600); // -500 + 600 = 100, inside the camera
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('initial');

    runtimeScene.getLayer('').setCameraX(900);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('none');

    runtimeScene.getLayer('').setCameraX(400);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.display).to.be('initial');

    // Clean up - not mandatory but to avoid overloading the testing browser.
    runtimeScene.unloadScene();
  });

  it('blurs and disables pointer events while another object holds modal focus', async () => {
    const { runtimeScene, gameDomElementContainer, object } =
      await setupObjectAndGetDomElementContainer();
    document.body.appendChild(gameDomElementContainer);

    const formElement = gameDomElementContainer.querySelector('form');
    if (!formElement) throw new Error('Expected form element to be found');

    runtimeScene.renderAndStep(1000 / 60);
    object.focus();
    expect(object.isFocused()).to.be(true);
    expect(formElement.style.pointerEvents).to.be('auto');

    // Open a modal dialog: the background text input loses browser focus and
    // stops intercepting clicks over the dialog.
    const modalDialog = new gdjs.TestRuntimeObject(runtimeScene, {
      name: 'ModalDialog',
      type: '',
      behaviors: [
        {
          name: 'InterfaceElement',
          type: 'InterfaceElement::InterfaceElement',
          // @ts-ignore - properties are not typed
          blocksPointer: true,
          isModal: true,
        },
      ],
      variables: [],
      effects: [],
    });
    runtimeScene.addObject(modalDialog);
    runtimeScene.renderAndStep(1000 / 60);
    expect(object.isFocused()).to.be(false);
    expect(formElement.style.pointerEvents).to.be('none');

    // Close the modal dialog: pointer events are restored.
    modalDialog.hide(true);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.pointerEvents).to.be('auto');

    runtimeScene.unloadScene();
    gameDomElementContainer.remove();
  });

  it('disables pointer events while a blocking object is drawn above a part of it', async () => {
    const { runtimeScene, gameDomElementContainer, object } =
      await setupObjectAndGetDomElementContainer();
    document.body.appendChild(gameDomElementContainer);
    object.setPosition(0, 0);
    object.setZOrder(1);

    const formElement = gameDomElementContainer.querySelector('form');
    if (!formElement) throw new Error('Expected form element to be found');

    // A non-modal blocking button over a small part of the text input. The
    // cursor is elsewhere: the game doesn't see the pointer over the input.
    const blockingButton = new gdjs.TestRuntimeObject(runtimeScene, {
      name: 'BlockingButton',
      type: '',
      behaviors: [
        {
          name: 'InterfaceElement',
          type: 'InterfaceElement::InterfaceElement',
          // @ts-ignore - properties are not typed
          blocksPointer: true,
          isModal: false,
        },
      ],
      variables: [],
      effects: [],
    });
    blockingButton.setCustomWidthAndHeight(20, 20);
    blockingButton.setPosition(140, 20);
    blockingButton.setZOrder(10);
    runtimeScene.addObject(blockingButton);
    runtimeScene.getGame().getInputManager().onMouseMove(600, 500);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.pointerEvents).to.be('none');

    // Drawn under the text input: it doesn't cover it.
    blockingButton.setZOrder(0);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.pointerEvents).to.be('auto');

    // Next to the text input: it doesn't cover it.
    blockingButton.setZOrder(10);
    blockingButton.setPosition(400, 20);
    runtimeScene.renderAndStep(1000 / 60);
    expect(formElement.style.pointerEvents).to.be('auto');

    runtimeScene.unloadScene();
    gameDomElementContainer.remove();
  });
});
