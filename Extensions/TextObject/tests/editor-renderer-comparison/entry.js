import RenderedTextInstance from './generated/app/src/ObjectsRendering/Renderers/RenderedTextInstance.js';

const PIXI = window.PIXI;
const TOLERANCE = 1e-6;
const results = [];
const geometries = {};
let failureCount = 0;

const fail = (name, message, details) => {
  failureCount++;
  results.push({ name, ok: false, message, details });
};
const pass = (name) => results.push({ name, ok: true });

const expectClose = (name, actual, expected, details) => {
  if (Math.abs(actual - expected) > TOLERANCE) {
    fail(name, `expected ${expected}, got ${actual}`, details);
  } else {
    pass(name);
  }
};
// PIXI computes `getBounds()` with float32 precision: compare scene bounds at
// a sub-pixel tolerance (the measured drifts are several pixels).
const SCENE_TOLERANCE = 1e-3;
const expectCloseScene = (name, actual, expected) => {
  if (Math.abs(actual - expected) > SCENE_TOLERANCE) {
    fail(name, `expected ${expected}, got ${actual}`);
  } else {
    pass(name);
  }
};
const expectEqual = (name, actual, expected, details) => {
  if (actual !== expected) {
    fail(name, `expected ${expected}, got ${actual}`, details);
  } else {
    pass(name);
  }
};

const makeConfig = (text) => {
  const state = {
    text,
    textAlignment: 'left',
    verticalTextAlignment: 'top',
  };
  return {
    state,
    getText: () => state.text,
    isItalic: () => false,
    isBold: () => false,
    getCharacterSize: () => 20,
    getLineHeight: () => 0,
    getTextAlignment: () => state.textAlignment,
    getVerticalTextAlignment: () => state.verticalTextAlignment,
    getColor: () => '255;255;255',
    isOutlineEnabled: () => false,
    getOutlineColor: () => '0;0;0',
    getOutlineThickness: () => 0,
    isShadowEnabled: () => false,
    getShadowDistance: () => 0,
    getShadowAngle: () => 0,
    getShadowColor: () => '0;0;0',
    getShadowOpacity: () => 0,
    getShadowBlurRadius: () => 0,
    getFontName: () => '',
  };
};

const makeInstance = (options) => ({
  getX: () => options.x,
  getY: () => options.y,
  getAngle: () => options.angle || 0,
  getOpacity: () => 255,
  hasCustomSize: () => !!options.customSize,
  getCustomWidth: () => (options.customSize ? options.width : 0),
  getCustomHeight: () => (options.customSize ? options.height : 0),
});

const createText = (options, text) => {
  const config = makeConfig(text);
  const instance = makeInstance(options);
  const container = new PIXI.Container();
  const renderer = new RenderedTextInstance(
    {},
    instance,
    config,
    container,
    null,
    null
  );
  return { renderer, config, instance };
};

const readGeometry = (renderer) => {
  const object = renderer.getPixiObject();
  // The geometry after a rendered frame (the editor renderer asks PIXI to
  // refresh the texture on the next render, as the runtime does on pre-render).
  object.updateText(true);
  const width = object.texture.orig.width * Math.abs(object.scale.x);
  const height = object.texture.orig.height * Math.abs(object.scale.y);
  // Axis-aligned bounds of the transformed text in the scene: this is where
  // the text is visibly seen, including the rotation pivot effect.
  const bounds = object.getBounds();
  return {
    positionX: object.position.x,
    positionY: object.position.y,
    anchorX: object.anchor.x,
    anchorY: object.anchor.y,
    rotationDegrees: (object.rotation * 180) / Math.PI,
    width,
    height,
    left: object.position.x - object.anchor.x * width,
    top: object.position.y - object.anchor.y * height,
    sceneBounds: {
      left: bounds.x,
      top: bounds.y,
      right: bounds.x + bounds.width,
      bottom: bounds.y + bounds.height,
    },
  };
};

// The scene bounds of the text, when it rotates around its origin: the local
// rendered box is [0, width] x [0, height] from the origin.
const expectSceneBounds = (prefix, geometry, x, y) => {
  const angleRad = (geometry.rotationDegrees * Math.PI) / 180;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const corners = [
    [0, 0],
    [geometry.width, 0],
    [geometry.width, geometry.height],
    [0, geometry.height],
  ].map(([cornerX, cornerY]) => [
    x + cornerX * cos - cornerY * sin,
    y + cornerX * sin + cornerY * cos,
  ]);
  expectCloseScene(
    prefix + ' scene left',
    geometry.sceneBounds.left,
    Math.min(...corners.map((corner) => corner[0]))
  );
  expectCloseScene(
    prefix + ' scene top',
    geometry.sceneBounds.top,
    Math.min(...corners.map((corner) => corner[1]))
  );
  expectCloseScene(
    prefix + ' scene right',
    geometry.sceneBounds.right,
    Math.max(...corners.map((corner) => corner[0]))
  );
  expectCloseScene(
    prefix + ' scene bottom',
    geometry.sceneBounds.bottom,
    Math.max(...corners.map((corner) => corner[1]))
  );
};

