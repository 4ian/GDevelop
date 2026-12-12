// @ts-check

/**
 * Visible behavior that must stay identical before and after the fix of
 * issue #975: the rendered box of unrotated text never depends on where the
 * rotation pivot is, so these scenarios were already correct with the old
 * renderer (HEAD).
 *
 * Running this file against the HEAD runtime sources proves that the "all
 * fine" scenarios of the issue still pass with the old implementation, while
 * the rotation tests of `textruntimeobject.spec.js` fail (see
 * tests/verification/README.md, HEAD baseline).
 */
describe('gdjs.TextRuntimeObject (visible behavior compatibility)', function () {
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

  /**
   * @param {number} actual
   * @param {number} expected
   * @param {number=} tolerance
   */
  const expectCloseTo = (actual, expected, tolerance = 1e-6) => {
    expect(actual).to.be.within(expected - tolerance, expected + tolerance);
  };

  /**
   * Return the rendered text box, in the parent coordinates (before rotation).
   * @param {gdjs.TextRuntimeObject} text
   */
  const getRenderedTextBox = (text) => {
    const pixiText = text.getRendererObject();
    const width = pixiText.texture.orig.width * Math.abs(pixiText.scale.x);
    const height = pixiText.texture.orig.height * Math.abs(pixiText.scale.y);
    return {
      pixiText,
      width,
      height,
      left: pixiText.position.x - pixiText.anchor.x * width,
      top: pixiText.position.y - pixiText.anchor.y * height,
    };
  };

  it('keeps the visible box of unrotated text in place when its content grows', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const text = createTextObject(runtimeScene, { text: 'Score: 9' });
    text.setPosition(150, 110);
    runtimeScene.renderAndStep(1000 / 60);

    let box = getRenderedTextBox(text);
    expectCloseTo(box.left, 150);
    expectCloseTo(box.top, 110);
    const initialWidth = box.width;

    // For the default (top) vertical alignment, the hit box is the rendered
    // box, before and after the fix.
    const vertices = text.getHitBoxes()[0].vertices;
    expectCloseTo(vertices[0][0], 150);
    expectCloseTo(vertices[0][1], 110);
    expectCloseTo(vertices[2][0], 150 + text.getWidth());
    expectCloseTo(vertices[2][1], 110 + text.getHeight());

    // The score goes to 2 digits, like in the issue screenshots.
    text.setText('Score: 10');
    runtimeScene.renderAndStep(1000 / 60);

    box = getRenderedTextBox(text);
    expect(box.width).to.be.above(initialWidth);
    expectCloseTo(box.left, 150);
    expectCloseTo(box.top, 110);
  });

  it('keeps the visible box of every unrotated vertical alignment in place when the text grows', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const verticalAlignments = [
      { verticalTextAlignment: 'top', alignmentY: 0 },
      { verticalTextAlignment: 'center', alignmentY: 0.5 },
      { verticalTextAlignment: 'bottom', alignmentY: 1 },
    ];

    /** @param {number} index */
    const getX = (index) => 30 + index * 100;
    const texts = verticalAlignments.map(({ verticalTextAlignment }, index) => {
      const text = createTextObject(runtimeScene, {
        text: 'Unrotated ' + verticalTextAlignment,
        verticalTextAlignment,
      });
      text.setPosition(getX(index), 40);
      return text;
    });

    runtimeScene.renderAndStep(1000 / 60);

    texts.forEach((text, index) => {
      const { alignmentY } = verticalAlignments[index];
      const box = getRenderedTextBox(text);
      expectCloseTo(box.left, getX(index));
      expectCloseTo(box.top + alignmentY * box.height, 40);
    });

    // Growing the text does not move the anchored edges.
    texts.forEach((text, index) => {
      const { alignmentY } = verticalAlignments[index];
      text.setText('A longer content for ' + index);
      runtimeScene.renderAndStep(1000 / 60);
      const box = getRenderedTextBox(text);
      expectCloseTo(box.left, getX(index));
      expectCloseTo(box.top + alignmentY * box.height, 40);
    });
  });

  it('keeps wrapped text centered and bottom-aligned in its wrapping box when it grows', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const wrappingWidth = 160;
    const text = createTextObject(runtimeScene, {
      text: 'Centered',
      textAlignment: 'center',
      verticalTextAlignment: 'bottom',
    });
    text.setWrapping(true);
    text.setWrappingWidth(wrappingWidth);
    text.setPosition(40, 120);
    runtimeScene.renderAndStep(1000 / 60);

    // The text is centered in its wrapping box and aligned on its bottom,
    // which is what the editor showed in the issue screenshots.
    let box = getRenderedTextBox(text);
    expectCloseTo(box.left + box.width / 2, 40 + wrappingWidth / 2);
    expectCloseTo(box.top + box.height, 120);
    const initialHeight = box.height;

    text.setText('A longer wrapped content');
    runtimeScene.renderAndStep(1000 / 60);

    box = getRenderedTextBox(text);
    expect(box.height).to.be.above(initialHeight);
    expectCloseTo(box.left + box.width / 2, 40 + wrappingWidth / 2);
    expectCloseTo(box.top + box.height, 120);
  });
});
