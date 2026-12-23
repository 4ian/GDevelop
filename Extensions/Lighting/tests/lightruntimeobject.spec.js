/**
 * Tests for Light Object
 */

/**
 * Utility function for adding light object for tests.
 * @param {gdjs.RuntimeScene} runtimeScene
 * @param {number} radius
 * @param {string} [texture] Texture resource name ('' for an untextured light).
 * @returns {gdjs.LightRuntimeObject}
 */
const addLightObject = (runtimeScene, radius, texture = '') => {
  const lightObj = new gdjs.LightRuntimeObject(runtimeScene, {
    name: 'lightObject',
    type: 'Lighting::LightObject',
    variables: [],
    behaviors: [],
    effects: [],
    content: {
      radius: radius,
      color: '#b4b4b4',
      texture: texture,
      debugMode: false,
    },
  });
  runtimeScene.addObject(lightObj);
  return lightObj;
};

/**
 * Utility function for adding light obstacle for tests.
 * @param {gdjs.RuntimeScene} runtimeScene
 * @param {number} width
 * @param {number} height
 * @returns {gdjs.RuntimeObject}
 */
const addLightObstacle = (runtimeScene, width, height) => {
  const obstacle = new gdjs.RuntimeObject(runtimeScene, {
    name: 'lightObstacle',
    type: '',
    behaviors: [
      {
        type: 'Lighting::LightObstacleBehavior',
      },
    ],
    effects: [],
  });
  obstacle.getWidth = function () {
    return width;
  };
  obstacle.getHeight = function () {
    return height;
  };
  runtimeScene.addObject(obstacle);
  return obstacle;
};

describe('gdjs.LightRuntimeObject', function () {
  PIXI.settings.FAIL_IF_MAJOR_PERFORMANCE_CAVEAT = false;
  const runtimeGame = gdjs.getPixiRuntimeGame();
  const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
  runtimeScene.loadFromScene({
    sceneData: {
      layers: [{ name: '', visibility: true, effects: [] }],
      variables: [],
      behaviorsSharedData: [],
      objects: [],
      instances: [],
    },
    usedExtensionsWithVariablesData: [],
  });
  const lightObj = addLightObject(runtimeScene, 100);
  lightObj.setPosition(200, 200);

  it('check object properties', function () {
    expect(lightObj.getRadius()).to.be(100);
    expect(lightObj.getColor()).to.eql('180;180;180');
    expect(lightObj.getDebugMode()).to.be(false);
    expect(lightObj.getDrawableX()).to.be(100);
    expect(lightObj.getDrawableY()).to.be(100);
  });

  it('bail out early while raycasting when there is no light obstacle', function () {
    expect(lightObj._renderer._computeLightVertices()).to.eql([]);
    lightObj._renderer._updateBuffers();
    expect(lightObj._renderer._defaultVertexBuffer).to.eql(
      new Float32Array([100, 300, 300, 300, 300, 100, 100, 100])
    );
    expect(gdjs.LightRuntimeObjectPixiRenderer._defaultIndexBuffer).to.eql(
      new Float32Array([0, 1, 2, 0, 2, 3])
    );
  });
});

