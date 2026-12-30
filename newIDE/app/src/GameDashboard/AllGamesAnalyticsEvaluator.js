// @flow
import { type GameMetrics } from '../Utils/GDevelopServices/Analytics';
import { type Game } from '../Utils/GDevelopServices/Game';
import {
  getGameAnalytics,
  type GameAnalyticsPeriod,
} from './GameAnalyticsEvaluator';

/** The games shown on their own in the chart: the others are grouped together. */
export const maxGamesShownApartCount = 4;

export type GameMetricsOfGame = {|
  game: Game,
  /** Null when the game has no metrics (never played). */
  gameMetrics: ?Array<GameMetrics>,
|};

export type AllGamesAnalyticsSummary = {|
  /** Sum of the players of each game: a player of 2 games is counted twice. */
  playersCount: number,
  newPlayersCount: number,
  sessionsCount: number,
  /** Mean over the games where it is known, weighted by their players. */
  playedDurationPerPlayerInSeconds: number | null,
|};

export type AllGamesAnalyticsGame = {|
  gameId: string,
  gameName: string,
  playersCount: number,
  sessionsCount: number,
  /** Null when the previous period can't be compared, or had no players. */
  playersTrendPercent: number | null,
|};

export type AllGamesAnalyticsGroup = {|
  /** Null for the group of the other games. */
  gameId: string | null,
  gameName: string,
  /** Number of games in the group: more than 1 only for the other games. */
  gamesCount: number,
|};

export type AllGamesAnalyticsOverTimePoint = {|
  label: string,
  fullLabel: string,
  totalPlayersCount: number,
  /** The players of each group, in the order of the groups. */
  playersCounts: Array<number>,
|};

export type AllGamesAnalytics = {|
  summary: AllGamesAnalyticsSummary,
  /** Null when the previous period can't be compared, or had no players. */
  previousSummary: AllGamesAnalyticsSummary | null,
  /** The games having players during the period, the most played first. */
  games: Array<AllGamesAnalyticsGame>,
  /** The groups stacked in the chart: the most played games, then the others. */
  groups: Array<AllGamesAnalyticsGroup>,
  overTime: Array<AllGamesAnalyticsOverTimePoint>,
|};

const getPercentChange = (current: number, previous: number): number | null =>
  previous > 0 ? (100 * (current - previous)) / previous : null;

/**
 * Sums the analytics of all the games of a user, for the given period.
 * Each game is evaluated as in its own dashboard, then the results are added.
 */
