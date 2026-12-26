# Verification logs — Text rotation fix (issue #975)

Raw outputs of the commands used to verify the fix. All commands are re-runnable
from the repository root, in this environment (Linux, Chrome for Testing
127.0.6533.72, Node 24).

## 1. Runtime build

```sh
cd GDJS && node scripts/build.js 2>&1 \
  | tee ../Extensions/TextObject/tests/verification/build.log
```

Result: `✅ GDJS built in ...ms`.

## 2. Text runtime tests

```sh
cd GDJS/tests && CHROME_BIN=<path to chrome> \
  npm run test:chromeHeadlessNoSandbox -- --grep "gdjs.TextRuntimeObject" 2>&1 \
  | tee ../../Extensions/TextObject/tests/verification/text-suite.log
```

Result: `Executed 13 of 13 SUCCESS` (10 tests in `textruntimeobject.spec.js`,
3 compatibility tests in `textruntimeobject.contract-compat.spec.js`).

## 3. Runtime HEAD baseline (proves the tests catch the old implementation)

The two runtime source files were temporarily replaced by their HEAD versions
(`git show HEAD:<path> > <path>`, after a backup), the runtime was rebuilt and
the same test command was run. The files were then restored from the backup and
their checksums verified identical, and the runtime was rebuilt with the fix.

Result (`text-suite-head-baseline.log`): `Executed 13 of 13 (9 FAILED)`.
All 9 failures are in the main suite's new-contract assertions (origin pivot,
center API, scene bounds). The 3 compatibility tests and the pre-existing
`returns exact dimensions` test pass on the old implementation: this is the
separate proof that the old implementation was already correct on the normal
(unrotated) scenes (see section 5).

## 4. Editor—runtime comparison

See `../editor-renderer-comparison/README.md`.

```sh
cd Extensions/TextObject/tests/editor-renderer-comparison
node run.js                        # results/fixed-editor-result.json
node run.js --editor-source=head   # results/head-editor-result.json
```

Results:

- `fixed-editor-result.json`: `checks: 148, failureCount: 0, allOk: true`.
  Issue scenario: `Score: 9` and `Score: 10` both at position `(150, 110)`,
  anchor `(0, 0)`, rendered box `left/top = 150/110` (only the width grows,
  73 → 84); rotated scene bounds (real PIXI `getBounds()`) match the rendered
  box rotated around the origin; the editor AABB pivot
  (`x - originX + getCenterX()`) stays on the object origin.
- `head-editor-result.json`: `checks: 148, failureCount: 105`.
  Old editor renderer: `Score: 9` at `(186.5, 122)` = `150 + 73/2`,
  `Score: 10` at `(192, 122)` = `150 + 84/2`, anchor `0.5` — the rotation pivot,
  and so the visible position, moves with the text width.

## 5. Classification of the HEAD editor failures

```sh
cd Extensions/TextObject/tests/editor-renderer-comparison
node classify-head-result.js 2>&1 \
  | tee ../verification/head-editor-result-classification.log
```

The script separates visible-geometry checks (rendered box edges and scene
bounds) from internal-contract checks (PIXI position/anchor, editor center
getters), per scenario group, and exits non-zero unless:

- the normal (unrotated and wrapped) scenarios have **0** visible-geometry
  failures, and
- the issue (rotated + content growth) and angle scenarios have **some**.

Result (`head-editor-result-classification.log`): unrotated 18 failures
(0 visible), wrapped 7 (0 visible), issue 24 (10 visible), angle 56 (16
visible). Together with the HEAD runtime baseline (section 3), this proves
independently of the rewritten test expectations that the old implementation
was correct on normal scenes and wrong only on the rotated/growing scenario.

## 6. Type checking

```sh
cd GDJS && npx tsc 2>&1 \
  | tee ../Extensions/TextObject/tests/verification/tsc.log
```

Result: `tsc_exit=0`.

## 7. Formatting

```sh
cd GDJS && npx prettier --check "Runtime/**/*.ts" "../Extensions/**/*.ts" \
  "../Extensions/**/*.spec.js" \
  "../Extensions/TextObject/tests/editor-renderer-comparison/entry.js" \
  "../Extensions/TextObject/tests/editor-renderer-comparison/prepare-editor-sources.js" \
  "../Extensions/TextObject/tests/editor-renderer-comparison/build.js" \
  "../Extensions/TextObject/tests/editor-renderer-comparison/run.js" \
  "../Extensions/TextObject/tests/editor-renderer-comparison/classify-head-result.js" \
  "../Extensions/TextObject/tests/editor-renderer-comparison/stubs/*.js" 2>&1 \
  | tee ../Extensions/TextObject/tests/verification/prettier.log
```

Result: `All matched files use Prettier code style!`, `prettier_exit=0`.
(`bundle.js` and `generated/` are build outputs and are deliberately not
checked.)

## 8. Built runtime check

```sh
cd <repo root> && {
  grep -c "getCenterX(){return 0}" \
    newIDE/app/resources/GDJS/Runtime/Extensions/TextObject/textruntimeobject.js
  grep -c "_positionScaleY" \
    newIDE/app/resources/GDJS/Runtime/Extensions/TextObject/textruntimeobject-pixi-renderer.js
  grep -c "anchor.x=" \
    newIDE/app/resources/GDJS/Runtime/Extensions/TextObject/textruntimeobject-pixi-renderer.js
} | tee Extensions/TextObject/tests/verification/bundle-check.log
```

Result: new center override present (1), old `_positionScaleY` field absent (0),
origin-based anchor assignment present (1).
