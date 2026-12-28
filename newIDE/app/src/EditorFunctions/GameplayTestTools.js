// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import { type EditorFunction, type EditorFunctionGenericOutput } from '.';
import {
  runProjectGameplayTests,
  getTestsContainer,
  getGameplayTestProjectItemName,
  getGameplayTestScopeDescription,
  makeGameplayTestResultReadableOutput,
  type GameplayTestResult,
  type GameplayTestScope,
} from '../GameplayTests/GameplayTestRunner';
import { mapFor } from '../Utils/MapFor';

const makeFailure = (message: string): EditorFunctionGenericOutput => ({
  success: false,
  message,
});

/**
 * Parse the `scope` tool argument ({ type: 'project' } or
 * { type: 'extension', extension_name }) into a `GameplayTestScope`, or null
 * when malformed.
 */
const parseScopeArgument = (scopeArgument: mixed): GameplayTestScope | null => {
  if (!scopeArgument || typeof scopeArgument !== 'object') return null;
  if (scopeArgument.type === 'project') return { type: 'project' };
  if (
    scopeArgument.type === 'extension' &&
    typeof scopeArgument.extension_name === 'string' &&
    scopeArgument.extension_name
  ) {
    return { type: 'extension', extensionName: scopeArgument.extension_name };
  }
  return null;
};

const invalidScopeFailure = () =>
  makeFailure(
    "Invalid `scope`: pass { type: 'project' } or { type: 'extension', extension_name: '...' }."
  );

/**
 * The test code asked for by a `run_gameplay_test` call, or null to run the
 * stored test as-is.
 *
 * A blank `source` means "run the stored test": models routinely send
 * `source: ""` instead of omitting the optional argument, and taking that
 * literally would overwrite the stored test with an empty body (and run a
 * no-op that reports "it did nothing"). An empty test body is never
 * something to store nor to run, so it can safely be read as absent.
 */
const parseSourceArgument = (sourceArgument: mixed): string | null =>
  typeof sourceArgument === 'string' && sourceArgument.trim()
    ? sourceArgument
    : null;

// The AI gives a screenshot back as a file (to set the thumbnail of the
// game...): the last ones are kept, in memory only, by their file name.
const MAX_SCREENSHOT_FILES_COUNT = 20;
const screenshotFileDataUrls = new Map<string, string>();

export const getGameplayTestScreenshotFileDataUrl = (file: string): ?string =>
  screenshotFileDataUrls.get(file);

const makeReadableOutputWithScreenshotFiles = (
  result: GameplayTestResult
): Object => {
  const output = makeGameplayTestResultReadableOutput(result);
  return {
    ...output,
    screenshots: output.screenshots.map((screenshot, index) => {
      const file = `screenshots/${result.testName.replace(
        /[^\w-]+/g,
        '-'
      )}-${index + 1}.jpg`;
      // Deleted first, so that the oldest files are the first ones of the map.
      screenshotFileDataUrls.delete(file);
      screenshotFileDataUrls.set(
        file,
        `data:image/jpeg;base64,${screenshot.jpegBase64}`
      );
      if (screenshotFileDataUrls.size > MAX_SCREENSHOT_FILES_COUNT) {
        screenshotFileDataUrls.delete([...screenshotFileDataUrls.keys()][0]);
      }
      return { ...screenshot, file };
    }),
  };
};

/**
 * The output sent to the AI for a gameplay test run: the full result of the
 * run, with console logs flattened to strings.
 */
