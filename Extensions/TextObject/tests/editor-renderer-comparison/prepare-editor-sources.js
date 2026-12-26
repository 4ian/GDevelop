/**
 * Generate the editor renderers to test, by removing the Flow types from the
 * real newIDE renderers and adding the few editor modules they depend on as
 * minimal stubs. The generated files are rebuilt on every run so that the
 * comparison never drifts from the real editor code.
 *
 * Usage: node prepare-editor-sources.js [--editor-source=worktree|head]
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const harnessDir = __dirname;
const repoRoot = path.resolve(harnessDir, '../../../..');
const generatedDir = path.join(harnessDir, 'generated');
const renderersRelativePath = 'newIDE/app/src/ObjectsRendering/Renderers';
const editorRendererRelativePath = `${renderersRelativePath}/RenderedTextInstance.js`;
const baseRendererRelativePath = `${renderersRelativePath}/RenderedInstance.js`;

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

/** Find flow-remove-types: env var, local dependency or the npx cache. */
const findFlowRemoveTypes = () => {
  const candidates = [];
  if (process.env.FLOW_REMOVE_TYPES_BIN) {
    candidates.push(process.env.FLOW_REMOVE_TYPES_BIN);
  }
  candidates.push(
    path.join(repoRoot, 'GDJS/node_modules/.bin/flow-remove-types')
  );
  const npxCache = path.join(os.homedir(), '.npm/_npx');
  if (fs.existsSync(npxCache)) {
    for (const entry of fs.readdirSync(npxCache)) {
      candidates.push(
        path.join(
          npxCache,
          entry,
          'node_modules/flow-remove-types/flow-remove-types'
        )
      );
    }
  }
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
};

const flowRemoveTypes = findFlowRemoveTypes();

const stripFlowTypes = (sourcePath, outputPath) => {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const args = ['-a', sourcePath, '-o', outputPath];
  if (flowRemoveTypes) {
    execFileSync(process.execPath, [flowRemoveTypes, ...args], {
      stdio: 'inherit',
    });
  } else {
    // Fallback requiring a network access: install the tool on the fly.
    execFileSync('npx', ['--yes', 'flow-remove-types@2', ...args], {
      stdio: 'inherit',
      cwd: harnessDir,
    });
  }
};

const readRendererSource = (relativePath) => {
  if (editorSource === 'head' && relativePath === editorRendererRelativePath) {
    // The HEAD version is only read (never checked out) so the working tree
    // is left untouched.
    return execFileSync('git', ['show', `HEAD:${relativePath}`], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
  }
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
};

const writeRenderer = (relativePath) => {
  const outputPath = path.join(
    generatedDir,
    relativePath.replace(/^newIDE\/app\//, 'app/')
  );
  const sourcePath = path.join(
    generatedDir,
    `.${path.basename(relativePath)}.source.js`
  );
  fs.mkdirSync(path.dirname(sourcePath), { recursive: true });
  fs.writeFileSync(sourcePath, readRendererSource(relativePath));
  stripFlowTypes(sourcePath, outputPath);
  fs.unlinkSync(sourcePath);
};

fs.rmSync(generatedDir, { recursive: true, force: true });
writeRenderer(baseRendererRelativePath);
writeRenderer(editorRendererRelativePath);

const stubCopies = [
  ['ResourcesLoader.js', 'app/src/ResourcesLoader.js'],
  ['ColorTransformer.js', 'app/src/Utils/ColorTransformer.js'],
  ['PixiResourcesLoader.js', 'app/src/ObjectsRendering/PixiResourcesLoader.js'],
];
for (const [stubName, destination] of stubCopies) {
  const destinationPath = path.join(generatedDir, destination);
  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  fs.copyFileSync(path.join(harnessDir, 'stubs', stubName), destinationPath);
}

fs.writeFileSync(
  path.join(generatedDir, 'editor-source.json'),
  JSON.stringify(
    {
      editorSource,
      headCommit: execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: repoRoot,
        encoding: 'utf8',
      }).trim(),
      generatedAt: new Date().toISOString(),
    },
    null,
    2
  ) + '\n'
);

console.log(`Editor renderer sources prepared (${editorSource}).`);
