// @flow

import * as React from 'react';
import { action } from '@storybook/addon-actions';
import { I18n } from '@lingui/react';

import GameFeedback from '../../../../GameDashboard/Feedbacks/GameFeedback';

import {
  commentProcessed,
  commentUnprocessed,
  completeWebBuild,
  fakeSilverAuthenticatedUser,
  game1,
} from '../../../../fixtures/GDevelopServicesTestData';
import MockAdapter from 'axios-mock-adapter';
import { client as playApiAxiosClient } from '../../../../Utils/GDevelopServices/Play';
import { client as buildApiAxiosClient } from '../../../../Utils/GDevelopServices/Build';
import { getPaperDecorator } from '../../../PaperDecorator';

export default {
  title: 'GameDashboard/Feedback/GameFeedback',
  component: GameFeedback,
  // $FlowFixMe[cannot-resolve-name]
  decorators: [(getPaperDecorator('medium'): StoryDecorator)],
};

const mockFeedbackApis = (commentsStatus: number, comments: mixed) => {
  const onUnexpectedCall = (config: {| url: string, method: string |}) => {
    console.error(`Unexpected call to ${config.url} (${config.method})`);
    return [504, null];
  };
  new MockAdapter(playApiAxiosClient)
    .onGet(`/game/${game1.id}/comment`)
    .reply(commentsStatus, comments)
    .onAny()
    .reply(onUnexpectedCall);
  new MockAdapter(buildApiAxiosClient)
    .onGet('/build')
    .reply(200, [completeWebBuild])
    .onAny()
    .reply(onUnexpectedCall);
};

export const DefaultGameFeedback = (): React.Node => {
  mockFeedbackApis(200, [commentProcessed, commentUnprocessed]);
  return (
    <I18n>
      {({ i18n }) => (
        <GameFeedback
          i18n={i18n}
          authenticatedUser={fakeSilverAuthenticatedUser}
          game={game1}
          onManageNotifications={action('onManageNotifications')}
        />
      )}
    </I18n>
  );
};

export const GameFeedbackOneSolvedComment = (): React.Node => {
  mockFeedbackApis(200, [commentProcessed]);
  return (
    <I18n>
      {({ i18n }) => (
        <GameFeedback
          i18n={i18n}
          authenticatedUser={fakeSilverAuthenticatedUser}
          game={game1}
          onManageNotifications={action('onManageNotifications')}
        />
      )}
    </I18n>
  );
};

export const GameFeedbackWithError = (): React.Node => {
  mockFeedbackApis(500, 'Internal server error');
  return (
    <I18n>
      {({ i18n }) => (
        <GameFeedback
          i18n={i18n}
          authenticatedUser={fakeSilverAuthenticatedUser}
          game={game1}
          onManageNotifications={action('onManageNotifications')}
        />
      )}
    </I18n>
  );
};

export const GameFeedbackEmpty = (): React.Node => {
  mockFeedbackApis(200, []);
  return (
    <I18n>
      {({ i18n }) => (
        <GameFeedback
          i18n={i18n}
          authenticatedUser={fakeSilverAuthenticatedUser}
          game={game1}
          onManageNotifications={action('onManageNotifications')}
        />
      )}
    </I18n>
  );
};
