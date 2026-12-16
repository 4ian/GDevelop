// @ts-check

describe('gdjs.TextRuntimeObject', function () {
  /**
   * @param {Partial<gdjs.TextObjectDataType['content']>=} contentOverrides
   * @returns {gdjs.TextObjectData}
   */
  const createTextObjectData = (contentOverrides = {}) => ({
    name: 'MyText',
    type: 'TextObject::Text',
    variables: [],
    behaviors: [],
    effects: [],
    content: {
      characterSize: 20,
      font: '',
      bold: false,
      italic: false,
      underlined: false,
      color: '255;255;255',
      text: 'Hello',
      textAlignment: 'left',
      verticalTextAlignment: 'top',
      lineHeight: 0,
      isOutlineEnabled: false,
      outlineThickness: 0,
      outlineColor: '0;0;0',
      isShadowEnabled: false,
      shadowColor: '0;0;0',
      shadowOpacity: 0,
      shadowDistance: 0,
      shadowAngle: 0,
      shadowBlurRadius: 0,
      ...contentOverrides,
    },
  });

  /**
   * @param {gdjs.RuntimeScene} runtimeScene
   * @param {Partial<gdjs.TextObjectDataType['content']>=} contentOverrides
   */
  const createTextObject = (runtimeScene, contentOverrides = {}) => {
    const object = new gdjs.TextRuntimeObject(
      runtimeScene,
      createTextObjectData(contentOverrides)
    );
    runtimeScene.addObject(object);
    return object;
  };

  it('defers canvas redraws until rendered or measured, and skips hidden texts', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const updateTextSpy = sinon.spy(PIXI.Text.prototype, 'updateText');
    try {
      const hiddenText = createTextObject(runtimeScene, { text: 'Initial' });
      hiddenText.extraInitializationFromInitialInstance({
        angle: 0,
        customSize: true,
        width: 200,
        height: 40,
        layer: '',
        name: 'MyText',
        persistentUuid: 'text-1',
        x: 50,
        y: 30,
        zOrder: 1,
        numberProperties: [],
        stringProperties: [],
        initialVariables: [],
      });
      hiddenText.hide(true);
      hiddenText.setText('Updated while hidden');
      hiddenText.setCharacterSize(24);
      hiddenText.setPosition(100, 80);

      // Construction, style/size setup, and text updates while hidden should not rasterize.
      expect(updateTextSpy.callCount).to.be(0);

      // Stepping pre-render while hidden should still not rasterize.
      runtimeScene.renderAndStep(1000 / 60);
      expect(updateTextSpy.callCount).to.be(0);

      // Showing the text rasterizes it once on pre-render and positions it accurately.
      hiddenText.hide(false);
      runtimeScene.renderAndStep(1000 / 60);
      expect(updateTextSpy.callCount).to.be(1);

      const pixiText = hiddenText.getRendererObject();
      expect(hiddenText.getWidth()).to.be(200);
      expect(hiddenText.getHeight()).to.be.above(0);
      expect(pixiText.position.x).to.be(100 + 200 / 2);
      expect(pixiText.position.y).to.be(80 + hiddenText.getHeight() / 2);

      // Subsequent frames without changes should not call updateText again.
      runtimeScene.renderAndStep(1000 / 60);
      expect(updateTextSpy.callCount).to.be(1);
    } finally {
      updateTextSpy.restore();
    }
  });

  it('returns exact dimensions immediately after setText and setColor without waiting for render', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const text = createTextObject(runtimeScene, { text: 'A' });
    const shortWidth = text.getWidth();
    expect(shortWidth).to.be.above(0);

    text.setText('A much longer string of text');
    const longWidth = text.getWidth();
    expect(longWidth).to.be.above(shortWidth);

    // Setting the same color is a no-op and does not dirty the PIXI.Text.
    const updateTextSpy = sinon.spy(PIXI.Text.prototype, 'updateText');
    try {
      text.setColor('255;255;255');
      expect(text.getWidth()).to.be(longWidth);
      expect(updateTextSpy.callCount).to.be(0);

      text.setColor('255;0;0');
      expect(text.getColor()).to.be('255;0;0');
      expect(text.getRendererObject().style.fill).to.be('#ff0000');
    } finally {
      updateTextSpy.restore();
    }
  });

  it('positions wrapped centered and vertically aligned text identically after deferred sync', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const text = createTextObject(runtimeScene, {
      text: 'Centered',
      textAlignment: 'center',
      verticalTextAlignment: 'bottom',
    });
    text.setWrapping(true);
    text.setWrappingWidth(160);
    text.setPosition(40, 120);

    runtimeScene.renderAndStep(1000 / 60);

    const pixiText = text.getRendererObject();
    const height = text.getHeight();
    expect(pixiText.position.x).to.be(40 + 160 / 2);
    expect(pixiText.anchor.x).to.be(0.5);
    expect(pixiText.position.y).to.be(120 - height / 2);
    expect(pixiText.anchor.y).to.be(0.5);
  });

  it('positions text with the scale it had when the text was changed, like an immediate update', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const text = createTextObject(runtimeScene, { text: '0' });
    text.setPosition(10, 10);
    runtimeScene.renderAndStep(1000 / 60);

    // A "score pop": the text is changed, then scaled up in the same frame.
    text.setText('12345');
    text.setScale(1.5);
    runtimeScene.renderAndStep(1000 / 60);
    // The scale goes back to normal (scaling does not move the text).
    text.setScale(1);
    runtimeScene.renderAndStep(1000 / 60);

    const pixiText = text.getRendererObject();
    const unscaledWidth = text.getWidth();
    const unscaledHeight = text.getHeight();
    expect(pixiText.position.x).to.be(10 + unscaledWidth / 2);
    expect(pixiText.position.y).to.be(10 + unscaledHeight / 2);
  });

  it('positions a new text with the scale it has at its first pre-render', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    // A text appearing with a scale tweened from 0.
    const text = createTextObject(runtimeScene, { text: 'Back' });
    text.setPosition(8, 500);
    text.setScale(0);
    runtimeScene.renderAndStep(1000 / 60);
    text.setScale(1);
    runtimeScene.renderAndStep(1000 / 60);

    const pixiText = text.getRendererObject();
    expect(pixiText.position.x).to.be(8);
    expect(pixiText.position.y).to.be(500);
  });

  it('keeps wrapping a text when a game sets its width or height to 0', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    const text = createTextObject(runtimeScene);
    text.setWrapping(true);
    text.setWrappingWidth(200);

    text.setHeight(0);
    text.setWidth(0);

    expect(text.isWrapping()).to.be(true);
  });
});
