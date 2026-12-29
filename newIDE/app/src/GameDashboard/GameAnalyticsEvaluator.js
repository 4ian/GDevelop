// @flow
import {
  type GameMetrics,
  type GameMetricsBreakdown,
  type GameMetricsBenchmarks,
} from '../Utils/GDevelopServices/Analytics';
import { type GameFeaturing } from '../Utils/GDevelopServices/Game';
import { type Build } from '../Utils/GDevelopServices/Build';
import { type GameAdEarning } from '../Utils/GDevelopServices/Usage';

export type GameAnalyticsPeriod = 'week' | 'month' | 'quarter' | 'year';

export type GameAnalyticsSummary = {|
  /** Sum of the players of each day: a player coming 2 days is counted twice. */
  playersCount: number,
  newPlayersCount: number,
  returningPlayersCount: number,
  sessionsCount: number,
  /** Sessions played on gd.games with ads enabled (an ad is not necessarily shown). */
  sessionsWithAdsCount: number,
  /** Null when there are too few players for the rate to mean something. */
  bounceRatePercent: number | null,
  /** Null when there are too few players for the mean to mean something. */
  playedDurationPerPlayerInSeconds: number | null,
  /** From the page opening to the first scene starting. Null when too few sessions measured it. */
  loadingDurationPerSessionInSeconds: number | null,
  /** Share of the sessions which finished loading. Null when too few sessions measured it. */
  loadedSessionsPercent: number | null,
|};

export type GameAnalyticsOverTimePoint = {|
  label: string,
  /** The first and last day when the point covers several days. */
  fullLabel: string,
  playersCount: number,
  newPlayersCount: number,
  returningPlayersCount: number,
  bounceRatePercent: number | null,
  playedDurationPerPlayerInMinutes: number | null,
  playersWithAdsCount: number,
  adEarningsInMilliUSDs: number,
  hasMarketingBoost: boolean,
  buildsCount: number,
|};

export type GameAnalyticsPlayedDurationStep = {|
  durationInMinutes: number,
  playersPercent: number,
|};

export type GameAnalyticsRetentionDay = {|
  /** Number of days after the first day a player played. */
  dayNumber: number,
  retentionPercent: number,
|};

export type GameAnalyticsPlayerPlatforms = {|
  /** Mostly phones and tablets. */
  touchPlayersPercent: number,
|};

export type GameAnalyticsInsight =
  | 'fewPlayers'
  | 'highBounce'
  | 'lowRetention'
  | 'readyToGrow';

export type GameAnalytics = {|
  summary: GameAnalyticsSummary,
  /** Null when the previous period is not loaded or had no players. */
  previousSummary: GameAnalyticsSummary | null,
  overTime: Array<GameAnalyticsOverTimePoint>,
  /** Null when there are too few players. */
  playedDurationSteps: Array<GameAnalyticsPlayedDurationStep> | null,
  /** Null when there are too few new players or when retention is not available. */
  retentionDays: Array<GameAnalyticsRetentionDay> | null,
  /** Null when no day of the period has these numbers. */
  playerPlatforms: GameAnalyticsPlayerPlatforms | null,
  insight: GameAnalyticsInsight,
|};

/** The backend refuses to return more than 370 days. */
export const daysShownForYear = 364;

/** Below this number of players, a single player changes the rates too much. */
export const minPlayersCountForRates = 20;
// Retention rates are around 1%: they mean nothing on a few players.
export const minNewPlayersCountForRetention = 100;

export const playedDurationsInMinutes = [1, 3, 5, 10, 15];

// Used until the ones of the backend are loaded, and if they can't be.
export const defaultGameMetricsBenchmarks: GameMetricsBenchmarks = {
  bounceRatePercent: { typical: 25, top: 15 },
  playedDurationPerPlayerInMinutes: { typical: 3, top: 7 },
  retentionPercents: {
    typical: [2, 0.9, 0.6, 0.5, 0.3, 0.3, 0.3],
    top: [5, 2, 1.4, 1.1, 0.9, 0.9, 0.9],
  },
  playersStillPlayingPercents: {
    typical: [74, 50, 41, 32, 29],
    top: [84, 65, 55, 46, 42],
  },
  // Same thresholds as the weekly email about the game metrics, so that both give the same advice.
  adviceThresholds: { highBounceRatePercent: 35, lowD1RetentionPercent: 4 },
  webLoadingDurationInSeconds: { good: 3, tooLong: 10 },
};

