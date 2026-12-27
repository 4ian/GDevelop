// @flow
import { makeConfirmationQueue } from './ServiceOperationConfirmation';

describe('makeConfirmationQueue', () => {
  it('asks a second confirmation only once the first is answered', async () => {
    const askInTurn = makeConfirmationQueue();
    const asked = [];
    let answerFirst = (answer: boolean) => {};

    const firstAnswer = askInTurn(() => {
      asked.push('first');
      return new Promise(resolve => {
        answerFirst = resolve;
      });
    });
    const secondAnswer = askInTurn(async () => {
      asked.push('second');
      return false;
    });
    await Promise.resolve();
    expect(asked).toEqual(['first']);

    answerFirst(true);
    expect(await firstAnswer).toBe(true);
    expect(await secondAnswer).toBe(false);
    expect(asked).toEqual(['first', 'second']);
  });
});