describe('Light with obstacles around it', function () {
  PIXI.settings.FAIL_IF_MAJOR_PERFORMANCE_CAVEAT = false;
  const runtimeGame = gdjs.getPixiRuntimeGame();
  const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
  runtimeScene.loadFromScene({
    sceneData: {
      layers: [{ name: '', visibility: true, effects: [] }],
      variables: [],
      behaviorsSharedData: [],
      objects: [],
      instances: [],
    },
    usedExtensionsWithVariablesData: [],
  });
  runtimeScene._timeManager.getElapsedTime = function () {
    return (1 / 60) * 1000;
  };
  const light = addLightObject(runtimeScene, 100);
  const obstacle = addLightObstacle(runtimeScene, 50, 50);

  it('Vertex and index buffers when light obstacle is present.', function () {
    light.setPosition(200, 200);
    obstacle.setPosition(250, 250);

    runtimeScene.renderAndStep(1000 / 60);
    light.update();

    const vertexBuffer = light._renderer._vertexBuffer;
    const indexBuffer = light._renderer._indexBuffer;
    // prettier-ignore
    const expectedVertexBuffer = [
      200, 200, 100, 100.0199966430664, 100, 100, 100.0199966430664, 100, 299.9800109863281,
      100, 300, 100, 300, 100.0199966430664, 300, 249.9875030517578, 300, 250, 299.9750061035156,
      250, 250.00999450683594, 250, 250, 250, 250,250.00999450683594, 250, 299.9750061035156, 250,
      300, 249.9875030517578, 300, 100.0199966430664, 300, 100, 300, 100, 299.9800109863281,
    ];
    // prettier-ignore
    const expectedIndexBuffer = [
      0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6,
      0, 6, 7, 0, 7, 8, 0, 8, 9, 0, 9, 10, 0, 10, 11,
      0, 11, 12, 0, 12, 13, 0, 13, 14, 0, 14, 15, 0,
      15, 16, 0, 16, 17, 0, 17, 18, 0, 18, 1,
    ];

    expectedVertexBuffer.forEach((val, index) => {
      expect(vertexBuffer[index]).to.be(val);
    });
    expectedIndexBuffer.forEach((val, index) => {
      expect(indexBuffer[index]).to.be(val);
    });
  });

  it('Vertex and index buffers after obstacle is moved.', function () {
    obstacle.setPosition(150, 250);
    runtimeScene.renderAndStep(1000 / 60);
    light.update();

    const vertexBuffer = light._renderer._vertexBuffer;
    const indexBuffer = light._renderer._indexBuffer;
    // prettier-ignore
    const expectedVertexBuffer = [
      200, 200, 100, 100.0199966430664, 100, 100, 100.0199966430664, 100, 299.9800109863281,
      100, 300, 100, 300, 100.0199966430664, 300, 299.9800109863281, 300, 300, 299.9800109863281,
      300, 200.00999450683594, 300, 200, 250, 199.9949951171875, 250, 175.00625610351562, 250,
      175, 250, 174.99374389648438, 250, 150.00999450683594, 250, 150, 250, 100, 299.9800109863281,
    ];
    // prettier-ignore
    const expectedIndexBuffer = [
      0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0,
      6, 7, 0, 7, 8, 0, 8, 9, 0, 9, 10, 0, 10, 11, 0,
      11, 12, 0, 12, 13, 0, 13, 14, 0, 14, 15, 0, 15,
      16, 0, 16, 17, 0, 17, 18, 0, 18, 1,
    ];

    expectedVertexBuffer.forEach((val, index) => {
      expect(vertexBuffer[index]).to.be(val);
    });
    expectedIndexBuffer.forEach((val, index) => {
      expect(indexBuffer[index]).to.be(val);
    });
  });

  it("Obstacle moved outside light's radius.", function () {
    obstacle.setPosition(400, 400);
    runtimeScene.renderAndStep(1000 / 60);
    light.update();
    // Ensure the fallback to simple quads. There shouldn't be anymore calculations
    // when the obstacle is not inside light's area.
    expect(light._renderer._computeLightVertices().length).to.eql(0);

    const vertexBuffer = light._renderer._defaultVertexBuffer;
    const indexBuffer = gdjs.LightRuntimeObjectPixiRenderer._defaultIndexBuffer;
    const vertexData = [100, 300, 300, 300, 300, 100, 100, 100];
    const indexData = [0, 1, 2, 0, 2, 3];

    vertexData.forEach((val, index) => {
      expect(vertexBuffer[index]).to.be(val);
    });
    indexData.forEach((val, index) => {
      expect(indexBuffer[index]).to.be(val);
    });
  });

  it('Rotated untextured light ignores obstacles beyond its circular radius.', function () {
    // An untextured light renders as a circle that never lights anything
    // beyond ±radius whatever the angle, so an obstacle outside the
    // ±radius box ([100, 300] x [100, 300]) must not trigger raycasting.
    light.setPosition(200, 200);
    light.setAngle(45);
    obstacle.setPosition(320, 175);
    runtimeScene.renderAndStep(1000 / 60);
    light.update();

    expect(light._renderer._computeLightVertices().length).to.be(0);
  });

  it('Rotated textured light is occluded by an obstacle beyond the unrotated radius box.', function () {
    // A textured light's lit area is the light's square rotated by the
    // object's angle: at 45°, it extends up to radius * sqrt(2) ≈ 141.42
    // from the center along the axes. Place the obstacle outside the
    // unrotated ±radius box ([100, 300] x [100, 300]) but inside the lit
    // area: it must still be found and occlude the light.
    const texturedLight = addLightObject(runtimeScene, 100, 'texture.png');
    texturedLight.setPosition(200, 200);
    texturedLight.setAngle(45);
    obstacle.setPosition(320, 175);
    runtimeScene.renderAndStep(1000 / 60);
    texturedLight.update();

    const vertices = texturedLight._renderer._computeLightVertices();
    expect(vertices.length).to.be.greaterThan(0);
    // Rays cast towards the obstacle stop on its left edge (x = 320)
    // instead of reaching the boundary of the lit area.
    expect(
      vertices.some(
        (vertex) =>
          Math.abs(vertex[0] - 320) < 0.5 &&
          vertex[1] >= 175 &&
          vertex[1] <= 225
      )
    ).to.be(true);
  });
});

