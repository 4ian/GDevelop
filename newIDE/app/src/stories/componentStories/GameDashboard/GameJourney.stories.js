// @flow
import * as React from 'react';
import MockAdapter from 'axios-mock-adapter';
import paperDecorator from '../../PaperDecorator';
import { GameAnalyticsPanel } from '../../../GameDashboard/GameAnalyticsPanel';
import AuthenticatedUserContext from '../../../Profile/AuthenticatedUserContext';
import {
  fakeSilverAuthenticatedUser,
  fakeAuthenticatedUserWithNoSubscription,
  game1,
  gameRollingMetricsFor364Days,
} from '../../../fixtures/GDevelopServicesTestData';
import { GDevelopAnalyticsApi } from '../../../Utils/GDevelopServices/ApiConfigs';
import {
  client as analyticsApiClient,
  type GameJourneyMetrics,
  type GameJourneyStepMetrics,
  type GameSessionJourney,
} from '../../../Utils/GDevelopServices/Analytics';
import { apiClient as usageApiClient } from '../../../Utils/GDevelopServices/Usage';
import { type AuthenticatedUser } from '../../../Profile/AuthenticatedUserContext';
import { getGameJourneyMetricsOfSessions } from '../../../GameDashboard/GameSessionJourneyEvaluator';
import { defaultGameMetricsBenchmarks } from '../../../GameDashboard/GameAnalyticsEvaluator';

export default {
  title: 'GameDashboard/GameJourney',
  component: GameAnalyticsPanel,
  decorators: [paperDecorator],
};

const createStep = (
  name: string,
  sessionsReachedCount: number,
  sessionsEndedCount: number,
  averagePlayedDurationInSeconds: number,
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
  averagePlayedDurationInSeconds,
  ...overrides,
});

const createGameJourneyMetrics = (
  steps: Array<GameJourneyStepMetrics>,
  overrides?: Partial<GameJourneyMetrics>
): GameJourneyMetrics => ({
  gameId: game1.id,
  version: '1.1.0',
  firstDayIsoDate: '2027-01-01',
  lastDayIsoDate: '2027-01-20',
  sessionsCount: 1000,
  sessionsWithPlayerInputCount: 870,
  playedDurations: [
    { durationInSeconds: 30, sessionsCount: 620 },
    { durationInSeconds: 60, sessionsCount: 510 },
    { durationInSeconds: 180, sessionsCount: 330 },
    { durationInSeconds: 300, sessionsCount: 210 },
    { durationInSeconds: 600, sessionsCount: 90 },
  ],
  steps,
  stepGroups: [],
  events: [],
  eventGroups: [],
  hiddenStepsCount: 0,
  ...overrides,
});

const levelsJourney = createGameJourneyMetrics([
  createStep('Main menu', 1000, 90, 12, { reachedCount: 1700 }),
  createStep('Level 1', 910, 110, 48, {
    reachedCount: 1270,
    sessionsFailedCount: 230,
    sessionsCompletedCount: 800,
  }),
  createStep('Level 2', 800, 430, 190, {
    reachedCount: 3360,
    sessionsFailedCount: 610,
    sessionsCompletedCount: 370,
  }),
  createStep('Shop', 340, 10, 21),
  createStep('Level 3', 360, 120, 95, {
    reachedCount: 540,
    sessionsFailedCount: 150,
    sessionsCompletedCount: 240,
  }),
  createStep('Boss', 240, 60, 130, { sessionsCompletedCount: 180 }),
  createStep('Credits', 180, 180, 30),
]);
const previousLevelsJourney = createGameJourneyMetrics(
  [
    createStep('Main menu', 700, 90, 14),
    createStep('Level 1', 610, 60, 55),
    createStep('Level 2', 550, 250, 160),
    createStep('Level 3', 300, 300, 80),
  ],
  { version: '1.0.0', sessionsCount: 700 }
);

const renderWithGameJourneyMetrics = (
  status: number,
  gameJourneyMetrics: Array<GameJourneyMetrics> | null,
  authenticatedUser: AuthenticatedUser = fakeSilverAuthenticatedUser,
  gameSessionJourneys: Array<GameSessionJourney> = []
) => {
  new MockAdapter(usageApiClient).onGet(/game-ad-earning/).reply(200, []);
  const mock = new MockAdapter(analyticsApiClient);
  mock
    .onGet(`${GDevelopAnalyticsApi.baseUrl}/game-metrics`)
    .reply(200, gameRollingMetricsFor364Days)
    .onGet(`${GDevelopAnalyticsApi.baseUrl}/game-metrics-benchmarks`)
    .reply(200, defaultGameMetricsBenchmarks)
    .onGet(`${GDevelopAnalyticsApi.baseUrl}/game-journey-metrics`)
    .reply(status, gameJourneyMetrics)
    .onGet(`${GDevelopAnalyticsApi.baseUrl}/game-session-journeys`)
    .reply(status, gameSessionJourneys);
  return (
    <AuthenticatedUserContext.Provider value={authenticatedUser}>
      <GameAnalyticsPanel game={game1} />
    </AuthenticatedUserContext.Provider>
  );
};