export const getAllGamesAnalytics = (
  gameMetricsOfGames: Array<GameMetricsOfGame>,
  period: GameAnalyticsPeriod,
  { todayDate }: {| todayDate?: Date |} = {}
): AllGamesAnalytics => {
  // The same day for all the games, so that the points of their charts match.
  const evaluationDate = todayDate || new Date();
  const canCompareWithPreviousPeriod = period !== 'year';

  const evaluatedGames = gameMetricsOfGames.map(({ game, gameMetrics }) => ({
    game,
    analytics: getGameAnalytics(gameMetrics, period, {
      todayDate: evaluationDate,
    }),
  }));

  const summary: AllGamesAnalyticsSummary = {
    playersCount: 0,
    newPlayersCount: 0,
    sessionsCount: 0,
    playedDurationPerPlayerInSeconds: null,
  };
  const previousSummary: AllGamesAnalyticsSummary = {
    playersCount: 0,
    newPlayersCount: 0,
    sessionsCount: 0,
    playedDurationPerPlayerInSeconds: null,
  };
  let playedDurationInSeconds = 0;
  let playersWithDurationCount = 0;
  let previousPlayedDurationInSeconds = 0;
  let previousPlayersWithDurationCount = 0;

  const games: Array<AllGamesAnalyticsGame> = [];
  evaluatedGames.forEach(({ game, analytics }) => {
    const gameSummary = analytics.summary;
    summary.playersCount += gameSummary.playersCount;
    summary.newPlayersCount += gameSummary.newPlayersCount;
    summary.sessionsCount += gameSummary.sessionsCount;
    if (gameSummary.playedDurationPerPlayerInSeconds !== null) {
      playedDurationInSeconds +=
        gameSummary.playedDurationPerPlayerInSeconds * gameSummary.playersCount;
      playersWithDurationCount += gameSummary.playersCount;
    }

    const gamePreviousSummary = analytics.previousSummary;
    if (gamePreviousSummary) {
      previousSummary.playersCount += gamePreviousSummary.playersCount;
      previousSummary.newPlayersCount += gamePreviousSummary.newPlayersCount;
      previousSummary.sessionsCount += gamePreviousSummary.sessionsCount;
      if (gamePreviousSummary.playedDurationPerPlayerInSeconds !== null) {
        previousPlayedDurationInSeconds +=
          gamePreviousSummary.playedDurationPerPlayerInSeconds *
          gamePreviousSummary.playersCount;
        previousPlayersWithDurationCount += gamePreviousSummary.playersCount;
      }
    }

    if (gameSummary.playersCount > 0 || gameSummary.sessionsCount > 0) {
      games.push({
        gameId: game.id,
        gameName: game.gameName,
        playersCount: gameSummary.playersCount,
        sessionsCount: gameSummary.sessionsCount,
        playersTrendPercent: canCompareWithPreviousPeriod
          ? getPercentChange(
              gameSummary.playersCount,
              gamePreviousSummary ? gamePreviousSummary.playersCount : 0
            )
          : null,
      });
    }
  });
  summary.playedDurationPerPlayerInSeconds =
    playersWithDurationCount > 0
      ? playedDurationInSeconds / playersWithDurationCount
      : null;
  previousSummary.playedDurationPerPlayerInSeconds =
    previousPlayersWithDurationCount > 0
      ? previousPlayedDurationInSeconds / previousPlayersWithDurationCount
      : null;

  games.sort(
    (gameA, gameB) =>
      gameB.playersCount - gameA.playersCount ||
      gameB.sessionsCount - gameA.sessionsCount
  );

  // When only one game would be left in the other games, it is shown on its own.
  const gamesShownApart =
    games.length <= maxGamesShownApartCount + 1
      ? games
      : games.slice(0, maxGamesShownApartCount);
  const otherGamesCount = games.length - gamesShownApart.length;
  const groups: Array<AllGamesAnalyticsGroup> = gamesShownApart.map(game => ({
    gameId: game.gameId,
    gameName: game.gameName,
    gamesCount: 1,
  }));
  if (otherGamesCount > 0) {
    groups.push({ gameId: null, gameName: '', gamesCount: otherGamesCount });
  }
  const getGroupIndex = (gameId: string): number => {
    const index = gamesShownApart.findIndex(game => game.gameId === gameId);
    return index !== -1 ? index : groups.length - 1;
  };

  const firstOverTime =
    evaluatedGames.length > 0 ? evaluatedGames[0].analytics.overTime : [];
  const overTime: Array<AllGamesAnalyticsOverTimePoint> = firstOverTime.map(
    point => ({
      label: point.label,
      fullLabel: point.fullLabel,
      totalPlayersCount: 0,
      playersCounts: groups.map(() => 0),
    })
  );
  evaluatedGames.forEach(({ game, analytics }) => {
    analytics.overTime.forEach((point, pointIndex) => {
      const allGamesPoint = overTime[pointIndex];
      if (!allGamesPoint || point.playersCount === 0) return;
      allGamesPoint.totalPlayersCount += point.playersCount;
      allGamesPoint.playersCounts[getGroupIndex(game.id)] += point.playersCount;
    });
  });

  return {
    summary,
    previousSummary:
      canCompareWithPreviousPeriod && previousSummary.playersCount > 0
        ? previousSummary
        : null,
    games,
    groups,
    overTime,
  };
};
