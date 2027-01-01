const fs = require('fs');
const path = require('path');

/**
 * Write the benchmark results sent by the browser (see `reportBenchmarkResult`
 * in `benchmarks/init.js`) to the file given with `--benchmarkResultsFile`.
 */
function BenchmarkResultsReporter(config) {
  const benchmarkResults = [];
  this.onBrowserInfo = (browser, info) => {
    if (info && info.benchmarkResult)
      benchmarkResults.push(info.benchmarkResult);
  };
  this.onRunComplete = () => {
    fs.writeFileSync(
      config.benchmarkResultsFile,
      JSON.stringify(benchmarkResults, null, 2)
    );
  };
}
BenchmarkResultsReporter.$inject = ['config'];

/**
 * Write the images sent by the rendering snapshots (see
 * `tests/rendering-snapshots.js`): the expected images when updating them
 * (`--updateRenderingSnapshots`), or the images drawn and their differences
 * with the expected ones when they don't match.
 */
function RenderingSnapshotsMiddleware(config) {
  const expectedImagesPath = path.join(
    config.basePath,
    'GDJS/tests/rendering-snapshots'
  );
  const resultsPath = path.join(
    config.basePath,
    'GDJS/tests/rendering-snapshots-results'
  );
  // Results of a previous run would be mistaken for the ones of this run.
  fs.rmSync(resultsPath, { recursive: true, force: true });

  return (request, response, next) => {
    const match =
      /^\/rendering-snapshots\/(baseline|actual|diff)\/([a-z0-9-]+)$/.exec(
        request.url
      );
    if (request.method !== 'POST' || !match) return next();
    const [, kind, snapshotName] = match;
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const image = Buffer.from(Buffer.concat(chunks).toString(), 'base64');
      const imagePath =
        kind === 'baseline'
          ? path.join(expectedImagesPath, `${snapshotName}.png`)
          : path.join(resultsPath, `${snapshotName}.${kind}.png`);
      fs.mkdirSync(path.dirname(imagePath), { recursive: true });
      fs.writeFileSync(imagePath, image);
      response.writeHead(200);
      response.end();
    });
  };
}
RenderingSnapshotsMiddleware.$inject = ['config'];

