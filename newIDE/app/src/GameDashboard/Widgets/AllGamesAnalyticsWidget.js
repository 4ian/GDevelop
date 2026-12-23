// @flow
import * as React from 'react';
import { I18n } from '@lingui/react';
import { Trans, t } from '@lingui/macro';
import { type I18n as I18nType } from '@lingui/core';
import { formatISO, subDays } from 'date-fns';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import DashboardWidget, { type DashboardWidgetSize } from './DashboardWidget';
import { ColumnStackLayout, ResponsiveLineStackLayout } from '../../UI/Layout';
import { Line } from '../../UI/Grid';
import Text from '../../UI/Text';
import Paper from '../../UI/Paper';
import Link from '../../UI/Link';
import SelectField from '../../UI/SelectField';
import SelectOption from '../../UI/SelectOption';
import PlaceholderLoader from '../../UI/PlaceholderLoader';
import PlaceholderError from '../../UI/PlaceholderError';
import GDevelopThemeContext from '../../UI/Theme/GDevelopThemeContext';
import { type GDevelopTheme } from '../../UI/Theme';
import AuthenticatedUserContext from '../../Profile/AuthenticatedUserContext';
import { type Game } from '../../Utils/GDevelopServices/Game';
import {
  getGameMetricsFrom,
  type GameMetrics,
} from '../../Utils/GDevelopServices/Analytics';
import {
  daysShownForYear,
  type GameAnalyticsPeriod,
} from '../GameAnalyticsEvaluator';
import {
  getAllGamesAnalytics,
  type GameMetricsOfGame,
  type AllGamesAnalyticsGroup,
} from '../AllGamesAnalyticsEvaluator';

/** Not too many requests at once, for the users having many games. */
const maxConcurrentRequestsCount = 4;
/** Avoid loading all the metrics again each time the user comes back to the home page. */
const gameMetricsCacheDurationInMs = 10 * 60 * 1000;
const chartHeight = 220;
// There is a known bug with recharts that causes the chart to not render if the width is 100%
// in a flexbox component. check https://github.com/recharts/recharts/issues/172
const chartWidth = '99%';
const barRadius = [3, 3, 0, 0];

const styles = {
  tiles: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))',
    gap: 8,
  },
  tile: { padding: 16, boxSizing: 'border-box' },
  chartColumn: { flex: 3, minWidth: 0 },
  rankingColumn: { flex: 2, minWidth: 0 },
  legend: { display: 'flex', flexWrap: 'wrap', gap: 12 },
  legendSquare: {
    display: 'inline-block',
    width: 10,
    height: 10,
    borderRadius: 3,
    marginRight: 6,
  },
  rankingTable: { width: '100%', borderCollapse: 'collapse' },
  rankingCell: { padding: '6px 4px', textAlign: 'left' },
  rankingNumberCell: {
    padding: '6px 4px',
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
  },
  tooltipContent: { padding: 10 },
};

type GameMetricsCacheEntry = {|
  gameMetrics: ?Array<GameMetrics>,
  loadedAt: number,
|};
const gameMetricsCache: Map<string, GameMetricsCacheEntry> = new Map();

/** The games never played have no metrics: they are not requested. */
const mayHaveMetrics = (game: Game): boolean =>
  game.cachedLastYearSessionsCount === undefined ||
  game.cachedLastYearSessionsCount > 0;

const getGroupColors = (
  gdevelopTheme: GDevelopTheme,
  groups: Array<AllGamesAnalyticsGroup>
): Array<string> => {
  const gameColors = [
    gdevelopTheme.chart.dataColor1,
    gdevelopTheme.chart.typicalGameColor,
    gdevelopTheme.chart.topGamesColor,
    gdevelopTheme.statusIndicator.success,
    gdevelopTheme.statusIndicator.error,
  ];
  return groups.map((group, index) =>
    group.gameId === null
      ? gdevelopTheme.chart.gridColor
      : gameColors[index % gameColors.length]
  );
};

const getGroupName = (i18n: I18nType, group: AllGamesAnalyticsGroup): string =>
  group.gameId === null
    ? i18n._(t`${group.gamesCount} other games`)
    : group.gameName;

const formatCount = (count: number): string =>
  Math.round(count).toLocaleString();

const formatDuration = (i18n: I18nType, durationInSeconds: number): string => {
  const roundedDuration = Math.round(durationInSeconds);
  const minutes = Math.floor(roundedDuration / 60);
  const seconds = roundedDuration % 60;
  return minutes > 0
    ? i18n._(t`${minutes}m ${seconds}s`)
    : i18n._(t`${seconds}s`);
};

