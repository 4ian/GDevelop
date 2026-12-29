// @flow
import {
  type GameJourneyMetrics,
  type GameJourneyStepMetrics,
} from '../Utils/GDevelopServices/Analytics';
import { minPlayersCountForRates } from './GameAnalyticsEvaluator';

export const otherStepsName = 'other';

type GameJourneyRow = {|
  /** Share of the sessions which reached it. */
  reachedPercent: number,
  /** Share of the sessions which ended there. */
  endedPercent: number,
  /** Where the most sessions end. */
  isLosingMostPlayers: boolean,
|};

export type GameJourneyStepAnalytics = {|
  ...GameJourneyRow,
  name: string,
  averagePlayedDurationInSeconds: number,
  /** Among the sessions which reached the step. Null when the game never says it. */
  completedPercent: number | null,
  failedPercent: number | null,
  /** Number of times a session reaches the step. */
  reachedCountPerSession: number,
  /** Compared to the previous version. Null when it can't be compared. */
  endedChangeInPoints: number | null,
|};

export type GameJourneyDurationAnalytics = {|
  ...GameJourneyRow,
  fromSeconds: number,
  /** Null for the sessions longer than all the others. */
  toSeconds: number | null,
|};

export type GameJourneyAnalytics = {|
  sessionsCount: number,
  /** The rates of a few sessions mean nothing. */
  hasEnoughSessions: boolean,
  withoutPlayerInputPercent: number,
  steps: Array<GameJourneyStepAnalytics>,
  /**
   * With only a menu and the game itself, the steps don't say much: the time after
   * which players stop says more.
   */
  areStepsMeaningful: boolean,
  durations: Array<GameJourneyDurationAnalytics>,
  hiddenStepsCount: number,
|};

const minMeaningfulStepsCount = 3;

const getPercent = (count: number, total: number): number =>
  total > 0 ? (100 * count) / total : 0;

const getHighest = (percents: Array<number>): number =>
  Math.max(0, ...percents);

const findStep = (
  gameJourneyMetrics: ?GameJourneyMetrics,
  name: string
): ?GameJourneyStepMetrics =>
  gameJourneyMetrics
    ? gameJourneyMetrics.steps.find(step => step.name === name)
    : null;

export const getGameJourneyAnalytics = (
  gameJourneyMetrics: GameJourneyMetrics,
  previousGameJourneyMetrics: ?GameJourneyMetrics
): GameJourneyAnalytics => {
  const { sessionsCount } = gameJourneyMetrics;
  const comparedGameJourneyMetrics =
    previousGameJourneyMetrics &&
    previousGameJourneyMetrics.sessionsCount >= minPlayersCountForRates
      ? previousGameJourneyMetrics
      : null;

  const steps = gameJourneyMetrics.steps.map(step => {
    const { name, sessionsReachedCount } = step;
    const endedPercent = getPercent(step.sessionsEndedCount, sessionsCount);
    const previousStep = findStep(comparedGameJourneyMetrics, name);
    return {
      name,
      reachedPercent: getPercent(sessionsReachedCount, sessionsCount),
      endedPercent,
      isLosingMostPlayers: false,
      averagePlayedDurationInSeconds: step.averagePlayedDurationInSeconds,
      completedPercent: step.sessionsCompletedCount
        ? getPercent(step.sessionsCompletedCount, sessionsReachedCount)
        : null,
      failedPercent: step.sessionsFailedCount
        ? getPercent(step.sessionsFailedCount, sessionsReachedCount)
        : null,
      reachedCountPerSession: step.reachedCount / sessionsReachedCount,
      endedChangeInPoints:
        comparedGameJourneyMetrics && previousStep
          ? Math.round(endedPercent) -
            Math.round(
              getPercent(
                previousStep.sessionsEndedCount,
                comparedGameJourneyMetrics.sessionsCount
              )
            )
          : null,
    };
  });
  const namedSteps = steps.filter(({ name }) => name !== otherStepsName);
  const highestStepEndedPercent = getHighest(
    namedSteps.map(({ endedPercent }) => endedPercent)
  );

  const sessionsCountsByDuration = [
    { durationInSeconds: 0, sessionsCount },
    ...gameJourneyMetrics.playedDurations,
  ];
  const durations = sessionsCountsByDuration.map(
    ({ durationInSeconds, sessionsCount: longerSessionsCount }, index) => {
      const next = sessionsCountsByDuration[index + 1];
      return {
        fromSeconds: durationInSeconds,
        toSeconds: next ? next.durationInSeconds : null,
        reachedPercent: getPercent(longerSessionsCount, sessionsCount),
        endedPercent: getPercent(
          longerSessionsCount - (next ? next.sessionsCount : 0),
          sessionsCount
        ),
        isLosingMostPlayers: false,
      };
    }
  );
  // Playing for longer than all the durations is not a problem to solve.
  const highestDurationEndedPercent = getHighest(
    durations.map(({ toSeconds, endedPercent }) =>
      toSeconds !== null ? endedPercent : 0
    )
  );

  const areStepsMeaningful = namedSteps.length >= minMeaningfulStepsCount;
  return {
    sessionsCount,
    hasEnoughSessions: sessionsCount >= minPlayersCountForRates,
    withoutPlayerInputPercent: getPercent(
      sessionsCount - gameJourneyMetrics.sessionsWithPlayerInputCount,
      sessionsCount
    ),
    steps: steps.map(step => ({
      ...step,
      isLosingMostPlayers:
        areStepsMeaningful &&
        step.name !== otherStepsName &&
        step.endedPercent > 0 &&
        step.endedPercent === highestStepEndedPercent,
    })),
    areStepsMeaningful,
    durations: durations.map(duration => ({
      ...duration,
      isLosingMostPlayers:
        duration.toSeconds !== null &&
        duration.endedPercent > 0 &&
        duration.endedPercent === highestDurationEndedPercent,
    })),
    hiddenStepsCount: gameJourneyMetrics.hiddenStepsCount,
  };
};

const minEndedPercentForAdvice = 25;

/**
 * @returns the step to work on first, or null if there is not enough to say it.
 */
export const getStepToImprove = (
  gameJourneyAnalytics: ?GameJourneyAnalytics
): GameJourneyStepAnalytics | null => {
  if (!gameJourneyAnalytics || !gameJourneyAnalytics.hasEnoughSessions)
    return null;
  const step = gameJourneyAnalytics.steps.find(
    ({ isLosingMostPlayers }) => isLosingMostPlayers
  );
  return step && step.endedPercent >= minEndedPercentForAdvice ? step : null;
};
