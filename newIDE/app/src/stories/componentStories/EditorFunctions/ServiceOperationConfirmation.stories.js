// @flow
import * as React from 'react';
import { t } from '@lingui/macro';
import { action } from '@storybook/addon-actions';
import paperDecorator from '../../PaperDecorator';
import ConfirmDialog from '../../../UI/Alert/ConfirmDialog';
import {
  ServiceOperationConfirmationDetails,
  getServiceOperationEffectMessage,
} from '../../../EditorFunctions/ServiceOperationConfirmation';
import { type ServiceOperationEffect } from '../../../Utils/GDevelopServices/ServiceOperations';

export default {
  title: 'EditorFunctions/ServiceOperationConfirmation',
  component: ServiceOperationConfirmationDetails,
  decorators: [paperDecorator],
};

const renderDialog = ({
  operationId,
  parameters,
  effect,
}: {|
  operationId: string,
  parameters: { [string]: any },
  effect: ServiceOperationEffect,
|}) => (
  <ConfirmDialog
    open
    level="info"
    title={t`Allow the AI to do this?`}
    header={
      <ServiceOperationConfirmationDetails
        operationId={operationId}
        parameters={parameters}
        openedProject={null}
      />
    }
    message={getServiceOperationEffectMessage(effect)}
    confirmButtonLabel={t`Allow`}
    onConfirm={action('onConfirm')}
    onDismiss={action('onDismiss')}
  />
);

export const Publish = (): React.Node =>
  renderDialog({
    operationId: 'games.updateGame',
    parameters: { gameId: 'Colorful Match 3 Puzzle', discoverable: true },
    effect: 'publish',
  });

export const Destructive = (): React.Node =>
  renderDialog({
    operationId: 'leaderboards.deleteLeaderboard',
    parameters: {
      gameId: 'Colorful Match 3 Puzzle',
      leaderboardId: '489165zad49-a8ad6-4a984-dcz8da-hjqn983qh0',
    },
    effect: 'destructive',
  });

export const ManyValues = (): React.Node =>
  renderDialog({
    operationId: 'leaderboards.updateLeaderboard',
    parameters: {
      gameId: 'Colorful Match 3 Puzzle',
      leaderboardId: '489165zad49-a8ad6-4a984-dcz8da-hjqn983qh0',
      name: 'Best lap times of the week, for all the tracks of the game',
      sort: 'ASC',
      extremeAllowedScore: 60,
      customizationSettings: {
        scoreTitle: 'Lap',
        scoreFormatting: {
          type: 'time',
          biggestUnit: 'minute',
          smallestUnit: 'millisecond',
        },
      },
    },
    effect: 'destructive',
  });