describe('Light with an obstacle turning around it', function () {
  PIXI.settings.FAIL_IF_MAJOR_PERFORMANCE_CAVEAT = false;
  const runtimeGame = gdjs.getPixiRuntimeGame();
  const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
  runtimeScene.loadFromScene({
    sceneData: {
      layers: [{ name: '', visibility: true, effects: [] }],
      variables: [],
      behaviorsSharedData: [],
      objects: [],
      instances: [],
    },
    usedExtensionsWithVariablesData: [],
  });
  runtimeScene._timeManager.getElapsedTime = function () {
    return (1 / 60) * 1000;
  };

  it('is occluded by a door turning in front of it', function () {
    // A long door, horizontal and far from the light...
    const door = addLightObstacle(runtimeScene, 300, 10);
    door.setPosition(50, 195);
    const light = addLightObject(runtimeScene, 50);
    light.setPosition(230, 100);
    runtimeScene.renderAndStep(1000 / 60);
    expect(light._renderer._computeLightVertices().length).to.be(0);

    // ...turns around its center and becomes vertical, from y = 50 to 350,
    // between x = 195 and 205: it hides the left of the light.
    door.setAngle(90);
    runtimeScene.renderAndStep(1000 / 60);
    const vertices = light._renderer._computeLightVertices();
    expect(vertices.length).to.be.greaterThan(0);
    expect(vertices.every((vertex) => vertex[0] >= 205 - 0.01)).to.be(true);
    expect(vertices.some((vertex) => Math.abs(vertex[0] - 205) < 0.01)).to.be(
      true
    );

    // The light is no more occluded when the door is back horizontal.
    door.setAngle(0);
    runtimeScene.renderAndStep(1000 / 60);
    expect(light._renderer._computeLightVertices().length).to.be(0);
  });
});

