// @flow
import {
  getEventMedianValue,
  getGameJourneyMetricsOfSessions,
  getNextSteps,
  isSessionMatchingFilter,
  type GameSessionFilter,
} from './GameSessionJourneyEvaluator';
import {
  type GameJourneyMetrics,
  type GameSessionJourney,
  type GameSessionJourneyEvent,
  type GameSessionJourneyStep,
} from '../Utils/GDevelopServices/Analytics';

const createStep = (
  name: string,
  group: string | null,
  overrides?: Partial<GameSessionJourneyStep>
): GameSessionJourneyStep => ({
  name,
  group,
  firstReachedTimeInSeconds: 0,
  playedDurationInSeconds: 10,
  reachedCount: 1,
  isCompleted: false,
  isFailed: false,
  ...overrides,
});

const createEvent = (
  name: string,
  group: string | null,
  lastValue: number | null = null
): GameSessionJourneyEvent => ({
  name,
  group,
  firstTimeInSeconds: 1,
  count: 1,
  lastValue,
});

/** `path` is written like in the game engine: `0` reached, `0c` completed, `0f` failed, `e0` happened. */
const createSession = (
  steps: Array<GameSessionJourneyStep>,
  path: string,
  overrides?: Partial<GameSessionJourney>
): GameSessionJourney => ({
  isoDate: '2027-01-01',
  version: '1.0.0',
  source: 'gd.games',
  country: 'FR',
  hasTouch: false,
  isNewPlayer: true,
  hasPlayerInput: true,
  playedDurationInSeconds: 45,
  representedSessionsCount: 1,
  lastStepIndex: steps.length - 1,
  lastStepOutcome: null,
  steps,
  events: [],
  path: path.split(' ').map(item => ({
    kind: item.startsWith('e')
      ? 'happened'
      : item.endsWith('c')
      ? 'completed'
      : item.endsWith('f')
      ? 'failed'
      : 'reached',
    index: parseInt(item.replace('e', ''), 10),
  })),
  ...overrides,
});

const menu = createStep('Menu', null, { isCompleted: true });
const desert = createStep('Desert', 'Track');
const completedCity = createStep('City', 'Track', {
  isCompleted: true,
  firstReachedTimeInSeconds: 30,
  reachedCount: 2,
});

// A racing game, where tracks are chosen in any order.
const twoTracksSession = createSession(
  [menu, desert, completedCity],
  '0 e0 0c 1 0 0c 2 2c 2 2c',
  {
    representedSessionsCount: 3,
    lastStepOutcome: 'completed',
    events: [createEvent('Red', 'Car', 100)],
  }
);
const desertSession = createSession([menu, desert], '0 0c 1', {
  hasTouch: true,
  events: [createEvent('Red', 'Car', 1e12)],
});
const menuSession = createSession([createStep('Menu', null)], '0', {
  isNewPlayer: false,
  hasPlayerInput: false,
  playedDurationInSeconds: 5,
});
const sessions = [twoTracksSession, desertSession, menuSession];

const emptyStep = {
  sessionsReachedCount: 0,
  sessionsCompletedCount: 0,
  sessionsFailedCount: 0,
  sessionsEndedCount: 0,
  sessionsEndedAfterCompletingCount: 0,
  sessionsEndedAfterFailingCount: 0,
  reachedCount: 0,
  averageFirstReachedTimeInSeconds: 0,
  averagePlayedDurationInSeconds: 0,
};
const gameJourneyMetrics: GameJourneyMetrics = {
  gameId: 'fake-game-id',
  version: '1.0.0',
  firstDayIsoDate: '2027-01-01',
  lastDayIsoDate: '2027-01-01',
  sessionsCount: 5,
  sessionsWithPlayerInputCount: 4,
  playedDurations: [{ durationInSeconds: 30, sessionsCount: 4 }],
  steps: [
    { ...emptyStep, name: 'Menu', group: null },
    { ...emptyStep, name: 'Desert', group: 'Track' },
    { ...emptyStep, name: 'City', group: 'Track' },
  ],
  stepGroups: [{ ...emptyStep, name: 'Track', group: null }],
  events: [
    {
      name: 'Red',
      group: 'Car',
      sessionsCount: 4,
      count: 4,
      averageFirstTimeInSeconds: 1,
    },
  ],
  eventGroups: [],
  hiddenStepsCount: 0,
};

