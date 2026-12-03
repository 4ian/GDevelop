// @flow
import {
  getGameAnalytics,
  getGameVersionAnalytics,
  getGameSourceAnalytics,
  getGameCountryAnalytics,
} from './GameAnalyticsEvaluator';
import {
  type GameMetrics,
  type GameMetricsBreakdown,
} from '../Utils/GDevelopServices/Analytics';

const todayDate = new Date('2026-11-20T10:00:00Z');

const createFakeGameMetrics = (
  date: string,
  {
    playersCount,
    newPlayersCount,
    bouncedPlayersCount,
    d1RetainedPlayersCount,
  }: {|
    playersCount: number,
    newPlayersCount: number,
    bouncedPlayersCount: number,
    d1RetainedPlayersCount: number,
  |}
): GameMetrics => ({
  date,
  sessions: {
    d0Sessions: playersCount * 2,
    d0SessionsDurationTotal: playersCount * 120,
  },
  players: {
    d0Players: playersCount,
    d0NewPlayers: newPlayersCount,
    d0PlayersBelow60s: bouncedPlayersCount,
    d0PlayersBelow180s: bouncedPlayersCount,
    d0PlayersBelow300s: bouncedPlayersCount,
    d0PlayersBelow600s: playersCount,
    d0PlayersBelow900s: playersCount,
  },
  retention: {
    d1RetainedPlayers: d1RetainedPlayersCount,
    d2RetainedPlayers: 0,
    d3RetainedPlayers: 0,
    d4RetainedPlayers: 0,
    d5RetainedPlayers: 0,
    d6RetainedPlayers: 0,
    d7RetainedPlayers: 0,
  },
});

const createFakeGameMetricsBreakdown = (
  value: string,
  playersCount: number,
  bouncedPlayersCount: number
): GameMetricsBreakdown => ({
  value,
  d0Players: playersCount,
  d0SessionsDurationTotal: playersCount * 120,
  d0PlayersWithDuration: playersCount,
  d0PlayersBelow60s: bouncedPlayersCount,
});

const createFakeGameMetricsWithBreakdowns = (
  date: string,
  gameMetricsBreakdowns: Array<GameMetricsBreakdown>
): GameMetrics => ({
  ...createFakeGameMetrics(date, {
    playersCount: 0,
    newPlayersCount: 0,
    bouncedPlayersCount: 0,
    d1RetainedPlayersCount: 0,
  }),
  versions: gameMetricsBreakdowns,
  sources: gameMetricsBreakdowns,
  countries: gameMetricsBreakdowns,
});

