// @flow
import { t } from '@lingui/macro';
import {
  makeConfirmationQueue,
  confirmWithUser,
} from './ServiceOperationConfirmation';

const makeFakeConfirmation = ({
  isAllowedWithoutAsking,
  yesNoCancelAnswer,
}: {|
  isAllowedWithoutAsking: boolean,
  yesNoCancelAnswer: number,
|}) => {
  const showConfirmation: JestMockFn<any, any> = jest.fn(async () => false);
  const showYesNoCancel: JestMockFn<any, any> = jest.fn(
    async () => yesNoCancelAnswer
  );
  const onAllowedForChat: JestMockFn<any, any> = jest.fn();
  const confirm = ({ isAlwaysAsked }: {| isAlwaysAsked: boolean |}) =>
    confirmWithUser({
      userConfirmation: {
        title: t`Allow the AI to do this?`,
        getIsAllowedWithoutAsking: () => isAllowedWithoutAsking,
        onAllowedForChat,
      },
      isAlwaysAsked,
      message: t`Other people will be able to see the result.`,
      confirmButtonLabel: t`Allow`,
      showConfirmation,
      showYesNoCancel,
    });
  return { confirm, showConfirmation, showYesNoCancel, onAllowedForChat };
};

describe('confirmWithUser', () => {
  it('does not ask when the user chose not to be asked', async () => {
    const { confirm, showYesNoCancel } = makeFakeConfirmation({
      isAllowedWithoutAsking: true,
      yesNoCancelAnswer: 2,
    });

    expect(await confirm({ isAlwaysAsked: false })).toBe(true);
    expect(showYesNoCancel).not.toHaveBeenCalled();
  });

  it('still asks what is always asked, without offering to allow the chat', async () => {
    const { confirm, showConfirmation, showYesNoCancel } = makeFakeConfirmation(
      { isAllowedWithoutAsking: true, yesNoCancelAnswer: 0 }
    );

    expect(await confirm({ isAlwaysAsked: true })).toBe(false);
    expect(showConfirmation).toHaveBeenCalledTimes(1);
    expect(showYesNoCancel).not.toHaveBeenCalled();
  });

  it('allows and remembers the chat when the user allows for the chat', async () => {
    const { confirm, onAllowedForChat } = makeFakeConfirmation({
      isAllowedWithoutAsking: false,
      yesNoCancelAnswer: 1,
    });

    expect(await confirm({ isAlwaysAsked: false })).toBe(true);
    expect(onAllowedForChat).toHaveBeenCalledTimes(1);
  });

  it('refuses when the user cancels', async () => {
    const { confirm, onAllowedForChat } = makeFakeConfirmation({
      isAllowedWithoutAsking: false,
      yesNoCancelAnswer: 2,
    });

    expect(await confirm({ isAlwaysAsked: false })).toBe(false);
    expect(onAllowedForChat).not.toHaveBeenCalled();
  });
});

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
