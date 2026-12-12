// @ts-check
/**
 * Run the benchmarks (`GDJS/tests/benchmarks`) in Chrome on a real Android
 * device of BrowserStack or TestingBot, instead of a local browser launched
 * by karma.
 * Used by `compare-benchmarks.js --device=...`.
 *
 * The device loads the same files as karma, in the same order, from a fake
 * HTTPS origin: Playwright answers its requests with the files of this
 * repository, so no tunnel to this machine is needed. The page is
 * cross-origin isolated, like with karma, to have a precise timer.
 *
 * Needs the BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY environment
 * variables, or TESTINGBOT_KEY and TESTINGBOT_SECRET.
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
  window.benchmarkResults = [];
  // Replaces karma, which receives the results sent by \`benchmarks/init.js\`.
  window.__karma__ = {
    info: (info) => info.benchmarkResult && benchmarkResults.push(info.benchmarkResult),
  };
</script>
${includedFiles.map((file) => `<script src="/base/${file}"></script>`).join('\n')}
<script>
  mocha.grep(new RegExp(${JSON.stringify(grep)}));
  mocha.run((failures) => (window.benchmarksFailures = failures));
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
 * @param {string} device A device and Android version, like `Google Pixel 9@15.0`
 * (BrowserStack) or `TestingBot:Pixel 10@16.0`.
 * @returns {Promise<DevicePage & {cpuCheckMs: number}>}
 */
const openDeviceSession = async (device) => {
  const [cloudName, deviceAndVersion] = device.startsWith('TestingBot:')
    ? ['TestingBot', device.slice('TestingBot:'.length)]
    : ['BrowserStack', device];
  const [deviceName, osVersion] = deviceAndVersion.split('@');
  const androidDevice = await _android.connect(
    getDeviceCloudEndpoint(cloudName, deviceName, osVersion)
  );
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
  console.log(`📱 ${device}: a fixed CPU check took ${cpuCheckMs}ms.`);
  return {
    name: `${androidDevice.model()} (${deviceAndVersion}, ${cloudName}, CPU check: ${cpuCheckMs}ms)`,
    cpuCheckMs,
    page,
    close: async () => {
      await context.close();
      await androidDevice.close();
    },
  };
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
 * @param {DevicePage} devicePage
 * @param {string} gdjsRuntimePath The built game engine, relative to the repository root.
 * @param {string} grep
 * @returns {Promise<Array<BenchmarkResult>>}
 */
const runBenchmarksOnDevice = async ({ page }, gdjsRuntimePath, grep) => {
  const { includedFiles, proxies } = getKarmaFilesAndProxies(gdjsRuntimePath);
  await page.unroute(`${origin}/**`);
  await page.route(`${origin}/**`, async (route) => {
    const headers = {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    };
    let urlPath = decodeURIComponent(new URL(route.request().url()).pathname);
    if (urlPath === '/run.html') {
      return route.fulfill({
        body: makeRunnerPage(includedFiles, grep),
        contentType: contentTypes['.html'],
        headers,
      });
    }
    for (const from in proxies) {
      if (urlPath.startsWith(from))
        urlPath = proxies[from] + urlPath.slice(from.length);
    }
    const filePath = path.join(
      repositoryPath,
      urlPath.replace(/^\/base\//, '')
    );
    if (!urlPath.startsWith('/base/') || !fs.existsSync(filePath)) {
      return route.fulfill({ status: 404, headers });
    }
    return route.fulfill({
      body: fs.readFileSync(filePath),
      contentType:
        contentTypes[path.extname(filePath)] || 'application/octet-stream',
      headers,
    });
  });
  await page.goto(`${origin}/run.html`);
  if (!(await page.evaluate(() => self.crossOriginIsolated))) {
    console.warn(
      '⚠️  The page is not cross-origin isolated: timers are imprecise.'
    );
  }
  // Polled from here, so that the session never goes idle.
  while (
    (await page.evaluate(() => window['benchmarksFailures'])) === undefined
  ) {
    await new Promise((resolve) =>
      setTimeout(resolve, resultsPollingIntervalMs)
    );
  }
  return page.evaluate(() => window['benchmarkResults']);
};

module.exports = { openDevicePage, runBenchmarksOnDevice };