describe('GameAnalyticsEvaluator', () => {
  it('summarizes the period, today included, and compares it to the previous period', () => {
    const gameAnalytics = getGameAnalytics(
      [
        createFakeGameMetrics('2026-11-20', {
          playersCount: 5,
          newPlayersCount: 5,
          bouncedPlayersCount: 1,
          d1RetainedPlayersCount: 2,
        }),
        createFakeGameMetrics('2026-11-19', {
          playersCount: 30,
          newPlayersCount: 20,
          bouncedPlayersCount: 6,
          d1RetainedPlayersCount: 4,
        }),
        createFakeGameMetrics('2026-11-18', {
          playersCount: 50,
          newPlayersCount: 40,
          bouncedPlayersCount: 10,
          d1RetainedPlayersCount: 0,
        }),
        // The previous week.
        createFakeGameMetrics('2026-11-10', {
          playersCount: 40,
          newPlayersCount: 40,
          bouncedPlayersCount: 20,
          d1RetainedPlayersCount: 0,
        }),
      ],
      'week',
      { todayDate }
    );

    expect(gameAnalytics.summary).toEqual({
      playersCount: 85,
      newPlayersCount: 65,
      returningPlayersCount: 20,
      sessionsCount: 170,
      sessionsWithAdsCount: 0,
      bounceRatePercent: 20,
      playedDurationPerPlayerInSeconds: 120,
      loadingDurationPerSessionInSeconds: null,
      loadedSessionsPercent: null,
    });
    expect(gameAnalytics.previousSummary).toEqual({
      playersCount: 40,
      newPlayersCount: 40,
      returningPlayersCount: 0,
      sessionsCount: 80,
      sessionsWithAdsCount: 0,
      bounceRatePercent: 50,
      playedDurationPerPlayerInSeconds: 120,
      loadingDurationPerSessionInSeconds: null,
      loadedSessionsPercent: null,
    });

    expect(gameAnalytics.overTime.map(point => point.playersCount)).toEqual([
      0,
      0,
      0,
      0,
      50,
      30,
      5,
    ]);
    // Days without players have no rate.
    expect(gameAnalytics.overTime[0].bounceRatePercent).toBe(null);
    expect(gameAnalytics.overTime[0].playedDurationPerPlayerInMinutes).toBe(
      null
    );
    expect(gameAnalytics.overTime[5].bounceRatePercent).toBe(20);
    // A day with a few players shows its real rate.
    expect(gameAnalytics.overTime[6].bounceRatePercent).toBe(20);

    expect(gameAnalytics.playedDurationSteps).toEqual([
      { durationInMinutes: 0, playersPercent: 100 },
      { durationInMinutes: 1, playersPercent: 80 },
      { durationInMinutes: 3, playersPercent: 80 },
      { durationInMinutes: 5, playersPercent: 80 },
      { durationInMinutes: 10, playersPercent: 0 },
      { durationInMinutes: 15, playersPercent: 0 },
    ]);

    // Retention is not shown under 100 new players.
    expect(gameAnalytics.retentionDays).toBe(null);
  });

  it('leaves out the players whose played duration is unknown', () => {
    const gameMetrics = createFakeGameMetrics('2026-11-20', {
      playersCount: 100,
      newPlayersCount: 100,
      bouncedPlayersCount: 20,
      d1RetainedPlayersCount: 0,
    });
    const { players } = gameMetrics;
    if (!players) throw new Error('Should have players.');
    const { summary, playedDurationSteps } = getGameAnalytics(
      [{ ...gameMetrics, players: { ...players, d0PlayersWithDuration: 80 } }],
      'week',
      { todayDate }
    );

    expect(summary.playersCount).toBe(100);
    expect(summary.bounceRatePercent).toBe(25);
    expect(summary.playedDurationPerPlayerInSeconds).toBe(150);
    if (!playedDurationSteps) throw new Error('Should have steps.');
    expect(playedDurationSteps[1].playersPercent).toBe(75);
  });

  it('gives the same advice as the weekly email', () => {
    const getInsight = (
      bouncedPlayersCount: number,
      d1RetainedPlayersCount: number
    ) =>
      getGameAnalytics(
        [
          // Today is not finished: the players who came back today are not counted.
          createFakeGameMetrics('2026-11-20', {
            playersCount: 0,
            newPlayersCount: 0,
            bouncedPlayersCount: 0,
            d1RetainedPlayersCount: 50,
          }),
          createFakeGameMetrics('2026-11-19', {
            playersCount: 100,
            newPlayersCount: 50,
            bouncedPlayersCount,
            d1RetainedPlayersCount,
          }),
          createFakeGameMetrics('2026-11-18', {
            playersCount: 100,
            newPlayersCount: 100,
            bouncedPlayersCount,
            d1RetainedPlayersCount: 0,
          }),
        ],
        'week',
        { todayDate }
      ).insight;

    expect(getInsight(35, 50)).toBe('highBounce');
    expect(getInsight(34, 3)).toBe('lowRetention');
    expect(getInsight(34, 4)).toBe('readyToGrow');
  });

  it('marks the days with a Marketing Boost or a new build, and counts the players on a touch device', () => {
    const gameAnalytics = getGameAnalytics(
      [
        {
          ...createFakeGameMetrics('2026-11-19', {
            playersCount: 40,
            newPlayersCount: 20,
            bouncedPlayersCount: 4,
            d1RetainedPlayersCount: 0,
          }),
          platforms: {
            d0TouchPlayers: 30,
          },
        },
        // A day before the players were counted per platform.
        createFakeGameMetrics('2026-11-18', {
          playersCount: 60,
          newPlayersCount: 20,
          bouncedPlayersCount: 4,
          d1RetainedPlayersCount: 0,
        }),
      ],
      'week',
      {
        todayDate,
        gameFeaturings: [
          {
            gameId: 'game-id',
            featuring: 'games-platform-home',
            createdAt: Date.parse('2026-11-16T15:00:00Z') / 1000,
            updatedAt: Date.parse('2026-11-16T15:00:00Z') / 1000,
            expiresAt: Date.parse('2026-11-18T15:00:00Z') / 1000,
          },
        ],
        builds: [
          {
            id: 'build-id',
            userId: 'user-id',
            type: 'web-build',
            status: 'complete',
            updatedAt: Date.parse('2026-11-19T08:00:00Z'),
          },
        ],
      }
    );

    expect(
      gameAnalytics.overTime.map(point => point.hasMarketingBoost)
    ).toEqual([false, false, true, true, true, false, false]);
    expect(gameAnalytics.overTime.map(point => point.buildsCount)).toEqual([
      0,
      0,
      0,
      0,
      0,
      1,
      0,
    ]);
    expect(gameAnalytics.playerPlatforms).toEqual({
      touchPlayersPercent: 75,
    });
  });

  it('hides the rates of a game with too few players', () => {
    const gameAnalytics = getGameAnalytics(
      [
        createFakeGameMetrics('2026-11-19', {
          playersCount: 3,
          newPlayersCount: 2,
          bouncedPlayersCount: 3,
          d1RetainedPlayersCount: 1,
        }),
      ],
      'month',
      { todayDate }
    );

    expect(gameAnalytics.summary.playersCount).toBe(3);
    expect(gameAnalytics.summary.bounceRatePercent).toBe(null);
    expect(gameAnalytics.summary.playedDurationPerPlayerInSeconds).toBe(null);
    expect(gameAnalytics.previousSummary).toBe(null);
    expect(gameAnalytics.playedDurationSteps).toBe(null);
    expect(gameAnalytics.retentionDays).toBe(null);
    expect(gameAnalytics.playerPlatforms).toBe(null);
    expect(gameAnalytics.insight).toBe('fewPlayers');
    expect(gameAnalytics.overTime.length).toBe(30);
  });

  it('averages the loading time and gives the share of sessions which finished loading', () => {
    const gameMetrics = createFakeGameMetrics('2026-11-19', {
      playersCount: 30,
      newPlayersCount: 30,
      bouncedPlayersCount: 3,
      d1RetainedPlayersCount: 0,
    });
    const gameAnalytics = getGameAnalytics(
      [
        {
          ...gameMetrics,
          sessions: {
            d0Sessions: 60,
            d0SessionsDurationTotal: 3600,
            d0SessionsMeasuringLoading: 50,
            d0SessionsWithLoadingDuration: 40,
            d0LoadingDurationTotal: 180,
          },
        },
      ],
      'month',
      { todayDate }
    );

    expect(gameAnalytics.summary.loadingDurationPerSessionInSeconds).toBe(4.5);
    expect(gameAnalytics.summary.loadedSessionsPercent).toBe(80);
  });

  it('groups the days by week on long periods', () => {
    const gameAnalytics = getGameAnalytics(
      [
        createFakeGameMetrics('2026-11-19', {
          playersCount: 30,
          newPlayersCount: 20,
          bouncedPlayersCount: 6,
          d1RetainedPlayersCount: 0,
        }),
        createFakeGameMetrics('2026-11-13', {
          playersCount: 10,
          newPlayersCount: 10,
          bouncedPlayersCount: 2,
          d1RetainedPlayersCount: 0,
        }),
        createFakeGameMetrics('2026-11-12', {
          playersCount: 7,
          newPlayersCount: 7,
          bouncedPlayersCount: 7,
          d1RetainedPlayersCount: 0,
        }),
      ],
      'quarter',
      { todayDate }
    );

    expect(gameAnalytics.overTime.length).toBe(12);
    expect(gameAnalytics.overTime[11].playersCount).toBe(30);
    expect(gameAnalytics.overTime[10].playersCount).toBe(17);
  });

  it('compares the versions played during the period, the latest first', () => {
    expect(
      getGameVersionAnalytics(
        [
          // Before the period: it only tells this version is the oldest.
          createFakeGameMetricsWithBreakdowns('2026-10-01', [
            createFakeGameMetricsBreakdown('1.0.0', 50, 25),
          ]),
          createFakeGameMetricsWithBreakdowns('2026-11-18', [
            createFakeGameMetricsBreakdown('1.0.0', 30, 15),
          ]),
          createFakeGameMetricsWithBreakdowns('2026-11-19', [
            createFakeGameMetricsBreakdown('1.0.0', 10, 5),
            createFakeGameMetricsBreakdown('1.1.0', 100, 20),
          ]),
          createFakeGameMetricsWithBreakdowns('2026-11-20', [
            createFakeGameMetricsBreakdown('1.2.0', 5, 5),
          ]),
        ],
        'week',
        todayDate
      )
    ).toEqual([
      {
        name: '1.2.0',
        playersCount: 5,
        bounceRatePercent: null,
        playedDurationPerPlayerInSeconds: null,
      },
      {
        name: '1.1.0',
        playersCount: 100,
        bounceRatePercent: 20,
        playedDurationPerPlayerInSeconds: 120,
      },
      {
        name: '1.0.0',
        playersCount: 40,
        bounceRatePercent: 50,
        playedDurationPerPlayerInSeconds: 120,
      },
    ]);
  });

  it('lists where the game was played during the period, the most played first', () => {
    expect(
      getGameSourceAnalytics(
        [
          createFakeGameMetricsWithBreakdowns('2026-10-01', [
            createFakeGameMetricsBreakdown('itch.io', 500, 100),
          ]),
          createFakeGameMetricsWithBreakdowns('2026-11-18', [
            createFakeGameMetricsBreakdown('itch.io', 5, 1),
            createFakeGameMetricsBreakdown('gd.games', 30, 15),
          ]),
          createFakeGameMetricsWithBreakdowns('2026-11-19', [
            createFakeGameMetricsBreakdown('gd.games', 10, 5),
            createFakeGameMetricsBreakdown('android-app', 100, 20),
          ]),
        ],
        'week',
        todayDate
      )
    ).toEqual([
      {
        name: 'android-app',
        playersCount: 100,
        bounceRatePercent: 20,
        playedDurationPerPlayerInSeconds: 120,
      },
      {
        name: 'gd.games',
        playersCount: 40,
        bounceRatePercent: 50,
        playedDurationPerPlayerInSeconds: 120,
      },
      {
        name: 'itch.io',
        playersCount: 5,
        bounceRatePercent: null,
        playedDurationPerPlayerInSeconds: null,
      },
    ]);
  });

  it('lists the countries where the game was played during the period, the most played first', () => {
    expect(
      getGameCountryAnalytics(
        [
          createFakeGameMetricsWithBreakdowns('2026-10-01', [
            createFakeGameMetricsBreakdown('FR', 500, 100),
          ]),
          createFakeGameMetricsWithBreakdowns('2026-11-18', [
            createFakeGameMetricsBreakdown('FR', 30, 15),
          ]),
          createFakeGameMetricsWithBreakdowns('2026-11-19', [
            createFakeGameMetricsBreakdown('FR', 10, 5),
            createFakeGameMetricsBreakdown('BR', 100, 20),
          ]),
        ],
        'week',
        todayDate
      )
    ).toEqual([
      {
        name: 'BR',
        playersCount: 100,
        bounceRatePercent: 20,
        playedDurationPerPlayerInSeconds: 120,
      },
      {
        name: 'FR',
        playersCount: 40,
        bounceRatePercent: 50,
        playedDurationPerPlayerInSeconds: 120,
      },
    ]);
  });
});