// `LayerRenderer.getInstanceAABB` rotates the selection box around
// `(instance.x - originX + centerX, instance.y - originY + centerY)`, using
// these getters: they must keep the selection/picking pivot on the text pivot.
const expectEditorPivot = (prefix, renderer, x, y) => {
  expectEqual(prefix + ' editor center.x', renderer.getCenterX(), 0);
  const pivotX = x - renderer.getOriginX() + renderer.getCenterX();
  const pivotY = y - renderer.getOriginY() + renderer.getCenterY();
  expectClose(prefix + ' editor pivot.x', pivotX, x);
  expectClose(prefix + ' editor pivot.y', pivotY, y);
};

// Same inputs and same expected geometry as the GDJS runtime tests
// (Extensions/TextObject/tests/textruntimeobject.spec.js). This harness runs
// the editor renderer only; runtime compliance is proven by the runtime test
// suite, which encodes the same expected values.
const runIssueScenario = () => {
  const { renderer, config } = createText(
    { x: 150, y: 110, angle: 90 },
    'Score: 9'
  );
  let geometry = readGeometry(renderer);
  geometries['issue/Score: 9'] = geometry;
  expectEqual('issue position.x', geometry.positionX, 150);
  expectEqual('issue position.y', geometry.positionY, 110);
  expectEqual('issue anchor.x', geometry.anchorX, 0);
  expectEqual('issue anchor.y', geometry.anchorY, 0);
  expectClose('issue rotation', geometry.rotationDegrees, 90);
  expectClose('issue left', geometry.left, 150);
  expectClose('issue top', geometry.top, 110);
  expectEditorPivot('issue', renderer, 150, 110);
  expectSceneBounds('issue', geometry, 150, 110);
  const issueSceneBoundsBeforeGrowth = geometry.sceneBounds;

  // The score goes to 2 digits: the editor keeps the text on its origin.
  config.state.text = 'Score: 10';
  renderer.update();
  geometry = readGeometry(renderer);
  geometries['issue/Score: 10'] = geometry;
  expectEqual('issue+1 position.x', geometry.positionX, 150);
  expectEqual('issue+1 position.y', geometry.positionY, 110);
  expectEqual('issue+1 anchor.x', geometry.anchorX, 0);
  expectEqual('issue+1 anchor.y', geometry.anchorY, 0);
  expectClose('issue+1 left', geometry.left, 150);
  expectClose('issue+1 top', geometry.top, 110);
  expectEditorPivot('issue+1', renderer, 150, 110);
  expectSceneBounds('issue+1', geometry, 150, 110);
  // The rotated text only grows: its visible bounds start on the same corner.
  expectCloseScene(
    'issue+1 scene left stable',
    geometry.sceneBounds.left,
    issueSceneBoundsBeforeGrowth.left
  );
  expectCloseScene(
    'issue+1 scene top stable',
    geometry.sceneBounds.top,
    issueSceneBoundsBeforeGrowth.top
  );
  expectCloseScene(
    'issue+1 scene bottom grew',
    geometry.sceneBounds.bottom > issueSceneBoundsBeforeGrowth.bottom ? 1 : 0,
    1
  );

  // The visible box only grows, starting from the same origin corner.
  expectClose(
    'issue+1 grew',
    geometry.width > geometries['issue/Score: 9'].width ? 1 : 0,
    1
  );
};

