// @flow
import { type EditorFunctionGenericOutput } from '..';
import { NON_SCRIPTABLE_FUNCTION_NAMES } from './NonScriptableFunctionNames';
import { findClosestNames, simplifyName } from '../NameMatching';
import {
  addLocationToMessage,
  locateSyntaxError,
  type ScriptErrorLocation,
} from './ScriptErrorLocation';

/**
 * Runs an AI-written JavaScript script whose editor functions are exposed as
 * plain async functions, replacing N tool calls (N LLM round trips) by one.
 * Mirrors `EditorFunctionCallRunner.processEditorFunctionCalls`: calls run
 * strictly sequentially (calls made together, as with `Promise.all`, wait for
 * each other) and the script stops at the first failure, with everything
 * executed before it left applied and reported.
 *
 * `evaluateScript`'s shadowing of the browser globals is hygiene, NOT a
 * security boundary: the script comes from our own backend LLM and can do no
 * more than that LLM already can through individual tool calls. Swap it for a
 * Worker / QuickJS-WASM sandbox if third-party prompts ever run here.
 */

export type ExposedScriptFunction = {|
  name: string,
  /** Same contract as `EditorFunction.launchFunction`, already bound to the project and collaborators. */
  launch: (args: any) => Promise<EditorFunctionGenericOutput>,
  modifiesProject: boolean,
  /** `name({ argument, optional_argument? })`, to say how to call it in an error. */
  signature?: string,
|};

export type ScriptFunctionCallRecord = {|
  functionName: string,
  args: any,
  success: boolean,
  output: any,
  didModifyProject?: true,
|};

export type ScriptExecutionError = {|
  message: string,
  /** 1-based line number in the script source, when it could be extracted. */
  lineNumber: number | null,
  /** The name of the last editor function called before the error, if any. */
  lastCalledFunctionName: string | null,
|};

export type ScriptExecutionResult = {|
  success: boolean,
  functionCallRecords: Array<ScriptFunctionCallRecord>,
  consoleLogs: Array<string>,
  returnValue: any,
  error: ScriptExecutionError | null,
  /**
   * Scene names created by calls made inside the script (accumulated from each
   * call's `meta.newSceneNames`), so the caller can auto-open them like a
   * standalone `create_scene` tool call does.
   */
  newSceneNames: Array<string>,
  /** Same for the external layouts created by calls made inside the script. */
  newExternalLayoutNames: Array<string>,
|};

/**
 * Thrown internally to stop the script at the first failed function call.
 * The failed call is already recorded, so it must not be reported twice.
 */
class FunctionCallFailedError extends Error {
  functionName: string;

  constructor(functionName: string, message: string) {
    super(message);
    this.name = 'FunctionCallFailedError';
    this.functionName = functionName;
  }
}

/**
 * Globals shadowed inside the evaluated script, so honest code only reaches
 * the exposed functions, `console` and the JavaScript builtins.
 */
const shadowedGlobalNames = [
  'window',
  'self',
  'globalThis',
  'global',
  'document',
  'navigator',
  'location',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'Worker',
  'importScripts',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  // Note: `eval` cannot be shadowed (it is not a valid strict-mode parameter
  // name) — acceptable, as this shadowing is hygiene, not a security boundary.
  'require',
  'process',
  'module',
  'exports',
];

/**
 * The number of lines added before the script source in the function body
 * built by `evaluateScript` — used to map error line numbers back to the
 * script source. Checked by tests, so it cannot silently drift.
 */
// `function anonymous(...params\n) {\n` = 2 lines, then `"use strict";`
// and `return (async () => {` = 2 more lines before the script source.
const SCRIPT_SOURCE_LINE_OFFSET = 4;

/**
 * Extracts the 1-based line number of an error in the script source,
 * from a V8-style stack trace (Chrome, Electron, Node). Returns null when
 * it cannot be determined (other engines, native frames...).
 */
