// @flow
import axios from 'axios';
import { GDevelopAnalyticsApi } from './ApiConfigs';
import {
  ensureIsNullOrObjectHasProperty,
  ensureIsArrayOrNull,
  ensureIsArray,
  ensureIsObject,
} from '../DataValidator';

/** The part of the players of a game for a day having the same version, source or country. */
export type GameMetricsBreakdown = {|
  /**
   * - For a version: the version set in the game properties, empty when the game has none.
   * - For a source: `android-app`, `ios-app`, `desktop-app`, `unknown`, a game portal (like `itch.io`) or the hostname of a website.
   * - For a country: its 2 letters code (ISO 3166-1), or `unknown`.
   *
   * `other` when there are too many values for this day.
   */
  value: string,
  /** Number of players for this day whose first session of the day had this value. */
  d0Players: number,
  d0SessionsDurationTotal: number,
  /** Number of these players whose played duration is known for this day. */
  d0PlayersWithDuration: number,
  /** Number of these players who played the game less than 1 minute for this day. */
  d0PlayersBelow60s: number,
|};

export type GameMetrics = {
  date: string,

  sessions: ?{
    /** Number of sessions for this day. */
    d0Sessions: number,
    /** Total, cumulative, duration of sessions for this day. */
    d0SessionsDurationTotal: ?number,
    /** Number of sessions for this day played on gd.games with ads enabled (an ad is not necessarily shown). */
    d0GDAdsSessions?: number,
    /** Number of sessions of a game measuring its loading: only on the web, and not the games exported before 2026-12. */
    d0SessionsMeasuringLoading?: number,
    /** Number of these sessions which finished loading. */
    d0SessionsWithLoadingDuration?: number,
    /** Total loading duration, in seconds, of these sessions. */
    d0LoadingDurationTotal?: number,
  },
  players: ?{
    /** Number of players for this day. */
    d0Players: number,
    /** Number of new players for this day. */
    d0NewPlayers: number,
    /** Number of players whose played duration is known for this day. Not set before it was counted. */
    d0PlayersWithDuration?: ?number,
    /** Number of players for this day who played on gd.games with ads enabled (an ad is not necessarily shown). */
    d0GDAdsPlayers?: number,
    /** Number of players who played the game less than 1 minute for this day. */
    d0PlayersBelow60s: ?number,
    /** Number of players who played the game less than 3 minutes for this day. */
    d0PlayersBelow180s: ?number,
    /** Number of players who played the game less than 5 minutes for this day. */
    d0PlayersBelow300s: ?number,
    /** Number of players who played the game less than 10 minutes for this day. */
    d0PlayersBelow600s: ?number,
    /** Number of players who played the game less than 15 minutes for this day. */
    d0PlayersBelow900s: ?number,
  },
  retention: ?{
    /** Day 1 retained players (number of players who played this day, and were new players 1 days earlier). */
    d1RetainedPlayers: number,
    /** Day 2 retained players (number of players who played this day, and were new players 2 days earlier). */
    d2RetainedPlayers: number,
    /** Day 3 retained players (number of players who played this day, and were new players 3 days earlier). */
    d3RetainedPlayers: number,
    /** Day 4 retained players (number of players who played this day, and were new players 4 days earlier). */
    d4RetainedPlayers: number,
    /** Day 5 retained players (number of players who played this day, and were new players 5 days earlier). */
    d5RetainedPlayers: number,
    /** Day 6 retained players (number of players who played this day, and were new players 6 days earlier). */
    d6RetainedPlayers: number,
    /** Day 7 retained players (number of players who played this day, and were new players 7 days earlier). */
    d7RetainedPlayers: number,
  },
  /** The number is not defined for the days before it was counted (2026-11). */
  platforms?: ?{
    /** Number of players for this day on a device with a touch screen (mostly phones and tablets). */
    d0TouchPlayers?: ?number,
  },

  /** The players of this day for each version of the game. Not set for the days before it was counted (2026-12). */
  versions?: ?Array<GameMetricsBreakdown>,
  /** The same for each place the game is played from. */
  sources?: ?Array<GameMetricsBreakdown>,
  /** The same for each country. */
  countries?: ?Array<GameMetricsBreakdown>,
};

