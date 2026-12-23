// @flow

import * as React from 'react';
import Grid from '@material-ui/core/Grid';
import MockAdapter from 'axios-mock-adapter';
import { action } from '@storybook/addon-actions';

import paperDecorator from '../../PaperDecorator';
import AllGamesAnalyticsWidget from '../../../GameDashboard/Widgets/AllGamesAnalyticsWidget';
import AuthenticatedUserContext from '../../../Profile/AuthenticatedUserContext';
import {
  fakeSilverAuthenticatedUser,
  game1,
  gameRollingMetricsFor364Days,
  gameRollingMetricsWithLowRetention,
  gameRollingMetricsReadyToGrow,
  gameRollingMetricsWithOnly19Days,
  gameRollingMetricsWithFewPlayers,
  gameRollingMetricsWithHoles,
} from '../../../fixtures/GDevelopServicesTestData';
import { GDevelopAnalyticsApi } from '../../../Utils/GDevelopServices/ApiConfigs';
import {
  client as analyticsApiClient,
  type GameMetrics,
} from '../../../Utils/GDevelopServices/Analytics';
import { type Game } from '../../../Utils/GDevelopServices/Game';

export default {
  title: 'GameDashboard/AllGamesAnalytics',
  component: AllGamesAnalyticsWidget,
  decorators: [paperDecorator],
};

const createGames = (
  storyName: string,
  gameNames: Array<string>
): Array<Game> =>
  // Each story has its own game ids, so that the metrics loaded by a story are not reused by another one.
  gameNames.map((gameName, index) => ({
    ...game1,
    id: `${storyName}-game-${index}`,
    gameName,
  }));

const mockGameMetrics = (gameMetricsByGameId: {
  [string]: ?Array<GameMetrics>,
}) => {
  const mock = new MockAdapter(analyticsApiClient, { delayResponse: 300 });
  mock
    .onGet(`${GDevelopAnalyticsApi.baseUrl}/game-metrics`)
    .reply(config => {
      const gameMetrics = gameMetricsByGameId[config.params.gameId];
      return gameMetrics ? [200, gameMetrics] : [404, null];
    })
    .onAny()
    .reply(config => {
      console.error(`Unexpected call to ${config.url} (${config.method})`);
      return [504, null];
    });
};

const Widget = ({ games }: {| games: ?Array<Game> |}) => (
  <AuthenticatedUserContext.Provider value={fakeSilverAuthenticatedUser}>
    <Grid container spacing={2}>
      <AllGamesAnalyticsWidget
        games={games}
        onOpenGameManager={action('onOpenGameManager')}
      />
    </Grid>
  </AuthenticatedUserContext.Provider>
);

export const SeveralGames = (): React.Node => {
  const games = createGames('several', [
    'Crazy Train Station',
    'Keep Him Alive',
    'Idiots in a Car',
    'Motley Crews',
    'Space Rush',
    'Pixel Farm',
    'Never Played Game',
  ]);
  mockGameMetrics({
    [games[0].id]: gameRollingMetricsFor364Days,
    [games[1].id]: gameRollingMetricsReadyToGrow,
    [games[2].id]: gameRollingMetricsWithLowRetention,
    [games[3].id]: gameRollingMetricsWithOnly19Days,
    [games[4].id]: gameRollingMetricsWithFewPlayers,
    [games[5].id]: gameRollingMetricsWithHoles,
  });
  return <Widget games={games} />;
};

export const OneGame = (): React.Node => {
  const games = createGames('one', ['My Great Game']);
  mockGameMetrics({ [games[0].id]: gameRollingMetricsFor364Days });
  return <Widget games={games} />;
};

export const NoPlayers = (): React.Node => {
  const games = createGames('no-players', ['My Great Game', 'My Other Game']);
  mockGameMetrics({});
  return <Widget games={games} />;
};

export const Loading = (): React.Node => <Widget games={null} />;

export const ErrorLoadingOneGame = (): React.Node => {
  const games = createGames('one-error', [
    'Crazy Train Station',
    'Keep Him Alive',
    'Idiots in a Car',
  ]);
  const mock = new MockAdapter(analyticsApiClient, { delayResponse: 300 });
  mock
    .onGet(`${GDevelopAnalyticsApi.baseUrl}/game-metrics`)
    .reply(config =>
      config.params.gameId === games[1].id
        ? [500, null]
        : [200, gameRollingMetricsFor364Days]
    );
  return <Widget games={games} />;
};

export const ErrorLoadingAnalytics = (): React.Node => {
  const games = createGames('error', ['My Great Game']);
  const mock = new MockAdapter(analyticsApiClient);
  mock
    .onGet(`${GDevelopAnalyticsApi.baseUrl}/game-metrics`)
    .reply(500)
    .onAny()
    .reply(config => {
      console.error(`Unexpected call to ${config.url} (${config.method})`);
      return [504, null];
    });
  return <Widget games={games} />;
};