describe('GameSessionJourneyEvaluator', () => {
  it('counts the sessions like the backend, each with its weight', () => {
    const metrics = getGameJourneyMetricsOfSessions(
      gameJourneyMetrics,
      sessions
    );
    expect(metrics.sessionsCount).toBe(5);
    expect(metrics.sessionsWithPlayerInputCount).toBe(4);
    expect(metrics.playedDurations).toEqual([
      { durationInSeconds: 30, sessionsCount: 4 },
    ]);
    expect(
      metrics.steps.map(step => [
        step.name,
        step.sessionsReachedCount,
        step.sessionsCompletedCount,
        step.sessionsEndedCount,
        step.sessionsEndedAfterCompletingCount,
      ])
    ).toEqual([
      ['Menu', 5, 4, 1, 0],
      ['Desert', 4, 0, 1, 0],
      ['City', 3, 3, 3, 3],
    ]);
    expect(metrics.stepGroups).toEqual([
      {
        name: 'Track',
        group: null,
        sessionsReachedCount: 4,
        sessionsCompletedCount: 3,
        sessionsFailedCount: 0,
        sessionsEndedCount: 4,
        sessionsEndedAfterCompletingCount: 3,
        sessionsEndedAfterFailingCount: 0,
        reachedCount: 10,
        averageFirstReachedTimeInSeconds: 0,
        averagePlayedDurationInSeconds: 17.5,
      },
    ]);
    expect(metrics.eventGroups).toEqual([
      {
        name: 'Car',
        group: null,
        sessionsCount: 4,
        count: 4,
        averageFirstTimeInSeconds: 1,
      },
    ]);
  });

  it('finds the sessions of some players, or which did something', () => {
    const find = (filter: GameSessionFilter) =>
      sessions.filter(session => isSessionMatchingFilter(session, filter));
    expect(find({ kind: 'new-players' })).toEqual([
      twoTracksSession,
      desertSession,
    ]);
    expect(find({ kind: 'returning-players' })).toEqual([menuSession]);
    expect(find({ kind: 'touch' })).toEqual([desertSession]);
    expect(find({ kind: 'reached', key: 'Track\n' })).toEqual([
      twoTracksSession,
      desertSession,
    ]);
    expect(find({ kind: 'reached', key: 'Track\nCity' })).toEqual([
      twoTracksSession,
    ]);
    expect(find({ kind: 'completed', key: 'Track\nDesert' })).toEqual([]);
    expect(find({ kind: 'happened', key: 'Car\nRed' })).toHaveLength(2);
  });

  it('tells what players do after a step, whatever the order of the game', () => {
    expect(getNextSteps(sessions, 'Menu')).toEqual([
      { step: { name: 'Desert', group: 'Track' }, percent: 50 },
      { step: { name: 'City', group: 'Track' }, percent: 37.5 },
      { step: null, percent: 12.5 },
    ]);
    expect(getNextSteps(sessions, 'Track\nCity')).toEqual([
      { step: { name: 'City', group: 'Track' }, percent: 50 },
      { step: null, percent: 50 },
    ]);
    expect(getNextSteps(sessions, 'Unknown')).toEqual([]);
  });

  it('is not fooled by an absurd value', () => {
    expect(getEventMedianValue(sessions, 'Car\nRed')).toBe(100);
    expect(getEventMedianValue(sessions, 'Unknown')).toBe(null);
  });
});