const getChange = (
  value: number | null,
  previousValue: number | null
): {| text: string, isGood: boolean | null |} | null => {
  if (value === null || !previousValue) return null;
  const changePercent = Math.round(
    (100 * (value - previousValue)) / previousValue
  );
  return {
    text: `${
      changePercent > 0 ? '↑' : changePercent < 0 ? '↓' : '='
    } ${Math.abs(changePercent)}%`,
    isGood: changePercent === 0 ? null : changePercent > 0,
  };
};

const SummaryTile = ({
  title,
  value,
  change,
}: {|
  title: React.Node,
  value: string,
  change: {| text: string, isGood: boolean | null |} | null,
|}) => {
  const gdevelopTheme = React.useContext(GDevelopThemeContext);
  return (
    <Paper background="light" style={styles.tile}>
      <ColumnStackLayout noMargin>
        <Text noMargin size="body-small" color="secondary">
          {title}
        </Text>
        <Text noMargin size="title">
          {value}
        </Text>
        <Text noMargin size="body-small" color="secondary">
          {change ? (
            <>
              <span
                style={{
                  color:
                    change.isGood === null
                      ? undefined
                      : change.isGood
                      ? gdevelopTheme.statusIndicator.success
                      : gdevelopTheme.statusIndicator.error,
                  fontWeight: 'bold',
                }}
              >
                {change.text}
              </span>{' '}
              <Trans>vs previous period</Trans>
            </>
          ) : (
            ' '
          )}
        </Text>
      </ColumnStackLayout>
    </Paper>
  );
};

/**
 * Loads the metrics of the last year of each game, a few games at a time.
 */
const useGameMetricsOfGames = (
  games: ?Array<Game>
): {|
  gameMetricsOfGames: ?Array<GameMetricsOfGame>,
  error: ?Error,
  retry: () => void,
|} => {
  const { getAuthorizationHeader, profile } = React.useContext(
    AuthenticatedUserContext
  );
  const [
    gameMetricsOfGames,
    setGameMetricsOfGames,
  ] = React.useState<?Array<GameMetricsOfGame>>(null);
  const [error, setError] = React.useState<?Error>(null);
  const [retryCount, setRetryCount] = React.useState(0);

  React.useEffect(
    () => {
      if (!profile || !games) return;
      let isCancelled = false;
      const userId = profile.id;
      const firstDayIsoDate = formatISO(subDays(new Date(), daysShownForYear), {
        representation: 'date',
      });

      const loadGameMetrics = async (
        game: Game
      ): Promise<GameMetricsOfGame> => {
        if (!mayHaveMetrics(game)) return { game, gameMetrics: null };
        const cacheEntry = gameMetricsCache.get(game.id);
        if (
          cacheEntry &&
          Date.now() - cacheEntry.loadedAt < gameMetricsCacheDurationInMs
        ) {
          return { game, gameMetrics: cacheEntry.gameMetrics };
        }
        const gameMetrics = await getGameMetricsFrom(
          getAuthorizationHeader,
          userId,
          game.id,
          firstDayIsoDate
        );
        gameMetricsCache.set(game.id, { gameMetrics, loadedAt: Date.now() });
        return { game, gameMetrics };
      };

      (async () => {
        // The analytics already shown stay until the new ones are loaded (when the games list is refreshed).
        setError(null);
        try {
          const results: Array<GameMetricsOfGame> = [];
          for (
            let index = 0;
            index < games.length;
            index += maxConcurrentRequestsCount
          ) {
            const batch = games.slice(
              index,
              index + maxConcurrentRequestsCount
            );
            results.push(...(await Promise.all(batch.map(loadGameMetrics))));
            if (isCancelled) return;
          }
          setGameMetricsOfGames(results);
        } catch (error) {
          console.error('Unable to load the metrics of the games:', error);
          if (!isCancelled) setError(error);
        }
      })();

      return () => {
        isCancelled = true;
      };
    },
    [games, profile, getAuthorizationHeader, retryCount]
  );

  const retry = React.useCallback(() => setRetryCount(count => count + 1), []);
  return { gameMetricsOfGames, error, retry };
};

type Props = {|
  games: ?Array<Game>,
  onOpenGameManager: (game: Game) => void,
  size?: DashboardWidgetSize,
|};