export const WithLevels = (): React.Node =>
  renderWithGameJourneyMetrics(200, [levelsJourney, previousLevelsJourney]);

// The tracks of a racing game can be played in any order.
const createRacingSession = (index: number): GameSessionJourney => {
  const createSessionStep = (
    name: string,
    group: string | null,
    isCompleted: boolean
  ) => ({
    name,
    group,
    firstReachedTimeInSeconds: group ? 15 : 0,
    playedDurationInSeconds: group ? 70 : 15,
    reachedCount: 1,
    isCompleted,
    isFailed: !!group && !isCompleted && index % 2 === 0,
  });
  const isNewPlayer = index % 3 !== 0;
  const trackName = ['Desert', 'City', 'Desert', 'Snow'][index % 4];
  const isTrackCompleted = trackName !== 'Snow' && index % 5 !== 0;
  const isOnlyMenu = index % 9 === 0;
  const steps = [createSessionStep('Main menu', null, !isOnlyMenu)];
  if (!isOnlyMenu)
    steps.push(createSessionStep(trackName, 'Track', isTrackCompleted));
  return {
    isoDate: '2027-01-10',
    version: '1.0.0',
    source: 'gd.games',
    country: 'FR',
    hasTouch: index % 2 === 0,
    isNewPlayer,
    hasPlayerInput: !isOnlyMenu,
    playedDurationInSeconds: isOnlyMenu ? 15 : 85,
    representedSessionsCount: 2,
    lastStepIndex: isOnlyMenu || isTrackCompleted ? 0 : 1,
    // Back in the menu after a completed track.
    lastStepOutcome:
      !isOnlyMenu && !isTrackCompleted && steps[1].isFailed ? 'failed' : null,
    steps,
    events: isOnlyMenu
      ? []
      : [
          {
            name: isNewPlayer ? 'Red' : 'Blue',
            group: 'Car',
            firstTimeInSeconds: 8,
            count: 1,
            lastValue: null,
          },
          {
            name: 'Lap time',
            group: null,
            firstTimeInSeconds: 60,
            count: 2,
            lastValue: 40 + (index % 20),
          },
        ],
    path: isOnlyMenu
      ? [{ kind: 'reached', index: 0 }]
      : [
          { kind: 'reached', index: 0 },
          { kind: 'happened', index: 0 },
          { kind: 'completed', index: 0 },
          { kind: 'reached', index: 1 },
          ...(isTrackCompleted
            ? [{ kind: 'completed', index: 1 }, { kind: 'reached', index: 0 }]
            : []),
        ],
  };
};
const racingSessions = Array.from({ length: 180 }, (_, index) =>
  createRacingSession(index)
);
const racingJourney = getGameJourneyMetricsOfSessions(
  createGameJourneyMetrics(
    ['Main menu', 'Desert', 'City', 'Snow'].map(name =>
      createStep(name, 0, 0, 0, {
        group: name === 'Main menu' ? null : 'Track',
      })
    ),
    {
      version: '1.0.0',
      events: [['Red', 'Car'], ['Blue', 'Car'], ['Lap time', null]].map(
        ([name, group]) => ({
          name: name || '',
          group,
          sessionsCount: 0,
          count: 0,
          averageFirstTimeInSeconds: 0,
        })
      ),
    }
  ),
  racingSessions
);

export const WithARacingGame = (): React.Node =>
  renderWithGameJourneyMetrics(
    200,
    [racingJourney],
    fakeSilverAuthenticatedUser,
    racingSessions
  );

export const WithASingleScene = (): React.Node =>
  renderWithGameJourneyMetrics(200, [
    createGameJourneyMetrics([createStep('Game', 1000, 1000, 95)]),
  ]);

// The names are sent by the games: they can be anything.
export const WithManyStepsAndLimitsReached = (): React.Node =>
  renderWithGameJourneyMetrics(
    200,
    [
      createGameJourneyMetrics(
        [
          ...Array.from({ length: 50 }, (_, index) =>
            createStep(
              index === 3
                ? '<img src=x onerror=alert(1)> A very long name of a step'
                : `Level ${index + 1}`,
              1000 - index * 18,
              index === 30 ? 200 : 14,
              20
            )
          ),
          createStep('other', 90, 86, 20),
        ],
        { hiddenStepsCount: 17 }
      ),
    ],
    fakeAuthenticatedUserWithNoSubscription
  );

export const WithTooFewSessions = (): React.Node =>
  renderWithGameJourneyMetrics(200, [
    createGameJourneyMetrics([createStep('Main menu', 7, 7, 12)], {
      sessionsCount: 7,
    }),
  ]);

export const WithoutJourney = (): React.Node =>
  renderWithGameJourneyMetrics(200, []);

export const WithError = (): React.Node =>
  renderWithGameJourneyMetrics(500, null);
