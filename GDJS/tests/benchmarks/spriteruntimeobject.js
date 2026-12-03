// @ts-check

describe('gdjs.SpriteRuntimeObject', function () {
  const runtimeGame = gdjs.getPixiRuntimeGame();
  var runtimeScene = new gdjs.RuntimeScene(runtimeGame);

  const makeSpriteRuntimeObjectWithCustomHitBox = (runtimeScene) =>
    new gdjs.SpriteRuntimeObject(runtimeScene, {
      name: 'obj1',
      type: 'Sprite',
      updateIfNotVisible: false,
      variables: [],
      behaviors: [],
      effects: [],
      animations: [
        {
          name: 'NewObject2',
          useMultipleDirections: false,
          directions: [
            {
              looping: false,
              timeBetweenFrames: 1,
              sprites: [
                {
                  hasCustomCollisionMask: true,
                  image: 'NewObject2-2.png',
                  points: [],
                  originPoint: {
                    name: 'origine',
                    x: 32,
                    y: 16,
                  },
                  centerPoint: {
                    automatic: false,
                    name: 'centre',
                    x: 64,
                    y: 31,
                  },
                  customCollisionMask: [
                    [
                      {
                        x: 12.5,
                        y: 1,
                      },
                      {
                        x: 41.5,
                        y: 2,
                      },
                      {
                        x: 55.5,
                        y: 31,
                      },
                      {
                        x: 24.5,
                        y: 30,
                      },
                    ],
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

  it('benchmark getAABB of rotated vs non rotated sprite, with custom hitboxes, origin and center', function () {
    this.timeout(20000);
    const object = makeSpriteRuntimeObjectWithCustomHitBox(runtimeScene);

    const benchmarkSuite = makeBenchmarkSuite({
      benchmarksCount: 60,
      iterationsCount: 60000,
    });
    benchmarkSuite
      .add(
        'getAABB of a non rotated sprite, with custom hitboxes, origin and center',
        (i) => {
          object.setAngle(0);
          object.setX(i);
          object.getAABB();
        }
      )
      .add(
        'getAABB of a rotated sprite, with custom hitboxes, origin and center',
        (i) => {
          object.setAngle(90);
          object.setX(i);
          object.getAABB();
        }
      );

    console.log(benchmarkSuite.run());
  });

  it('benchmark update of static vs animated sprite', function () {
    this.timeout(20000);
    const benchScene = new gdjs.RuntimeScene(runtimeGame);
    benchScene.addLayer({
      name: '',
      visibility: true,
      cameras: [],
      effects: [],
      ambientLightColorR: 0,
      ambientLightColorG: 0,
      ambientLightColorB: 0,
      isLightingLayer: false,
      followBaseLayerCamera: false,
    });
    const makeFrame = () => ({
      image: 'NewObject2-2.png',
      originPoint: { name: 'Origin', x: 0, y: 0 },
      centerPoint: { name: 'Center', x: 32, y: 32, automatic: true },
      points: [],
      hasCustomCollisionMask: false,
      customCollisionMask: [],
    });
    const makeSprite = (timeBetweenFrames, looping, framesCount) =>
      new gdjs.SpriteRuntimeObject(benchScene, {
        name: 'sprite',
        type: 'Sprite',
        updateIfNotVisible: true,
        variables: [],
        behaviors: [],
        effects: [],
        animations: [
          {
            name: 'anim',
            useMultipleDirections: false,
            directions: [
              {
                looping,
                timeBetweenFrames,
                sprites: Array.from({ length: framesCount }, makeFrame),
              },
            ],
          },
        ],
      });
    const staticSprite = makeSprite(0, false, 1);
    const animatedSprite = makeSprite(0.1, true, 4);
    benchScene.addObject(staticSprite);
    benchScene.addObject(animatedSprite);
    benchScene.renderAndStep(16);

    const benchmarkSuite = makeBenchmarkSuite({
      benchmarksCount: 60,
      iterationsCount: 100000,
    });
    benchmarkSuite
      .add('SpriteRuntimeObject.update (static)', () => {
        staticSprite.update(benchScene);
      })
      .add('SpriteRuntimeObject.update (looping)', () => {
        animatedSprite.update(benchScene);
      });

    console.log(benchmarkSuite.run());
  });
});
