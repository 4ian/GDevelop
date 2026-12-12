# Editor—runtime text position comparison (issue #975)

Executes the **real scene editor renderer** (`newIDE/app/src/ObjectsRendering/Renderers/RenderedTextInstance.js`)
against the same inputs and the same expected geometry **contract** as the GDJS
runtime tests (`Extensions/TextObject/tests/textruntimeobject.spec.js`), and
stores the result as JSON. It proves that the editor renderer satisfies that
contract (issue #975), without starting the full IDE.

**Verification boundary (important):** this harness executes only the editor
renderer (with the real PIXI). It does **not** execute `gdjs.TextRuntimeObject`;
runtime compliance is established separately by the runtime test suite, which
encodes the same expected values. A runtime-only regression would not be
detected here, and an editor-only regression is not detected by the runtime
suite: both suites must be run (see `../verification/README.md`).

## How it works

- `prepare-editor-sources.js` strips the Flow types from the real
  `RenderedTextInstance.js` and `RenderedInstance.js` (using `flow-remove-types`)
  into `generated/`, and copies minimal stubs for the editor modules that are
  not relevant to positioning (`ResourcesLoader`, `PixiResourcesLoader`,
  `ColorTransformer`).
- `build.js` bundles `entry.js` with esbuild (using the GDJS dependencies).
- `run.js` executes the page in a headless Chrome and parses the
  `<pre id="result">` JSON into `results/`.

The stubs and the removed types never affect the position math: the assertions
are made on the PIXI object geometry (`position`, `anchor`, `rotation`, rendered
box `left`/`top`) and on the renderer center getters (`getCenterX`/`getCenterY`,
used by `LayerRenderer.getInstanceAABB` for selection/picking) produced by the
real renderer code.

## Requirements

- GDJS dependencies installed and the runtime built once:
  `cd GDJS && npm install && node scripts/build.js`
  (the page loads the real PIXI 7.4.2 from
  `newIDE/app/resources/GDJS/Runtime/pixi-renderers/pixi.js`).
- A Chrome/Chromium binary: set `CHROME_BIN`, or use the Chrome for Testing
  downloaded by puppeteer (`~/.cache/puppeteer/chrome/...`).
- `flow-remove-types`: set `FLOW_REMOVE_TYPES_BIN`, install it, or let the
  script fall back to `npx --yes flow-remove-types@2`.

### Offline / clean environment

This harness is a reviewable verification tool committed with the fix (the
verification evidence must live in the repository), not a CI job. On a machine
without network access or caches, the verification can still run by providing
the two tools explicitly:

```sh
npm install flow-remove-types@2        # anywhere, then:
export FLOW_REMOVE_TYPES_BIN=<path to flow-remove-types>
export CHROME_BIN=<path to chrome>
cd GDJS && npm install && node scripts/build.js
```

Without `FLOW_REMOVE_TYPES_BIN` and with no cached copy, the script uses
`npx --yes flow-remove-types@2` (which needs the network); the Chrome binary
is never downloaded by this harness. The logs in `../verification/` record the
environment used for the recorded run (Linux, Node 24, Chrome for Testing 127).

## Run

```sh
# The worktree (fixed) editor renderer: all checks must pass.
node run.js
# -> results/fixed-editor-result.json

# The HEAD (before the fix) editor renderer: expected to fail,
# quantifying the old rotation pivot moving with the text width.
node run.js --editor-source=head
# -> results/head-editor-result.json

# Classify the HEAD failures: the normal (unrotated) scenarios must have no
# visible-geometry failure, while the issue (rotated + content growth)
# scenarios must have some.
node classify-head-result.js
# -> ../verification/head-editor-result-classification.log
```

The HEAD sources are read with `git show HEAD:...`: the working tree is never
modified.

## Result files

`results/fixed-editor-result.json` and `results/head-editor-result.json` contain
`allOk`, `failureCount`, `checks`, `failures` and the measured `geometries`
(position, anchor, rotation, width/height, rendered box `left`/`top`).
