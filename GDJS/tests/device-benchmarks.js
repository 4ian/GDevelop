// @ts-check
/**
 * Run the `Benchmark: …` gameplay tests of exported games in Chrome on a real
 * Android device, on two versions of the game engine: a device of
 * BrowserStack or TestingBot, driven from this machine, or a device plugged
 * into this machine (an AWS Device Farm host, see `device-farm-host.js`).
 * Used by `compare-benchmarks.js --device=...`.
 *
 * Both versions run in the same browser, each in its own tab loading the game
 * once, with the files of the game engine replaced by the version (only the
 * events code and the game data come from the export). The tests alternate
 * between the versions, the other one being in the background and frozen: the
 * device getting slower or faster affects both versions the same way, and no
 * page is reloaded between the rounds. A tab rather than an iframe: a game in
 * an iframe takes 5 times longer per frame on a Pixel 10.
 *
 * The device loads the files from a fake HTTPS origin: Playwright answers its
 * requests with the files of this machine, so no tunnel to this machine is
 * needed. The page is cross-origin isolated, to have a precise timer.
 *
 * BrowserStack needs the BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY
 * environment variables, TestingBot needs TESTINGBOT_KEY and TESTINGBOT_SECRET.
 */
const { _android } = require('playwright-core');
const fs = require('fs');
const path = require('path');

/**
 * @typedef {import('playwright-core').Page} Page
 * @typedef {{name: string, samplesMs: Array<number>, counters?: {[counterName: string]: number | string | null}}} BenchmarkResult
 * @typedef {{name: string, page: Page, close: () => Promise<void>}} DevicePage
 * @typedef {'base' | 'head'} Version
 * @typedef {{[version: string]: Array<Array<BenchmarkResult>>}} ResultsByVersionAndRound
 */

const repositoryPath = path.join(__dirname, '../..');
const origin = 'https://gdjs-benchmarks.test';
// The device cloud ends a session when no command is received for this long.
const idleTimeoutSeconds = 300;
const maxSessionAttempts = 3;
const maxSessionDurationSeconds = 1800;

const contentTypes = {
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html',
};

/**
 * @param {string} cloudName
 * @param {string} deviceName
 * @param {string} osVersion
 */
const getDeviceCloudEndpoint = (cloudName, deviceName, osVersion) => {
  if (cloudName === 'TestingBot') {
    const capabilities = {
      deviceName,
      browserVersion: osVersion,
      platformName: 'Android',
      browserName: 'chrome',
      realDevice: true,
      name: 'GDJS benchmarks',
      idletimeout: idleTimeoutSeconds,
      // The default (5 minutes) is too short for the slowest devices.
      maxduration: maxSessionDurationSeconds,
      key: process.env.TESTINGBOT_KEY,
      secret: process.env.TESTINGBOT_SECRET,
    };
    return `wss://cloud.testingbot.com/playwright?capabilities=${encodeURIComponent(
      JSON.stringify(capabilities)
    )}`;
  }
  const capabilities = {
    deviceName,
    osVersion,
    browserName: 'chrome',
    realMobile: 'true',
    build: 'GDJS benchmarks',
    name: deviceName,
    'browserstack.idleTimeout': idleTimeoutSeconds,
    'browserstack.username': process.env.BROWSERSTACK_USERNAME,
    'browserstack.accessKey': process.env.BROWSERSTACK_ACCESS_KEY,
    'client.playwrightVersion': require('playwright-core/package.json').version,
  };
  return `wss://cdp.browserstack.com/playwright?caps=${encodeURIComponent(
    JSON.stringify(capabilities)
  )}`;
};

/**
 * Open Chrome on the device, and time a fixed loop to detect a device slower
 * than usual (see `openDevicePage`).
 * @param {import('playwright-core').AndroidDevice} androidDevice
 * @param {string} description The Android version and where the device is.
 * @returns {Promise<DevicePage & {cpuCheckMs: number}>}
 */
const openBrowserOnDevice = async (androidDevice, description) => {
  const context = await androidDevice.launchBrowser();
  const page = context.pages()[0] || (await context.newPage());
  page.on('pageerror', (error) => console.warn('⚠️  Page error:', error));
  const cpuCheckMs = await page.evaluate(() => {
    const start = performance.now();
    let sum = 0;
    for (let i = 0; i < 3e7; i++) sum += Math.sqrt(i);
    return sum > 0 ? Math.round(performance.now() - start) : 0;
  });
  const name = `${androidDevice.model()} (${description}, CPU check: ${cpuCheckMs}ms)`;
  console.log(`📱 ${name}`);
  return {
    name,
    cpuCheckMs,
    page,
    close: async () => {
      await context.close();
      await androidDevice.close();
    },
  };
};