const makeGameplayTestOutput = (
  result: GameplayTestResult,
  didModifyProject: boolean,
  executedSource: string | null
): EditorFunctionGenericOutput => {
  // The run never finished because the editor was left in the background,
  // where the browser stops running games. Nothing was learned about the
  // game: say so as explicitly as possible, so that this is never read as a
  // failing test and "fixed" by changing a game that is fine.
  if (result.status === 'paused') {
    return {
      success: false,
      ...makeReadableOutputWithScreenshotFiles(result),
      message:
        'The test was PAUSED, not failed: it could not run to the end ' +
        'because the GDevelop window was in the background (browsers stop ' +
        'running games in a hidden tab or a covered window). This result ' +
        'says nothing about the game. Do NOT change the game, the test or ' +
        'anything else because of it, and do not report it as a problem: ' +
        'run the test again, and tell the user to keep the GDevelop window ' +
        'visible while gameplay tests run.',
      meta: didModifyProject ? { didModifyProject: true } : undefined,
    };
  }

  // The game could not even be started: nothing is wrong with the test nor
  // the game, and running it again changes nothing until the cause is fixed.
  if (result.status === 'unavailable') {
    return {
      success: false,
      ...makeReadableOutputWithScreenshotFiles(result),
      message:
        'The test did NOT run: the game preview could not be started (see `errors`). ' +
        'This says nothing about the game nor the test. Do NOT change them, do not run ' +
        'gameplay tests again in this request and do not report it as a problem of the ' +
        'game: tell the user why the preview could not start and what to do about it.',
      meta: didModifyProject ? { didModifyProject: true } : undefined,
    };
  }

  return {
    success: result.status === 'passed',
    ...makeReadableOutputWithScreenshotFiles(result),
    // When the test script could not execute, give back the code that was
    // run: the repair (by the AI tester agent) can then be a minimal edit of
    // the real source instead of a rewrite from scratch - the only option
    // when running a stored test, whose source is not in the conversation.
    ...(executedSource !== null &&
    (result.status === 'error' || result.status === 'timeout')
      ? { source: executedSource }
      : {}),
    meta: didModifyProject ? { didModifyProject: true } : undefined,
  };
};

/**
 * Run a gameplay test on the game (used by the AI "tester" agent). When
 * `source` is given, the test is created or updated (unless `persist` is
 * false) and then run.
 */
export const runGameplayTest: EditorFunction = {
  renderForEditor: ({ args }) => {
    const testName = args.test_name || '';
    return {
      text:
        parseSourceArgument(args.source) !== null && args.persist !== false ? (
          <Trans>Save and run the gameplay test {testName}.</Trans>
        ) : (
          <Trans>Run the gameplay test {testName}.</Trans>
        ),
    };
  },
  launchFunction: async ({ project, args, toolsVersion }) => {
    const scope = parseScopeArgument(args.scope);
    if (!scope) return invalidScopeFailure();
    const testName = args.test_name;
    if (typeof testName !== 'string' || !testName) {
      return makeFailure('Missing or invalid `test_name` argument.');
    }
    const source = parseSourceArgument(args.source);
    const persist = args.persist !== false;
    const timeoutMs =
      typeof args.timeout_ms === 'number'
        ? Math.min(Math.max(args.timeout_ms, 1000), 120000)
        : undefined;
    // From tools v20, screenshots are always taken: the AI sees them.
    const screenshots =
      parseInt(String(toolsVersion || '').replace('v', ''), 10) >= 20 ||
      args.screenshots === 'on-failure'
        ? 'on'
        : 'off';

    const testsContainer = getTestsContainer(project, scope);
    if (!testsContainer) {
      return makeFailure(
        `Unknown scope: ${getGameplayTestScopeDescription(
          scope
        )} does not exist in the project.`
      );
    }

    let didModifyProject = false;
    if (source !== null && persist) {
      const test = testsContainer.hasTestNamed(testName)
        ? testsContainer.getTest(testName)
        : testsContainer.insertNewTest(
            testName,
            testsContainer.getTestsCount()
          );
      if (test.getSource() !== source) {
        test.setSource(source);
        didModifyProject = true;
      }
      if (
        typeof args.description === 'string' &&
        args.description !== test.getDescription()
      ) {
        test.setDescription(args.description);
        didModifyProject = true;
      }
    } else if (source === null && !testsContainer.hasTestNamed(testName)) {
      // Mostly reached when re-running a temporary test by name (or with a
      // blank source): it was never saved, so its code must be passed again.
      return makeFailure(
        `No test named "${testName}" in ${getGameplayTestScopeDescription(
          scope
        )} - pass its code as \`source\` to create it. A temporary test (\`persist: false\`) is never saved: to run it again, pass its full code as \`source\` with \`persist: false\`.`
      );
    }

    try {
      const results = await runProjectGameplayTests({
        project,
        tests: [
          {
            scope,
            testName,
            ...(source !== null ? { source } : {}),
          },
        ],
        options: {
          timeoutMs,
          screenshots,
          // The AI is the one reading the result: close the frame (and
          // unload the game) once the test is finished, instead of leaving
          // it over the editor.
          closeFrameWhenFinished: true,
        },
      });
      if (!results[0]) {
        return makeFailure('The gameplay test did not return a result.');
      }
      const executedSource =
        source !== null
          ? source
          : testsContainer.hasTestNamed(testName)
          ? testsContainer.getTest(testName).getSource()
          : null;
      return makeGameplayTestOutput(
        results[0],
        didModifyProject,
        executedSource
      );
    } catch (error) {
      return makeFailure(
        'Unable to run the gameplay test: ' + (error.message || String(error))
      );
    }
  },
  modifiesProject: false,
  // Only persisting a new/changed test modifies the project (and so requires
  // an approval when auto-edit is off). Just running a test does not - and
  // neither does running an unsaved source with `persist: false` (temporary
  // probes and diagnostics).
  getModifiesProject: (args: Object) =>
    parseSourceArgument(args.source) !== null && args.persist !== false,
};

