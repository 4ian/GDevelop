// @flow
import {
  type GameJourneyMetrics,
  type GameJourneyStepMetrics,
  type GameJourneyEventMetrics,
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
  /** `endedPercent` is without the sessions which completed the step before leaving. */
  ...GameJourneyRow,
  key: string,
  name: string,
  group: string | null,
  /** True for the count of all the steps of the group having this name. */
  isGroup: boolean,
  averagePlayedDurationInSeconds: number,
  /** Share of the sessions which ended there after completing the step. */
  endedAfterCompletingPercent: number,
  /** Share of the sessions which ended there just after failing the step. */
  endedAfterFailingPercent: number,
  /** Among the sessions which reached the step. Null when the game never says it. */
  completedPercent: number | null,
  failedPercent: number | null,
  /** Number of times a session reaches the step. */
  reachedCountPerSession: number,
  /** Compared to other sessions, like the ones of the previous version. Null when it can't be compared. */
  endedChangeInPoints: number | null,
|};

export type GameJourneyEventAnalytics = {|
  key: string,
  name: string,
  group: string | null,
  isGroup: boolean,
  sessionsPercent: number,
  /** Among the sessions where it happened. */
  countPerSession: number,
  /** Compared to other sessions. Null when it can't be compared. */
  changeInPoints: number | null,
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
  /** A group is followed by its steps, the most reached first, as they have no order. */
  steps: Array<GameJourneyStepAnalytics>,
  events: Array<GameJourneyEventAnalytics>,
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

/** Names can't contain a line break. */
export const getJourneyKey = (
  group: string | null,
  name: string,
  isGroup?: boolean
): string => (isGroup ? `${name}\n` : group ? `${group}\n${name}` : name);

/**
 * Puts each group at the place of its first item, followed by all its items.
 */
const sortByGroup = <T: { +name: string, +group: string | null, ... }>(
  items: Array<T>,
  groups: Array<T>,
  compareInGroup: (T, T) => number
): Array<{| item: T, isGroup: boolean |}> => {
  const sortedItems = [];
  const addedGroupNames = new Set<string>();
  items.forEach(item => {
    const groupName = item.group;
    if (!groupName) {
      sortedItems.push({ item, isGroup: false });
      return;
    }
    if (addedGroupNames.has(groupName)) return;
    addedGroupNames.add(groupName);
    const group = groups.find(({ name }) => name === groupName);
    if (group) sortedItems.push({ item: group, isGroup: true });
    items
      .filter(otherItem => otherItem.group === groupName)
      .sort(compareInGroup)
      .forEach(groupItem =>
        sortedItems.push({ item: groupItem, isGroup: false })
      );
  });
  return sortedItems;
};

const getEndedPercent = (
  step: GameJourneyStepMetrics,
  sessionsCount: number
): number =>
  getPercent(
    step.sessionsEndedCount - step.sessionsEndedAfterCompletingCount,
    sessionsCount
  );

const getPointsChange = (percent: number, comparedPercent: number): number =>
  Math.round(percent) - Math.round(comparedPercent);

const findItem = <T: { +name: string, +group: string | null, ... }>(
  items: Array<T>,
  { name, group }: T
): ?T => items.find(item => item.name === name && item.group === group);

/**
 * @param otherGameJourneyMetrics What to compare with: the previous version, or the other sessions.
 */
export const getGameJourneyAnalytics = (
  gameJourneyMetrics: GameJourneyMetrics,
  otherGameJourneyMetrics: ?GameJourneyMetrics
): GameJourneyAnalytics => {
  const { sessionsCount } = gameJourneyMetrics;
  const comparedGameJourneyMetrics =
    otherGameJourneyMetrics &&
    otherGameJourneyMetrics.sessionsCount >= minPlayersCountForRates
      ? otherGameJourneyMetrics
      : null;

  const steps = sortByGroup(
    gameJourneyMetrics.steps,
    gameJourneyMetrics.stepGroups,
    (a, b) => b.sessionsReachedCount - a.sessionsReachedCount
  ).map(({ item: step, isGroup }) => {
    const { name, group, sessionsReachedCount } = step;
    const endedPercent = getEndedPercent(step, sessionsCount);
    const comparedStep = comparedGameJourneyMetrics
      ? findItem(
          isGroup
            ? comparedGameJourneyMetrics.stepGroups
            : comparedGameJourneyMetrics.steps,
          step
        )
      : null;
    return {
      key: getJourneyKey(group, name, isGroup),
      name,
      group,
      isGroup,
      reachedPercent: getPercent(sessionsReachedCount, sessionsCount),
      endedPercent,
      isLosingMostPlayers: false,
      averagePlayedDurationInSeconds: step.averagePlayedDurationInSeconds,
      endedAfterCompletingPercent: getPercent(
        step.sessionsEndedAfterCompletingCount,
        sessionsCount
      ),
      endedAfterFailingPercent: getPercent(
        step.sessionsEndedAfterFailingCount,
        sessionsCount
      ),
      completedPercent: step.sessionsCompletedCount
        ? getPercent(step.sessionsCompletedCount, sessionsReachedCount)
        : null,
      failedPercent: step.sessionsFailedCount
        ? getPercent(step.sessionsFailedCount, sessionsReachedCount)
        : null,
      reachedCountPerSession:
        step.reachedCount / Math.max(1, sessionsReachedCount),
      endedChangeInPoints:
        comparedGameJourneyMetrics && comparedStep
          ? getPointsChange(
              endedPercent,
              getEndedPercent(
                comparedStep,
                comparedGameJourneyMetrics.sessionsCount
              )
            )
          : null,
    };
  });
  const events = sortByGroup(
    gameJourneyMetrics.events,
    gameJourneyMetrics.eventGroups,
    (a, b) => b.sessionsCount - a.sessionsCount
  ).map(
    ({
      item: event,
      isGroup,
    }: {|
      item: GameJourneyEventMetrics,
      isGroup: boolean,
    |}) => {
      const sessionsPercent = getPercent(event.sessionsCount, sessionsCount);
      const comparedEvent = comparedGameJourneyMetrics
        ? findItem(
            isGroup
              ? comparedGameJourneyMetrics.eventGroups
              : comparedGameJourneyMetrics.events,
            event
          )
        : null;
      return {
        key: getJourneyKey(event.group, event.name, isGroup),
        name: event.name,
        group: event.group,
        isGroup,
        sessionsPercent,
        countPerSession: event.count / Math.max(1, event.sessionsCount),
        changeInPoints:
          comparedGameJourneyMetrics && comparedEvent
            ? getPointsChange(
                sessionsPercent,
                getPercent(
                  comparedEvent.sessionsCount,
                  comparedGameJourneyMetrics.sessionsCount
                )
              )
            : null,
      };
    }
  );
  const namedSteps = steps.filter(
    ({ name, isGroup }) => !isGroup && name !== otherStepsName
  );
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
        namedSteps.includes(step) &&
        step.endedPercent > 0 &&
        step.endedPercent === highestStepEndedPercent,
    })),
    events,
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