const extractScriptLocation = (error: Error): ScriptErrorLocation | null => {
  const stack = error.stack;
  if (!stack) return null;

  // The evaluated function frames appear as `<anonymous>:line:column`
  // (or `eval at ...` in some engines). Take the first such frame.
  const match = stack.match(/<anonymous>:(\d+):(\d+)/);
  if (!match) return null;

  const rawLineNumber = parseInt(match[1], 10);
  if (Number.isNaN(rawLineNumber)) return null;

  const lineNumber = rawLineNumber - SCRIPT_SOURCE_LINE_OFFSET;
  return lineNumber >= 1
    ? { lineNumber, columnNumber: parseInt(match[2], 10) }
    : null;
};

/**
 * Extracts the name of the missing identifier from a `ReferenceError`, or null
 * for any other error. V8 (Chrome, Electron, Node) says "X is not defined",
 * JavaScriptCore says "Can't find variable: X".
 */
const extractUndefinedName = (error: Error): string | null => {
  if (error.name !== 'ReferenceError') return null;
  const message = error.message || '';
  const match =
    /^(\w+) is not defined$/.exec(message) ||
    /^Can't find variable: (\w+)$/.exec(message);
  return match ? match[1] : null;
};

const getSignature = (exposedFunction: ExposedScriptFunction): string =>
  exposedFunction.signature || `${exposedFunction.name}({ ... })`;

// The two functions of the scene properties are named differently: the name of
// one with the ending of the other is the most frequent wrong name.
const FUNCTION_NAME_ALIASES: { [string]: string } = {
  inspect_scene_properties_layers_effects_groups:
    'inspect_scene_properties_layers_effects',
};

/**
 * The exposed function that a name which is not one can only mean: the same
 * name but for the case and separators, or the only function whose name
 * starts with it (`change_scene_properties_layers_effects` for
 * `change_scene_properties_layers_effects_groups`). A name that starts with
 * the name of a function is not it: `create_scene_events` is not `create_scene`.
 */
const findFunctionMeantBy = (
  name: string,
  exposedFunctions: Array<ExposedScriptFunction>
): ExposedScriptFunction | null => {
  const simplifiedName = simplifyName(FUNCTION_NAME_ALIASES[name] || name);
  // Short names are the variables of the script, not attempts at a function.
  if (simplifiedName.length < 8) return null;
  const sameNameFunctions = exposedFunctions.filter(
    exposedFunction => simplifyName(exposedFunction.name) === simplifiedName
  );
  if (sameNameFunctions.length === 1) return sameNameFunctions[0];
  const sameStartFunctions = exposedFunctions.filter(exposedFunction =>
    simplifyName(exposedFunction.name).startsWith(simplifiedName)
  );
  return sameStartFunctions.length === 1 ? sameStartFunctions[0] : null;
};

const isValidParameterName = (name: string): boolean => {
  try {
    // eslint-disable-next-line no-new-func
    new Function(name, '"use strict";');
    return true;
  } catch (error) {
    return false;
  }
};

/**
 * The names used in a script that are not a function, each with the function
 * it can only mean. Defining a name the script declares itself, or never
 * calls, changes nothing: its own declaration comes first.
 */
const findFunctionAliases = (
  jsCode: string,
  exposedFunctions: Array<ExposedScriptFunction>
): Map<string, ExposedScriptFunction> => {
  const exposedFunctionNames = new Set(
    exposedFunctions.map(({ name }) => name)
  );
  const aliases = new Map<string, ExposedScriptFunction>();
  new Set(jsCode.match(/[A-Za-z_$][\w$]*/g) || []).forEach(name => {
    if (
      exposedFunctionNames.has(name) ||
      NON_SCRIPTABLE_FUNCTION_NAMES.has(name) ||
      shadowedGlobalNames.includes(name)
    )
      return;
    const meantFunction = findFunctionMeantBy(name, exposedFunctions);
    if (meantFunction && isValidParameterName(name))
      aliases.set(name, meantFunction);
  });
  return aliases;
};

