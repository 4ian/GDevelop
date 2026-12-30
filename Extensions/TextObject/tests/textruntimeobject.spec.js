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
      // The text is placed by its origin, which is also the rotation pivot.
      expect(pixiText.position.x).to.be(100);
      expect(pixiText.position.y).to.be(80);
      expect(pixiText.anchor.x).to.be(0);
      expect(pixiText.anchor.y).to.be(0);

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

    const box = getRenderedTextBox(text);
    // The origin is the rotation pivot: the text stays in place...
    expect(box.pixiText.position.x).to.be(40);
    expect(box.pixiText.position.y).to.be(120);
    expect(box.pixiText.anchor.y).to.be(1);
    // ... while being centered in its wrapping box and aligned on its bottom.
    expectCloseTo(box.left + box.width / 2, 40 + 160 / 2);
    expectCloseTo(box.top + box.height, 120);
  });

  it('keeps the text origin fixed when its content and scale change', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const text = createTextObject(runtimeScene, { text: '0' });
    text.setPosition(10, 10);
    runtimeScene.renderAndStep(1000 / 60);

    const pixiText = text.getRendererObject();
    expect(pixiText.position.x).to.be(10);
    expect(pixiText.position.y).to.be(10);

    // A "score pop": the text is changed, then scaled up in the same frame.
    text.setText('12345');
    text.setScale(1.5);
    runtimeScene.renderAndStep(1000 / 60);
    expect(pixiText.position.x).to.be(10);
    expect(pixiText.position.y).to.be(10);
    expect(pixiText.anchor.x).to.be(0);
    expect(pixiText.anchor.y).to.be(0);

    // The scale goes back to normal (scaling does not move the text).
    text.setScale(1);
    runtimeScene.renderAndStep(1000 / 60);
    expect(pixiText.position.x).to.be(10);
    expect(pixiText.position.y).to.be(10);
  });

  it('keeps the text origin fixed when it first appears with a scale of 0', function () {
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
    expect(pixiText.anchor.x).to.be(0);
    expect(pixiText.anchor.y).to.be(0);
  });

  it('keeps the rotation pivot on the object origin for a rotated text from an external layout', function () {
    /** @type {ExternalLayoutData} */
    const externalLayoutData = {
      name: 'ScoreExternalLayout',
      associatedLayout: 'Scene',
      instances: [
        {
          name: 'Score',
          persistentUuid: 'score-text-1',
          x: 120,
          y: 70,
          angle: 90,
          layer: '',
          zOrder: 0,
          customSize: false,
          width: 0,
          height: 0,
          numberProperties: [],
          stringProperties: [],
          initialVariables: [],
        },
        {
          name: 'WrappedScore',
          persistentUuid: 'wrapped-score-text-1',
          x: 60,
          y: 300,
          angle: 90,
          layer: '',
          zOrder: 1,
          customSize: true,
          width: 160,
          height: 40,
          numberProperties: [],
          stringProperties: [],
          initialVariables: [],
        },
      ],
      editionSettings: {
        grid: false,
        gridType: 'rectangular',
        gridWidth: 10,
        gridHeight: 10,
        gridOffsetX: 0,
        gridOffsetY: 0,
        gridColor: 0,
        gridAlpha: 1,
        snap: false,
        windowMask: false,
      },
    };
    const projectData = gdjs.createProjectData();
    projectData.externalLayouts = [externalLayoutData];
    const runtimeGame = new gdjs.RuntimeGame(projectData);
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);
    const scoreObjectData = createTextObjectData({ text: 'Score: 9' });
    scoreObjectData.name = 'Score';
    runtimeScene.registerObject(scoreObjectData);
    const wrappedScoreObjectData = createTextObjectData({ text: 'Wrapped' });
    wrappedScoreObjectData.name = 'WrappedScore';
    runtimeScene.registerObject(wrappedScoreObjectData);

    gdjs.evtTools.runtimeScene.createObjectsFromExternalLayout(
      runtimeScene,
      'ScoreExternalLayout',
      30,
      40,
      0
    );
    runtimeScene.renderAndStep(1000 / 60);

    const text = /** @type {gdjs.TextRuntimeObject} */ (
      runtimeScene.getObjects('Score')[0]
    );
    // The external layout instance is at (120, 70) + (30, 40).
    expect(text.getX()).to.be(150);
    expect(text.getY()).to.be(110);
    expect(text.getAngle()).to.be(90);

    const pixiText = text.getRendererObject();
    expect(pixiText.position.x).to.be(150);
    expect(pixiText.position.y).to.be(110);
    expect(pixiText.anchor.x).to.be(0);
    expect(pixiText.anchor.y).to.be(0);
    expectCloseTo(text.getCenterXInScene(), 150);
    expectCloseTo(text.getCenterYInScene(), 110);
    const initialHitBoxFirstVertex = [
      text.getHitBoxes()[0].vertices[0][0],
      text.getHitBoxes()[0].vertices[0][1],
    ];

    // The score goes to 2 digits: the text grows but must not move.
    text.setText('Score: 10');
    runtimeScene.renderAndStep(1000 / 60);

    expect(pixiText.position.x).to.be(150);
    expect(pixiText.position.y).to.be(110);
    expect(pixiText.anchor.x).to.be(0);
    expect(pixiText.anchor.y).to.be(0);
    expectCloseTo(text.getCenterXInScene(), 150);
    expectCloseTo(text.getCenterYInScene(), 110);
    expectCloseTo(
      text.getHitBoxes()[0].vertices[0][0],
      initialHitBoxFirstVertex[0],
      1e-9
    );
    expectCloseTo(
      text.getHitBoxes()[0].vertices[0][1],
      initialHitBoxFirstVertex[1],
      1e-9
    );
    // The rendered box still starts on the origin and only grew.
    expectCloseTo(getRenderedTextBox(text).left, 150);
    expectCloseTo(getRenderedTextBox(text).top, 110);

    // The hit box rotates around the object origin, like the rendered text:
    // at 90°, it spans [x - H, x] horizontally and [y, y + W] vertically.
    const width = text.getWidth();
    const height = text.getHeight();
    const hitBoxVertices = text.getHitBoxes()[0].vertices;
    expectCloseTo(hitBoxVertices[0][0], 150);
    expectCloseTo(hitBoxVertices[0][1], 110);
    expectCloseTo(hitBoxVertices[1][0], 150);
    expectCloseTo(hitBoxVertices[1][1], 110 + width);
    expectCloseTo(hitBoxVertices[2][0], 150 - height);
    expectCloseTo(hitBoxVertices[2][1], 110 + width);
    expectCloseTo(hitBoxVertices[3][0], 150 - height);
    expectCloseTo(hitBoxVertices[3][1], 110);
    const aabb = text.getAABB();
    expectCloseTo(aabb.min[0], 150 - height);
    expectCloseTo(aabb.min[1], 110);
    expectCloseTo(aabb.max[0], 150);
    expectCloseTo(aabb.max[1], 110 + width);

    // A wrapped text from the same external layout is also placed and
    // rotated around its origin.
    const wrappedText = /** @type {gdjs.TextRuntimeObject} */ (
      runtimeScene.getObjects('WrappedScore')[0]
    );
    expect(wrappedText.getX()).to.be(90);
    expect(wrappedText.getY()).to.be(340);
    expect(wrappedText.getAngle()).to.be(90);
    expect(wrappedText.isWrapping()).to.be(true);
    expect(wrappedText.getWrappingWidth()).to.be(160);
    const wrappedPixiText = wrappedText.getRendererObject();
    expect(wrappedPixiText.position.x).to.be(90);
    expect(wrappedPixiText.position.y).to.be(340);
    expect(wrappedPixiText.anchor.x).to.be(0);
    expect(wrappedPixiText.anchor.y).to.be(0);
    wrappedText.setText('A longer wrapped content');
    runtimeScene.renderAndStep(1000 / 60);
    expect(wrappedPixiText.position.x).to.be(90);
    expect(wrappedPixiText.position.y).to.be(340);
    expectCloseTo(wrappedText.getCenterXInScene(), 90);
    expectCloseTo(wrappedText.getCenterYInScene(), 340);
  });

  it('keeps the origin fixed when the content grows at any rotation angle', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const angles = [0, 30, 90, 135, -45];
    /** @param {number} index */
    const getX = (index) => 50 + index * 90;

    const texts = angles.map((angle, index) => {
      const text = createTextObject(runtimeScene, { text: '1' });
      text.setPosition(getX(index), 200);
      text.setAngle(angle);
      return text;
    });

    runtimeScene.renderAndStep(1000 / 60);

    texts.forEach((text, index) => {
      expect(text.getAngle()).to.be(angles[index]);
      expect(getRenderedTextBox(text).pixiText.position.x).to.be(getX(index));
      expect(getRenderedTextBox(text).pixiText.position.y).to.be(200);
      expectCloseTo(text.getCenterXInScene(), getX(index));
      expectCloseTo(text.getCenterYInScene(), 200);
    });

    // The content grows: at every angle, the text keeps rotating around its
    // origin and does not move.
    texts.forEach((text, index) => {
      text.setText('123456789');
      runtimeScene.renderAndStep(1000 / 60);

      const box = getRenderedTextBox(text);
      expect(box.pixiText.position.x).to.be(getX(index));
      expect(box.pixiText.position.y).to.be(200);
      expect(box.pixiText.anchor.x).to.be(0);
      expect(box.pixiText.anchor.y).to.be(0);
      expectCloseTo(box.left, getX(index));
      expectCloseTo(box.top, 200);
      expectCloseTo(text.getCenterXInScene(), getX(index));
      expectCloseTo(text.getCenterYInScene(), 200);

      // The collision box and the bounding box are the rendered box rotated
      // around the object origin.
      const angleRad = (angles[index] / 180) * Math.PI;
      const cos = Math.cos(angleRad);
      const sin = Math.sin(angleRad);
      const corners = [
        [0, 0],
        [text.getWidth(), 0],
        [text.getWidth(), text.getHeight()],
        [0, text.getHeight()],
      ].map(([cornerX, cornerY]) => [
        getX(index) + cornerX * cos - cornerY * sin,
        200 + cornerX * sin + cornerY * cos,
      ]);
      const aabb = text.getAABB();
      expectCloseTo(
        aabb.min[0],
        Math.min(...corners.map((corner) => corner[0]))
      );
      expectCloseTo(
        aabb.min[1],
        Math.min(...corners.map((corner) => corner[1]))
      );
      expectCloseTo(
        aabb.max[0],
        Math.max(...corners.map((corner) => corner[0]))
      );
      expectCloseTo(
        aabb.max[1],
        Math.max(...corners.map((corner) => corner[1]))
      );
    });
  });

  it('keeps unrotated text anchored on its origin for every vertical alignment', function () {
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
        textAlignment: 'left',
        verticalTextAlignment,
      });
      text.setPosition(getX(index), 40);
      return text;
    });

    runtimeScene.renderAndStep(1000 / 60);

    texts.forEach((text, index) => {
      const { alignmentY } = verticalAlignments[index];
      const box = getRenderedTextBox(text);
      expect(box.pixiText.position.x).to.be(getX(index));
      expect(box.pixiText.position.y).to.be(40);
      expect(box.pixiText.anchor.x).to.be(0);
      expectCloseTo(box.pixiText.anchor.y, alignmentY);
      // Unrotated rendering is unchanged: the text box is anchored on the
      // origin (left edge and aligned vertical edge stay on the origin).
      expectCloseTo(box.left, getX(index));
      expectCloseTo(box.top + alignmentY * box.height, 40);
      // The center point (rotation pivot) is the object origin.
      expect(text.getCenterX()).to.be(0);
      expectCloseTo(text.getCenterY(), alignmentY * text.getHeight());
      expectCloseTo(text.getCenterXInScene(), getX(index));
      expectCloseTo(text.getCenterYInScene(), 40);
    });

    // Growing the text does not move the anchored edges.
    texts.forEach((text, index) => {
      const { alignmentY } = verticalAlignments[index];
      text.setText('A longer content for ' + index);
      runtimeScene.renderAndStep(1000 / 60);
      const box = getRenderedTextBox(text);
      expectCloseTo(box.left, getX(index));
      expectCloseTo(box.top + alignmentY * box.height, 40);

      // The hit box and the bounding box stay the ones of the rendered box.
      const top = 40 - alignmentY * text.getHeight();
      expectCloseTo(text.getHitBoxes()[0].vertices[0][0], getX(index));
      expectCloseTo(text.getHitBoxes()[0].vertices[0][1], top);
      expectCloseTo(
        text.getHitBoxes()[0].vertices[2][0],
        getX(index) + text.getWidth()
      );
      expectCloseTo(
        text.getHitBoxes()[0].vertices[2][1],
        top + text.getHeight()
      );
      const aabb = text.getAABB();
      expectCloseTo(aabb.min[0], getX(index));
      expectCloseTo(aabb.min[1], top);
      expectCloseTo(aabb.max[0], getX(index) + text.getWidth());
      expectCloseTo(aabb.max[1], top + text.getHeight());
    });
  });

  it('keeps the center API on the rotation pivot for every vertical alignment', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const verticalAlignments = [
      { verticalTextAlignment: 'top', alignmentY: 0 },
      { verticalTextAlignment: 'center', alignmentY: 0.5 },
      { verticalTextAlignment: 'bottom', alignmentY: 1 },
    ];
    /** @param {number} index */
    const getX = (index) => 60 + index * 100;

    const texts = verticalAlignments.map(({ verticalTextAlignment }, index) => {
      const text = createTextObject(runtimeScene, {
        text: 'Pivot',
        verticalTextAlignment,
      });
      text.setPosition(getX(index), 200);
      text.setAngle(30);
      return text;
    });
    runtimeScene.renderAndStep(1000 / 60);

    texts.forEach((text, index) => {
      // Distance, turn/move toward, camera follow... all use the scene center
      // getters: they must stay on the point the text rotates around.
      expectCloseTo(text.getCenterXInScene(), getX(index));
      expectCloseTo(text.getCenterYInScene(), 200);
      expectCloseTo(text.getDrawableX() + text.getCenterX(), getX(index));
      expectCloseTo(text.getDrawableY() + text.getCenterY(), 200);

      // Hit box and AABB are the rendered box rotated around that same pivot,
      // for every vertical alignment.
      const angleRad = (30 / 180) * Math.PI;
      const cos = Math.cos(angleRad);
      const sin = Math.sin(angleRad);
      const { alignmentY } = verticalAlignments[index];
      const width = text.getWidth();
      const height = text.getHeight();
      const corners = [
        [0, 0],
        [width, 0],
        [width, height],
        [0, height],
      ].map(([cornerX, cornerY]) => [
        getX(index) + cornerX * cos - (cornerY - alignmentY * height) * sin,
        200 + cornerX * sin + (cornerY - alignmentY * height) * cos,
      ]);
      const vertices = text.getHitBoxes()[0].vertices;
      corners.forEach((corner, cornerIndex) => {
        expectCloseTo(vertices[cornerIndex][0], corner[0]);
        expectCloseTo(vertices[cornerIndex][1], corner[1]);
      });
      const aabb = text.getAABB();
      expectCloseTo(
        aabb.min[0],
        Math.min(...corners.map((corner) => corner[0]))
      );
      expectCloseTo(
        aabb.min[1],
        Math.min(...corners.map((corner) => corner[1]))
      );
      expectCloseTo(
        aabb.max[0],
        Math.max(...corners.map((corner) => corner[0]))
      );
      expectCloseTo(
        aabb.max[1],
        Math.max(...corners.map((corner) => corner[1]))
      );
    });

    // "Center the object on a position" moves the pivot to that position.
    texts.forEach((text) => {
      text.setCenterPositionInScene(400, 300);
      expectCloseTo(text.getCenterXInScene(), 400);
      expectCloseTo(text.getCenterYInScene(), 300);
      expectCloseTo(text.getRendererObject().position.x, 400);
      expectCloseTo(text.getRendererObject().position.y, 300);
    });
  });

  it('aligns wrapped text in its wrapping box with the origin as pivot', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    runtimeScene.getLayer('').show(true);

    const horizontalAlignments = [
      { textAlignment: 'left', alignmentX: 0 },
      { textAlignment: 'center', alignmentX: 0.5 },
      { textAlignment: 'right', alignmentX: 1 },
    ];
    const wrappingWidth = 160;
    /** @param {number} index */
    const getX = (index) => 40 + index * 200;

    const texts = horizontalAlignments.map(({ textAlignment }, index) => {
      const text = createTextObject(runtimeScene, {
        text: 'Wrapped',
        textAlignment,
        verticalTextAlignment: 'center',
      });
      text.setWrapping(true);
      text.setWrappingWidth(wrappingWidth);
      text.setPosition(getX(index), 300);
      return text;
    });

    runtimeScene.renderAndStep(1000 / 60);

    texts.forEach((text, index) => {
      const { alignmentX } = horizontalAlignments[index];
      const box = getRenderedTextBox(text);
      expect(box.pixiText.position.x).to.be(getX(index));
      expect(box.pixiText.position.y).to.be(300);
      expect(box.pixiText.anchor.y).to.be(0.5);
      expectCloseTo(
        box.pixiText.anchor.x,
        -((wrappingWidth - box.width) * alignmentX) / box.width
      );
      // The text is aligned in its wrapping box, which stays anchored on the
      // origin.
      expectCloseTo(
        box.left,
        getX(index) + (wrappingWidth - box.width) * alignmentX
      );
      expectCloseTo(box.top + box.height / 2, 300);
    });
  });
});