// Cap on the ordered test list returned after changes (mirrors the array
// truncation of `read_game_project_json`).
const MAX_LISTED_TESTS = 50;

/**
 * Delete gameplay tests or change their properties (name, description,
 * index). Never their source: test code must go through the gameplay test
 * runner (`run_gameplay_test`) so it is always executed and verified.
 */
export const changeGameplayTests: EditorFunction = {
  renderForEditor: ({ args }) => {
    const changesCount = Array.isArray(args.changes) ? args.changes.length : 0;
    return {
      text: (
        <Trans>Change the gameplay tests ({changesCount} change(s)).</Trans>
      ),
    };
  },
  launchFunction: async ({
    project,
    args,
    onProjectItemRenamedOutsideEditor,
    onWillDeleteGameplayTest,
  }) => {
    const scope = parseScopeArgument(args.scope);
    if (!scope) return invalidScopeFailure();
    const testsContainer = getTestsContainer(project, scope);
    if (!testsContainer) {
      return makeFailure(
        `Unknown scope: ${getGameplayTestScopeDescription(
          scope
        )} does not exist in the project.`
      );
    }
    const changes = Array.isArray(args.changes) ? args.changes : null;
    if (!changes || changes.length === 0) {
      return makeFailure(
        'Missing or empty `changes` array: provide at least one change ({test_name, delete_this_test?, changed_properties?}).'
      );
    }

    const listExistingTestNames = (): string => {
      const names = mapFor(0, testsContainer.getTestsCount(), i =>
        testsContainer.getTestAt(i).getName()
      );
      return names.length === 0
        ? '(no test in this scope)'
        : names
            .slice(0, MAX_LISTED_TESTS)
            .map(name => `"${name}"`)
            .join(', ');
    };

    const changeMessages = [];
    let allChangesApplied = true;
    let didModifyProject = false;
    const failChange = (message: string) => {
      allChangesApplied = false;
      changeMessages.push(message);
    };

    for (const change of changes) {
      const testName =
        change && typeof change.test_name === 'string'
          ? change.test_name
          : null;
      if (!testName) {
        failChange('Invalid change: missing `test_name`.');
        continue;
      }
      if (!testsContainer.hasTestNamed(testName)) {
        failChange(
          `Unknown test "${testName}" in ${getGameplayTestScopeDescription(
            scope
          )}. Existing tests: ${listExistingTestNames()}.`
        );
        continue;
      }

      if (change.delete_this_test === true) {
        // Close any open tab bound to the test BEFORE deleting it, so no
        // editor is left rendering a dangling test.
        await onWillDeleteGameplayTest({
          gameplayTestProjectItemName: getGameplayTestProjectItemName(
            scope,
            testName
          ),
        });
        testsContainer.removeTest(testName);
        didModifyProject = true;
        changeMessages.push(`Deleted the test "${testName}".`);
        continue;
      }

      const changedProperties = Array.isArray(change.changed_properties)
        ? change.changed_properties
        : null;
      if (!changedProperties || changedProperties.length === 0) {
        failChange(
          `No-op change for "${testName}": provide \`changed_properties\` or \`delete_this_test: true\`.`
        );
        continue;
      }

      const test = testsContainer.getTest(testName);
      let currentName = testName;
      for (const changedProperty of changedProperties) {
        const propertyName =
          changedProperty && typeof changedProperty.property_name === 'string'
            ? changedProperty.property_name
            : null;
        const newValue =
          changedProperty && typeof changedProperty.new_value === 'string'
            ? changedProperty.new_value
            : null;
        if (!propertyName || newValue === null) {
          failChange(
            `Invalid property change for "${currentName}": provide \`property_name\` and \`new_value\` (as a string).`
          );
          continue;
        }
        if (propertyName === 'name') {
          const newName = newValue.trim();
          if (!newName) {
            failChange(`Cannot rename "${currentName}" to an empty name.`);
            continue;
          }
          if (newName === currentName) continue;
          if (testsContainer.hasTestNamed(newName)) {
            failChange(
              `Cannot rename "${currentName}" to "${newName}": a test with this name already exists in ${getGameplayTestScopeDescription(
                scope
              )}.`
            );
            continue;
          }
          const oldName = currentName;
          test.setName(newName);
          currentName = newName;
          didModifyProject = true;
          onProjectItemRenamedOutsideEditor({
            kind: 'gameplay-test',
            oldName: getGameplayTestProjectItemName(scope, oldName),
            newName: getGameplayTestProjectItemName(scope, newName),
          });
          changeMessages.push(`Renamed "${oldName}" to "${newName}".`);
        } else if (propertyName === 'description') {
          test.setDescription(newValue);
          didModifyProject = true;
          changeMessages.push(`Updated the description of "${currentName}".`);
        } else if (propertyName === 'index') {
          const requestedIndex = parseInt(newValue, 10);
          if (Number.isNaN(requestedIndex)) {
            failChange(
              `Invalid index "${newValue}" for "${currentName}": provide a number (as a string).`
            );
            continue;
          }
          const newIndex = Math.max(
            0,
            Math.min(testsContainer.getTestsCount() - 1, requestedIndex)
          );
          const oldIndex = testsContainer.getTestPosition(test);
          if (newIndex !== oldIndex) {
            testsContainer.moveTest(oldIndex, newIndex);
            didModifyProject = true;
          }
          changeMessages.push(`Moved "${currentName}" to index ${newIndex}.`);
        } else {
          failChange(
            `Unknown property "${propertyName}" for "${currentName}": only 'name', 'description' and 'index' can be changed. In particular the source can NOT be changed here: test code must go through \`run_gameplay_test\` so it is executed and verified.`
          );
        }
      }
    }

    const testsCount = testsContainer.getTestsCount();
    const tests = mapFor(0, Math.min(testsCount, MAX_LISTED_TESTS), i => {
      const test = testsContainer.getTestAt(i);
      return { test_name: test.getName(), description: test.getDescription() };
    });
    if (testsCount > MAX_LISTED_TESTS) {
      changeMessages.push(
        `(Only the first ${MAX_LISTED_TESTS} of the ${testsCount} tests of the scope are listed.)`
      );
    }

    return {
      success: allChangesApplied,
      message: changeMessages.join('\n'),
      tests,
      // A partially-failed batch may still have applied some changes.
      meta: { didModifyProject },
    };
  },
  modifiesProject: true,
};
