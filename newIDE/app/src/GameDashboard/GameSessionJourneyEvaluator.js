// @flow
import {
  type GameJourneyMetrics,
  type GameJourneyStepMetrics,
  type GameJourneyEventMetrics,
  type GameSessionJourney,
  type GameSessionJourneyStep,
  type GameSessionJourneyEvent,
} from '../Utils/GDevelopServices/Analytics';
import { getJourneyKey } from './GameJourneyEvaluator';

/** Which sessions to look at. */
export type GameSessionFilter =
  | {| kind: 'new-players' |}
  | {| kind: 'returning-players' |}
  | {| kind: 'touch' |}
  | {| kind: 'no-touch' |}
  /** `key` is the one of a step (or of an event for `happened`), or of a group. */
  | {| kind: 'reached' | 'completed' | 'failed' | 'happened', key: string |};

const isMatchingKey = (
  { name, group }: { +name: string, +group: string | null, ... },
  key: string
): boolean =>
  getJourneyKey(group, name) === key ||
  (!!group && getJourneyKey(null, group, true) === key);

export const isSessionMatchingFilter = (
  session: GameSessionJourney,
  filter: GameSessionFilter
): boolean => {
  if (filter.kind === 'new-players') return session.isNewPlayer;
  if (filter.kind === 'returning-players') return !session.isNewPlayer;
  if (filter.kind === 'touch') return session.hasTouch;
  if (filter.kind === 'no-touch') return !session.hasTouch;
  const { kind, key } = filter;
  if (kind === 'happened')
    return session.events.some(event => isMatchingKey(event, key));
  return session.steps.some(
    step =>
      isMatchingKey(step, key) &&
      (kind === 'reached' ||
        (kind === 'completed' ? step.isCompleted : step.isFailed))
  );
};

type StepTotals = {|
  ...GameJourneyStepMetrics,
  firstReachedTimeTotal: number,
  playedDurationTotal: number,
|};

type EventTotals = {|
  ...GameJourneyEventMetrics,
  firstTimeTotal: number,
|};

const getOrAdd = <T>(map: Map<string, T>, key: string, create: () => T): T => {
  const existingValue = map.get(key);
  if (existingValue) return existingValue;
  const newValue = create();
  map.set(key, newValue);
  return newValue;
};

/**
 * Does the same as the backend, but only for some sessions.
 */
export const getGameJourneyMetricsOfSessions = (
  gameJourneyMetrics: GameJourneyMetrics,
  sessions: Array<GameSessionJourney>
): GameJourneyMetrics => {
  const stepTotalsByKey = new Map<string, StepTotals>();
  const eventTotalsByKey = new Map<string, EventTotals>();
  const sumSessions = (isCounted: GameSessionJourney => boolean): number =>
    Math.round(
      sessions
        .filter(isCounted)
        .reduce(
          (sum, { representedSessionsCount }) => sum + representedSessionsCount,
          0
        )
    );

  const addSteps = (
    key: string,
    name: string,
    group: string | null,
    session: GameSessionJourney,
    steps: Array<GameSessionJourneyStep>
  ) => {
    const weight = session.representedSessionsCount;
    const totals = getOrAdd(stepTotalsByKey, key, () => ({
      name,
      group,
      sessionsReachedCount: 0,
      sessionsCompletedCount: 0,
      sessionsFailedCount: 0,
      sessionsEndedCount: 0,
      sessionsEndedAfterCompletingCount: 0,
      sessionsEndedAfterFailingCount: 0,
      reachedCount: 0,
      averageFirstReachedTimeInSeconds: 0,
      averagePlayedDurationInSeconds: 0,
      firstReachedTimeTotal: 0,
      playedDurationTotal: 0,
    }));
    totals.sessionsReachedCount += weight;
    if (steps.some(({ isCompleted }) => isCompleted))
      totals.sessionsCompletedCount += weight;
    if (steps.some(({ isFailed }) => isFailed))
      totals.sessionsFailedCount += weight;
    const lastStep = session.steps[session.lastStepIndex];
    if (steps.includes(lastStep)) {
      totals.sessionsEndedCount += weight;
      if (session.lastStepOutcome === 'failed')
        totals.sessionsEndedAfterFailingCount += weight;
      else if (lastStep.isCompleted)
        totals.sessionsEndedAfterCompletingCount += weight;
    }
    totals.firstReachedTimeTotal +=
      weight *
      Math.min(
        ...steps.map(
          ({ firstReachedTimeInSeconds }) => firstReachedTimeInSeconds
        )
      );
    steps.forEach(step => {
      totals.reachedCount += weight * step.reachedCount;
      totals.playedDurationTotal += weight * step.playedDurationInSeconds;
    });
  };
  const addEvents = (
    key: string,
    name: string,
    group: string | null,
    session: GameSessionJourney,
    events: Array<GameSessionJourneyEvent>
  ) => {
    const weight = session.representedSessionsCount;
    const totals = getOrAdd(eventTotalsByKey, key, () => ({
      name,
      group,
      sessionsCount: 0,
      count: 0,
      averageFirstTimeInSeconds: 0,
      firstTimeTotal: 0,
    }));
    totals.sessionsCount += weight;
    totals.firstTimeTotal +=
      weight *
      Math.min(...events.map(({ firstTimeInSeconds }) => firstTimeInSeconds));
    events.forEach(event => {
      totals.count += weight * event.count;
    });
  };

  sessions.forEach(session => {
    session.steps.forEach(step =>
      addSteps(
        getJourneyKey(step.group, step.name),
        step.name,
        step.group,
        session,
        [step]
      )
    );
    new Set(session.steps.map(({ group }) => group)).forEach(group => {
      if (!group) return;
      addSteps(
        getJourneyKey(null, group, true),
        group,
        null,
        session,
        session.steps.filter(step => step.group === group)
      );
    });
    session.events.forEach(event =>
      addEvents(
        getJourneyKey(event.group, event.name),
        event.name,
        event.group,
        session,
        [event]
      )
    );
    new Set(session.events.map(({ group }) => group)).forEach(group => {
      if (!group) return;
      addEvents(
        getJourneyKey(null, group, true),
        group,
        null,
        session,
        session.events.filter(event => event.group === group)
      );
    });
  });

  const stepsWithKey = [...stepTotalsByKey].map(
    ([key, { firstReachedTimeTotal, playedDurationTotal, ...step }]) => ({
      key,
      step: {
        ...step,
        averageFirstReachedTimeInSeconds:
          firstReachedTimeTotal / step.sessionsReachedCount,
        averagePlayedDurationInSeconds:
          playedDurationTotal / step.sessionsReachedCount,
      },
    })
  );
  const eventsWithKey = [...eventTotalsByKey].map(
    ([key, { firstTimeTotal, ...event }]) => ({
      key,
      event: {
        ...event,
        averageFirstTimeInSeconds: firstTimeTotal / event.sessionsCount,
      },
    })
  );
  const isGroupKey = (key: string) => key.endsWith('\n');
  // Only show the steps that the subscription of the user allows.
  const isListed = (
    items: $ReadOnlyArray<{ +name: string, +group: string | null, ... }>,
    { name, group }: { +name: string, +group: string | null, ... }
  ) => items.some(item => item.name === name && item.group === group);

  return {
    ...gameJourneyMetrics,
    sessionsCount: sumSessions(() => true),
    sessionsWithPlayerInputCount: sumSessions(
      ({ hasPlayerInput }) => hasPlayerInput
    ),
    playedDurations: gameJourneyMetrics.playedDurations.map(
      ({ durationInSeconds }) => ({
        durationInSeconds,
        sessionsCount: sumSessions(
          ({ playedDurationInSeconds }) =>
            playedDurationInSeconds >= durationInSeconds
        ),
      })
    ),
    steps: stepsWithKey
      .filter(({ key }) => !isGroupKey(key))
      .map(({ step }) => step)
      .filter(step => isListed(gameJourneyMetrics.steps, step))
      .sort(
        (a, b) =>
          a.averageFirstReachedTimeInSeconds -
          b.averageFirstReachedTimeInSeconds
      ),
    stepGroups: stepsWithKey
      .filter(({ key }) => isGroupKey(key))
      .map(({ step }) => step),
    events: eventsWithKey
      .filter(({ key }) => !isGroupKey(key))
      .map(({ event }) => event)
      .filter(event => isListed(gameJourneyMetrics.events, event))
      .sort((a, b) => b.sessionsCount - a.sessionsCount),
    eventGroups: eventsWithKey
      .filter(({ key }) => isGroupKey(key))
      .map(({ event }) => event),
  };
};