// $FlowFixMe[cannot-resolve-name]
export const client: Axios = axios.create({
  baseURL: GDevelopAnalyticsApi.baseUrl,
});

export const getGameMetrics = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId: string,
  dayIsoDate: string
): Promise<?GameMetrics> => {
  const authorizationHeader = await getAuthorizationHeader();

  const response = await client.get(`/game-metrics`, {
    params: {
      userId,
      gameId,
      dayIsoDate,
    },
    headers: {
      Authorization: authorizationHeader,
    },
    validateStatus: status => (status >= 200 && status < 300) || status === 404,
  });

  if (response.status === 404) return null;
  return ensureIsNullOrObjectHasProperty({
    data: response.data,
    propertyName: 'date',
    endpointName: '/game-metrics of Analytics API',
  });
};

export const getGameMetricsFrom = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId: string,
  firstDayIsoDate: string
): Promise<?(GameMetrics[])> => {
  const authorizationHeader = await getAuthorizationHeader();

  const response = await client.get(`/game-metrics`, {
    params: {
      userId,
      gameId,
      firstDayIsoDate,
    },
    headers: {
      Authorization: authorizationHeader,
    },
    validateStatus: status => (status >= 200 && status < 300) || status === 404,
  });

  if (response.status === 404) return null;
  return ensureIsArrayOrNull({
    data: response.data,
    endpointName: '/game-metrics of Analytics API',
  });
};

/** A step of a game: a scene, a level or a step marked by the events of the game. Steps have no order. */
export type GameJourneyStepMetrics = {
  /** Sent by the game, so by anyone. `other` for all the steps which are not listed. */
  name: string,
  group: string | null,
  sessionsReachedCount: number,
  /** 0 when the game never says it. */
  sessionsCompletedCount: number,
  /** 0 when the game never says it. */
  sessionsFailedCount: number,
  /** Number of sessions for which it's the last step: where players stop playing. */
  sessionsEndedCount: number,
  /** Number of these ended sessions where the player had already completed the step, even if they came back to it. */
  sessionsEndedAfterCompletingCount: number,
  /** Number of these ended sessions where the player left just after failing the step. */
  sessionsEndedAfterFailingCount: number,
  /** Number of times the step was reached, retries included. */
  reachedCount: number,
  averageFirstReachedTimeInSeconds: number,
  averagePlayedDurationInSeconds: number,
};

/** Something recorded by the events of the game: an item chosen, a power-up used... */
export type GameJourneyEventMetrics = {
  /** Sent by the game, so by anyone. `other` for all the ones which are not listed. */
  name: string,
  group: string | null,
  sessionsCount: number,
  /** Number of times it happened. */
  count: number,
  averageFirstTimeInSeconds: number,
};

/** What the players of a version of a game do, and where they stop playing. */
export type GameJourneyMetrics = {
  gameId: string,
  /** Empty when the game has none, `other` when there are too many. */
  version: string,
  firstDayIsoDate: string,
  lastDayIsoDate: string,
  /** Number of sessions whose journey is known: not the ones of games exported before 2027-01. */
  sessionsCount: number,
  /** Number of these sessions where the player touched, clicked or pressed something. */
  sessionsWithPlayerInputCount: number,
  /** Number of these sessions which lasted at least each duration. */
  playedDurations: Array<{ durationInSeconds: number, sessionsCount: number }>,
  /** Sorted by when players usually reach them first. */
  steps: Array<GameJourneyStepMetrics>,
  /** For each group (their `name`): a session reaching several of its steps is counted once. */
  stepGroups: Array<GameJourneyStepMetrics>,
  /** The most frequent first. */
  events: Array<GameJourneyEventMetrics>,
  eventGroups: Array<GameJourneyEventMetrics>,
  /** Number of steps counted in `other` because of the subscription of the user. */
  hiddenStepsCount: number,
};

export type GameSessionJourneyStep = {
  name: string,
  group: string | null,
  firstReachedTimeInSeconds: number,
  playedDurationInSeconds: number,
  reachedCount: number,
  isCompleted: boolean,
  isFailed: boolean,
};