const periodSettings: {
  [GameAnalyticsPeriod]: {|
    pointsCount: number,
    daysCountPerPoint: number,
    canCompareWithPreviousPeriod: boolean,
  |},
} = {
  week: {
    pointsCount: 7,
    daysCountPerPoint: 1,
    canCompareWithPreviousPeriod: true,
  },
  month: {
    pointsCount: 30,
    daysCountPerPoint: 1,
    canCompareWithPreviousPeriod: true,
  },
  quarter: {
    pointsCount: 12,
    daysCountPerPoint: 7,
    canCompareWithPreviousPeriod: true,
  },
  // The previous year is not loaded.
  year: {
    pointsCount: 52,
    daysCountPerPoint: 7,
    canCompareWithPreviousPeriod: false,
  },
};

const oneDayInMs = 24 * 60 * 60 * 1000;

export const getPeriodDaysCount = (period: GameAnalyticsPeriod): number =>
  periodSettings[period].pointsCount * periodSettings[period].daysCountPerPoint;

// The backend counts players per UTC day, so all days are handled as UTC days.
const getIsoDay = (timestamp: number): string =>
  new Date(timestamp).toISOString().substring(0, 10);

const getDayTimestamp = (isoDay: string): number =>
  Date.parse(`${isoDay}T00:00:00Z`);

const formatDay = (isoDay: string): string =>
  new Date(getDayTimestamp(isoDay)).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

export const getPeriodFirstIsoDay = (
  period: GameAnalyticsPeriod,
  todayDate?: Date
): string =>
  getIsoDay(
    (todayDate || new Date()).getTime() -
      (getPeriodDaysCount(period) - 1) * oneDayInMs
  );

/**
 * @returns the given number of days, oldest first, ending the given number of days before today.
 */
const getIsoDays = (
  todayTimestamp: number,
  daysCount: number,
  daysCountBeforeToday: number
): Array<string> => {
  const isoDays = [];
  for (let index = daysCount - 1; index >= 0; index--) {
    isoDays.push(
      getIsoDay(todayTimestamp - (daysCountBeforeToday + index) * oneDayInMs)
    );
  }
  return isoDays;
};

type DaysMetrics = {|
  playersCount: number,
  newPlayersCount: number,
  sessionsCount: number,
  sessionsWithAdsCount: number,
  playersWithAdsCount: number,
  /** Players of the days having played durations (they are missing before 2022-06-15). */
  playersWithDurationCount: number,
  playedDurationInSeconds: number,
  playersBelowDurationCounts: Array<number>,
  /** Players of the days having the numbers of players per platform. */
  playersWithPlatformsCount: number,
  touchPlayersCount: number,
  sessionsMeasuringLoadingCount: number,
  sessionsWithLoadingDurationCount: number,
  loadingDurationInSeconds: number,
|};

