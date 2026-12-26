// @flow
import { getAllGamesAnalytics } from './AllGamesAnalyticsEvaluator';
import { type GameMetrics } from '../Utils/GDevelopServices/Analytics';
import { type Game } from '../Utils/GDevelopServices/Game';
import { game1 } from '../fixtures/GDevelopServicesTestData';

const todayDate = new Date('2026-11-20T10:00:00Z');

const createGame = (id: string): Game => ({
  ...game1,
  id,
  gameName: `Game ${id}`,
});

const createFakeGameMetrics = (
  date: string,
  playersCount: number,
  newPlayersCount: number
): GameMetrics => ({
  date,
  sessions: {
    d0Sessions: playersCount * 2,
    d0SessionsDurationTotal: playersCount * 120,
  },
  players: {
    d0Players: playersCount,
    d0NewPlayers: newPlayersCount,
    d0PlayersBelow60s: 0,
    d0PlayersBelow180s: 0,
    d0PlayersBelow300s: 0,
    d0PlayersBelow600s: playersCount,
    d0PlayersBelow900s: playersCount,
  },
  retention: null,
});

describe('AllGamesAnalyticsEvaluator', () => {
  describe('getAllGamesAnalytics', () => {
    it('returns empty analytics when there are no games', () => {
      const analytics = getAllGamesAnalytics([], 'week', { todayDate });

      expect(analytics.summary.playersCount).toBe(0);
      expect(analytics.summary.playedDurationPerPlayerInSeconds).toBe(null);
      expect(analytics.previousSummary).toBe(null);
      expect(analytics.games).toEqual([]);
      expect(analytics.groups).toEqual([]);
      expect(analytics.overTime).toEqual([]);
    });

    it('adds the metrics of the games, day by day', () => {
      const analytics = getAllGamesAnalytics(
        [
          {
            game: createGame('a'),
            gameMetrics: [
              createFakeGameMetrics('2026-11-19', 30, 20),
              createFakeGameMetrics('2026-11-20', 40, 10),
            ],
          },
          {
            game: createGame('b'),
            gameMetrics: [createFakeGameMetrics('2026-11-20', 10, 5)],
          },
          // A game never played is left out of the games and of the chart.
          { game: createGame('c'), gameMetrics: null },
        ],
        'week',
        { todayDate }
      );

      expect(analytics.summary).toEqual({
        playersCount: 80,
        newPlayersCount: 35,
        sessionsCount: 160,
        playedDurationPerPlayerInSeconds: 120,
      });
      expect(analytics.games.map(game => game.gameId)).toEqual(['a', 'b']);
      expect(analytics.groups.map(group => group.gameId)).toEqual(['a', 'b']);
      expect(analytics.overTime).toHaveLength(7);
      expect(analytics.overTime[5].playersCounts).toEqual([30, 0]);
      expect(analytics.overTime[6].playersCounts).toEqual([40, 10]);
      expect(analytics.overTime[6].totalPlayersCount).toBe(50);
    });

    it('compares with the previous period', () => {
      const analytics = getAllGamesAnalytics(
        [
          {
            game: createGame('a'),
            gameMetrics: [
              // 7 days before: the previous week.
              createFakeGameMetrics('2026-11-13', 50, 50),
              createFakeGameMetrics('2026-11-20', 100, 50),
            ],
          },
          {
            // Not played the previous week: no trend for this game.
            game: createGame('b'),
            gameMetrics: [createFakeGameMetrics('2026-11-20', 10, 10)],
          },
        ],
        'week',
        { todayDate }
      );

      const { previousSummary } = analytics;
      expect(previousSummary && previousSummary.playersCount).toBe(50);
      expect(analytics.games[0].playersTrendPercent).toBe(100);
      expect(analytics.games[1].playersTrendPercent).toBe(null);
    });

    it('does not compare the year with the previous one', () => {
      const analytics = getAllGamesAnalytics(
        [
          {
            game: createGame('a'),
            gameMetrics: [createFakeGameMetrics('2026-11-20', 100, 50)],
          },
        ],
        'year',
        { todayDate }
      );

      expect(analytics.previousSummary).toBe(null);
      expect(analytics.games[0].playersTrendPercent).toBe(null);
    });

    it('groups the least played games together', () => {
      const gameIds = ['a', 'b', 'c', 'd', 'e', 'f'];
      const analytics = getAllGamesAnalytics(
        gameIds.map((gameId, index) => ({
          game: createGame(gameId),
          gameMetrics: [
            createFakeGameMetrics('2026-11-20', 60 - index * 10, 0),
          ],
        })),
        'week',
        { todayDate }
      );

      expect(analytics.games).toHaveLength(6);
      expect(analytics.groups.map(group => group.gameId)).toEqual([
        'a',
        'b',
        'c',
        'd',
        null,
      ]);
      expect(analytics.groups[4].gamesCount).toBe(2);
      // The 2 other games: 20 + 10 players.
      expect(analytics.overTime[6].playersCounts).toEqual([60, 50, 40, 30, 30]);
    });

    it('shows a game apart rather than a group of only one game', () => {
      const gameIds = ['a', 'b', 'c', 'd', 'e'];
      const analytics = getAllGamesAnalytics(
        gameIds.map((gameId, index) => ({
          game: createGame(gameId),
          gameMetrics: [
            createFakeGameMetrics('2026-11-20', 50 - index * 10, 0),
          ],
        })),
        'week',
        { todayDate }
      );

      expect(analytics.groups.map(group => group.gameId)).toEqual(gameIds);
    });
  });
});
