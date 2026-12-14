// @ts-check
/**
 * Run the benchmarks (`GDJS/tests/benchmarks`) in Chrome on a real Android
 * device, instead of a local browser launched by karma: a device of
 * BrowserStack or TestingBot, driven from this machine, or a device plugged
 * into this machine (an AWS Device Farm host, see `device-farm-host.js`).
 * Used by `compare-benchmarks.js --device=...`.
 * With `--game=...` and `--game-project=...`, it also runs the `Benchmark: …`
 * gameplay tests of the project (an export does not keep them) in the
 * exported game, with the files of the game engine replaced by the version
 * being compared (only the events code and the game data come from the
 * export).
 *
 * The device loads the same files as karma, in the same order, from a fake
 * HTTPS origin: Playwright answers its requests with the files of this
 * repository, so no tunnel to this machine is needed. The page is
 * cross-origin isolated, like with karma, to have a precise timer.
 *
 * BrowserStack needs the BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY
 * environment variables, TestingBot needs TESTINGBOT_KEY and TESTINGBOT_SECRET.
 */
const { _android } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const glob = require('glob');
const karmaConfig = require('./karma.conf.js');

/**
 * @typedef {import('playwright-core').Page} Page
 * @typedef {{name: string, samplesMs: Array<number>, counters?: {[counterName: string]: number | string | null}}} BenchmarkResult
 * @typedef {{name: string, page: Page, close: () => Promise<void>}} DevicePage
 */

const repositoryPath = path.join(__dirname, '../..');
const origin = 'https://gdjs-benchmarks.test';
// The device cloud ends a session when no command is received for this long.
const idleTimeoutSeconds = 300;
const resultsPollingIntervalMs = 10000;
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

/** @param {string} gdjsRuntimePath */
const getKarmaFilesAndProxies = (gdjsRuntimePath) => {
  /** @type {{files: Array<string | {pattern: string, included?: boolean}>, proxies: {[from: string]: string}}} */
  let karmaSettings = { files: [], proxies: {} };
  karmaConfig({
    gdjsRuntimePath,
    benchmarksOnly: true,
    set: (settings) => (karmaSettings = settings),
  });
  /** @type {Set<string>} */
  const includedFiles = new Set();
  for (const file of karmaSettings.files) {
    if (typeof file !== 'string' && file.included === false) continue;
    const pattern = typeof file === 'string' ? file : file.pattern;
    for (const filePath of glob.sync(pattern, { cwd: repositoryPath }).sort())
      includedFiles.add(path.normalize(filePath));
  }
  return { includedFiles: [...includedFiles], proxies: karmaSettings.proxies };
};

/**
 * @param {Array<string>} includedFiles
 * @param {string} grep
 */
const makeRunnerPage = (includedFiles, grep) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head><body><div id="mocha"></div>
<script src="/base/GDJS/tests/node_modules/mocha/mocha.js"></script>
<script src="/base/GDJS/tests/node_modules/sinon/pkg/sinon.js"></script>
<script>
  mocha.setup({ ui: 'bdd', timeout: 10000 });
  const benchmarkResults = [];
  // Replaces karma, which receives the results sent by \`benchmarks/init.js\`.
  window.__karma__ = {
    info: (info) => info.benchmarkResult && benchmarkResults.push(info.benchmarkResult),
  };
</script>
${includedFiles.map((file) => `<script src="/base/${file}"></script>`).join('\n')}
<script>
  mocha.grep(new RegExp(${JSON.stringify(grep)}));
  // A failed benchmark is reported as missing, like with karma.
  mocha.run(() => (window.benchmarkResults = benchmarkResults));
</script>
</body></html>`;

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
  // The summary logged by each scene benchmark (time of its slowest sections).
  page.on('console', (message) => {
    if (message.text().includes('per frame (median)'))
      console.log('📱 ' + message.text());
  });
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
 * The page running the `Benchmark: …` gameplay tests of an exported game. It
 * loads the scripts of the game's `index.html`, in the same order, but
 * creates the game itself: the tests start it.
 * @param {string} gamePath
 * @param {Array<{name: string, source: string}>} benchmarkTests
 */
const makeGameRunnerPage = (gamePath, benchmarkTests) => {
  const gameScripts = [
    ...fs
      .readFileSync(path.join(gamePath, 'index.html'), 'utf8')
      .matchAll(/<script[^>]*\ssrc="([^"]+)"/g),
  ].map((match) => match[1]);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>body { margin: 0; overflow: hidden; }</style></head><body>
${gameScripts.map((script) => `<script src="${script}"></script>`).join('\n')}
<script src="gameplay-tests/gameplay-test-runner.js"></script>
<script>
  (async () => {
    const benchmarkResults = [];
    const benchmarkTests = ${JSON.stringify(benchmarkTests)};
    // One game for all the tests, so that its assets are loaded only once.
    const game = new gdjs.RuntimeGame(gdjs.projectData, {});
    game.getRenderer().createStandardCanvas(document.body);
    for (const test of benchmarkTests) {
      const result = await gdjs.gameplayTests.runGameplayTest(game, {
        testName: test.name,
        source: test.source,
        timeoutMs: 600000,
        maxScreenshots: 0,
      });
      if (result.status !== 'passed') {
        window.benchmarksError = test.name + ': ' + result.errors.join(' ');
        return;
      }
      for (const benchmarkResult of result.benchmarks) {
        console.log(
          \`Game: \${benchmarkResult.name}: \${benchmarkResult.medianFrameTimeMs}ms per frame (median), \` +
            \`\${benchmarkResult.drawCallsPerFrame} draw calls per frame.\`
        );
        benchmarkResults.push({
          name: 'Game: ' + benchmarkResult.name,
          samplesMs: benchmarkResult.frameTimesMs,
          counters: {
            drawCallsPerFrame: benchmarkResult.drawCallsPerFrame,
            objectsCount: benchmarkResult.objectsCount,
            stateChecksum: benchmarkResult.stateChecksum,
          },
        });
      }
    }
    window.benchmarkResults = benchmarkResults;
  })().catch((error) => (window.benchmarksError = String(error)));
</script>
</body></html>`;
};