const sumDaysMetrics = (
  gameMetricsByIsoDay: { [string]: GameMetrics },
  isoDays: Array<string>
): DaysMetrics => {
  const daysMetrics = {
    playersCount: 0,
    newPlayersCount: 0,
    sessionsCount: 0,
    sessionsWithAdsCount: 0,
    playersWithAdsCount: 0,
    playersWithDurationCount: 0,
    playedDurationInSeconds: 0,
    playersBelowDurationCounts: playedDurationsInMinutes.map(() => 0),
    playersWithPlatformsCount: 0,
    touchPlayersCount: 0,
    sessionsMeasuringLoadingCount: 0,
    sessionsWithLoadingDurationCount: 0,
    loadingDurationInSeconds: 0,
  };
  isoDays.forEach(isoDay => {
    const gameMetrics = gameMetricsByIsoDay[isoDay];
    if (!gameMetrics) return;
    const { sessions, players } = gameMetrics;
    if (sessions) {
      daysMetrics.sessionsCount += sessions.d0Sessions;
      daysMetrics.sessionsWithAdsCount += sessions.d0GDAdsSessions || 0;
      daysMetrics.sessionsMeasuringLoadingCount +=
        sessions.d0SessionsMeasuringLoading || 0;
      daysMetrics.sessionsWithLoadingDurationCount +=
        sessions.d0SessionsWithLoadingDuration || 0;
      daysMetrics.loadingDurationInSeconds +=
        sessions.d0LoadingDurationTotal || 0;
    }
    if (!players) return;

    daysMetrics.playersCount += players.d0Players;
    daysMetrics.newPlayersCount += players.d0NewPlayers;
    daysMetrics.playersWithAdsCount += players.d0GDAdsPlayers || 0;

    const { platforms } = gameMetrics;
    if (platforms && platforms.d0TouchPlayers != null) {
      daysMetrics.playersWithPlatformsCount += players.d0Players;
      daysMetrics.touchPlayersCount += platforms.d0TouchPlayers;
    }

    const playersBelowDurationCounts = [
      players.d0PlayersBelow60s,
      players.d0PlayersBelow180s,
      players.d0PlayersBelow300s,
      players.d0PlayersBelow600s,
      players.d0PlayersBelow900s,
    ];
    const playedDurationInSeconds = sessions
      ? sessions.d0SessionsDurationTotal
      : null;
    if (
      playedDurationInSeconds == null ||
      playersBelowDurationCounts.some(count => count == null)
    )
      return;

    // The players whose played duration never arrived are left out. Before they were counted apart, all players are used.
    daysMetrics.playersWithDurationCount +=
      players.d0PlayersWithDuration != null
        ? players.d0PlayersWithDuration
        : players.d0Players;
    daysMetrics.playedDurationInSeconds += playedDurationInSeconds;
    playersBelowDurationCounts.forEach((count, index) => {
      daysMetrics.playersBelowDurationCounts[index] += count || 0;
    });
  });
  return daysMetrics;
};

const getBounceRatePercent = (
  daysMetrics: DaysMetrics,
  minPlayersCount: number
): number | null =>
  daysMetrics.playersWithDurationCount >= minPlayersCount
    ? (100 * daysMetrics.playersBelowDurationCounts[0]) /
      daysMetrics.playersWithDurationCount
    : null;

const getPlayedDurationPerPlayerInSeconds = (
  daysMetrics: DaysMetrics,
  minPlayersCount: number
): number | null =>
  daysMetrics.playersWithDurationCount >= minPlayersCount
    ? daysMetrics.playedDurationInSeconds / daysMetrics.playersWithDurationCount
    : null;

const getSummary = (
  daysMetrics: DaysMetrics,
  minPlayersCountForRates: number
): GameAnalyticsSummary => ({
  playersCount: daysMetrics.playersCount,
  newPlayersCount: daysMetrics.newPlayersCount,
  returningPlayersCount: Math.max(
    0,
    daysMetrics.playersCount - daysMetrics.newPlayersCount
  ),
  sessionsCount: daysMetrics.sessionsCount,
  sessionsWithAdsCount: daysMetrics.sessionsWithAdsCount,
  bounceRatePercent: getBounceRatePercent(daysMetrics, minPlayersCountForRates),
  playedDurationPerPlayerInSeconds: getPlayedDurationPerPlayerInSeconds(
    daysMetrics,
    minPlayersCountForRates
  ),
  loadingDurationPerSessionInSeconds:
    daysMetrics.sessionsWithLoadingDurationCount >= minPlayersCountForRates
      ? daysMetrics.loadingDurationInSeconds /
        daysMetrics.sessionsWithLoadingDurationCount
      : null,
  loadedSessionsPercent:
    daysMetrics.sessionsMeasuringLoadingCount >= minPlayersCountForRates
      ? (100 * daysMetrics.sessionsWithLoadingDurationCount) /
        daysMetrics.sessionsMeasuringLoadingCount
      : null,
});

const getPlayedDurationSteps = (
  daysMetrics: DaysMetrics
): Array<GameAnalyticsPlayedDurationStep> | null => {
  const { playersWithDurationCount, playersBelowDurationCounts } = daysMetrics;
  if (playersWithDurationCount < minPlayersCountForRates) return null;

  return [
    { durationInMinutes: 0, playersPercent: 100 },
    ...playedDurationsInMinutes.map((durationInMinutes, index) => ({
      durationInMinutes,
      playersPercent:
        (100 * (playersWithDurationCount - playersBelowDurationCounts[index])) /
        playersWithDurationCount,
    })),
  ];
};

export const retentionDaysCount = 7;

/**
 * The players retained on a day were new players some days earlier: the retention
 * of the period compares them to the new players of these earlier days.
 */
