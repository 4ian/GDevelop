// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import { type MessageDescriptor } from '../Utils/i18n/MessageDescriptor.flow';
import { type ServiceOperationEffect } from '../Utils/GDevelopServices/ServiceOperations';
import {
  type ShowConfirmDialogOptions,
  type ShowYesNoCancelDialogOptions,
} from '../UI/Alert/AlertContext';
import Paper from '../UI/Paper';
import Text from '../UI/Text';

const MAX_VALUE_LENGTH = 200;

const styles = {
  paper: { padding: 12, marginBottom: 8 },
  values: {
    display: 'grid',
    gridTemplateColumns: 'max-content 1fr',
    columnGap: 16,
    rowGap: 6,
    marginTop: 10,
    overflowWrap: 'anywhere',
  },
};

/** "updateGame" or "publicWebBuildId" as words: "Update game". */
const getWords = (camelCaseName: string): string => {
  const words = camelCaseName.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
};

const renderValue = (value: any): React.Node => {
  if (value === true) return <Trans>Yes</Trans>;
  if (value === false) return <Trans>No</Trans>;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > MAX_VALUE_LENGTH
    ? `${text.slice(0, MAX_VALUE_LENGTH)}…`
    : text;
};

/**
 * What an agent asks to do with an operation of the GDevelop services, shown
 * to the user before they allow it: the action, the game, and each value.
 * The values are written by the agent: they are shown as plain text.
 */
export const ServiceOperationConfirmationDetails = ({
  operationId,
  parameters,
  openedProject,
}: {|
  // Like "games.updateGame".
  operationId: string,
  parameters: { [string]: any },
  openedProject: ?gdProject,
|}): React.Node => {
  const { gameId, userId, ...otherParameters } = parameters;
  const gameName =
    !gameId || typeof gameId !== 'string'
      ? null
      : openedProject && openedProject.getProjectUuid() === gameId
      ? openedProject.getName()
      : gameId;
  const operationName = operationId.split('.').pop() || '';
  const names = Object.keys(otherParameters);

  return (
    <Paper background="light" variant="outlined" style={styles.paper}>
      <Text size="sub-title" noMargin>
        {getWords(operationName)}
      </Text>
      {(gameName || names.length > 0) && (
        <div style={styles.values}>
          {gameName && (
            <>
              <Text size="body-small" color="secondary" noMargin>
                <Trans>Game</Trans>
              </Text>
              <Text size="body-small" noMargin>
                {gameName}
              </Text>
            </>
          )}
          {names.map(name => (
            <React.Fragment key={name}>
              <Text size="body-small" color="secondary" noMargin>
                {getWords(name)}
              </Text>
              <Text
                size="body-small"
                noMargin
                allowBrowserAutoTranslate={false}
              >
                {renderValue(otherParameters[name])}
              </Text>
            </React.Fragment>
          ))}
        </div>
      )}
    </Paper>
  );
};

/** Why the user is asked before the operation is called. */
export const getServiceOperationEffectMessage = (
  effect: ServiceOperationEffect
): MessageDescriptor =>
  effect === 'publish'
    ? t`Other people will be able to see the result.`
    : effect === 'spend'
    ? t`This uses your credits or the quota of your plan.`
    : t`This can't be undone.`;

/**
 * Asks the user one confirmation at a time: the editor shows a single
 * confirmation dialog, and a second one asked meanwhile (by a script calling
 * operations together, or by another agent) would replace the first, which
 * would never be answered.
 */
export const makeConfirmationQueue = (): ((
  ask: () => Promise<boolean>
) => Promise<boolean>) => {
  let lastAnswer: Promise<boolean> = Promise.resolve(false);
  return ask => {
    lastAnswer = lastAnswer.then(ask, ask);
    return lastAnswer;
  };
};

/**
 * Given by the AI of GDevelop, whose permissions are chosen by the user in
 * its chat. An external agent gives none: asking its user is its own job.
 */
export type UserConfirmation = {|
  title: MessageDescriptor,
  // The user chose not to be asked, for the project or for the chat.
  getIsAllowedWithoutAsking: () => boolean,
  onAllowedForChat: () => void,
|};

/**
 * Asks the user to allow what an agent wants to do, unless they chose not to
 * be asked. `isAlwaysAsked` is for what uses credits or loses unsaved work.
 */
export const confirmWithUser = async ({
  userConfirmation,
  isAlwaysAsked,
  header,
  message,
  confirmButtonLabel,
  showConfirmation,
  showYesNoCancel,
}: {|
  userConfirmation: ?UserConfirmation,
  isAlwaysAsked: boolean,
  header?: React.Node,
  message: MessageDescriptor,
  confirmButtonLabel: MessageDescriptor,
  showConfirmation: ShowConfirmDialogOptions => Promise<boolean>,
  // Answers 0 (yes), 1 (no) or 2 (cancel).
  showYesNoCancel: ShowYesNoCancelDialogOptions => Promise<number>,
|}): Promise<boolean> => {
  if (!userConfirmation) return true;
  const { title } = userConfirmation;
  if (isAlwaysAsked) {
    return showConfirmation({ title, header, message, confirmButtonLabel });
  }
  if (userConfirmation.getIsAllowedWithoutAsking()) return true;

  const answer = await showYesNoCancel({
    title,
    header,
    message,
    yesButtonLabel: confirmButtonLabel,
    noButtonLabel: t`Allow for this chat`,
  });
  if (answer === 1) userConfirmation.onAllowedForChat();
  return answer === 0 || answer === 1;
};
