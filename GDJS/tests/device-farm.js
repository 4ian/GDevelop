// @ts-check
/**
 * Run the rounds of the benchmarks on a real Android device of AWS Device
 * Farm. Device Farm offers no connection to drive a device from this machine:
 * the built versions of the game engine, the benchmarks and the game are
 * packed and uploaded, and `device-farm-host.js` runs them on the Device Farm
 * host, plugged into the device. Its results are then downloaded.
 * Used by `compare-benchmarks.js --device="DeviceFarm:Google Pixel 10@16"`.
 *
 * Needs the AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY environment variables,
 * and a Device Farm project named "GDJS benchmarks".
 */
const {
  DeviceFarmClient,
  CreateUploadCommand,
  DeleteUploadCommand,
  GetRunCommand,
  GetUploadCommand,
  ListArtifactsCommand,
  ListJobsCommand,
  ListProjectsCommand,
  ScheduleRunCommand,
  StopRunCommand,
} = require('@aws-sdk/client-device-farm');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * @typedef {import('./device-benchmarks').BenchmarkResult} BenchmarkResult
 * @typedef {{rounds: number, grep: string, maxCpuCheckMs: number, hasGame: boolean}} DeviceFarmOptions
 */

// Device Farm only exists in this region.
const client = new DeviceFarmClient({ region: 'us-west-2' });
const projectName = 'GDJS benchmarks';
const repositoryPath = path.join(__dirname, '../..');
const statusPollingIntervalMs = 20000;
const maxRunAttempts = 3;
const jobTimeoutMinutes = 30;

const testSpec = `version: 0.1
android_test_host: amazon_linux_2
phases:
  install:
    commands:
      - devicefarm-cli use node 20
      - cd $DEVICEFARM_TEST_PACKAGE_PATH
      - tar xzf *.tgz
  test:
    commands:
      - cd $DEVICEFARM_TEST_PACKAGE_PATH/package
      - node GDJS/tests/device-farm-host.js
artifacts:
  - $DEVICEFARM_LOG_DIR
`;

/** @param {number} ms */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Pack the files used by `device-farm-host.js`, with the same paths as in
 * this repository, as a test package of Device Farm: a zip of an npm-like
 * archive (a `.tgz` whose files are in `package/`).
 * @param {string} workPath
 * @param {DeviceFarmOptions} options
 * @param {string | null} gamePath
 * @param {string | null} gameProjectPath
 */
const makeTestPackage = (workPath, options, gamePath, gameProjectPath) => {
  const packagePath = path.join(workPath, 'package');
  /** @type {Array<[string, string]>} */
  const links = [
    // With the built versions of the game engine and the dependencies.
    ['GDJS/tests', path.join(repositoryPath, 'GDJS/tests')],
    ...fs
      .readdirSync(path.join(repositoryPath, 'Extensions'))
      .map((extensionName) => `Extensions/${extensionName}/benchmarks`)
      .filter((benchmarksPath) =>
        fs.existsSync(path.join(repositoryPath, benchmarksPath))
      )
      .map(
        (benchmarksPath) =>
          /** @type {[string, string]} */ ([
            benchmarksPath,
            path.join(repositoryPath, benchmarksPath),
          ])
      ),
  ];
  if (gamePath && gameProjectPath) {
    links.push(['game', gamePath], ['game-project.json', gameProjectPath]);
  }
  for (const [linkPath, targetPath] of links) {
    fs.mkdirSync(path.dirname(path.join(packagePath, linkPath)), {
      recursive: true,
    });
    fs.symlinkSync(targetPath, path.join(packagePath, linkPath));
  }
  fs.writeFileSync(
    path.join(packagePath, 'device-farm-options.json'),
    JSON.stringify(options)
  );
  fs.writeFileSync(
    path.join(packagePath, 'package.json'),
    JSON.stringify({ name: 'gdjs-benchmarks', version: '1.0.0', private: true })
  );
  execFileSync(
    'tar',
    [
      '--create',
      '--gzip',
      '--dereference',
      '--file=gdjs-benchmarks.tgz',
      // Not used by the benchmarks.
      '--exclude=package/GDJS/tests/games',
      '--exclude=package/GDJS/tests/rendering-snapshots*',
      '--exclude=package/GDJS/tests/.benchmark-runtimes/results',
      '--exclude=*.map',
      'package',
    ],
    { cwd: workPath }
  );
  execFileSync('zip', ['-q', 'test-package.zip', 'gdjs-benchmarks.tgz'], {
    cwd: workPath,
  });
  fs.writeFileSync(path.join(workPath, 'test-spec.yml'), testSpec);
};

