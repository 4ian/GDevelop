// @flow
import {
  executeScript,
  type ExposedScriptFunction,
  type ScriptFunctionCallRecord,
  type ScriptExecutionResult,
  type ScriptExecutionError,
} from './ScriptRunner';
import { type EditorFunctionGenericOutput } from '..';
import { isNoOpConsideredSuccess } from '../IsNoOpConsideredSuccess';

// The runner is deliberately independent from `gd` and from the real editor
// functions: it only needs functions following the `launchFunction` contract.
// This lets these tests run with fakes, like the runner will be wired to the
// real `editorFunctions` registry later.

const makeFakeFunction = ({
  name,
  modifiesProject,
  launch,
}: {|
  name: string,
  modifiesProject?: boolean,
  // Fakes return arbitrary output fields, like the real tools do.
  launch?: (args: any) => Promise<Object>,
|}): ExposedScriptFunction => ({
  name,
  modifiesProject: !!modifiesProject,
  launch: (args: any): Promise<EditorFunctionGenericOutput> => {
    const launchOrDefault =
      launch ||
      (async (ignoredArgs: any) => ({
        success: true,
        message: `${name} done`,
      }));
    // Fake outputs carry arbitrary fields, like the real tools outputs.
    return (launchOrDefault(args): any);
  },
});

const getErrorOrThrow = (
  result: ScriptExecutionResult
): ScriptExecutionError => {
  const { error } = result;
  if (!error) throw new Error('Expected the script to have an error.');
  return error;
};

