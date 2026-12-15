// @ts-check
/**
 * Run on the AWS Device Farm host, plugged into the Android device over USB:
 * runs the rounds of the benchmarks prepared by `device-farm.js` in Chrome
 * on the device, and saves the results of each round in the artifacts of the
 * run.
 */
const { _android } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const {
  openBrowserOnDevice,
  runVersionOnDevice,
} = require('./device-benchmarks');

const packagePath = path.join(__dirname, '../..');
const resultsPath = path.join(
  process.env.DEVICEFARM_LOG_DIR || '.',
  'benchmark-results'
);

const main = async () => {
  /** @type {import('./device-farm').DeviceFarmOptions} */
  const options = JSON.parse(
    fs.readFileSync(path.join(packagePath, 'device-farm-options.json'), 'utf8')
  );
  const androidDevices = await _android.devices({ omitDriverInstall: true });
  const androidDevice = androidDevices.find(
    (device) => device.serial() === process.env.DEVICEFARM_DEVICE_UDID
  );
  if (!androidDevice) throw new Error('The device is not connected.');
  const androidVersion = (
    await androidDevice.shell('getprop ro.build.version.release')
  )
    .toString()
    .trim();
  const devicePage = await openBrowserOnDevice(
    androidDevice,
    `Android ${androidVersion}, AWS Device Farm`
  );
  try {
    if (devicePage.cpuCheckMs > options.maxCpuCheckMs) {
      // Fails the run: `device-farm.js` schedules another one.
      throw new Error(
        `The device is slower than usual (CPU check above ${options.maxCpuCheckMs}ms).`
      );
    }
    fs.mkdirSync(resultsPath, { recursive: true });
    fs.writeFileSync(
      path.join(resultsPath, 'device.json'),
      JSON.stringify({ name: devicePage.name })
    );
    for (let round = 1; round <= options.rounds; round++) {
      // Alternate which version runs first, like `compare-benchmarks.js`.
      for (const version of round % 2 ? ['base', 'head'] : ['head', 'base']) {
        console.log(
          `⏱️  Running the benchmarks on ${version} (round ${round})...`
        );
        const results = await runVersionOnDevice(
          devicePage,
          `GDJS/tests/.benchmark-runtimes/${version}`,
          {
            grep: options.grep,
            gamePath: options.hasGame ? path.join(packagePath, 'game') : null,
            gameProjectPath: options.hasGame
              ? path.join(packagePath, 'game-project.json')
              : null,
          }
        );
        fs.writeFileSync(
          path.join(resultsPath, `${version}-${round}.json`),
          JSON.stringify(results)
        );
      }
    }
  } finally {
    await devicePage.close();
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