/**
 * The causes seen in the failure reports, each of which the agent can correct
 * on the next turn once named: calling one of its own tools from inside a
 * script, a function name which does not exist, and an object shorthand with
 * no variable of that name.
 */
const buildUndefinedNameMessage = ({
  undefinedName,
  exposedFunctions,
}: {|
  undefinedName: string,
  exposedFunctions: Array<ExposedScriptFunction>,
|}): string => {
  const availableFunctions = `Functions available inside a script: ${exposedFunctions
    .map(({ name }) => name)
    .join(', ')}.`;
  if (NON_SCRIPTABLE_FUNCTION_NAMES.has(undefinedName)) {
    return (
      `"${undefinedName}" is a tool, not a function available inside a script: ` +
      'call it directly as a tool call, outside of any script. ' +
      availableFunctions
    );
  }
  const closestNames = findClosestNames(
    exposedFunctions.map(({ name }) => name),
    undefinedName,
    3
  );
  if (closestNames.length > 0) {
    return `"${undefinedName}" is not a function available inside a script. Did you mean: ${exposedFunctions
      .filter(({ name }) => closestNames.includes(name))
      .map(getSignature)
      .join(' or ')}?`;
  }
  return (
    `"${undefinedName}" is not defined — check for a typo, or for an object ` +
    'shorthand used without a variable of that name (write ' +
    `\`{ ${undefinedName}: someValue }\`). ${availableFunctions}`
  );
};

/**
 * Formats a value logged by the script, so it's readable in the report
 * given back to the agent.
 */
const formatLoggedValue = (value: any): string => {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch (error) {
    return String(value);
  }
};

/**
 * Compiles the script source as the body of an async function, with the
 * exposed functions and `console` in scope and the browser globals shadowed.
 * Throws a `SyntaxError` for a script that can not be parsed.
 */
const compileScript = ({
  jsCode,
  scopedNames,
}: {|
  jsCode: string,
  scopedNames: Array<string>,
|}): ((...scopedArguments: Array<any>) => Promise<any>) => {
  const parameterNames = [...scopedNames, ...shadowedGlobalNames];

  // Keep in sync with SCRIPT_SOURCE_LINE_OFFSET: the script source must
  // start at line `SCRIPT_SOURCE_LINE_OFFSET + 1` of the built function.
  const functionBody = [
    '"use strict";',
    'return (async () => {',
    jsCode,
    '})();',
  ].join('\n');

  // eslint-disable-next-line no-new-func
  const scriptFunction: any = new Function(
    // $FlowFixMe[incompatible-type] - the Function constructor accepts parameter names then the body.
    ...[...parameterNames, functionBody]
  );
  return scriptFunction;
};

const getSyntaxErrorMessage = (
  jsCode: string,
  scopedNames: Array<string>
): string | null => {
  try {
    compileScript({ jsCode, scopedNames });
    return null;
  } catch (error) {
    return error.message || null;
  }
};

const evaluateScript = ({
  jsCode,
  scopedValues,
}: {|
  jsCode: string,
  scopedValues: { [string]: any },
|}): Promise<any> => {
  const scopedNames = Object.keys(scopedValues);
  const scriptFunction = compileScript({ jsCode, scopedNames });
  const scopedArguments = scopedNames.map(name => scopedValues[name]);

  // Promise.resolve so that a synchronously thrown error is also converted
  // into a rejected promise by the caller's try/catch on await.
  return Promise.resolve(scriptFunction(...scopedArguments));
};

