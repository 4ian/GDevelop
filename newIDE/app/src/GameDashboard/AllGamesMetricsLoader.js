// @flow
import { formatISO, subDays } from 'date-fns';
import { type Game } from '../Utils/GDevelopServices/Game';
import {
  getGameMetricsFrom,
  type GameMetrics,
} from '../Utils/GDevelopServices/Analytics';
import { daysShownForYear } from './GameAnalyticsEvaluator';
import { type GameMetricsOfGame } from './AllGamesAnalyticsEvaluator';

/** Not too many requests at once, for the users having many games. */
const maxConcurrentRequestsCount = 4;
/** Avoid loading all the metrics again each time the user comes back to the home page. */
const gameMetricsCacheDurationInMs = 10 * 60 * 1000;

export type AllGamesMetrics = {|
  gameMetricsOfGames: Array<GameMetricsOfGame>,
  /** The games whose metrics could not be loaded. */
  failedGames: Array<Game>,
|};

type GameMetricsCacheEntry = {|
  gameMetrics: ?Array<GameMetrics>,
  loadedAt: number,
|};
const gameMetricsCache: Map<string, GameMetricsCacheEntry> = new Map();

/** The games never played have no metrics: they are not requested. */
const mayHaveMetrics = (game: Game): boolean =>
  game.cachedLastYearSessionsCount === undefined ||
  game.cachedLastYearSessionsCount > 0;

/**
 * Loads the metrics of the last year of each game, a few games at a time.
 * A game that can't be loaded does not prevent the others from being returned:
 * this only throws when no game could be loaded.
 */
export const loadAllGamesMetrics = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  games: Array<Game>
): Promise<AllGamesMetrics> => {
  const firstDayIsoDate = formatISO(subDays(new Date(), daysShownForYear), {
    representation: 'date',
  });
  const gameMetricsOfGames: Array<GameMetricsOfGame> = [];
  const failedGames: Array<Game> = [];
  let lastError: ?Error = null;

  const loadGameMetrics = async (game: Game): Promise<?GameMetricsOfGame> => {
    const cacheEntry = gameMetricsCache.get(game.id);
    if (
      cacheEntry &&
      Date.now() - cacheEntry.loadedAt < gameMetricsCacheDurationInMs
    ) {
      return { game, gameMetrics: cacheEntry.gameMetrics };
    }
    try {
      const gameMetrics = await getGameMetricsFrom(
        getAuthorizationHeader,
        userId,
        game.id,
        firstDayIsoDate
      );
      gameMetricsCache.set(game.id, { gameMetrics, loadedAt: Date.now() });
      return { game, gameMetrics };
    } catch (error) {
      console.error(`Unable to load the metrics of game ${game.id}:`, error);
      failedGames.push(game);
      lastError = error;
      return null;
    }
  };

  const requestedGames = games.filter(mayHaveMetrics);
  for (
    let index = 0;
    index < requestedGames.length;
    index += maxConcurrentRequestsCount
  ) {
    const batch = requestedGames.slice(
      index,
      index + maxConcurrentRequestsCount
    );
    const results = await Promise.all(batch.map(loadGameMetrics));
    gameMetricsOfGames.push(...results.filter(Boolean));
  }

  if (lastError && gameMetricsOfGames.length === 0) throw lastError;
  return { gameMetricsOfGames, failedGames };
};