describe('executeScript', () => {
  it('runs a script calling several functions sequentially and reports everything', async () => {
    const calls: Array<{ name: string, args: any }> = [];
    const createScene = makeFakeFunction({
      name: 'create_scene',
      modifiesProject: true,
      launch: async args => {
        calls.push({ name: 'create_scene', args });
        return { success: true, message: 'Scene created.' };
      },
    });
    const inspectVariables = makeFakeFunction({
      name: 'inspect_variables',
      launch: async args => {
        calls.push({ name: 'inspect_variables', args });
        return {
          success: true,
          variables: [{ name: 'Score', value: 42 }],
        };
      },
    });

    const result = await executeScript({
      jsCode: [
        `const inspection = await inspect_variables({ scene_name: 'Level' });`,
        `console.log('Found variables:', inspection.variables.length);`,
        `for (let i = 0; i < 2; i++) {`,
        `  await create_scene({ scene_name: 'Level' + i });`,
        `}`,
        `return inspection.variables[0].value;`,
      ].join('\n'),
      exposedFunctions: [createScene, inspectVariables],
    });

    expect(result.success).toBe(true);
    expect(result.returnValue).toBe(42);
    expect(result.consoleLogs).toEqual(['Found variables: 1']);
    expect(result.error).toBe(null);
    expect(calls).toEqual([
      { name: 'inspect_variables', args: { scene_name: 'Level' } },
      { name: 'create_scene', args: { scene_name: 'Level0' } },
      { name: 'create_scene', args: { scene_name: 'Level1' } },
    ]);
    expect(
      result.functionCallRecords.map(
        (record: ScriptFunctionCallRecord) => record.functionName
      )
    ).toEqual(['inspect_variables', 'create_scene', 'create_scene']);
    expect(result.functionCallRecords[1].didModifyProject).toBe(true);
    expect(result.functionCallRecords[0].didModifyProject).toBeUndefined();
  });

  it('stops at the first function call returning success: false, keeping previous results', async () => {
    let secondFunctionCalled = false;
    const failing = makeFakeFunction({
      name: 'failing_function',
      launch: async () => ({
        success: false,
        message: 'Object not found.',
      }),
    });
    const neverReached = makeFakeFunction({
      name: 'never_reached',
      launch: async () => {
        secondFunctionCalled = true;
        return { success: true };
      },
    });
    const working = makeFakeFunction({ name: 'working_function' });

    const result = await executeScript({
      jsCode: [
        `await working_function({});`,
        `await failing_function({ object_name: 'Ghost' });`,
        `await never_reached({});`,
      ].join('\n'),
      exposedFunctions: [failing, neverReached, working],
    });

    expect(result.success).toBe(false);
    expect(secondFunctionCalled).toBe(false);
    expect(result.functionCallRecords).toHaveLength(2);
    expect(result.functionCallRecords[0].success).toBe(true);
    expect(result.functionCallRecords[1]).toEqual({
      functionName: 'failing_function',
      args: { object_name: 'Ghost' },
      success: false,
      output: { message: 'Object not found.' },
      didModifyProject: undefined,
    });
    const error = getErrorOrThrow(result);
    expect(error.message).toContain('failing_function');
    expect(error.message).toContain('Object not found.');
    expect(error.lastCalledFunctionName).toBe('failing_function');
  });

  it('records a thrown error in a function as a failed call and stops the script', async () => {
    const throwing = makeFakeFunction({
      name: 'throwing_function',
      launch: async () => {
        throw new Error('Missing required argument scene_name.');
      },
    });

    const result = await executeScript({
      jsCode: `await throwing_function({});`,
      exposedFunctions: [throwing],
    });

    expect(result.success).toBe(false);
    expect(result.functionCallRecords).toHaveLength(1);
    expect(result.functionCallRecords[0].success).toBe(false);
    expect(result.functionCallRecords[0].output.message).toBe(
      'Missing required argument scene_name.'
    );
  });

  it('reports the line number of a script error (not tied to a function call)', async () => {
    const result = await executeScript({
      jsCode: [
        `const value = 1;`,
        `console.log('before the error');`,
        `null.someProperty; // line 3`,
      ].join('\n'),
      exposedFunctions: [],
    });

    expect(result.success).toBe(false);
    expect(result.consoleLogs).toEqual(['before the error']);
    const error = getErrorOrThrow(result);
    expect(error.lineNumber).toBe(3);
    expect(error.lastCalledFunctionName).toBe(null);
  });

  it('also exposes the functions under a `functions` namespace', async () => {
    const calls: Array<string> = [];
    const createScene = makeFakeFunction({
      name: 'create_scene',
      modifiesProject: true,
      launch: async args => {
        calls.push(args.scene_name);
        return { success: true, message: 'Scene created.' };
      },
    });

    const result = await executeScript({
      jsCode: [
        `await functions.create_scene({ scene_name: 'Namespaced' });`,
        `await create_scene({ scene_name: 'Direct' });`,
      ].join('\n'),
      exposedFunctions: [createScene],
    });

    expect(result.error).toBe(null);
    expect(result.success).toBe(true);
    expect(calls).toEqual(['Namespaced', 'Direct']);
    // Both call styles are recorded identically.
    expect(
      result.functionCallRecords.map(record => record.functionName)
    ).toEqual(['create_scene', 'create_scene']);
  });

  it('explains that a tool called inside a script is not a script function', async () => {
    const createScene = makeFakeFunction({
      name: 'create_scene',
      modifiesProject: true,
    });

    const result = await executeScript({
      // `search_docs` is a server-side tool: it stays a plain tool call.
      jsCode: [
        `await create_scene({ scene_name: 'Level' });`,
        `const docs = await search_docs({ query: 'platformer' });`,
      ].join('\n'),
      exposedFunctions: [createScene],
    });

    expect(result.success).toBe(false);
    const error = getErrorOrThrow(result);
    expect(error.message).toContain(
      '"search_docs" is a tool, not a function available inside a script'
    );
    expect(error.message).toContain('outside of any script');
    expect(error.message).toContain(
      "Functions available inside a script: create_scene. At line 2, column 14: `const docs = await search_docs({ query: 'platformer' });`"
    );
    // The calls made before the error stay reported, and applied.
    expect(result.functionCallRecords).toHaveLength(1);
    expect(result.functionCallRecords[0].functionName).toBe('create_scene');
  });

  it('lists the available functions when the script uses an unknown name', async () => {
    const createScene = makeFakeFunction({ name: 'create_scene' });

    const result = await executeScript({
      jsCode: `await create_scene({ sceneName });`,
      exposedFunctions: [createScene],
    });

    expect(result.success).toBe(false);
    const error = getErrorOrThrow(result);
    expect(error.message).toContain('"sceneName" is not defined');
    expect(error.message).toContain('object shorthand');
    expect(error.message).toContain(
      'Functions available inside a script: create_scene.'
    );
    expect(error.lineNumber).toBe(1);
  });

  it('gives the closest functions, with how to call them, for a misspelled function name', async () => {
    const result = await executeScript({
      jsCode: `await put_instances({ object_name: 'Player' });`,
      exposedFunctions: [
        {
          ...makeFakeFunction({ name: 'put_2d_instances' }),
          signature: 'put_2d_instances({ object_name, brush_kind? })',
        },
        makeFakeFunction({ name: 'put_3d_instances' }),
        makeFakeFunction({ name: 'create_scene' }),
      ],
    });

    expect(getErrorOrThrow(result).message).toBe(
      '"put_instances" is not a function available inside a script. Did you mean: put_2d_instances({ object_name, brush_kind? }) or put_3d_instances({ ... })? At line 1, column 1: `await put_instances({ object_name: \'Player\' });`'
    );
  });

  it('calls the only function that a name which is not one can mean', async () => {
    const result = await executeScript({
      jsCode: [
        // The real names are these, without and with `_groups`.
        `await change_scene_properties_layers_effects({});`,
        `await functions.inspect_scene_properties_layers_effects_groups({});`,
        `console.log(functions);`,
        `await inspectVariables({});`,
      ].join('\n'),
      exposedFunctions: [
        makeFakeFunction({
          name: 'change_scene_properties_layers_effects_groups',
        }),
        makeFakeFunction({ name: 'inspect_scene_properties_layers_effects' }),
        makeFakeFunction({ name: 'inspect_variables' }),
      ],
    });

    expect(result.success).toBe(true);
    expect(
      result.functionCallRecords.map(record => record.functionName)
    ).toEqual([
      'change_scene_properties_layers_effects_groups',
      'inspect_scene_properties_layers_effects',
      'inspect_variables',
    ]);
  });

  it('does not guess a function for a name that several functions start with', async () => {
    const result = await executeScript({
      jsCode: `await functions.change_object({});`,
      exposedFunctions: [
        makeFakeFunction({ name: 'change_object_property' }),
        makeFakeFunction({ name: 'change_object_properties_effects' }),
      ],
    });

    expect(result.success).toBe(false);
    expect(result.functionCallRecords).toEqual([]);
    expect(getErrorOrThrow(result).message).toContain('Did you mean');
  });

  it('gives the line, the column and the source line of a syntax error', async () => {
    const result = await executeScript({
      jsCode: [
        `const position = { x: 1, y: 2 };`,
        `await create_scene({ scene_name: 'Level', });`,
        `await create_scene({ scene_name: 'Menu' ));`,
        `return position;`,
      ].join('\n'),
      exposedFunctions: [makeFakeFunction({ name: 'create_scene' })],
    });

    const error = getErrorOrThrow(result);
    expect(error.message).toBe(
      "SyntaxError: Unexpected token ')'. At line 3, column 41: `await create_scene({ scene_name: 'Menu' ));`"
    );
    expect(error.lineNumber).toBe(3);
    expect(result.functionCallRecords).toEqual([]);
  });

  it('says that something is not closed for a syntax error on the end of the script', async () => {
    const result = await executeScript({
      jsCode: [`if (true) {`, `  await create_scene({});`].join('\n'),
      exposedFunctions: [makeFakeFunction({ name: 'create_scene' })],
    });

    const error = getErrorOrThrow(result);
    expect(error.message).toContain('SyntaxError: ');
    expect(error.message).toContain('is not closed');
    expect(error.lineNumber).toBe(null);
  });

  it('gives the source line of a runtime error', async () => {
    const result = await executeScript({
      jsCode: [`const scenes = undefined;`, `return scenes.length;`].join('\n'),
      exposedFunctions: [],
    });

    const error = getErrorOrThrow(result);
    expect(error.message).toBe(
      "Cannot read properties of undefined (reading 'length'). At line 2, column 15: `return scenes.length;`"
    );
    expect(error.lineNumber).toBe(2);
  });

  it('gives the line of the call of a function that failed', async () => {
    const result = await executeScript({
      jsCode: [
        `await create_scene({ scene_name: 'Level' });`,
        ``,
        `await failing_function({});`,
      ].join('\n'),
      exposedFunctions: [
        makeFakeFunction({ name: 'create_scene' }),
        makeFakeFunction({
          name: 'failing_function',
          launch: async () => ({ success: false, message: 'No.' }),
        }),
      ],
    });

    expect(getErrorOrThrow(result).lineNumber).toBe(3);
  });

  it('reports syntax errors without crashing', async () => {
    const result = await executeScript({
      jsCode: `const oops = {;`,
      exposedFunctions: [],
    });

    expect(result.success).toBe(false);
    const error = getErrorOrThrow(result);
    expect(error.message.length).toBeGreaterThan(0);
  });

  it('runs one after the other the calls made together (missing await, Promise.all)', async () => {
    const events: Array<string> = [];
    const slow = makeFakeFunction({
      name: 'slow_function',
      launch: async args => {
        events.push(`start ${args.id}`);
        await new Promise(resolve => setTimeout(resolve, 10));
        events.push(`end ${args.id}`);
        return { success: true, id: args.id };
      },
    });

    const result = await executeScript({
      jsCode: [
        `const first = slow_function({ id: 1 }); // no await`,
        `const others = await Promise.all([2, 3].map(id => slow_function({ id })));`,
        `return [(await first).id, ...others.map(other => other.id)];`,
      ].join('\n'),
      exposedFunctions: [slow],
    });

    expect(result.success).toBe(true);
    expect(result.returnValue).toEqual([1, 2, 3]);
    expect(events).toEqual([
      'start 1',
      'end 1',
      'start 2',
      'end 2',
      'start 3',
      'end 3',
    ]);
  });

  it('does not run the calls made together with a call that failed', async () => {
    const calledIds: Array<number> = [];
    const mayFail = makeFakeFunction({
      name: 'may_fail',
      modifiesProject: true,
      launch: async args => {
        calledIds.push(args.id);
        return args.id === 2
          ? { success: false, message: 'No.' }
          : { success: true };
      },
    });

    const result = await executeScript({
      jsCode: `await Promise.all([1, 2, 3, 4].map(id => may_fail({ id })));`,
      exposedFunctions: [mayFail],
    });
    // Let a call wrongly left waiting start, if any.
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(result.success).toBe(false);
    expect(getErrorOrThrow(result).message).toContain(
      'Function "may_fail" failed: No.'
    );
    expect(calledIds).toEqual([1, 2]);
  });

  it('runs the calls that were not awaited before giving the result', async () => {
    const result = await executeScript({
      jsCode: [1, 2].map(id => `slow_function({ id: ${id} });`).join('\n'),
      exposedFunctions: [
        makeFakeFunction({
          name: 'slow_function',
          launch: async () => {
            await new Promise(resolve => setTimeout(resolve, 5));
            return { success: true };
          },
        }),
      ],
    });

    expect(result.success).toBe(true);
    expect(result.functionCallRecords.map(record => record.args)).toEqual([
      { id: 1 },
      { id: 2 },
    ]);
  });

  it('does not take a name that starts with the name of a function for it', async () => {
    const result = await executeScript({
      jsCode: `await create_scene_events({ scene_name: 'Level' });`,
      exposedFunctions: [makeFakeFunction({ name: 'create_scene' })],
    });

    expect(result.functionCallRecords).toEqual([]);
    expect(getErrorOrThrow(result).message).toContain(
      'Did you mean: create_scene({ ... })?'
    );
  });

  it('stops runaway loops after the maximum number of function calls', async () => {
    const counting = makeFakeFunction({ name: 'counting_function' });

    const result = await executeScript({
      jsCode: [`while (true) {`, `  await counting_function({});`, `}`].join(
        '\n'
      ),
      exposedFunctions: [counting],
      maxFunctionCallsCount: 5,
    });

    expect(result.success).toBe(false);
    expect(result.functionCallRecords).toHaveLength(5);
    const error = getErrorOrThrow(result);
    expect(error.message).toContain('5');
  });

  it('shadows the browser globals inside the script', async () => {
    const result = await executeScript({
      jsCode: [
        `return {`,
        `  windowType: typeof window,`,
        `  documentType: typeof document,`,
        `  fetchType: typeof fetch,`,
        `  processType: typeof process,`,
        `};`,
      ].join('\n'),
      exposedFunctions: [],
    });

    expect(result.success).toBe(true);
    expect(result.returnValue).toEqual({
      windowType: 'undefined',
      documentType: 'undefined',
      fetchType: 'undefined',
      processType: 'undefined',
    });
  });

  it('captures console logs of all levels, formatting objects', async () => {
    const result = await executeScript({
      jsCode: [
        `console.log('a string', { key: 'value' }, 42);`,
        `console.warn('careful');`,
        `console.error('failed');`,
      ].join('\n'),
      exposedFunctions: [],
    });

    expect(result.success).toBe(true);
    expect(result.consoleLogs).toEqual([
      'a string {"key":"value"} 42',
      '[warning] careful',
      '[error] failed',
    ]);
  });

  it('gives the function result back to the script, so it can branch on it', async () => {
    const inspect = makeFakeFunction({
      name: 'inspect_something',
      launch: async () => ({
        success: true,
        instances: [{ id: 'instance-1' }, { id: 'instance-2' }],
      }),
    });
    const act = makeFakeFunction({
      name: 'act_on_instance',
      modifiesProject: true,
    });

    const result = await executeScript({
      jsCode: [
        `const inspection = await inspect_something({});`,
        `for (const instance of inspection.instances) {`,
        `  await act_on_instance({ id: instance.id });`,
        `}`,
        `return inspection.instances.length;`,
      ].join('\n'),
      exposedFunctions: [inspect, act],
    });

    expect(result.success).toBe(true);
    expect(result.returnValue).toBe(2);
    expect(result.functionCallRecords).toHaveLength(3);
    expect(result.functionCallRecords[1].args).toEqual({ id: 'instance-1' });
    expect(result.functionCallRecords[2].args).toEqual({ id: 'instance-2' });
  });

  // A no-op call (requested state == current state) is a success from v12, so a
  // script must survive it; before v12 it is still a failure that stops the
  // script. The editor function makes this decision via isNoOpConsideredSuccess
  // (see EditorFunctions/index.js put_2d/put_3d_instances) — here we model that
  // outcome and check the runner reacts correctly to each shape.
  describe('idempotent no-op call', () => {
    const noOpMessage =
      'Matched 1 existing instance but the requested values are identical to their current ones, so nothing changed.';
    const makeNoOpAwareFunction = (toolsVersion: ?string) =>
      makeFakeFunction({
        name: 'put_2d_instances',
        modifiesProject: true,
        launch: async () =>
          isNoOpConsideredSuccess(toolsVersion)
            ? { success: true, message: noOpMessage, nothingChanged: true }
            : { success: false, message: noOpMessage },
      });

    it('lets the script continue past a no-op on v12 (nothingChanged in the record)', async () => {
      const afterCalls: Array<number> = [];
      const afterFunction = makeFakeFunction({
        name: 'add_or_edit_variable',
        modifiesProject: true,
        launch: async () => {
          afterCalls.push(1);
          return { success: true, message: 'Variable declared.' };
        },
      });

      const result = await executeScript({
        jsCode: [
          `await put_2d_instances({});`,
          `await add_or_edit_variable({});`,
        ].join('\n'),
        exposedFunctions: [makeNoOpAwareFunction('v12'), afterFunction],
      });

      expect(result.success).toBe(true);
      expect(result.error).toBeNull();
      // The call AFTER the no-op ran: the no-op did not stop the script.
      expect(afterCalls).toHaveLength(1);
      expect(result.functionCallRecords).toHaveLength(2);
      expect(result.functionCallRecords[0].success).toBe(true);
      // The monitorable flag is preserved in the record's output.
      expect(result.functionCallRecords[0].output.nothingChanged).toBe(true);
    });

    it('stops the script at a no-op before v12 (regression)', async () => {
      const afterCalls: Array<number> = [];
      const afterFunction = makeFakeFunction({
        name: 'add_or_edit_variable',
        modifiesProject: true,
        launch: async () => {
          afterCalls.push(1);
          return { success: true, message: 'Variable declared.' };
        },
      });

      const result = await executeScript({
        jsCode: [
          `await put_2d_instances({});`,
          `await add_or_edit_variable({});`,
        ].join('\n'),
        exposedFunctions: [makeNoOpAwareFunction('v11'), afterFunction],
      });

      expect(result.success).toBe(false);
      // The script stopped at the failed no-op: the later call never ran.
      expect(afterCalls).toHaveLength(0);
      expect(result.functionCallRecords).toHaveLength(1);
      expect(result.functionCallRecords[0].success).toBe(false);
    });
  });
});