const runVerticalAlignments = () => {
  const alignments = [
    { verticalTextAlignment: 'top', alignmentY: 0 },
    { verticalTextAlignment: 'center', alignmentY: 0.5 },
    { verticalTextAlignment: 'bottom', alignmentY: 1 },
  ];
  alignments.forEach(({ verticalTextAlignment, alignmentY }, index) => {
    const x = 30 + index * 100;
    const { renderer, config } = createText(
      { x, y: 40, angle: 0 },
      'Unrotated ' + verticalTextAlignment
    );
    config.state.verticalTextAlignment = verticalTextAlignment;
    renderer.update();
    let geometry = readGeometry(renderer);
    geometries['unrotated/' + verticalTextAlignment] = geometry;
    expectEqual(
      `unrotated ${verticalTextAlignment} position.x`,
      geometry.positionX,
      x
    );
    expectEqual(
      `unrotated ${verticalTextAlignment} position.y`,
      geometry.positionY,
      40
    );
    expectEqual(
      `unrotated ${verticalTextAlignment} anchor.x`,
      geometry.anchorX,
      0
    );
    expectClose(
      `unrotated ${verticalTextAlignment} anchor.y`,
      geometry.anchorY,
      alignmentY
    );
    expectClose(`unrotated ${verticalTextAlignment} left`, geometry.left, x);
    expectClose(
      `unrotated ${verticalTextAlignment} aligned edge`,
      geometry.top + alignmentY * geometry.height,
      40
    );
    expectEditorPivot(`unrotated ${verticalTextAlignment}`, renderer, x, 40);

    // Growing the content does not move the anchored edges.
    config.state.text = 'A longer content for ' + index;
    renderer.update();
    geometry = readGeometry(renderer);
    expectClose(
      `unrotated ${verticalTextAlignment} left after growth`,
      geometry.left,
      x
    );
    expectClose(
      `unrotated ${verticalTextAlignment} aligned edge after growth`,
      geometry.top + alignmentY * geometry.height,
      40
    );
  });
};

const runWrappedText = () => {
  const wrappingWidth = 160;
  const { renderer, config } = createText(
    {
      x: 40,
      y: 120,
      angle: 0,
      customSize: true,
      width: wrappingWidth,
      height: 40,
    },
    'Centered'
  );
  config.state.textAlignment = 'center';
  config.state.verticalTextAlignment = 'bottom';
  renderer.update();
  const geometry = readGeometry(renderer);
  geometries['wrapped/center-bottom'] = geometry;
  expectEqual('wrapped position.x', geometry.positionX, 40);
  expectEqual('wrapped position.y', geometry.positionY, 120);
  expectEqual('wrapped anchor.y', geometry.anchorY, 1);
  expectClose(
    'wrapped anchor.x',
    geometry.anchorX,
    -((wrappingWidth - geometry.width) * 0.5) / geometry.width
  );
  expectClose(
    'wrapped left',
    geometry.left,
    40 + (wrappingWidth - geometry.width) * 0.5
  );
  expectClose('wrapped bottom', geometry.top + geometry.height, 120);
  expectEditorPivot('wrapped', renderer, 40, 120);
};

const runAngles = () => {
  const angles = [0, 30, 90, 135, -45];
  angles.forEach((angle, index) => {
    const x = 50 + index * 90;
    const { renderer, config } = createText({ x, y: 200, angle }, '1');
    let geometry = readGeometry(renderer);
    geometries['angle/' + angle] = geometry;
    expectEqual(`angle ${angle} position.x`, geometry.positionX, x);
    expectEqual(`angle ${angle} position.y`, geometry.positionY, 200);
    expectEqual(`angle ${angle} anchor.x`, geometry.anchorX, 0);
    expectEqual(`angle ${angle} anchor.y`, geometry.anchorY, 0);
    expectClose(`angle ${angle} rotation`, geometry.rotationDegrees, angle);

    config.state.text = '123456789';
    renderer.update();
    geometry = readGeometry(renderer);
    geometries['angle/' + angle + '/grown'] = geometry;
    expectEqual(`angle ${angle} grown position.x`, geometry.positionX, x);
    expectEqual(`angle ${angle} grown position.y`, geometry.positionY, 200);
    expectEqual(`angle ${angle} grown anchor.x`, geometry.anchorX, 0);
    expectEqual(`angle ${angle} grown anchor.y`, geometry.anchorY, 0);
    expectClose(`angle ${angle} grown left`, geometry.left, x);
    expectClose(`angle ${angle} grown top`, geometry.top, 200);
    // The text is visibly seen at the same place: the scene bounds are the
    // rendered box rotated around the origin.
    expectSceneBounds(`angle ${angle} grown`, geometry, x, 200);
  });
};

runIssueScenario();
runVerticalAlignments();
runWrappedText();
runAngles();

const allOk = failureCount === 0;
document.title = allOk ? 'EDITOR-HARNESS-PASS' : 'EDITOR-HARNESS-FAIL';
const output = document.createElement('pre');
output.id = 'result';
output.textContent = JSON.stringify(
  {
    allOk,
    failureCount,
    failures: results.filter((result) => !result.ok),
    checks: results.length,
    geometries,
  },
  null,
  2
);
document.body.appendChild(output);