module.exports = function (config) {
  // The built game engine to test, relative to the repository root. Changed
  // to compare the benchmarks of two versions (see `compare-benchmarks.js`).
  const gdjsRuntimePath =
    config.gdjsRuntimePath || 'newIDE/app/resources/GDJS/Runtime';

  const testFiles = [
    './Extensions/TweenBehavior/tests/CubicBezierEasingTestCases.js',
    './Extensions/**/tests/**.spec.js',
    './GDJS/tests/tests/**/*.js',
  ];

  const benchmarkFiles = [
    './GDJS/tests/benchmarks/init.js',
    './Extensions/**/benchmarks/**.benchmark.js',
    './GDJS/tests/benchmarks/*.js',
    // Last, so that the micro benchmarks are not affected by what the scenes
    // leave behind (memory to collect, rendering to finish...).
    './GDJS/tests/benchmarks/scenes/*.js',
  ];

  config.set({
    frameworks: ['mocha', 'sinon'],
    browserNoActivityTimeout: 400000,
    browsers: [
      'ChromeHeadless',
      'EdgeHeadless',
      'Chrome',
      'Edge',
      'Firefox',
      'ChromeHeadlessNoSandbox',
    ],
    customLaunchers: {
      // This is useful to run tests in a CI environment like Ubuntu 24.04 on Semaphore CI.
      ChromeHeadlessNoSandbox: {
        base: 'ChromeHeadless',
        flags: [
          '--no-sandbox',
          '--disable-gpu',
          '--use-gl=swiftshader',
          '--enable-webgl',
          '--use-angle=swiftshader',
        ],
      },
      // Same, with the garbage collector exposed so that benchmarks can run
      // it before measuring.
      ChromeHeadlessBenchmark: {
        base: 'ChromeHeadless',
        flags: [
          '--no-sandbox',
          '--disable-gpu',
          '--use-gl=swiftshader',
          '--enable-webgl',
          '--use-angle=swiftshader',
          '--js-flags=--expose-gc',
          // Never slow down the timers used to yield between frames.
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          '--disable-backgrounding-occluded-windows',
        ],
      },
    },
    plugins: [
      require('karma-chrome-launcher'),
      require('@chiragrupani/karma-chromium-edge-launcher'),
      require('karma-firefox-launcher'),
      require('karma-mocha'),
      require('karma-sinon'),
      { 'reporter:benchmark-results': ['type', BenchmarkResultsReporter] },
      {
        'middleware:rendering-snapshots': [
          'factory',
          RenderingSnapshotsMiddleware,
        ],
      },
    ],
    middleware: ['rendering-snapshots'],
    reporters: config.benchmarkResultsFile
      ? ['dots', 'benchmark-results']
      : ['progress'],
    client: {
      args: config.grep ? ['--grep', config.grep] : [],
      renderingSnapshots: { update: !!config.updateRenderingSnapshots },
      mocha: {
        reporter: 'html',
        timeout: 10000, // Give a bit more time for CIs (the default 2s can be too low sometimes, as a real browser is involved).
      },
    },
    // A cross-origin isolated page has a precise timer (5µs instead of
    // 100µs), needed to measure frames and batches lasting about 1ms.
    customHeaders:
      config.enableBenchmarks || config.benchmarksOnly
        ? [
            {
              match: '.*',
              name: 'Cross-Origin-Opener-Policy',
              value: 'same-origin',
            },
            {
              match: '.*',
              name: 'Cross-Origin-Embedder-Policy',
              value: 'require-corp',
            },
          ]
        : [],
    basePath: '../..',
    proxies: {
      '/base/tests-utils/': '/base/GDJS/tests/tests-utils/',
      // Jolt is loaded with a dynamic `import('./jolt-physics.wasm.js')`,
      // which is resolved relatively to the page, not to the script.
      '/jolt-physics.wasm.js': `/base/${gdjsRuntimePath}/Extensions/Physics3DBehavior/jolt-physics.wasm.js`,
      '/jolt-physics.wasm.wasm': `/base/${gdjsRuntimePath}/Extensions/Physics3DBehavior/jolt-physics.wasm.wasm`,
    },
    files: [
      './GDJS/tests/node_modules/expect.js/index.js',

      //GDJS game engine files: (Order is important)
      `${gdjsRuntimePath}/libs/jshashtable.js`,
      `${gdjsRuntimePath}/logger.js`,
      `${gdjsRuntimePath}/gd.js`,
      `${gdjsRuntimePath}/AsyncTasksManager.js`,
      `${gdjsRuntimePath}/libs/rbush.js`,
      `${gdjsRuntimePath}/pixi-renderers/pixi.js`,
      `${gdjsRuntimePath}/pixi-renderers/three.js`,
      `${gdjsRuntimePath}/pixi-renderers/*.js`,
      `${gdjsRuntimePath}/howler-sound-manager/howler.min.js`,
      `${gdjsRuntimePath}/howler-sound-manager/howler-sound-manager.js`,
      `${gdjsRuntimePath}/fontfaceobserver-font-manager/fontfaceobserver.js`,
      `${gdjsRuntimePath}/fontfaceobserver-font-manager/fontfaceobserver-font-manager.js`,
      `${gdjsRuntimePath}/Model3DManager.js`,
      `${gdjsRuntimePath}/jsonmanager.js`,
      `${gdjsRuntimePath}/ResourceLoader.js`,
      `${gdjsRuntimePath}/ResourceCache.js`,
      `${gdjsRuntimePath}/timemanager.js`,
      `${gdjsRuntimePath}/polygon.js`,
      `${gdjsRuntimePath}/runtimeobject.js`,
      `${gdjsRuntimePath}/RuntimeInstanceContainer.js`,
      `${gdjsRuntimePath}/runtimescene.js`,
      `${gdjsRuntimePath}/scenestack.js`,
      `${gdjsRuntimePath}/profiler.js`,
      `${gdjsRuntimePath}/force.js`,
      `${gdjsRuntimePath}/RuntimeLayer.js`,
      `${gdjsRuntimePath}/layer.js`,
      `${gdjsRuntimePath}/RuntimeCustomObjectLayer.js`,
      `${gdjsRuntimePath}/timer.js`,
      `${gdjsRuntimePath}/inputmanager.js`,
      `${gdjsRuntimePath}/inputfocusmanager.js`,
      `${gdjsRuntimePath}/capturemanager.js`,
      `${gdjsRuntimePath}/named-easings-manager.js`,
      `${gdjsRuntimePath}/scenewarmup.js`,
      `${gdjsRuntimePath}/GraphicsQuality.js`,
      `${gdjsRuntimePath}/PlayerAnalytics.js`,
      `${gdjsRuntimePath}/runtimegame.js`,
      `${gdjsRuntimePath}/runtimewatermark.js`,
      `${gdjsRuntimePath}/variable.js`,
      `${gdjsRuntimePath}/variablescontainer.js`,
      `${gdjsRuntimePath}/oncetriggers.js`,
      `${gdjsRuntimePath}/runtimebehavior.js`,
      `${gdjsRuntimePath}/object-capabilities/ResizableBehavior.js`,
      `${gdjsRuntimePath}/SpriteAnimator.js`,
      `${gdjsRuntimePath}/spriteruntimeobject.js`,
      `${gdjsRuntimePath}/CustomRuntimeObject.js`,
      `${gdjsRuntimePath}/CustomRuntimeObject2D.js`,
      `${gdjsRuntimePath}/CustomRuntimeObjectInstanceContainer.js`,
      `${gdjsRuntimePath}/events-tools/commontools.js`,
      `${gdjsRuntimePath}/events-tools/runtimescenetools.js`,
      `${gdjsRuntimePath}/events-tools/inputtools.js`,
      `${gdjsRuntimePath}/events-tools/networktools.js`,
      `${gdjsRuntimePath}/events-tools/objecttools.js`,
      `${gdjsRuntimePath}/events-tools/cameratools.js`,
      `${gdjsRuntimePath}/events-tools/soundtools.js`,
      `${gdjsRuntimePath}/events-tools/storagetools.js`,
      `${gdjsRuntimePath}/indexeddb.js`,
      `${gdjsRuntimePath}/events-tools/stringtools.js`,
      `${gdjsRuntimePath}/events-tools/windowtools.js`,
      `${gdjsRuntimePath}/debugger-client/abstract-debugger-client.js`,
      `${gdjsRuntimePath}/debugger-client/hot-reloader.js`,
      `${gdjsRuntimePath}/gameplay-tests/gameplay-test-runner.js`,
      `${gdjsRuntimePath}/affinetransformation.js`,

      //Extensions:
      `${gdjsRuntimePath}/Extensions/DraggableBehavior/draggableruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/AnchorBehavior/anchorruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/InterfaceElement/interfaceelementruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/PlatformBehavior/platformerobjectruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/PlatformBehavior/platformruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/LinkedObjects/linkedobjects.js`,
      `${gdjsRuntimePath}/Extensions/Inventory/inventory.js`,
      `${gdjsRuntimePath}/Extensions/Inventory/inventorytools.js`,
      {
        pattern: `${gdjsRuntimePath}/Extensions/Physics2Behavior/Box2D_v2.3.1_min.wasm.wasm`,
        watched: true,
        included: false,
        served: true,
        nocache: false,
      },
      `${gdjsRuntimePath}/Extensions/Physics2Behavior/Box2D_v2.3.1_min.wasm.js`,
      `${gdjsRuntimePath}/Extensions/Physics2Behavior/physics2runtimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/Physics2Behavior/physics2tools.js`,
      `${gdjsRuntimePath}/Extensions/Leaderboards/sha256.js`,
      `${gdjsRuntimePath}/Extensions/Leaderboards/leaderboardstools.js`,
      `${gdjsRuntimePath}/Extensions/PlayerAuthentication/playerauthenticationcomponents.js`,
      `${gdjsRuntimePath}/Extensions/PlayerAuthentication/playerauthenticationtools.js`,
      `${gdjsRuntimePath}/Extensions/Multiplayer/messageManager.js`,
      `${gdjsRuntimePath}/Extensions/Multiplayer/multiplayerVariablesManager.js`,
      `${gdjsRuntimePath}/Extensions/Multiplayer/multiplayertools.js`,
      `${gdjsRuntimePath}/Extensions/Multiplayer/multiplayercomponents.js`,
      `${gdjsRuntimePath}/Extensions/Multiplayer/multiplayerobjectruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/Multiplayer/peerJsHelper.js`,
      `${gdjsRuntimePath}/Extensions/Multiplayer/multiplayer-gameplay-tests.js`,
      `${gdjsRuntimePath}/Extensions/Lighting/lightruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/Lighting/lightruntimeobject-pixi-renderer.js`,
      `${gdjsRuntimePath}/Extensions/Lighting/lightobstacleruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/PathfindingBehavior/PathTools.js`,
      `${gdjsRuntimePath}/Extensions/PathfindingBehavior/pathfindingobstacleruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/PathfindingBehavior/pathfindingruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/NavMeshPathfinding/A_recast-navigation-generators.js`,
      {
        pattern: `${gdjsRuntimePath}/Extensions/NavMeshPathfinding/recast-navigation.wasm.js`,
        watched: true,
        included: false,
        served: true,
        nocache: false,
      },
      {
        pattern: `${gdjsRuntimePath}/Extensions/NavMeshPathfinding/recast-navigation.wasm.wasm`,
        watched: true,
        included: false,
        served: true,
        nocache: false,
      },
      `${gdjsRuntimePath}/Extensions/NavMeshPathfinding/NavMeshObstacleRuntimeBehavior.js`,
      `${gdjsRuntimePath}/Extensions/NavMeshPathfinding/NavMeshObstacleGeometry.js`,
      `${gdjsRuntimePath}/Extensions/NavMeshPathfinding/NavMeshTileBuilder.js`,
      `${gdjsRuntimePath}/Extensions/NavMeshPathfinding/NavMeshCharacterRuntimeBehavior.js`,
      `${gdjsRuntimePath}/Extensions/PrimitiveDrawing/shapepainterruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/PrimitiveDrawing/shapepainterruntimeobject-pixi-renderer.js`,
      `${gdjsRuntimePath}/Extensions/TextInput/textinputruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/TextInput/textinputruntimeobject-pixi-renderer.js`,
      `${gdjsRuntimePath}/Extensions/TextObject/textruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/TextObject/textruntimeobject-pixi-renderer.js`,
      `${gdjsRuntimePath}/Extensions/Video/videoruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/Video/videoruntimeobject-pixi-renderer.js`,
      `${gdjsRuntimePath}/Extensions/SystemInfo/systeminfotools.js`,
      `${gdjsRuntimePath}/Extensions/3D/Base3DBehavior.js`,
      `${gdjsRuntimePath}/Extensions/3D/A_RuntimeObject3D.js`,
      `${gdjsRuntimePath}/Extensions/3D/A_RuntimeObject3DRenderer.js`,
      `${gdjsRuntimePath}/Extensions/3D/Cube3DRuntimeObject.js`,
      `${gdjsRuntimePath}/Extensions/3D/Cube3DRuntimeObjectPixiRenderer.js`,
      `${gdjsRuntimePath}/Extensions/3D/Model3DRuntimeObject.js`,
      `${gdjsRuntimePath}/Extensions/3D/Model3DRuntimeObject3DRenderer.js`,
      `${gdjsRuntimePath}/Extensions/3D/CustomRuntimeObject3D.js`,
      `${gdjsRuntimePath}/Extensions/3D/CustomRuntimeObject3DRenderer.js`,
      `${gdjsRuntimePath}/Extensions/3D/BloomEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/BrightnessAndContrastEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/DepthOfFieldEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/N8AOEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/DirectionalLight.js`,
      `${gdjsRuntimePath}/Extensions/3D/AmbientLight.js`,
      `${gdjsRuntimePath}/Extensions/3D/HemisphereLight.js`,
      `${gdjsRuntimePath}/Extensions/3D/LinearFog.js`,
      `${gdjsRuntimePath}/Extensions/3D/ExponentialFog.js`,
      `${gdjsRuntimePath}/Extensions/3D/ExposureEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/HueAndSaturationEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/ToneMappingEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/ColorGradingEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/LightShaftsEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/AdaptiveResolutionEffect.js`,
      `${gdjsRuntimePath}/Extensions/3D/Scene3DTools.js`,
      `${gdjsRuntimePath}/InGameEditor/InGameEditor.js`,
      {
        pattern: `${gdjsRuntimePath}/Extensions/Physics3DBehavior/jolt-physics.wasm.js`,
        watched: true,
        included: false,
        served: true,
        nocache: false,
      },
      {
        pattern: `${gdjsRuntimePath}/Extensions/Physics3DBehavior/jolt-physics.wasm.wasm`,
        watched: true,
        included: false,
        served: true,
        nocache: false,
      },
      `${gdjsRuntimePath}/Extensions/Physics3DBehavior/Physics3DRuntimeBehavior.js`,
      `${gdjsRuntimePath}/Extensions/Physics3DBehavior/Physics3DTools.js`,
      `${gdjsRuntimePath}/Extensions/Physics3DBehavior/PhysicsCharacter3DRuntimeBehavior.js`,
      `${gdjsRuntimePath}/Extensions/Physics3DBehavior/PhysicsCar3DRuntimeBehavior.js`,
      `${gdjsRuntimePath}/Extensions/TopDownMovementBehavior/topdownmovementruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/TweenBehavior/TweenManager.js`,
      `${gdjsRuntimePath}/Extensions/TweenBehavior/tweentools.js`,
      `${gdjsRuntimePath}/Extensions/TweenBehavior/tweenruntimebehavior.js`,
      `${gdjsRuntimePath}/Extensions/Firebase/A_firebasejs/*.js`,
      `${gdjsRuntimePath}/Extensions/Firebase/B_firebasetools/*.js`,
      `${gdjsRuntimePath}/Extensions/Effects/outline-pixi-filter.js`,
      `${gdjsRuntimePath}/Extensions/Effects/pixi-filters/filter-outline.js`,
      `${gdjsRuntimePath}/Extensions/Effects/blur-pixi-filter.js`,
      `${gdjsRuntimePath}/Extensions/Effects/kawase-blur-pixi-filter.js`,
      `${gdjsRuntimePath}/Extensions/Effects/pixi-filters/filter-kawase-blur.js`,
      `${gdjsRuntimePath}/Extensions/Effects/crt-pixi-filter.js`,
      `${gdjsRuntimePath}/Extensions/Effects/pixi-filters/filter-crt.js`,
      `${gdjsRuntimePath}/Extensions/Effects/old-film-pixi-filter.js`,
      `${gdjsRuntimePath}/Extensions/Effects/pixi-filters/filter-old-film.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/pixi-tilemap/dist/pixi-tilemap.umd.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/tilemapcollisionmaskruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/TileMapRuntimeManager.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/TileMapBehavior.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/AbstractTileMapRuntimeObject.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/tilemapruntimeobject-pixi-renderer.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/tilemapruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/simpletilemapruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/SimpleTileMapEditor.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/collision/TileMapCollisionMaskRenderer.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/collision/TransformedTileMap.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/helper/TileMapHelper.js`,
      `${gdjsRuntimePath}/Extensions/TileMap/pako/dist/pako.min.js`,
      `${gdjsRuntimePath}/Extensions/Spine/spine-pixi-v7/A_spine-pixi-v7-pre.js`,
      `${gdjsRuntimePath}/Extensions/Spine/spine-pixi-v7/B_spine-pixi-v7.js`,
      `${gdjsRuntimePath}/Extensions/Spine/spine-pixi-v7/C_spine-pixi-v7-post.js`,
      `${gdjsRuntimePath}/Extensions/Spine/spineruntimeobject.js`,
      `${gdjsRuntimePath}/Extensions/Spine/spineruntimeobject-pixi-renderer.js`,
      `${gdjsRuntimePath}/Extensions/Spine/managers/*.js`,
      `${gdjsRuntimePath}/Extensions/SaveState/SaveStateTools.js`,
      `${gdjsRuntimePath}/Extensions/SaveState/SaveConfigurationRuntimeBehavior.js`,
      `${gdjsRuntimePath}/Extensions/PlayerAnalytics/PlayerAnalyticsTools.js`,
      `${gdjsRuntimePath}/Extensions/OnlineData/OnlineDataApi.js`,
      `${gdjsRuntimePath}/Extensions/OnlineData/CloudSavesDialog.js`,
      `${gdjsRuntimePath}/Extensions/OnlineData/CloudSaves.js`,
      `${gdjsRuntimePath}/Extensions/OnlineData/OnlineDataTools.js`,

      // Test extensions:
      './GDJS/tests/tests/Extensions/**.js',

      // Other test initialization files:
      './GDJS/tests/tests-utils/init.js',
      './GDJS/tests/tests-utils/init.pixiruntimegamewithassets.js',
      './GDJS/tests/tests-utils/init.pixiruntimegame.js',
      './GDJS/tests/tests-utils/MockedCustomObject.js',

      // Test helpers
      './Extensions/PlatformBehavior/tests/PlatformerTestHelper.js',

      // Source maps
      {
        pattern: `${gdjsRuntimePath}/**/*.map`,
        watched: false,
        included: false,
        served: true,
        nocache: true,
      },

      // Assets
      {
        pattern: './GDJS/tests/tests-utils/assets/*.jpg',
        watched: false,
        included: false,
        served: true,
        nocache: false,
      },
      {
        pattern: './GDJS/tests/tests-utils/assets/*.glb',
        watched: false,
        included: false,
        served: true,
        nocache: false,
      },
      {
        pattern: './GDJS/tests/rendering-snapshots/*.png',
        watched: false,
        included: false,
        served: true,
        nocache: true,
      },
      {
        pattern: './GDJS/tests/games/capabilities/assets/spineboy.*',
        watched: false,
        included: false,
        served: true,
        nocache: false,
      },
      {
        pattern: './GDJS/tests/tests-utils/simple-tiled-map/*.json',
        watched: false,
        included: false,
        served: true,
        nocache: false,
      },
      {
        pattern: './GDJS/tests/tests-utils/simple-tiled-map/*.png',
        watched: false,
        included: false,
        served: true,
        nocache: false,
      },

      ...(config.benchmarksOnly ? [] : testFiles),
      ...(config.enableBenchmarks || config.benchmarksOnly
        ? benchmarkFiles
        : []),
    ],
  });
};