export type GameJourneyNextStep = {|
  /** Null when players stop playing. */
  step: {| name: string, group: string | null |} | null,
  percent: number,
|};

/** A longer path is not given by the backend. */
const pathMaxLength = 100;
const maxNextStepsCount = 4;

/**
 * @returns where players go after a step (or after any step of a group), the most frequent first.
 */
export const getNextSteps = (
  sessions: Array<GameSessionJourney>,
  key: string
): Array<GameJourneyNextStep> => {
  const nextSteps = new Map<
    string,
    {| step: {| name: string, group: string | null |} | null, count: number |}
  >();
  let total = 0;
  sessions.forEach(session => {
    const reachedSteps = session.path
      .filter(({ kind }) => kind === 'reached')
      .map(({ index }) => session.steps[index])
      .filter(Boolean);
    reachedSteps.forEach((step, index) => {
      if (!isMatchingKey(step, key)) return;
      const nextStep = reachedSteps[index + 1];
      if (!nextStep && session.path.length >= pathMaxLength) return;

      const weight = session.representedSessionsCount;
      total += weight;
      const next = getOrAdd(
        nextSteps,
        // A step can't have an empty name.
        nextStep ? getJourneyKey(nextStep.group, nextStep.name) : '',
        () => ({
          step: nextStep
            ? { name: nextStep.name, group: nextStep.group }
            : null,
          count: 0,
        })
      );
      next.count += weight;
    });
  });
  return [...nextSteps.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, maxNextStepsCount)
    .map(({ step, count }) => ({ step, percent: (100 * count) / total }));
};

/**
 * @returns the number recorded with an event that half of the sessions exceed: an
 * average would be changed by a single absurd value. Null when there is none.
 */
export const getEventMedianValue = (
  sessions: Array<GameSessionJourney>,
  key: string
): number | null => {
  const values: Array<{| value: number, weight: number |}> = [];
  sessions.forEach(({ events, representedSessionsCount }) =>
    events.forEach(({ name, group, lastValue }) => {
      if (lastValue !== null && getJourneyKey(group, name) === key)
        values.push({ value: lastValue, weight: representedSessionsCount });
    })
  );
  values.sort((a, b) => a.value - b.value);
  const halfWeight = values.reduce((sum, { weight }) => sum + weight, 0) / 2;
  let weightBefore = 0;
  for (const { value, weight } of values) {
    weightBefore += weight;
    if (weightBefore >= halfWeight) return value;
  }
  return null;
};