const getRetentionDays = (
  gameMetricsByIsoDay: { [string]: GameMetrics },
  isoDays: Array<string>
): Array<GameAnalyticsRetentionDay> | null => {
  const retentionDays = [];
  for (let dayNumber = 1; dayNumber <= retentionDaysCount; dayNumber++) {
    let retainedPlayersCount = 0;
    let cohortPlayersCount = 0;
    let hasRetention = false;
    isoDays.forEach(isoDay => {
      const gameMetrics = gameMetricsByIsoDay[isoDay];
      const cohortGameMetrics =
        gameMetricsByIsoDay[
          getIsoDay(getDayTimestamp(isoDay) - dayNumber * oneDayInMs)
        ];
      if (cohortGameMetrics && cohortGameMetrics.players)
        cohortPlayersCount += cohortGameMetrics.players.d0NewPlayers;
      if (gameMetrics && gameMetrics.retention) {
        const { retention } = gameMetrics;
        hasRetention = true;
        retainedPlayersCount +=
          [
            retention.d1RetainedPlayers,
            retention.d2RetainedPlayers,
            retention.d3RetainedPlayers,
            retention.d4RetainedPlayers,
            retention.d5RetainedPlayers,
            retention.d6RetainedPlayers,
            retention.d7RetainedPlayers,
          ][dayNumber - 1] || 0;
      }
    });
    // Later days are not shown either: they would leave holes in the chart.
    if (!hasRetention || cohortPlayersCount < minNewPlayersCountForRetention)
      break;

    retentionDays.push({
      dayNumber,
      retentionPercent: Math.min(
        100,
        (100 * retainedPlayersCount) / cohortPlayersCount
      ),
    });
  }
  return retentionDays.length > 0 ? retentionDays : null;
};

const getPlayerPlatforms = (
  daysMetrics: DaysMetrics
): GameAnalyticsPlayerPlatforms | null => {
  const { playersWithPlatformsCount } = daysMetrics;
  if (playersWithPlatformsCount === 0) return null;

  return {
    touchPlayersPercent:
      (100 * daysMetrics.touchPlayersCount) / playersWithPlatformsCount,
  };
};

const getInsight = (
  summary: GameAnalyticsSummary,
  retentionDays: Array<GameAnalyticsRetentionDay> | null,
  {
    highBounceRatePercent,
    lowD1RetentionPercent,
  }: {|
    highBounceRatePercent: number,
    lowD1RetentionPercent: number,
  |}
): GameAnalyticsInsight => {
  if (summary.playersCount < minPlayersCountForRates) return 'fewPlayers';
  if (
    summary.bounceRatePercent !== null &&
    summary.bounceRatePercent >= highBounceRatePercent
  )
    return 'highBounce';
  if (
    retentionDays &&
    retentionDays[0].retentionPercent < lowD1RetentionPercent
  )
    return 'lowRetention';
  return 'readyToGrow';
};

const isIsoDayInMarketingBoost = (
  isoDay: string,
  gameFeaturings: Array<GameFeaturing>
): boolean =>
  gameFeaturings.some(
    gameFeaturing =>
      getIsoDay(gameFeaturing.createdAt * 1000) <= isoDay &&
      isoDay <= getIsoDay(gameFeaturing.expiresAt * 1000)
  );

export type GameBreakdownAnalytics = {|
  /** A version (empty when the game has none) or a source of players. */
  name: string,
  playersCount: number,
  /** Null when there are too few players. */
  bounceRatePercent: number | null,
  /** Null when there are too few players. */
  playedDurationPerPlayerInSeconds: number | null,
|};