/**
 * @param {string} projectArn
 * @param {string} filePath
 * @param {'APPIUM_WEB_NODE_TEST_PACKAGE' | 'APPIUM_WEB_NODE_TEST_SPEC'} type
 * @returns {Promise<string>} The ARN of the upload.
 */
const upload = async (projectArn, filePath, type) => {
  const { upload } = await client.send(
    new CreateUploadCommand({
      projectArn,
      name: path.basename(filePath),
      type,
      contentType: 'application/octet-stream',
    })
  );
  if (!upload || !upload.arn || !upload.url) {
    throw new Error(`Could not create the upload of ${filePath}.`);
  }
  const response = await fetch(upload.url, {
    method: 'PUT',
    body: fs.readFileSync(filePath),
    headers: { 'Content-Type': 'application/octet-stream' },
  });
  if (!response.ok) {
    throw new Error(`Upload of ${filePath} failed: ${response.status}.`);
  }
  while (true) {
    const { upload: processedUpload } = await client.send(
      new GetUploadCommand({ arn: upload.arn })
    );
    if (processedUpload && processedUpload.status === 'SUCCEEDED')
      return upload.arn;
    if (processedUpload && processedUpload.status === 'FAILED') {
      throw new Error(
        `Device Farm refused ${filePath}: ${processedUpload.metadata || processedUpload.message}`
      );
    }
    await wait(3000);
  }
};

/**
 * @param {string} url
 * @param {string} filePath
 */