/**
 * @param {string} device A device and Android version, like `Google Pixel 9@15.0`
 * (BrowserStack) or `TestingBot:Pixel 10@16.0`.
 */
const openDeviceSession = async (device) => {
  const [cloudName, deviceAndVersion] = device.startsWith('TestingBot:')
    ? ['TestingBot', device.slice('TestingBot:'.length)]
    : ['BrowserStack', device];
  const [deviceName, osVersion] = deviceAndVersion.split('@');
  const androidDevice = await _android.connect(
    getDeviceCloudEndpoint(cloudName, deviceName, osVersion)
  );
  return openBrowserOnDevice(androidDevice, `${osVersion}, ${cloudName}`);
};

/**
 * Some sessions get a device running 3 to 15 times slower than usual for their
 * whole duration (the CPU of a Pixel 9 takes 40ms to do a fixed loop, and 165
 * to 630ms in these sessions): another session is opened when the loop is
 * slower than `maxCpuCheckMs`.
 * @param {string} device See `openDeviceSession`.
 * @param {number} maxCpuCheckMs
 * @returns {Promise<DevicePage>}
 */
const openDevicePage = async (device, maxCpuCheckMs) => {
  for (let attempt = 1; attempt <= maxSessionAttempts; attempt++) {
    const devicePage = await openDeviceSession(device);
    if (devicePage.cpuCheckMs <= maxCpuCheckMs) return devicePage;
    await devicePage.close();
    console.warn(
      `⚠️  ${device} is slower than usual (CPU check above ${maxCpuCheckMs}ms): trying another session.`
    );
  }
  throw new Error(
    `${device} was slower than usual in ${maxSessionAttempts} sessions: no benchmark was run.`
  );
};

/**
 * The page of a version of the game: it loads the scripts of the game's
 * `index.html`, in the same order, but creates the game itself, frozen until
 * a test runs on it.
 * @param {string} gamePath
 */
const makeGamePage = (gamePath) => {
  const gameScripts = [
    ...fs
      .readFileSync(path.join(gamePath, 'index.html'), 'utf8')
      .matchAll(/<script[^>]*\ssrc="([^"]+)"/g),
  ].map((match) => match[1]);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>body { margin: 0; overflow: hidden; }</style></head><body>
<script>
  // The game loop is frozen while the other version runs its tests.
  const requestAnimationFrame = window.requestAnimationFrame.bind(window);
  let heldCallbacks = [];
  let isFrozen = true;
  window.requestAnimationFrame = (callback) =>
    isFrozen ? (heldCallbacks.push(callback), -1) : requestAnimationFrame(callback);
  window.setFrozen = (frozen) => {
    isFrozen = frozen;
    if (!frozen) heldCallbacks.splice(0).forEach(requestAnimationFrame);
  };
</script>
${gameScripts.map((script) => `<script src="${script}"></script>`).join('\n')}
<script src="gameplay-tests/gameplay-test-runner.js"></script>
<script>
  // One game for all the tests, so that its assets are loaded only once.
  const game = new gdjs.RuntimeGame(gdjs.projectData, {});
  game.getRenderer().createStandardCanvas(document.body);
  window.runBenchmarkTest = async (test) => {
    const result = await gdjs.gameplayTests.runGameplayTest(game, {
      testName: test.name,
      source: test.source,
      timeoutMs: 600000,
      maxScreenshots: 0,
    });
    if (result.status !== 'passed')
      throw new Error(test.name + ': ' + result.errors.join(' '));
    return result.benchmarks.map((benchmark) => ({
      name: 'Game: ' + benchmark.name,
      samplesMs: benchmark.frameTimesMs,
      counters: {
        drawCallsPerFrame: benchmark.drawCallsPerFrame,
        objectsCount: benchmark.objectsCount,
        stateChecksum: benchmark.stateChecksum,
      },
    }));
  };
