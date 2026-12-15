// @ts-check
/**
 * Run on the AWS Device Farm host, plugged into the Android device over USB:
 * runs the rounds of the game benchmarks prepared by `device-farm.js` in
 * Chrome on the device, and saves their results in the artifacts of the run.
 */
const { _android } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const {
  openBrowserOnDevice,
  runGameBenchmarksOnDevice,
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
    const resultsByVersionAndRound = await runGameBenchmarksOnDevice(
      devicePage,
      {
        runtimePaths: {
          base: path.join(packagePath, 'GDJS/tests/.benchmark-runtimes/base'),
          head: path.join(packagePath, 'GDJS/tests/.benchmark-runtimes/head'),
        },
        gamePaths: [...Array(options.gamesCount).keys()].map((index) =>
          path.join(packagePath, 'games', String(index))
        ),
        roundsCount: options.rounds,
      }
    );
    fs.mkdirSync(resultsPath, { recursive: true });
    fs.writeFileSync(
      path.join(resultsPath, 'results.json'),
      JSON.stringify({ name: devicePage.name, resultsByVersionAndRound })
    );
  } finally {
    await devicePage.close();
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
