// @flow
import * as React from 'react';
import { t } from '@lingui/macro';
import { type MessageDescriptor } from '../../Utils/i18n/MessageDescriptor.flow';
import { extractGDevelopApiErrorStatusAndCode } from '../../Utils/GDevelopServices/Errors';
import useAlertDialog from '../../UI/Alert/useAlertDialog';

const errorMessageByCode: { [string]: MessageDescriptor } = {
  'shared-counter/already-exists': t`A counter with this name already exists.`,
  'shared-counter/too-many': t`The game has the maximum number of counters. Delete one to create another.`,
};

/**
 * Runs the changes asked by the creator one at a time, and tells them when one
 * could not be done. `runAction` returns false in this case.
 */
const useOnlineDataAction = (): {|
  isRunningAction: boolean,
  runAction: (action: () => Promise<void>) => Promise<boolean>,
|} => {
  const [isRunningAction, setIsRunningAction] = React.useState(false);
  const { showAlert } = useAlertDialog();

  const runAction = React.useCallback(
    async (action: () => Promise<void>) => {
      setIsRunningAction(true);
      try {
        await action();
        return true;
      } catch (error) {
        console.error('An error occurred while changing online data:', error);
        const statusAndCode = extractGDevelopApiErrorStatusAndCode(error);
        const code = statusAndCode && statusAndCode.code;
        await showAlert({
          title: t`This could not be done`,
          message:
            (code && errorMessageByCode[code]) ||
            t`Verify your internet connection or try again later.`,
        });
        return false;
      } finally {
        setIsRunningAction(false);
      }
    },
    [showAlert]
  );

  return { isRunningAction, runAction };
};

export default useOnlineDataAction;
