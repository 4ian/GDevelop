// @flow
import { editorFunctionsWithoutProject } from './index';
import { makeFakeLaunchFunctionOptionsWithoutProject } from './TestHelpers';
import { delay } from '../Utils/Delay';

const runServicesScript = (
  jsCode: string,
  callService: (args: any) => Promise<any>
) =>
  editorFunctionsWithoutProject.run_services_script.launchFunction({
    ...makeFakeLaunchFunctionOptionsWithoutProject(),
    args: { title: 'Fake script', js_code: jsCode },
    serviceFunctions: {
      searchServices: async () => ({ success: true }),
      callService,
    },
  });

describe('run_services_script', () => {
  it('runs many calls together, a few at a time, and gives their results in the order of the calls', async () => {
    let runningCallsCount = 0;
    let maxRunningCallsCount = 0;
    const callService = async ({ parameters }: any) => {
      runningCallsCount++;
      maxRunningCallsCount = Math.max(maxRunningCallsCount, runningCallsCount);
      // The first calls are the last to answer.
      await delay(parameters.index < 8 ? 20 : 1);
      runningCallsCount--;
      return parameters.index === 3
        ? { success: false, message: 'Not found.' }
        : { success: true, result: { index: parameters.index } };
    };

    const output = await runServicesScript(
      `const calls = [];
      for (let index = 0; index < 30; index++) {
        calls.push({ operation: 'games.getGame', parameters: { index } });
      }
      const { result, message } = await call_services({ calls });
      console.log(message);
      return result.map(output => (output.success ? output.result.index : output.message));`,
      callService
    );

    expect(output.success).toBe(true);
    expect(maxRunningCallsCount).toBe(8);
    expect(output.returnValue).toEqual([
      0,
      1,
      2,
      'Not found.',
      ...Array.from({ length: 26 }, (_, index) => index + 4),
    ]);
    expect(output.consoleLogs).toEqual([
      '1 of the 30 calls failed: their `success` is false and their `message` tells why.',
    ]);
    expect(output.functionCallRecords).toHaveLength(1);
  });

  it('runs fewer calls together after one which got no answer, until the end of the script', async () => {
    let runningCallsCount = 0;
    const runningCallsCounts = [];
    const callService = async ({ parameters }: any) => {
      runningCallsCount++;
      runningCallsCounts[parameters.index] = runningCallsCount;
      await delay(5);
      runningCallsCount--;
      return parameters.index === 0
        ? {
            success: false,
            message: 'The call could not be made (Network Error). Try again.',
          }
        : { success: true, result: {} };
    };

    const output = await runServicesScript(
      `const makeCalls = from => Array.from({ length: 20 }, (_, index) => ({ operation: 'games.getGame', parameters: { index: from + index } }));
      await call_services({ calls: makeCalls(0) });
      await call_services({ calls: makeCalls(20) });`,
      callService
    );

    expect(output.success).toBe(true);
    expect(Math.max(...runningCallsCounts.slice(0, 8))).toBe(8);
    // The calls started while the first ones were ending are not counted.
    expect(Math.max(...runningCallsCounts.slice(11))).toBe(3);
  });

  it('lists only the first calls of a script making many, and tells what of its logs is not given', async () => {
    const output = await runServicesScript(
      `for (let index = 0; index < 150; index++) {
        const { result } = await call_service({ operation: 'games.getGame', parameters: { index } });
        console.log(result.name);
      }`,
      async ({ parameters }: any) => ({
        success: true,
        result: { name: `Game ${parameters.index}` },
      })
    );

    expect(output.success).toBe(true);
    expect(output.functionCallRecords).toHaveLength(20);
    expect(output.consoleLogs).toHaveLength(101);
    expect(output.message).toBe(
      'The script logged 150 lines (1090 characters): only the first 100 are given. Running the same script again gives the same: log less (a count, the items answering the question only, their name instead of the whole item). The script made 150 calls: only the first 20 and the failed ones are listed.'
    );
  });

  it('tells that the value returned by a script is cut, for a text or a value which cannot be read too', async () => {
    const cutOutput = await runServicesScript(
      `return 'a'.repeat(9000);`,
      async () => ({ success: true })
    );
    expect(cutOutput.message).toBe(
      'The value returned by the script is cut (9002 characters): return less (a count, the items answering the question only, with the fields needed only).'
    );

    const cyclicOutput = await runServicesScript(
      `const value = {}; value.itself = value; return value;`,
      async () => ({ success: true })
    );
    expect(cyclicOutput.success).toBe(true);
    expect(cyclicOutput.message).toBeUndefined();
  });

  it('gives no message for a script whose output is given whole', async () => {
    const output = await runServicesScript(
      `const { result } = await call_service({ operation: 'games.listGames' });
      return result.length;`,
      async () => ({ success: true, result: [{}, {}] })
    );

    expect(output).toEqual({
      success: true,
      functionCallRecords: [
        {
          functionName: 'call_service',
          args: { operation: 'games.listGames' },
          success: true,
          output: {},
        },
      ],
      consoleLogs: [],
      returnValue: 2,
      error: null,
    });
  });
});