const AllGamesAnalyticsWidget = ({
  games,
  onOpenGameManager,
  size = 'full',
}: Props): React.Node => {
  const gdevelopTheme = React.useContext(GDevelopThemeContext);
  const [period, setPeriod] = React.useState<GameAnalyticsPeriod>('month');
  const { gameMetricsOfGames, error, retry } = useGameMetricsOfGames(games);

  const analytics = React.useMemo(
    () =>
      gameMetricsOfGames
        ? getAllGamesAnalytics(gameMetricsOfGames, period)
        : null,
    [gameMetricsOfGames, period]
  );
  const groupColors = analytics
    ? getGroupColors(gdevelopTheme, analytics.groups)
    : [];

  return (
    <I18n>
      {({ i18n }) => (
        <DashboardWidget
          widgetSize={size}
          widgetName="allGamesAnalytics"
          title={<Trans>Your games at a glance</Trans>}
          renderSubtitle={() => (
            <Text noMargin size="body-small" color="secondary">
              <Trans>
                The players of each game are added up: someone playing 2 of your
                games is counted twice.
              </Trans>
            </Text>
          )}
          topRightAction={
            <SelectField
              value={period}
              onChange={(e, i, newPeriod: string) => {
                // $FlowFixMe[incompatible-type] - the values are the ones of the options.
                setPeriod(newPeriod);
              }}
              disableUnderline
            >
              <SelectOption value="week" label={t`Last 7 days`} />
              <SelectOption value="month" label={t`Last 30 days`} />
              <SelectOption value="quarter" label={t`Last 12 weeks`} />
              <SelectOption value="year" label={t`Last 12 months`} />
            </SelectField>
          }
        >
          {error ? (
            <PlaceholderError onRetry={retry}>
              <Trans>
                Can't load the analytics of your games. Verify your internet
                connection or retry later.
              </Trans>
            </PlaceholderError>
          ) : !analytics ? (
            <PlaceholderLoader />
          ) : analytics.games.length === 0 ? (
            <Text color="secondary">
              <Trans>
                No players during this period. Share your games to get players!
              </Trans>
            </Text>
          ) : (
            <ColumnStackLayout noMargin>
              <div style={styles.tiles}>
                <SummaryTile
                  title={<Trans>Players</Trans>}
                  value={formatCount(analytics.summary.playersCount)}
                  change={getChange(
                    analytics.summary.playersCount,
                    analytics.previousSummary
                      ? analytics.previousSummary.playersCount
                      : null
                  )}
                />
                <SummaryTile
                  title={<Trans>Sessions</Trans>}
                  value={formatCount(analytics.summary.sessionsCount)}
                  change={getChange(
                    analytics.summary.sessionsCount,
                    analytics.previousSummary
                      ? analytics.previousSummary.sessionsCount
                      : null
                  )}
                />
                <SummaryTile
                  title={<Trans>Played time per player</Trans>}
                  value={
                    analytics.summary.playedDurationPerPlayerInSeconds !== null
                      ? formatDuration(
                          i18n,
                          analytics.summary.playedDurationPerPlayerInSeconds
                        )
                      : '–'
                  }
                  change={getChange(
                    analytics.summary.playedDurationPerPlayerInSeconds,
                    analytics.previousSummary
                      ? analytics.previousSummary
                          .playedDurationPerPlayerInSeconds
                      : null
                  )}
                />
                <SummaryTile
                  title={<Trans>New players</Trans>}
                  value={formatCount(analytics.summary.newPlayersCount)}
                  change={getChange(
                    analytics.summary.newPlayersCount,
                    analytics.previousSummary
                      ? analytics.previousSummary.newPlayersCount
                      : null
                  )}
                />
              </div>
              <ResponsiveLineStackLayout noMargin>
                <div style={styles.chartColumn}>
                  <ColumnStackLayout noMargin>
                    <Text noMargin size="sub-title">
                      <Trans>Players of all your games</Trans>
                    </Text>
                    <div style={styles.legend}>
                      {analytics.groups.map((group, index) => (
                        <Text
                          key={group.gameId || 'others'}
                          noMargin
                          size="body-small"
                          displayInlineAsSpan
                        >
                          <span
                            style={{
                              ...styles.legendSquare,
                              backgroundColor: groupColors[index],
                            }}
                          />
                          {getGroupName(i18n, group)}
                        </Text>
                      ))}
                    </div>
                    <ResponsiveContainer
                      width={chartWidth}
                      height={chartHeight}
                      debounce={1}
                    >
                      <BarChart
                        data={analytics.overTime}
                        margin={{ top: 10, bottom: 5, right: 10, left: 0 }}
                      >
                        <CartesianGrid
                          stroke={gdevelopTheme.chart.gridColor}
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="label"
                          stroke={gdevelopTheme.chart.textColor}
                          tick={{ fontSize: 12 }}
                          style={{ fontFamily: gdevelopTheme.chart.fontFamily }}
                          minTickGap={12}
                        />
                        <YAxis
                          allowDecimals={false}
                          stroke={gdevelopTheme.chart.textColor}
                          tick={{ fontSize: 12 }}
                          style={{ fontFamily: gdevelopTheme.chart.fontFamily }}
                        />
                        <Tooltip
                          cursor={{
                            fill: gdevelopTheme.chart.gridColor,
                            fillOpacity: 0.2,
                          }}
                          content={({ payload }) => {
                            const point =
                              payload && payload.length > 0
                                ? payload[0].payload
                                : null;
                            if (!point) return null;
                            return (
                              <Paper
                                background="light"
                                style={styles.tooltipContent}
                              >
                                <ColumnStackLayout noMargin>
                                  <Text noMargin size="sub-title">
                                    {point.fullLabel}
                                  </Text>
                                  {analytics.groups.map((group, index) =>
                                    point.playersCounts[index] > 0 ? (
                                      <Text
                                        noMargin
                                        key={group.gameId || 'others'}
                                      >
                                        <span
                                          style={{
                                            ...styles.legendSquare,
                                            backgroundColor: groupColors[index],
                                          }}
                                        />
                                        {getGroupName(i18n, group)}:{' '}
                                        <b>
                                          {formatCount(
                                            point.playersCounts[index]
                                          )}
                                        </b>
                                      </Text>
                                    ) : null
                                  )}
                                </ColumnStackLayout>
                              </Paper>
                            );
                          }}
                        />
                        {analytics.groups.map((group, index) => (
                          <Bar
                            key={group.gameId || 'others'}
                            name={getGroupName(i18n, group)}
                            dataKey={point => point.playersCounts[index]}
                            stackId="players"
                            fill={groupColors[index]}
                            radius={
                              index === analytics.groups.length - 1
                                ? barRadius
                                : undefined
                            }
                            isAnimationActive={false}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </ColumnStackLayout>
                </div>
                <div style={styles.rankingColumn}>
                  <ColumnStackLayout noMargin>
                    <Text noMargin size="sub-title">
                      <Trans>Most played games</Trans>
                    </Text>
                    <table style={styles.rankingTable}>
                      <thead>
                        <tr>
                          <th style={styles.rankingCell}>
                            <Text
                              noMargin
                              size="body-small"
                              color="secondary"
                              align="left"
                            >
                              <Trans>Game</Trans>
                            </Text>
                          </th>
                          <th style={styles.rankingNumberCell}>
                            <Text
                              noMargin
                              size="body-small"
                              color="secondary"
                              align="right"
                            >
                              <Trans>Players</Trans>
                            </Text>
                          </th>
                          <th style={styles.rankingNumberCell}>
                            <Text
                              noMargin
                              size="body-small"
                              color="secondary"
                              align="right"
                            >
                              <Trans>Sessions</Trans>
                            </Text>
                          </th>
                          <th style={styles.rankingNumberCell}>
                            <Text
                              noMargin
                              size="body-small"
                              color="secondary"
                              align="right"
                            >
                              <Trans>Trend</Trans>
                            </Text>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.games.slice(0, 8).map(rankedGame => {
                          const game = (games || []).find(
                            game => game.id === rankedGame.gameId
                          );
                          const trend = rankedGame.playersTrendPercent;
                          return (
                            <tr key={rankedGame.gameId}>
                              <td style={styles.rankingCell}>
                                <Text noMargin>
                                  {game ? (
                                    <Link
                                      href="#"
                                      onClick={() => onOpenGameManager(game)}
                                    >
                                      {rankedGame.gameName}
                                    </Link>
                                  ) : (
                                    rankedGame.gameName
                                  )}
                                </Text>
                              </td>
                              <td style={styles.rankingNumberCell}>
                                <Text noMargin align="right">
                                  {formatCount(rankedGame.playersCount)}
                                </Text>
                              </td>
                              <td style={styles.rankingNumberCell}>
                                <Text noMargin align="right">
                                  {formatCount(rankedGame.sessionsCount)}
                                </Text>
                              </td>
                              <td style={styles.rankingNumberCell}>
                                <Text noMargin align="right">
                                  {trend === null ? (
                                    '–'
                                  ) : (
                                    <span
                                      style={{
                                        color:
                                          trend >= 0
                                            ? gdevelopTheme.statusIndicator
                                                .success
                                            : gdevelopTheme.statusIndicator
                                                .error,
                                        fontWeight: 'bold',
                                      }}
                                    >
                                      {`${trend >= 0 ? '+' : '−'}${Math.abs(
                                        Math.round(trend)
                                      )}%`}
                                    </span>
                                  )}
                                </Text>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <Line noMargin>
                      <Text noMargin size="body-small" color="secondary">
                        <Trans>
                          Click on a game to open its dashboard and see all its
                          analytics.
                        </Trans>
                      </Text>
                    </Line>
                  </ColumnStackLayout>
                </div>
              </ResponsiveLineStackLayout>
            </ColumnStackLayout>
          )}
        </DashboardWidget>
      )}
    </I18n>
  );
};

export default AllGamesAnalyticsWidget;
