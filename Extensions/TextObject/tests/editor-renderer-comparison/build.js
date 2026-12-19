const path = require('path');

const harnessDir = __dirname;
const repoRoot = path.resolve(harnessDir, '../../../..');
const esbuild = require(path.join(repoRoot, 'GDJS/node_modules/esbuild'));

esbuild
  .build({
    entryPoints: [path.join(harnessDir, 'entry.js')],
    bundle: true,
    outfile: path.join(harnessDir, 'bundle.js'),
    format: 'iife',
    plugins: [
      {
        name: 'pixi-stub',
        setup(build) {
          build.onResolve({ filter: /^pixi\.js-legacy$/ }, () => ({
            path: path.join(harnessDir, 'stubs/pixi.js'),
          }));
        },
      },
    ],
  })
  .then(() => console.log('Editor comparison bundle built.'))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
