// @flow
import MockAdapter from 'axios-mock-adapter';
import { loadAllGamesMetrics } from './AllGamesMetricsLoader';
import { client as analyticsApiClient } from '../Utils/GDevelopServices/Analytics';
import { type Game } from '../Utils/GDevelopServices/Game';
import {
  game1,
  gameRollingMetricsWithFewPlayers,
} from '../fixtures/GDevelopServicesTestData';

// Each test has its own game ids, as the loaded metrics are kept in memory.
const createGame = (
  id: string,
  cachedLastYearSessionsCount?: number
): Game => ({
  ...game1,
  id,
  gameName: `Game ${id}`,
  cachedLastYearSessionsCount,
});

const getAuthorizationHeader = async () => 'fake-authorization-header';
const load = (games: Array<Game>) =>
  loadAllGamesMetrics(getAuthorizationHeader, 'user-id', games);

describe('AllGamesMetricsLoader', () => {
  let mock;
  let failingGameIds: Array<string> = [];
  let requestedGameIds: Array<string> = [];

  beforeEach(() => {
    failingGameIds = [];
    requestedGameIds = [];
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mock = new MockAdapter(analyticsApiClient);
    mock.onGet('/game-metrics').reply(config => {
      const { gameId } = config.params;
      requestedGameIds.push(gameId);
      return failingGameIds.includes(gameId)
        ? [500, null]
        : [200, gameRollingMetricsWithFewPlayers];
    });
  });

  afterEach(() => {
    mock.restore();
    jest.restoreAllMocks();
  });

  it('returns the other games when a game fails, then only requests this one again', async () => {
    // More games than what is requested at once.
    const games = ['1', '2', '3', '4', '5', '6'].map(id =>
      createGame(`one-failing-${id}`)
    );
    failingGameIds = [games[1].id];

    const { gameMetricsOfGames, failedGames } = await load(games);
    expect(gameMetricsOfGames.map(({ game }) => game.id)).toEqual(
      [0, 2, 3, 4, 5].map(index => games[index].id)
    );
    expect(gameMetricsOfGames[0].gameMetrics).toEqual(
      gameRollingMetricsWithFewPlayers
    );
    expect(failedGames).toEqual([games[1]]);

    failingGameIds = [];
    requestedGameIds = [];
    const retriedMetrics = await load(games);
    expect(requestedGameIds).toEqual([games[1].id]);
    expect(retriedMetrics.gameMetricsOfGames).toHaveLength(6);
    expect(retriedMetrics.failedGames).toEqual([]);
  });

  it('throws when no game could be loaded', async () => {
    const games = [
      createGame('all-failing-1'),
      createGame('all-failing-2'),
      // Never played, so not requested: this is not a game that was loaded.
      createGame('all-failing-never-played', 0),
    ];
    failingGameIds = games.map(game => game.id);

    await expect(load(games)).rejects.toThrow();
    expect(requestedGameIds).toEqual([games[0].id, games[1].id]);
  });

  it('does not request the games never played', async () => {
    expect(await load([createGame('never-played', 0)])).toEqual({
      gameMetricsOfGames: [],
      failedGames: [],
    });
    expect(requestedGameIds).toEqual([]);
  });
});