/**
 * @param {Page} page
 * @param {(urlPath: string) => {body: string | Buffer, contentType: string} | null} getResponse
 */
const serveFiles = async (page, getResponse) => {
  await page.unroute(`${origin}/**`);
  await page.route(`${origin}/**`, async (route) => {
    const headers = {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    };
    const response = getResponse(
      decodeURIComponent(new URL(route.request().url()).pathname)
    );
    return route.fulfill(
      response ? { ...response, headers } : { status: 404, headers }
    );
  });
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
 * Open the page and wait, polling from here so that the session never goes
 * idle, until it sets `window.benchmarkResults` (or `benchmarksError`).
 * @param {Page} page
 * @param {string} url
 * @returns {Promise<Array<BenchmarkResult>>}
 */
const getPageBenchmarkResults = async (page, url) => {
  await page.goto(url);
  if (!(await page.evaluate(() => self.crossOriginIsolated))) {
    console.warn(
      '⚠️  The page is not cross-origin isolated: timers are imprecise.'
    );
  }
  while (true) {
    const { results, error } = await page.evaluate(() => ({
      results: window['benchmarkResults'],
      error: window['benchmarksError'],
    }));
    if (error) throw new Error(error);
    if (results) return results;
    await new Promise((resolve) =>
      setTimeout(resolve, resultsPollingIntervalMs)
    );
  }
};

/**
 * @param {DevicePage} devicePage
 * @param {string} gdjsRuntimePath The built game engine, relative to the repository root.
 * @param {string} grep
 * @returns {Promise<Array<BenchmarkResult>>}
 */
const runBenchmarksOnDevice = async ({ page }, gdjsRuntimePath, grep) => {
  const { includedFiles, proxies } = getKarmaFilesAndProxies(gdjsRuntimePath);
  await serveFiles(page, (urlPath) => {
    if (urlPath === '/run.html') {
      return {
        body: makeRunnerPage(includedFiles, grep),
        contentType: contentTypes['.html'],
      };
    }
    for (const from in proxies) {
      if (urlPath.startsWith(from))
        urlPath = proxies[from] + urlPath.slice(from.length);
    }
    if (!urlPath.startsWith('/base/')) return null;
    return readFile(path.join(repositoryPath, urlPath.slice('/base/'.length)));
  });
  return getPageBenchmarkResults(page, `${origin}/run.html`);
};

/**
 * @param {DevicePage} devicePage
 * @param {string} gdjsRuntimePath The built game engine, relative to the repository root.
 * @param {string} gamePath The folder of a game exported to HTML5.
 * @param {string} gameProjectPath The project file of the game.
 * @returns {Promise<Array<BenchmarkResult>>}
 */
const runGameBenchmarksOnDevice = async (
  { page },
  gdjsRuntimePath,
  gamePath,
  gameProjectPath
) => {
  const runtimePath = path.join(repositoryPath, gdjsRuntimePath);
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
  await serveFiles(page, (urlPath) => {
    // In the folder of the game, which loads its assets from relative URLs.
    if (urlPath === '/game/gdjs-benchmarks.html') {
      return {
        body: makeGameRunnerPage(gamePath, benchmarkTests),
        contentType: contentTypes['.html'],
      };
    }
    if (!urlPath.startsWith('/game/')) return null;
    const filePath = urlPath.slice('/game/'.length);
    // The engine files of the version being compared replace those of the export.
    const engineFile =
      path.extname(filePath) === '.js'
        ? readFile(path.join(runtimePath, filePath))
        : null;
    return engineFile || readFile(path.join(gamePath, filePath));
  });
  return getPageBenchmarkResults(page, `${origin}/game/gdjs-benchmarks.html`);
};

/**
 * @param {DevicePage} devicePage
 * @param {string} gdjsRuntimePath The built game engine, relative to the repository root.
 * @param {{grep: string, gamePath: string | null, gameProjectPath: string | null}} options
 * @returns {Promise<Array<BenchmarkResult>>}
 */
const runVersionOnDevice = async (
  devicePage,
  gdjsRuntimePath,
  { grep, gamePath, gameProjectPath }
) => {
  const results = await runBenchmarksOnDevice(
    devicePage,
    gdjsRuntimePath,
    grep
  );
  if (gamePath && gameProjectPath) {
    results.push(
      ...(await runGameBenchmarksOnDevice(
        devicePage,
        gdjsRuntimePath,
        gamePath,
        gameProjectPath
      ))
    );
  }
  return results;
};

module.exports = {
  openBrowserOnDevice,
  openDevicePage,
  runVersionOnDevice,
};
