// @flow
import { t } from '@lingui/macro';
import { type MessageDescriptor } from '../Utils/i18n/MessageDescriptor.flow';
import {
  type ServiceOperation,
  type ServiceOperationEffect,
} from '../Utils/GDevelopServices/ServiceOperations';

/**
 * What the user reads before allowing an agent to call an operation of the
 * GDevelop services: what it does, on which game, with which values, and
 * why it is asked.
 */
export const getServiceOperationConfirmationMessage = ({
  serviceOperation,
  parameters,
  effect,
  openedProject,
}: {|
  serviceOperation: ServiceOperation,
  parameters: { [string]: any },
  effect: ServiceOperationEffect,
  openedProject: ?gdProject,
|}): MessageDescriptor => {
  const { gameId, ...otherParameters } = parameters;
  const game =
    !gameId || typeof gameId !== 'string'
      ? '-'
      : openedProject && openedProject.getProjectUuid() === gameId
      ? openedProject.getName()
      : gameId;
  // Written by the agent and shown as Markdown: kept as plain text.
  const values = JSON.stringify(otherParameters)
    .replace(/`/g, "'")
    .slice(0, 400);
  const summary = serviceOperation.summary;

  if (effect === 'publish') {
    return t`The AI asks to: ${summary}

Game: ${game}

Values: \`${values}\`

Other people will be able to see the result.`;
  }
  if (effect === 'spend') {
    return t`The AI asks to: ${summary}

Game: ${game}

Values: \`${values}\`

This uses your credits or the quota of your plan.`;
  }
  return t`The AI asks to: ${summary}

Game: ${game}

Values: \`${values}\`

This can't be undone.`;
};