export type GameSessionJourneyEvent = {
  name: string,
  group: string | null,
  firstTimeInSeconds: number,
  count: number,
  /** The last number recorded, null if there is none. */
  lastValue: number | null,
};

/** What happened during a real session, without anything identifying the player. */
export type GameSessionJourney = {
  isoDate: string,
  version: string,
  source: string,
  country: string,
  /** True on a device with a touch screen (mostly phones and tablets). */
  hasTouch: boolean,
  isNewPlayer: boolean,
  hasPlayerInput: boolean,
  playedDurationInSeconds: number,
  /** How many sessions this one stands for: days with many sessions are sampled. */
  representedSessionsCount: number,
  /** Index in `steps`. */
  lastStepIndex: number,
  lastStepOutcome: 'completed' | 'failed' | null,
  steps: Array<GameSessionJourneyStep>,
  events: Array<GameSessionJourneyEvent>,
  /** Everything in order: `index` is in `events` for `happened`, in `steps` for the others. */
  path: Array<{
    kind: 'reached' | 'completed' | 'failed' | 'happened',
    index: number,
  }>,
};

/** @returns The journeys of each version of the game, the most recent version first. */
export const listGameJourneyMetrics = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId: string,
  firstDayIsoDate: string
): Promise<Array<GameJourneyMetrics>> => {
  const authorizationHeader = await getAuthorizationHeader();

  const response = await client.get(`/game-journey-metrics`, {
    params: { userId, gameId, firstDayIsoDate },
    headers: { Authorization: authorizationHeader },
  });

  return ensureIsArray({
    data: response.data,
    endpointName: '/game-journey-metrics of Analytics API',
  });
};

/** @returns A sample of the sessions of the game, the most recent days first. */
export const listGameSessionJourneys = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId: string,
  firstDayIsoDate: string
): Promise<Array<GameSessionJourney>> => {
  const authorizationHeader = await getAuthorizationHeader();

  const response = await client.get(`/game-session-journeys`, {
    params: { userId, gameId, firstDayIsoDate, limit: 1000 },
    headers: { Authorization: authorizationHeader },
  });

  return ensureIsArray({
    data: response.data,
    endpointName: '/game-session-journeys of Analytics API',
  });
};

type GameMetricsBenchmark = {| typical: number, top: number |};

/** What other games reach, to compare the metrics of a game with. */
export type GameMetricsBenchmarks = {|
  /** Share of players leaving in the first minute. */
  bounceRatePercent: GameMetricsBenchmark,
  playedDurationPerPlayerInMinutes: GameMetricsBenchmark,
  /** Share of new players coming back, one value for each day after their first day. */
  retentionPercents: {| typical: Array<number>, top: Array<number> |},
  /** Share of players still playing after 1, 3, 5, 10 and 15 minutes. */
  playersStillPlayingPercents: {| typical: Array<number>, top: Array<number> |},
  /** When to advise working on the first minute (bounce rate at or above) or on the retention (next day retention below). */
  adviceThresholds: {|
    highBounceRatePercent: number,
    lowD1RetentionPercent: number,
  |},
  /** The loading duration to aim for on the web, and the one after which most players leave. */
  webLoadingDurationInSeconds: {| good: number, tooLong: number |},
|};

export const getGameMetricsBenchmarks = async (): Promise<GameMetricsBenchmarks> => {
  const response = await client.get(`/game-metrics-benchmarks`);

  return ensureIsObject({
    data: response.data,
    endpointName: '/game-metrics-benchmarks of Analytics API',
  });
};

/** A crash report, in the format sent by the game engine. */
export type GameCrashReport = {|
  type: 'javascript-uncaught-exception',
  exception: {
    message: string,
    stack: string,
    ...
  },
  isPreview: boolean,
  isInGameEdition: boolean,
  gdevelop: {| versionWithHash: string |},
  game: {|
    gameId: string,
    name: string,
    packageName: string,
    version: string,
  |},
|};

export const createGameCrashReport = async (
  gameCrashReport: GameCrashReport
): Promise<void> => {
  await client.post('/game-crash-report', gameCrashReport);
};