const download = async (url, filePath) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Download of ${filePath} failed: ${response.status}.`);
  }
  fs.writeFileSync(filePath, Buffer.from(await response.arrayBuffer()));
};

/**
 * @param {string} projectArn
 * @param {string} model
 * @param {string} osVersion
 * @param {{testPackageArn: string, testSpecArn: string}} uploads
 * @returns {Promise<{result: string, jobArn: string | null, billedMinutes: number}>}
 */
const runOnDevice = async (projectArn, model, osVersion, uploads) => {
  const { run } = await client.send(
    new ScheduleRunCommand({
      projectArn,
      name: 'GDJS benchmarks',
      deviceSelectionConfiguration: {
        filters: [
          { attribute: 'MODEL', operator: 'EQUALS', values: [model] },
          { attribute: 'OS_VERSION', operator: 'EQUALS', values: [osVersion] },
        ],
        maxDevices: 1,
      },
      test: { type: 'APPIUM_WEB_NODE', ...uploads },
      executionConfiguration: { jobTimeoutMinutes },
    })
  );
  const runArn = run && run.arn;
  if (!runArn) throw new Error('Could not schedule the run.');
  // Stop the run (billed by the minute) if this process is stopped, like
  // when the CI job is cancelled.
  const stopRun = () => {
    client
      .send(new StopRunCommand({ arn: runArn }))
      .finally(() => process.exit(1));
  };
  process.once('SIGINT', stopRun);
  process.once('SIGTERM', stopRun);
  try {
    let lastStatus = '';
    while (true) {
      const { run: currentRun } = await client.send(
        new GetRunCommand({ arn: runArn })
      );
      if (!currentRun) throw new Error('The run disappeared.');
      if (currentRun.status !== lastStatus) {
        lastStatus = currentRun.status || '';
        console.log(`📱 Device Farm run: ${lastStatus.toLowerCase()}.`);
      }
      if (currentRun.status === 'COMPLETED') {
        const { jobs } = await client.send(
          new ListJobsCommand({ arn: runArn })
        );
        return {
          result: currentRun.result || 'UNKNOWN',
          jobArn: (jobs && jobs[0] && jobs[0].arn) || null,
          billedMinutes:
            (currentRun.deviceMinutes && currentRun.deviceMinutes.metered) || 0,
        };
      }
      await wait(statusPollingIntervalMs);
    }
  } finally {
    process.removeListener('SIGINT', stopRun);
    process.removeListener('SIGTERM', stopRun);
  }
};

/**
 * Download the output of the host script (shown in the logs) and the
 * results it saved.
 * @param {string} jobArn
 * @param {string} outputPath
 */
const downloadJobFiles = async (jobArn, outputPath) => {
  const { artifacts } = await client.send(
    new ListArtifactsCommand({ arn: jobArn, type: 'FILE' })
  );
  for (const artifact of artifacts || []) {
    if (!artifact.url) continue;
    if (artifact.type === 'TESTSPEC_OUTPUT') {
      const filePath = path.join(outputPath, 'host-output.txt');
      await download(artifact.url, filePath);
      console.log(fs.readFileSync(filePath, 'utf8'));
    } else if (artifact.type === 'CUSTOMER_ARTIFACT') {
      const filePath = path.join(outputPath, 'artifacts.zip');
      await download(artifact.url, filePath);
      execFileSync('unzip', ['-q', '-o', filePath, '-d', outputPath]);
    }
  }
};

/**
 * @param {string} outputPath
 * @param {number} rounds
 */
const readResults = (outputPath, rounds) => {
  const [deviceFilePath] = execFileSync(
    'find',
    [outputPath, '-path', '*/benchmark-results/device.json'],
    { encoding: 'utf8' }
  )
    .trim()
    .split('\n');
  if (!deviceFilePath) throw new Error('The run saved no results.');
  const resultsPath = path.dirname(deviceFilePath);
  /** @type {{[version: string]: Array<Array<BenchmarkResult>>}} */
  const resultsByVersionAndRound = { base: [], head: [] };
  for (let round = 1; round <= rounds; round++) {
    for (const version of ['base', 'head']) {
      resultsByVersionAndRound[version].push(
        JSON.parse(
          fs.readFileSync(
            path.join(resultsPath, `${version}-${round}.json`),
            'utf8'
          )
        )
      );
    }
  }
  return {
    name: JSON.parse(fs.readFileSync(deviceFilePath, 'utf8')).name,
    resultsByVersionAndRound,
  };
};

/**
 * @param {{
 *   device: string,
 *   rounds: number,
 *   grep: string,
 *   maxCpuCheckMs: number,
 *   gamePath: string | null,
 *   gameProjectPath: string | null,
 * }} options `device` is a model and Android version of Device Farm, like
 * `Google Pixel 10@16`.
 * @returns {Promise<{name: string, resultsByVersionAndRound: {[version: string]: Array<Array<BenchmarkResult>>}}>}
 */
const runBenchmarksOnDeviceFarm = async ({
  device,
  rounds,
  grep,
  maxCpuCheckMs,
  gamePath,
  gameProjectPath,
}) => {
  const [model, osVersion] = device.split('@');
  const { projects } = await client.send(new ListProjectsCommand({}));
  const project = (projects || []).find(({ name }) => name === projectName);
  if (!project || !project.arn) {
    throw new Error(`No Device Farm project named "${projectName}".`);
  }
  const workPath = fs.mkdtempSync(path.join(os.tmpdir(), 'gdjs-device-farm-'));
  makeTestPackage(
    workPath,
    { rounds, grep, maxCpuCheckMs, hasGame: !!gamePath },
    gamePath,
    gameProjectPath
  );
  console.log(`📦 Uploading the benchmarks to Device Farm...`);
  const uploads = {
    testPackageArn: await upload(
      project.arn,
      path.join(workPath, 'test-package.zip'),
      'APPIUM_WEB_NODE_TEST_PACKAGE'
    ),
    testSpecArn: await upload(
      project.arn,
      path.join(workPath, 'test-spec.yml'),
      'APPIUM_WEB_NODE_TEST_SPEC'
    ),
  };
  try {
    // A run fails when the device is slower than usual (see
    // `device-farm-host.js`), or rarely because of Device Farm: another
    // device is used.
    for (let attempt = 1; attempt <= maxRunAttempts; attempt++) {
      console.log(`📱 Running the benchmarks on ${device} (Device Farm)...`);
      const { result, jobArn, billedMinutes } = await runOnDevice(
        project.arn,
        model,
        osVersion,
        uploads
      );
      console.log(
        `📱 Device Farm run ${result.toLowerCase()} (${billedMinutes} device minutes billed).`
      );
      const outputPath = path.join(workPath, `run-${attempt}`);
      fs.mkdirSync(outputPath);
      if (jobArn) await downloadJobFiles(jobArn, outputPath);
      if (result === 'PASSED') return readResults(outputPath, rounds);
    }
    throw new Error(
      `The benchmarks failed in ${maxRunAttempts} runs on ${device} (Device Farm).`
    );
  } finally {
    for (const arn of Object.values(uploads)) {
      await client.send(new DeleteUploadCommand({ arn }));
    }
    fs.rmSync(workPath, { recursive: true, force: true });
  }
};

module.exports = { runBenchmarksOnDeviceFarm };
