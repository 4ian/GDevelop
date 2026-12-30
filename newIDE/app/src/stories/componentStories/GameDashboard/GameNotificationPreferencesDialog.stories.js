// @flow
import * as React from 'react';
import { action } from '@storybook/addon-actions';
import MockAdapter from 'axios-mock-adapter';
import GameNotificationPreferencesDialog from '../../../GameDashboard/GameNotificationPreferencesDialog';
import AuthenticatedUserContext from '../../../Profile/AuthenticatedUserContext';
import { client } from '../../../Utils/GDevelopServices/Notification';
import {
  fakeSilverAuthenticatedUser,
  game1,
} from '../../../fixtures/GDevelopServicesTestData';

export default {
  title: 'GameDashboard/GameNotificationPreferencesDialog',
  component: GameNotificationPreferencesDialog,
};

const mockNotificationPreferencesApi = (acceptsRequests: boolean) => {
  let email = {
    'game-feedback': true,
    'game-comment': false,
    'game-comment-reply': true,
  };
  const getNotificationPreferences = () => ({
    userId: 'user-id',
    scopeType: 'game',
    scopeId: game1.id,
    email,
  });
  const mock = new MockAdapter(client, { delayResponse: 500 });
  const url = `/notification-preferences/game/${game1.id}`;
  if (!acceptsRequests) {
    mock.onAny().reply(500);
    return;
  }
  mock.onGet(url).reply(() => [200, getNotificationPreferences()]);
  mock.onPatch(url).reply(config => {
    email = { ...email, ...JSON.parse(config.data).email };
    return [200, getNotificationPreferences()];
  });
};

export const Default = (): React.Node => {
  mockNotificationPreferencesApi(true);
  return (
    <AuthenticatedUserContext.Provider value={fakeSilverAuthenticatedUser}>
      <GameNotificationPreferencesDialog
        game={{ ...game1, acceptsGameComments: true }}
        onClose={action('onClose')}
      />
    </AuthenticatedUserContext.Provider>
  );
};

export const FeedbackTurnedOff = (): React.Node => {
  mockNotificationPreferencesApi(true);
  return (
    <AuthenticatedUserContext.Provider value={fakeSilverAuthenticatedUser}>
      <GameNotificationPreferencesDialog
        game={{ ...game1, acceptsGameComments: false }}
        onClose={action('onClose')}
      />
    </AuthenticatedUserContext.Provider>
  );
};

export const Errored = (): React.Node => {
  mockNotificationPreferencesApi(false);
  return (
    <AuthenticatedUserContext.Provider value={fakeSilverAuthenticatedUser}>
      <GameNotificationPreferencesDialog
        game={{ ...game1, acceptsGameComments: true }}
        onClose={action('onClose')}
      />
    </AuthenticatedUserContext.Provider>
  );
};