</script>
</body></html>`;
};

/** @param {string} filePath */
const readFile = (filePath) =>
  fs.existsSync(filePath) && fs.statSync(filePath).isFile()
    ? {
        body: fs.readFileSync(filePath),
        contentType:
          contentTypes[path.extname(filePath)] || 'application/octet-stream',
      }
    : null;

/**
 * @param {Page} page
 * @param {string} gamePath
 * @param {{[version: string]: string}} runtimePaths
 */
const serveGame = async (page, gamePath, runtimePaths) => {
  const gamePage = makeGamePage(gamePath);
  await page.unroute(`${origin}/**`);
  await page.route(`${origin}/**`, async (route) => {
    const headers = {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    };
    const urlPath = decodeURIComponent(new URL(route.request().url()).pathname);
    const match = urlPath.match(/^\/(base|head)\/game\/(.+)$/);
    let response = null;
    if (match && match[2] === 'gdjs-benchmarks.html') {
      response = { body: gamePage, contentType: contentTypes['.html'] };
    } else if (match) {
      // In the folder of the game, which loads its assets from relative URLs.
      // The engine files of the version replace those of the export.
      const [, version, filePath] = match;
      response =
        (path.extname(filePath) === '.js' &&
          readFile(path.join(runtimePaths[version], filePath))) ||
        readFile(path.join(gamePath, filePath));
    }
    return route.fulfill(
      response ? { ...response, headers } : { status: 404, headers }
    );
  });
};

/** @param {string} gamePath */
const readBenchmarkTests = (gamePath) => {
  // An export does not keep the gameplay tests: they are read from the project.
  const gameProjectPath = path.join(gamePath, 'gdjs-benchmarks-project.json');
  /** @type {Array<{name: string, source: Array<string> | string}>} */
  const tests =
    JSON.parse(fs.readFileSync(gameProjectPath, 'utf8')).tests || [];
  const benchmarkTests = tests
    .filter((test) => test.name.startsWith('Benchmark: '))
    .map((test) => ({
      name: test.name,
      source: Array.isArray(test.source) ? test.source.join('\n') : test.source,
    }));
  if (!benchmarkTests.length) {
    throw new Error(`${gameProjectPath} has no "Benchmark: …" gameplay test.`);
  }
  return benchmarkTests;
};

/**
 * Run the rounds of the benchmarks of each game on both versions.
 * @param {DevicePage} devicePage
 * @param {{
 *   runtimePaths: {[version: string]: string},
 *   gamePaths: Array<string>,
 *   roundsCount: number,
 * }} options `runtimePaths` are the built versions of the game engine, and
 * `gamePaths` folders of games exported to HTML5, with their project file
 * copied as `gdjs-benchmarks-project.json`.
 * @returns {Promise<ResultsByVersionAndRound>}
 */
const runGameBenchmarksOnDevice = async (
  { page },
  { runtimePaths, gamePaths, roundsCount }
) => {
  /** @type {ResultsByVersionAndRound} */
  const resultsByVersionAndRound = { base: [], head: [] };
  for (let round = 0; round < roundsCount; round++) {
    resultsByVersionAndRound.base.push([]);
    resultsByVersionAndRound.head.push([]);
  }
  /** @type {{[version: string]: Page}} */
  const pages = { base: page, head: await page.context().newPage() };
  try {
    for (const gamePath of gamePaths) {
      const benchmarkTests = readBenchmarkTests(gamePath);
      for (const version of ['base', 'head']) {
        const versionPage = pages[version];
        await serveGame(versionPage, gamePath, runtimePaths);
        await versionPage.goto(
          `${origin}/${version}/game/gdjs-benchmarks.html`
        );
        if (!(await versionPage.evaluate(() => self.crossOriginIsolated))) {
          console.warn(
            '⚠️  The page is not cross-origin isolated: timers are imprecise.'
          );
        }
        await versionPage.waitForFunction(
          () => !!window['runBenchmarkTest'],
          null,
          { timeout: 120000 }
        );
      }
      // The first scene loaded by a game ends differently from the next runs
      // of the same test (and runs before the JIT and the shaders are warm):
      // a first run of each version is not measured.
      const rounds = [
        { isWarmUp: true, tests: [benchmarkTests[0]] },
        ...[...Array(roundsCount).keys()].map(() => ({
          isWarmUp: false,
          tests: benchmarkTests,
        })),
      ];
      for (const [roundIndex, { isWarmUp, tests }] of rounds.entries()) {
        const round = roundIndex - 1;
        for (const test of tests) {
          // Alternate which version runs first.
          /** @type {Array<Version>} */
          const versions = roundIndex % 2 ? ['base', 'head'] : ['head', 'base'];
          for (const version of versions) {
            const versionPage = pages[version];
            await versionPage.bringToFront();
            await versionPage.evaluate(() => window['setFrozen'](false));
            /** @type {Array<BenchmarkResult>} */
            const results = await versionPage.evaluate(
              (test) => window['runBenchmarkTest'](test),
              test
            );
            await versionPage.evaluate(() => window['setFrozen'](true));
            if (!isWarmUp)
              resultsByVersionAndRound[version][round].push(...results);
            for (const { name, samplesMs } of results) {
              const sortedSamplesMs = [...samplesMs].sort((a, b) => a - b);
              console.log(
                `📱 ${isWarmUp ? 'Warm-up' : `Round ${round + 1}`}, ${version}, ${name}: ` +
                  `${sortedSamplesMs[sortedSamplesMs.length >> 1]}ms per frame (median).`
              );
            }
          }
        }
      }
    }
  } finally {
    await pages.head.close();
  }
  return resultsByVersionAndRound;
};

module.exports = {
  openBrowserOnDevice,
  openDevicePage,
  runGameBenchmarksOnDevice,
};