export const executeScript = async ({
  jsCode,
  exposedFunctions,
  maxFunctionCallsCount,
}: {|
  jsCode: string,
  exposedFunctions: Array<ExposedScriptFunction>,
  /** A safety net against runaway loops making editor function calls. */
  maxFunctionCallsCount?: number,
|}): Promise<ScriptExecutionResult> => {
  const functionCallRecords: Array<ScriptFunctionCallRecord> = [];
  const consoleLogs: Array<string> = [];
  const newSceneNames: Array<string> = [];
  const newExternalLayoutNames: Array<string> = [];
  const maxCallsCount = maxFunctionCallsCount || 600;

  let lastCalledFunctionName: string | null = null;
  // Editor functions run one at a time: a call made while another one runs
  // (`Promise.all`, a forgotten `await`) waits for it.
  let lastCall: Promise<void> = Promise.resolve();
  let failedCallsCount = 0;
  let failedCallLocation: ScriptErrorLocation | null = null;
  let isScriptEnded = false;

  const scopedValues: { [string]: any } = {};
  for (const exposedFunction of exposedFunctions) {
    const { name, launch, modifiesProject } = exposedFunction;
    // The closures intentionally share the run-scoped state above to enforce
    // sequential execution across all exposed functions (covered by
    // ScriptRunner.spec.js).
    // eslint-disable-next-line no-loop-func
    const runCall = async (
      args: any,
      callLocation: ScriptErrorLocation | null
    ) => {
      if (functionCallRecords.length >= maxCallsCount) {
        throw new Error(
          `The script made more than ${maxCallsCount} function calls — it was stopped. ` +
            'Split the work into smaller scripts.'
        );
      }

      lastCalledFunctionName = name;
      try {
        const result = await launch(args);
        const { success, meta, ...output } = result;
        // Accumulate scene names created by this call so the caller can
        // auto-open them (a standalone create_scene tool call does this via
        // meta.newSceneNames; a script must not lose it).
        if (meta && Array.isArray(meta.newSceneNames)) {
          newSceneNames.push(...meta.newSceneNames);
        }
        if (meta && Array.isArray(meta.newExternalLayoutNames)) {
          newExternalLayoutNames.push(...meta.newExternalLayoutNames);
        }
        functionCallRecords.push({
          functionName: name,
          args,
          success: !!success,
          output,
          didModifyProject: modifiesProject && success ? true : undefined,
        });
        if (!success) {
          throw new FunctionCallFailedError(
            name,
            `Function "${name}" failed: ${output.message ||
              'no error message given'}. The script was stopped (everything executed before is applied).`
          );
        }
        return { success, ...output };
      } catch (error) {
        failedCallsCount++;
        failedCallLocation = callLocation;
        if (error instanceof FunctionCallFailedError) throw error;

        // A thrown error (bug, invalid arguments...) is recorded like
        // `processEditorFunctionCalls` records it: as a failed call.
        functionCallRecords.push({
          functionName: name,
          args,
          success: false,
          output: { message: error.message || 'Unknown error' },
        });
        throw new FunctionCallFailedError(
          name,
          `Function "${name}" failed: ${error.message || 'Unknown error'}. ` +
            'The script was stopped (everything executed before is applied).'
        );
      }
    };

    // eslint-disable-next-line no-loop-func
    scopedValues[name] = (args: any) => {
      // The stack of the call, read now: after the wait, it is not the one of
      // the script anymore.
      const callLocation = extractScriptLocation(new Error());
      const failedCallsCountAtCall = failedCallsCount;
      const call = lastCall.then(() => {
        // A script stops at its first failure: the calls made together with
        // the failed one, and those of a script that has ended, do not run.
        if (isScriptEnded || failedCallsCount !== failedCallsCountAtCall) {
          throw new Error(
            `"${name}" was not run: ${
              isScriptEnded
                ? 'the script stopped before it started'
                : 'a call made before it failed'
            }.`
          );
        }
        return runCall(args, callLocation);
      });
      // Also what makes a call that is never awaited not an unhandled rejection.
      lastCall = call.then(() => {}, () => {});
      return call;
    };
  }

  // A name that is not a function but can only mean one of them calls it:
  // the record of the call gives the real name.
  findFunctionAliases(jsCode, exposedFunctions).forEach(
    (exposedFunction, aliasName) => {
      scopedValues[aliasName] = scopedValues[exposedFunction.name];
    }
  );

  // Agents regularly write `await functions.create_scene(...)`, assuming the
  // exposed functions live in a namespace. Give them one, bound to the very
  // same wrappers, instead of failing the script on a `ReferenceError`.
  const namespacedFunctions = { ...scopedValues };
  scopedValues.functions = new Proxy(namespacedFunctions, {
    get: (target, propertyName) => {
      if (typeof propertyName !== 'string' || propertyName in target)
        return target[propertyName];
      const meantFunction = findFunctionMeantBy(propertyName, exposedFunctions);
      if (meantFunction) return target[meantFunction.name];
      // Only a name written like the functions is an attempt at one
      // (`then` and `toJSON` are read by `await` and `JSON.stringify`).
      if (!/^[a-z0-9]+(_[a-z0-9]+)+$/.test(propertyName)) return undefined;
      // Same report as for this name called without the namespace.
      throw new ReferenceError(`${propertyName} is not defined`);
    },
  });

  scopedValues.console = {
    log: (...values: Array<any>) => {
      consoleLogs.push(values.map(formatLoggedValue).join(' '));
    },
    info: (...values: Array<any>) => {
      consoleLogs.push(values.map(formatLoggedValue).join(' '));
    },
    warn: (...values: Array<any>) => {
      consoleLogs.push('[warning] ' + values.map(formatLoggedValue).join(' '));
    },
    error: (...values: Array<any>) => {
      consoleLogs.push('[error] ' + values.map(formatLoggedValue).join(' '));
    },
  };

  try {
    const returnValue = await evaluateScript({ jsCode, scopedValues });
    // The calls that the script did not `await` run before its result is
    // given: they would else change the project after it is reported.
    let awaitedCall;
    do {
      awaitedCall = lastCall;
      await awaitedCall;
    } while (awaitedCall !== lastCall);
    isScriptEnded = true;
    return {
      success: true,
      functionCallRecords,
      consoleLogs,
      returnValue: returnValue === undefined ? null : returnValue,
      error: null,
      newSceneNames,
      newExternalLayoutNames,
    };
  } catch (error) {
    isScriptEnded = true;
    const isFunctionCallFailure = error instanceof FunctionCallFailedError;
    const undefinedName = isFunctionCallFailure
      ? null
      : extractUndefinedName(error);
    const message = undefinedName
      ? buildUndefinedNameMessage({ undefinedName, exposedFunctions })
      : error.message || 'Unknown error';
    const isSyntaxError = error.name === 'SyntaxError';
    const scopedNames = Object.keys(scopedValues);
    // For a failed function call, the useful location is the call itself.
    const location = isFunctionCallFailure
      ? failedCallLocation
      : isSyntaxError
      ? locateSyntaxError({
          jsCode,
          syntaxErrorMessage: error.message,
          getSyntaxErrorMessage: scriptSource =>
            getSyntaxErrorMessage(scriptSource, scopedNames),
        })
      : extractScriptLocation(error);
    return {
      success: false,
      functionCallRecords,
      consoleLogs,
      returnValue: null,
      error: {
        message: isFunctionCallFailure
          ? message
          : addLocationToMessage({
              // The name of the error tells a script that could not be read
              // from one that stopped while running.
              message: isSyntaxError ? `SyntaxError: ${message}` : message,
              jsCode,
              location,
            }) +
            (isSyntaxError && !location
              ? ' (a bracket, a parenthesis or a quote is not closed, or is closed too many times).'
              : ''),
        lineNumber: location ? location.lineNumber : null,
        lastCalledFunctionName,
      },
      newSceneNames,
      newExternalLayoutNames,
    };
  }
};