const getGameBreakdownAnalytics = (
  gameMetricsArray: ?Array<GameMetrics>,
  getGameMetricsBreakdowns: GameMetrics => ?Array<GameMetricsBreakdown>,
  period: GameAnalyticsPeriod,
  todayDate: ?Date
): Array<{| ...GameBreakdownAnalytics, firstIsoDay: string |}> => {
  const { pointsCount, daysCountPerPoint } = periodSettings[period];
  const isoDays = new Set(
    getIsoDays(
      (todayDate || new Date()).getTime(),
      pointsCount * daysCountPerPoint,
      0
    )
  );

  const firstIsoDayByName: { [string]: string } = {};
  const periodMetricsByName: {
    [string]: {|
      playersCount: number,
      playersWithDurationCount: number,
      bouncedPlayersCount: number,
      playedDurationInSeconds: number,
    |},
  } = {};
  (gameMetricsArray || []).forEach(gameMetrics => {
    const isoDay = gameMetrics.date.substring(0, 10);
    (getGameMetricsBreakdowns(gameMetrics) || []).forEach(
      gameMetricsBreakdown => {
        const name = gameMetricsBreakdown.value;
        if (!firstIsoDayByName[name] || isoDay < firstIsoDayByName[name])
          firstIsoDayByName[name] = isoDay;
        if (!isoDays.has(isoDay)) return;

        const periodMetrics = periodMetricsByName[name] || {
          playersCount: 0,
          playersWithDurationCount: 0,
          bouncedPlayersCount: 0,
          playedDurationInSeconds: 0,
        };
        periodMetrics.playersCount += gameMetricsBreakdown.d0Players;
        periodMetrics.playersWithDurationCount +=
          gameMetricsBreakdown.d0PlayersWithDuration;
        periodMetrics.bouncedPlayersCount +=
          gameMetricsBreakdown.d0PlayersBelow60s;
        periodMetrics.playedDurationInSeconds +=
          gameMetricsBreakdown.d0SessionsDurationTotal;
        periodMetricsByName[name] = periodMetrics;
      }
    );
  });

  return Object.keys(periodMetricsByName).map(name => {
    const {
      playersCount,
      playersWithDurationCount,
      bouncedPlayersCount,
      playedDurationInSeconds,
    } = periodMetricsByName[name];
    const hasEnoughPlayers =
      playersWithDurationCount >= minPlayersCountForRates;
    return {
      name,
      firstIsoDay: firstIsoDayByName[name],
      playersCount,
      bounceRatePercent: hasEnoughPlayers
        ? (100 * bouncedPlayersCount) / playersWithDurationCount
        : null,
      playedDurationPerPlayerInSeconds: hasEnoughPlayers
        ? playedDurationInSeconds / playersWithDurationCount
        : null,
    };
  });
};

/**
 * @returns the versions played during the period, the most recently released first.
 */
export const getGameVersionAnalytics = (
  gameMetricsArray: ?Array<GameMetrics>,
  period: GameAnalyticsPeriod,
  todayDate?: Date
): Array<GameBreakdownAnalytics> =>
  getGameBreakdownAnalytics(
    gameMetricsArray,
    gameMetrics => gameMetrics.versions,
    period,
    todayDate
  )
    .sort((version1, version2) =>
      version2.firstIsoDay.localeCompare(version1.firstIsoDay)
    )
    .map(({ firstIsoDay, ...gameVersionAnalytics }) => gameVersionAnalytics);

/** Keeps the order, but with the values counted together as "other" after the named ones. */
const compareOtherLast = (
  breakdown1: { +name: string, ... },
  breakdown2: { +name: string, ... }
) => Number(breakdown1.name === 'other') - Number(breakdown2.name === 'other');

const maxGameSourcesCount = 10;

/**
 * @returns where the game was played during the period, the sources with the most players first.
 */
export const getGameSourceAnalytics = (
  gameMetricsArray: ?Array<GameMetrics>,
  period: GameAnalyticsPeriod,
  todayDate?: Date
): Array<GameBreakdownAnalytics> =>
  getGameBreakdownAnalytics(
    gameMetricsArray,
    gameMetrics => gameMetrics.sources,
    period,
    todayDate
  )
    .sort((source1, source2) => source2.playersCount - source1.playersCount)
    .slice(0, maxGameSourcesCount)
    .sort(compareOtherLast)
    .map(({ firstIsoDay, ...gameSourceAnalytics }) => gameSourceAnalytics);

const maxGameCountriesCount = 10;

/**
 * @returns the countries where the game was played during the period, the ones with the most players first.
 */
export const getGameCountryAnalytics = (
  gameMetricsArray: ?Array<GameMetrics>,
  period: GameAnalyticsPeriod,
  todayDate?: Date
): Array<GameBreakdownAnalytics> =>
  getGameBreakdownAnalytics(
    gameMetricsArray,
    gameMetrics => gameMetrics.countries,
    period,
    todayDate
  )
    .sort((country1, country2) => country2.playersCount - country1.playersCount)
    .slice(0, maxGameCountriesCount)
    .sort(compareOtherLast)
    .map(({ firstIsoDay, ...gameCountryAnalytics }) => gameCountryAnalytics);

