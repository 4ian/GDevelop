/**
 * Run the editor renderer compared with the runtime geometry contract, in a
 * headless Chrome, and store the result in results/.
 *
 * Usage:
 *   node run.js                        # test the editor renderer of the worktree
 *   node run.js --editor-source=head   # test the HEAD editor renderer (baseline)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const harnessDir = __dirname;
const repoRoot = path.resolve(harnessDir, '../../../..');
const resultsDir = path.join(harnessDir, 'results');

const editorSource = (() => {
  const arg = process.argv.find((argument) =>
    argument.startsWith('--editor-source=')
  );
  const value = arg ? arg.split('=')[1] : 'worktree';
  if (value !== 'worktree' && value !== 'head') {
    console.error(
      `Unknown --editor-source=${value} (expected worktree or head).`
    );
    process.exit(2);
  }
  return value;
})();

/** Find Chrome: env var or the Chrome for Testing downloaded by puppeteer. */
const findChrome = () => {
  const candidates = [];
  if (process.env.CHROME_BIN) {
    candidates.push(process.env.CHROME_BIN);
  }
  const puppeteerCache = path.join(os.homedir(), '.cache/puppeteer/chrome');
  if (fs.existsSync(puppeteerCache)) {
    for (const entry of fs.readdirSync(puppeteerCache)) {
      candidates.push(
        path.join(puppeteerCache, entry, 'chrome-linux64/chrome')
      );
      candidates.push(path.join(puppeteerCache, entry, 'chrome-linux/chrome'));
    }
  }
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
};

const decodeHtmlEntities = (text) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const main = () => {
  execFileSync(
    process.execPath,
    [
      path.join(harnessDir, 'prepare-editor-sources.js'),
      `--editor-source=${editorSource}`,
    ],
    { stdio: 'inherit' }
  );
  execFileSync(process.execPath, [path.join(harnessDir, 'build.js')], {
    stdio: 'inherit',
  });

  const pixiPath = path.join(
    repoRoot,
    'newIDE/app/resources/GDJS/Runtime/pixi-renderers/pixi.js'
  );
  if (!fs.existsSync(pixiPath)) {
    console.error(
      `PIXI runtime not found at ${pixiPath}. ` +
        'Run "cd GDJS && node scripts/build.js" first.'
    );
    process.exit(2);
  }

  const chrome = findChrome();
  if (!chrome) {
    console.error(
      'Chrome not found. Set CHROME_BIN or install Chrome for Testing.'
    );
    process.exit(2);
  }

  const userDataDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'text-editor-comparison-')
  );
  const pageUrl = `file://${path.join(harnessDir, 'index.html')}`;
  const chromeResult = spawnSync(
    chrome,
    [
      '--headless',
      '--no-sandbox',
      '--disable-gpu',
      `--user-data-dir=${userDataDir}`,
      '--dump-dom',
      pageUrl,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  fs.rmSync(userDataDir, { recursive: true, force: true });

  if (chromeResult.status !== 0) {
    console.error(chromeResult.stderr);
    process.exit(chromeResult.status || 1);
  }

  const match = /<pre id="result">([\s\S]*?)<\/pre>/.exec(chromeResult.stdout);
  if (!match) {
    const title = /<title>(.*?)<\/title>/.exec(chromeResult.stdout);
    console.error(
      'No result found in the rendered page' +
        (title ? ` (title: ${title[1]})` : '') +
        '. Check that the PIXI runtime is built.'
    );
    process.exit(1);
  }

  const result = JSON.parse(decodeHtmlEntities(match[1]));
  fs.mkdirSync(resultsDir, { recursive: true });
  const resultFile = path.join(
    resultsDir,
    editorSource === 'head'
      ? 'head-editor-result.json'
      : 'fixed-editor-result.json'
  );
  fs.writeFileSync(resultFile, JSON.stringify(result, null, 2) + '\n');

  console.log(
    `Editor comparison (${editorSource} editor renderer): ` +
      `${result.checks} checks, ${result.failureCount} failures.`
  );
  console.log(`Result written to ${path.relative(repoRoot, resultFile)}`);

  if (editorSource === 'worktree') {
    if (!result.allOk) {
      console.error('The editor renderer does not match the runtime geometry.');
      process.exit(1);
    }
  } else if (result.allOk || result.failureCount === 0) {
    console.error(
      'The HEAD editor renderer was expected to fail the comparison, but it passed.'
    );
    process.exit(1);
  }
};

main();