describe('Lights with the global illumination effect', function () {
  let gameContainer = null;
  afterEach(() => {
    if (gameContainer) gameContainer.remove();
    gameContainer = null;
  });

  /**
   * Render a white floor lit by a light, with an obstacle on its right, on a
   * lighting layer with a black ambient color.
   * @param {Array<EffectData>} lightingLayerEffects
   * @param {{x: number, y: number}} lightPosition
   */
  const renderLitFloor = (
    lightingLayerEffects,
    lightPosition = { x: 200, y: 300 }
  ) => {
    const runtimeGame = gdjs.getPixiRuntimeGame({
      propertiesOverrides: { antialiasingMode: 'none' },
    });
    gameContainer = document.createElement('div');
    document.body.appendChild(gameContainer);
    runtimeGame.getRenderer().createStandardCanvas(gameContainer);
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    runtimeScene.loadFromScene({
      sceneData: {
        layers: [
          { name: '', visibility: true, effects: [] },
          {
            name: 'Lighting',
            visibility: true,
            effects: lightingLayerEffects,
            cameras: [],
            ambientLightColorR: 0,
            ambientLightColorG: 0,
            ambientLightColorB: 0,
            isLightingLayer: true,
            followBaseLayerCamera: true,
          },
        ],
        variables: [],
        behaviorsSharedData: [],
        objects: [],
        instances: [],
      },
      usedExtensionsWithVariablesData: [],
    });
    const floor = new PIXI.Graphics();
    floor.beginFill(0xffffff);
    floor.drawRect(0, 0, 800, 600);
    floor.endFill();
    runtimeScene.getLayer('').getRenderer().getRendererObject().addChild(floor);

    const light = addLightObject(runtimeScene, 400);
    light.setColor('255;255;255');
    light.setLayer('Lighting');
    light.setPosition(lightPosition.x, lightPosition.y);
    const obstacle = addLightObstacle(runtimeScene, 20, 200);
    obstacle.setPosition(260, 200);

    runtimeScene.onGameResolutionResized();
    // The obstacle is registered at the first step.
    runtimeScene.renderAndStep(1000 / 60);
    runtimeScene.renderAndStep(1000 / 60);
    return { runtimeGame, runtimeScene, light };
  };

  const readRed = (runtimeGame, x, y) => {
    const gl = runtimeGame.getRenderer().getPIXIRenderer().gl;
    const pixel = new Uint8Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(
      x,
      gl.drawingBufferHeight - 1 - y,
      1,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixel
    );
    return pixel[0];
  };

  const globalIlluminationEffectData = {
    name: 'GlobalIllumination',
    effectType: 'Lighting::GlobalIllumination',
    stringParameters: {},
    booleanParameters: {},
    doubleParameters: {
      intensity: 1,
      lightSourceSize: 0.1,
      resolution: 0.5,
      margin: 200,
    },
  };

  it('lights the floor like the light without the effect, with the shadow of the obstacle', function () {
    const withoutEffect = renderLitFloor([]);
    // 150 pixels from the light: (1 - 150 / 400)^2 = 0.39 of the light.
    const litWithoutEffect = readRed(withoutEffect.runtimeGame, 200, 450);
    withoutEffect.runtimeGame.dispose(true);
    gameContainer.remove();

    const { runtimeGame, light } = renderLitFloor([
      globalIlluminationEffectData,
    ]);
    const globalIllumination =
      gdjs.LightingGlobalIllumination.getActiveForLayer(
        light.getInstanceContainer().getLayer('Lighting')
      );
    expect(globalIllumination).not.to.be(null);
    // The light is drawn by the global illumination.
    expect(light.getRendererObject().renderable).to.be(false);

    const lit = readRed(runtimeGame, 200, 450);
    expect(lit).to.be.within(litWithoutEffect - 25, litWithoutEffect + 25);
    // Behind the obstacle, at the same distance from the light.
    expect(readRed(runtimeGame, 350, 300)).to.be.below(15);
    // Out of the radius of the light.
    expect(readRed(runtimeGame, 700, 300)).to.be.below(5);
    runtimeGame.dispose(true);
  });

  it('lets the lights be drawn as usual when it is disabled', function () {
    const { runtimeGame, runtimeScene, light } = renderLitFloor([
      globalIlluminationEffectData,
    ]);
    runtimeScene
      .getLayer('Lighting')
      .enableEffect(globalIlluminationEffectData.name, false);
    runtimeScene.renderAndStep(1000 / 60);
    expect(light.getRendererObject().renderable).to.be(true);
    expect(readRed(runtimeGame, 200, 450)).to.be.above(50);
    runtimeGame.dispose(true);
  });

  it('takes into account the lights in its margin around the screen', function () {
    // The center of the light is out of the screen, 150 pixels on the left.
    const offScreenLight = { x: -150, y: 300 };
    const withoutEffect = renderLitFloor([], offScreenLight);
    const litWithoutEffect = readRed(withoutEffect.runtimeGame, 20, 300);
    withoutEffect.runtimeGame.dispose(true);
    gameContainer.remove();
    expect(litWithoutEffect).to.be.above(50);

    const withMargin = renderLitFloor(
      [globalIlluminationEffectData],
      offScreenLight
    );
    expect(readRed(withMargin.runtimeGame, 20, 300)).to.be.within(
      litWithoutEffect - 25,
      litWithoutEffect + 25
    );
    withMargin.runtimeGame.dispose(true);
    gameContainer.remove();

    const withoutMargin = renderLitFloor(
      [
        {
          ...globalIlluminationEffectData,
          doubleParameters: {
            ...globalIlluminationEffectData.doubleParameters,
            margin: 0,
          },
        },
      ],
      offScreenLight
    );
    expect(readRed(withoutMargin.runtimeGame, 20, 300)).to.be.below(5);
    withoutMargin.runtimeGame.dispose(true);
  });
});