export const getGameAnalytics = (
  gameMetricsArray: ?Array<GameMetrics>,
  period: GameAnalyticsPeriod,
  {
    gameFeaturings,
    builds,
    gameAdEarnings,
    gameMetricsBenchmarks,
    todayDate,
  }: {|
    gameFeaturings?: ?Array<GameFeaturing>,
    builds?: ?Array<Build>,
    gameAdEarnings?: ?Array<GameAdEarning>,
    gameMetricsBenchmarks?: GameMetricsBenchmarks,
    todayDate?: Date,
  |} = {}
): GameAnalytics => {
  const completeBuildIsoDays = (builds || [])
    .filter(build => build.status === 'complete')
    .map(build => getIsoDay(build.updatedAt));

  const gameMetricsByIsoDay: { [string]: GameMetrics } = {};
  (gameMetricsArray || []).forEach(gameMetrics => {
    gameMetricsByIsoDay[gameMetrics.date.substring(0, 10)] = gameMetrics;
  });

  const {
    pointsCount,
    daysCountPerPoint,
    canCompareWithPreviousPeriod,
  } = periodSettings[period];
  const daysCount = pointsCount * daysCountPerPoint;
  const todayTimestamp = (todayDate || new Date()).getTime();
  const isoDays = getIsoDays(todayTimestamp, daysCount, 0);
  const daysMetrics = sumDaysMetrics(gameMetricsByIsoDay, isoDays);
  const previousDaysMetrics = sumDaysMetrics(
    gameMetricsByIsoDay,
    getIsoDays(todayTimestamp, daysCount, daysCount)
  );

  const overTime = [];
  for (let pointIndex = 0; pointIndex < pointsCount; pointIndex++) {
    const pointIsoDays = isoDays.slice(
      pointIndex * daysCountPerPoint,
      (pointIndex + 1) * daysCountPerPoint
    );
    const pointDaysMetrics = sumDaysMetrics(gameMetricsByIsoDay, pointIsoDays);
    const pointSummary = getSummary(pointDaysMetrics, minPlayersCountForRates);
    const label = formatDay(pointIsoDays[0]);
    overTime.push({
      label,
      fullLabel:
        pointIsoDays.length > 1
          ? `${label} – ${formatDay(pointIsoDays[pointIsoDays.length - 1])}`
          : label,
      playersCount: pointSummary.playersCount,
      newPlayersCount: pointSummary.newPlayersCount,
      returningPlayersCount: pointSummary.returningPlayersCount,
      bounceRatePercent: pointSummary.bounceRatePercent,
      playedDurationPerPlayerInMinutes:
        pointSummary.playedDurationPerPlayerInSeconds !== null
          ? pointSummary.playedDurationPerPlayerInSeconds / 60
          : null,
      playersWithAdsCount: pointDaysMetrics.playersWithAdsCount,
      adEarningsInMilliUSDs: (gameAdEarnings || [])
        .filter(gameAdEarning =>
          pointIsoDays.includes(gameAdEarning.date.substring(0, 10))
        )
        .reduce(
          (total, gameAdEarning) => total + gameAdEarning.adEarningsInMilliUSDs,
          0
        ),
      hasMarketingBoost: pointIsoDays.some(isoDay =>
        isIsoDayInMarketingBoost(isoDay, gameFeaturings || [])
      ),
      buildsCount: completeBuildIsoDays.filter(isoDay =>
        pointIsoDays.includes(isoDay)
      ).length,
    });
  }

  const summary = getSummary(daysMetrics, minPlayersCountForRates);
  // Today is not finished: its returning players would be compared to the new players of full days.
  const retentionDays = getRetentionDays(
    gameMetricsByIsoDay,
    isoDays.slice(0, -1)
  );

  return {
    summary,
    previousSummary:
      canCompareWithPreviousPeriod && previousDaysMetrics.playersCount > 0
        ? getSummary(previousDaysMetrics, minPlayersCountForRates)
        : null,
    overTime,
    playedDurationSteps: getPlayedDurationSteps(daysMetrics),
    retentionDays,
    playerPlatforms: getPlayerPlatforms(daysMetrics),
    insight: getInsight(
      summary,
      retentionDays,
      (gameMetricsBenchmarks || defaultGameMetricsBenchmarks).adviceThresholds
    ),
  };
};
