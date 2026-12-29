// @flow
import {
  getGameJourneyAnalytics,
  getStepToImprove,
  type GameJourneyAnalytics,
} from './GameJourneyEvaluator';
import {
  type GameJourneyMetrics,
  type GameJourneyStepMetrics,
} from '../Utils/GDevelopServices/Analytics';

const createFakeStep = (
  name: string,
  sessionsReachedCount: number,
  sessionsEndedCount: number,
  overrides?: Partial<GameJourneyStepMetrics>
): GameJourneyStepMetrics => ({
  name,
  group: null,
  sessionsEndedAfterCompletingCount: 0,
  sessionsEndedAfterFailingCount: 0,
  sessionsReachedCount,
  sessionsEndedCount,
  sessionsCompletedCount: 0,
  sessionsFailedCount: 0,
  reachedCount: sessionsReachedCount,
  averageFirstReachedTimeInSeconds: 0,
  averagePlayedDurationInSeconds: 10,
  ...overrides,
});

const createFakeGameJourneyMetrics = (
  steps: Array<GameJourneyStepMetrics>,
  overrides?: Partial<GameJourneyMetrics>
): GameJourneyMetrics => ({
  gameId: 'fake-game-id',
  version: '1.0.0',
  firstDayIsoDate: '2027-01-01',
  lastDayIsoDate: '2027-01-02',
  sessionsCount: 200,
  sessionsWithPlayerInputCount: 180,
  playedDurations: [
    { durationInSeconds: 30, sessionsCount: 80 },
    { durationInSeconds: 60, sessionsCount: 70 },
    { durationInSeconds: 180, sessionsCount: 60 },
    { durationInSeconds: 300, sessionsCount: 50 },
    { durationInSeconds: 600, sessionsCount: 40 },
  ],
  steps,
  stepGroups: [],
  events: [],
  eventGroups: [],
  hiddenStepsCount: 0,
  ...overrides,
});

const getLosingMostPlayersNames = (
  gameJourneyAnalytics: GameJourneyAnalytics
) =>
  gameJourneyAnalytics.steps
    .filter(({ isLosingMostPlayers }) => isLosingMostPlayers)
    .map(({ name }) => name);

describe('GameJourneyEvaluator', () => {
  const levels = [
    createFakeStep('Menu', 200, 20),
    createFakeStep('Level 1', 180, 30, {
      reachedCount: 360,
      sessionsCompletedCount: 135,
      sessionsFailedCount: 45,
    }),
    createFakeStep('Level 2', 150, 80),
    createFakeStep('other', 70, 70),
  ];

  it('finds the step where the most sessions end', () => {
    const gameJourneyAnalytics = getGameJourneyAnalytics(
      createFakeGameJourneyMetrics(levels)
    );
    expect(getLosingMostPlayersNames(gameJourneyAnalytics)).toEqual([
      'Level 2',
    ]);
    expect(gameJourneyAnalytics.withoutPlayerInputPercent).toBe(10);
    expect(gameJourneyAnalytics.steps[1]).toEqual({
      key: 'Level 1',
      name: 'Level 1',
      group: null,
      isGroup: false,
      reachedPercent: 90,
      endedPercent: 15,
      endedAfterCompletingPercent: 0,
      endedAfterFailingPercent: 0,
      isLosingMostPlayers: false,
      averagePlayedDurationInSeconds: 10,
      completedPercent: 75,
      failedPercent: 25,
      reachedCountPerSession: 2,
      endedChangeInPoints: null,
    });

    const stepToImprove = getStepToImprove(gameJourneyAnalytics);
    expect(stepToImprove && stepToImprove.name).toBe('Level 2');
  });

  it('shows the groups with their steps, and is not worried by players leaving after completing them', () => {
    const createTrack = (
      name: string,
      reachedCount: number,
      endedCount: number,
      endedAfterCompletingCount: number
    ) =>
      createFakeStep(name, reachedCount, endedCount, {
        group: 'Track',
        sessionsEndedAfterCompletingCount: endedAfterCompletingCount,
      });
    const gameJourneyAnalytics = getGameJourneyAnalytics(
      createFakeGameJourneyMetrics(
        [
          createFakeStep('Menu', 200, 20),
          createTrack('City', 60, 30, 0),
          createFakeStep('Shop', 50, 0),
          createTrack('Desert', 150, 150, 140),
        ],
        { stepGroups: [createFakeStep('Track', 180, 180)] }
      )
    );
    expect(
      gameJourneyAnalytics.steps.map(({ key, isGroup }) => [key, isGroup])
    ).toEqual([
      ['Menu', false],
      ['Track\n', true],
      ['Track\nDesert', false],
      ['Track\nCity', false],
      ['Shop', false],
    ]);
    expect(getLosingMostPlayersNames(gameJourneyAnalytics)).toEqual(['City']);
  });

  it('uses the time played for the games with too few steps', () => {
    const gameJourneyAnalytics = getGameJourneyAnalytics(
      createFakeGameJourneyMetrics([
        createFakeStep('Menu', 200, 20),
        createFakeStep('Game', 180, 180),
      ])
    );
    expect(gameJourneyAnalytics.areStepsMeaningful).toBe(false);
    expect(getLosingMostPlayersNames(gameJourneyAnalytics)).toEqual([]);
    expect(getStepToImprove(gameJourneyAnalytics)).toBe(null);
    expect(
      gameJourneyAnalytics.durations.map(
        ({ fromSeconds, toSeconds, endedPercent, isLosingMostPlayers }) => [
          fromSeconds,
          toSeconds,
          endedPercent,
          isLosingMostPlayers,
        ]
      )
    ).toEqual([
      [0, 30, 60, true],
      [30, 60, 5, false],
      [60, 180, 5, false],
      [180, 300, 5, false],
      [300, 600, 5, false],
      [600, null, 20, false],
    ]);
  });

  it('compares with the previous version, when it was played enough', () => {
    const previousSteps = [
      createFakeStep('Menu', 100, 10),
      createFakeStep('Level 2', 90, 70),
    ];
    const getChanges = (previousSessionsCount: number) =>
      getGameJourneyAnalytics(
        createFakeGameJourneyMetrics(levels),
        createFakeGameJourneyMetrics(previousSteps, {
          sessionsCount: previousSessionsCount,
        })
      ).steps.map(({ endedChangeInPoints }) => endedChangeInPoints);
    expect(getChanges(100)).toEqual([0, null, -30, null]);
    expect(getChanges(19)).toEqual([null, null, null, null]);
  });

  it('gives no advice with too few sessions', () => {
    const gameJourneyAnalytics = getGameJourneyAnalytics(
      createFakeGameJourneyMetrics(levels, { sessionsCount: 19 })
    );
    expect(gameJourneyAnalytics.hasEnoughSessions).toBe(false);
    expect(getStepToImprove(gameJourneyAnalytics)).toBe(null);
  });
});
