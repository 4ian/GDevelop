// @flow
import * as React from 'react';
import { Trans, t } from '@lingui/macro';
import type { I18n as I18nType } from '@lingui/core';
import { type GameJourneyMetrics } from '../Utils/GDevelopServices/Analytics';
import { type JourneyCapability } from '../Utils/GDevelopServices/Usage';
import { ColumnStackLayout, ResponsiveLineStackLayout } from '../UI/Layout';
import Text from '../UI/Text';
import FlatButton from '../UI/FlatButton';
import SelectField from '../UI/SelectField';
import SelectOption from '../UI/SelectOption';
import PlaceholderLoader from '../UI/PlaceholderLoader';
import PlaceholderError from '../UI/PlaceholderError';
import ProportionBar from '../UI/ProportionBar';
import GDevelopThemeContext from '../UI/Theme/GDevelopThemeContext';
import { useResponsiveWindowSize } from '../UI/Responsive/ResponsiveWindowMeasurer';
import { SubscriptionContext } from '../Profile/Subscription/SubscriptionContext';
import {
  getGameJourneyAnalytics,
  otherStepsName,
  type GameJourneyAnalytics,
  type GameJourneyStepAnalytics,
} from './GameJourneyEvaluator';
import { minPlayersCountForRates } from './GameAnalyticsEvaluator';

const styles = {
  row: { padding: '6px 8px', borderRadius: 4 },
  // The bars start and end at the same place on all the lines.
  desktopRowContent: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 5fr) minmax(0, 2fr)',
    columnGap: 16,
    alignItems: 'center',
  },
  mobileRowContent: { display: 'grid', rowGap: 4 },
  name: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  legendItem: { display: 'inline-block', marginRight: 16 },
  legendSquare: {
    display: 'inline-block',
    width: 10,
    height: 10,
    borderRadius: 2,
    marginRight: 6,
  },
};

const collapsedStepsMaxCount = 12;
const minWithoutPlayerInputPercent = 10;

const useJourneyColors = () => {
  const gdevelopTheme = React.useContext(GDevelopThemeContext);
  return {
    wentOn: gdevelopTheme.chart.dataColor1,
    // Only the line losing the most players is in a strong color.
    stopped: gdevelopTheme.chart.gridColor,
    stoppedTheMost: gdevelopTheme.statusIndicator.error,
    good: gdevelopTheme.statusIndicator.success,
  };
};

const JourneyRow = ({
  name,
  details,
  reachedPercent,
  endedPercent,
  endedChangeInPoints,
  isLosingMostPlayers,
}: {|
  name: string,
  details: React.Node,
  reachedPercent: number,
  endedPercent: number,
  endedChangeInPoints?: number | null,
  isLosingMostPlayers: boolean,
|}) => {
  const { isMobile } = useResponsiveWindowSize();
  const colors = useJourneyColors();
  const stoppedColor = isLosingMostPlayers
    ? colors.stoppedTheMost
    : colors.stopped;
  return (
    <div
      style={{
        ...styles.row,
        // An outline does not move the bar.
        boxShadow: isLosingMostPlayers
          ? `inset 0 0 0 1px ${colors.stoppedTheMost}`
          : undefined,
      }}
    >
      <div
        style={isMobile ? styles.mobileRowContent : styles.desktopRowContent}
      >
        <div>
          <Text noMargin>
            <div style={styles.name} title={name}>
              {isLosingMostPlayers ? <b>{name}</b> : name}
            </div>
          </Text>
          <Text noMargin size="body-small" color="secondary">
            {details}
          </Text>
        </div>
        <ProportionBar
          segments={[
            {
              key: 'went-on',
              percent: Math.max(0, reachedPercent - endedPercent),
              color: colors.wentOn,
            },
            { key: 'stopped', percent: endedPercent, color: stoppedColor },
          ]}
        />
        <Text noMargin>
          {isLosingMostPlayers ? (
            <b style={{ color: colors.stoppedTheMost }}>
              <Trans>{Math.round(endedPercent)}% stop here</Trans>
            </b>
          ) : (
            <Trans>{Math.round(endedPercent)}% stop here</Trans>
          )}
          {endedChangeInPoints ? (
            <span
              style={{
                color:
                  endedChangeInPoints < 0 ? colors.good : colors.stoppedTheMost,
              }}
            >
              {' '}
              {endedChangeInPoints < 0 ? '↓' : '↑'}{' '}
              <Trans>{Math.abs(endedChangeInPoints)} pts</Trans>
            </span>
          ) : null}
        </Text>
      </div>
    </div>
  );
};

const JourneyLegend = () => {
  const colors = useJourneyColors();
  return (
    <Text noMargin size="body-small" color="secondary">
      <span style={styles.legendItem}>
        <span
          style={{ ...styles.legendSquare, backgroundColor: colors.wentOn }}
        />
        <Trans>Reached it, and went on</Trans>
      </span>
      <span style={styles.legendItem}>
        <span
          style={{ ...styles.legendSquare, backgroundColor: colors.stopped }}
        />
        <Trans>Stopped playing there</Trans>
      </span>
      <span style={styles.legendItem}>
        <span
          style={{
            ...styles.legendSquare,
            backgroundColor: colors.stoppedTheMost,
          }}
        />
        <Trans>Where the most players stop</Trans>
      </span>
    </Text>
  );
};

const getStepDetails = (
  i18n: I18nType,
  formatDuration: (i18n: I18nType, durationInSeconds: number) => string,
  step: GameJourneyStepAnalytics
): string => {
  const details = [
    i18n._(t`Reached by ${Math.round(step.reachedPercent)}%`),
    i18n._(
      t`${formatDuration(i18n, step.averagePlayedDurationInSeconds)} on average`
    ),
  ];
  if (step.reachedCountPerSession >= 1.5)
    details.push(i18n._(t`${step.reachedCountPerSession.toFixed(1)} times`));
  if (step.failedPercent !== null)
    details.push(i18n._(t`failed by ${Math.round(step.failedPercent)}%`));
  if (step.completedPercent !== null)
    details.push(i18n._(t`completed by ${Math.round(step.completedPercent)}%`));
  return details.join(' · ');
};

const formatDurationRange = (
  i18n: I18nType,
  fromSeconds: number,
  toSeconds: number | null
): string => {
  const format = (seconds: number) =>
    seconds < 60
      ? i18n._(t`${seconds} seconds`)
      : seconds === 60
      ? i18n._(t`1 minute`)
      : i18n._(t`${seconds / 60} minutes`);
  if (toSeconds === null) return i18n._(t`After ${format(fromSeconds)}`);
  return fromSeconds === 0
    ? i18n._(t`Before ${format(toSeconds)}`)
    : i18n._(t`From ${format(fromSeconds)} to ${format(toSeconds)}`);
};

/** What to know in two seconds. */
const JourneyHeadline = ({
  i18n,
  gameJourneyAnalytics,
}: {|
  i18n: I18nType,
  gameJourneyAnalytics: GameJourneyAnalytics,
|}) => {
  const { steps, durations } = gameJourneyAnalytics;
  const step = steps.find(({ isLosingMostPlayers }) => isLosingMostPlayers);
  const duration = durations.find(
    ({ isLosingMostPlayers }) => isLosingMostPlayers
  );
  if (step) {
    return (
      <Text noMargin size="sub-title">
        <Trans>
          Where players stop the most: “{step.name}”, with{' '}
          {Math.round(step.endedPercent)}% of play sessions
        </Trans>
      </Text>
    );
  }
  if (!duration) return null;
  return (
    <Text noMargin size="sub-title">
      <Trans>
        When players stop the most:{' '}
        {formatDurationRange(i18n, duration.fromSeconds, duration.toSeconds)},
        with {Math.round(duration.endedPercent)}% of play sessions
      </Trans>
    </Text>
  );
};

type Props = {|
  i18n: I18nType,
  /** The most recent version first. Null while loading. */
  gameJourneyMetrics: ?Array<GameJourneyMetrics>,
  error: ?Error,
  onRetry: () => Promise<void>,
  formatDuration: (i18n: I18nType, durationInSeconds: number) => string,
  journeyCapability: ?JourneyCapability,
  requestedDaysCount: number,
  /** Number of versions played during the period, even if the journey of only one can be read. */
  playedVersionsCount: number,
|};

/** Where players stop playing the game. */
const GameJourney = ({
  i18n,
  gameJourneyMetrics,
  error,
  onRetry,
  formatDuration,
  journeyCapability,
  requestedDaysCount,
  playedVersionsCount,
}: Props): React.Node => {
  const { openSubscriptionDialog } = React.useContext(SubscriptionContext);
  const [selectedVersion, setSelectedVersion] = React.useState<string | null>(
    null
  );
  const [isExpanded, setIsExpanded] = React.useState<boolean>(false);

  const selectedVersionIndex = gameJourneyMetrics
    ? Math.max(
        0,
        gameJourneyMetrics.findIndex(
          ({ version }) => version === selectedVersion
        )
      )
    : 0;
  const gameJourneyAnalytics = React.useMemo(
    () =>
      gameJourneyMetrics && gameJourneyMetrics.length > 0
        ? getGameJourneyAnalytics(
            gameJourneyMetrics[selectedVersionIndex],
            gameJourneyMetrics[selectedVersionIndex + 1]
          )
        : null,
    [gameJourneyMetrics, selectedVersionIndex]
  );

  if (error) {
    return (
      <PlaceholderError
        onRetry={() => {
          onRetry();
        }}
      >
        <Trans>There was an issue getting where players stop playing.</Trans>
      </PlaceholderError>
    );
  }
  if (!gameJourneyMetrics) return <PlaceholderLoader />;
  if (!gameJourneyAnalytics) {
    return (
      <Text noMargin color="secondary">
        <Trans>
          Export or publish your game again with this version of GDevelop to see
          here the scenes and levels where players stop playing. Nothing has to
          be changed in the game.
        </Trans>
      </Text>
    );
  }

  const {
    sessionsCount,
    hasEnoughSessions,
    withoutPlayerInputPercent,
    steps,
    areStepsMeaningful,
    durations,
    hiddenStepsCount,
  } = gameJourneyAnalytics;
  if (!hasEnoughSessions) {
    return (
      <Text noMargin color="secondary">
        <Trans>
          Shown from {minPlayersCountForRates} play sessions: {sessionsCount}{' '}
          measured for now.
        </Trans>
      </Text>
    );
  }

  const isCompared = steps.some(
    ({ endedChangeInPoints }) => endedChangeInPoints !== null
  );
  const isStepShown = (step: GameJourneyStepAnalytics, index: number) =>
    isExpanded || index < collapsedStepsMaxCount || step.isLosingMostPlayers;
  const notShownStepsCount = steps.filter(
    (step, index) => !isStepShown(step, index)
  ).length;

  const isHistoryLimited =
    !!journeyCapability && requestedDaysCount > journeyCapability.historyInDays;
  const areVersionsLimited =
    !!journeyCapability &&
    journeyCapability.versions === 'latest' &&
    playedVersionsCount > 1;

  return (
    <ColumnStackLayout noMargin>
      <ResponsiveLineStackLayout
        noMargin
        alignItems="center"
        justifyContent="space-between"
      >
        <JourneyHeadline
          i18n={i18n}
          gameJourneyAnalytics={gameJourneyAnalytics}
        />
        {gameJourneyMetrics.length > 1 && (
          <SelectField
            value={gameJourneyMetrics[selectedVersionIndex].version}
            onChange={(e, i, newVersion: string) =>
              setSelectedVersion(newVersion)
            }
            disableUnderline
          >
            {gameJourneyMetrics.map(({ version }) => (
              <SelectOption
                key={version}
                value={version}
                label={
                  version === 'other'
                    ? t`Other versions`
                    : version
                    ? t`Version ${version}`
                    : t`No version`
                }
              />
            ))}
          </SelectField>
        )}
      </ResponsiveLineStackLayout>
      <Text noMargin size="body-small" color="secondary">
        <Trans>{sessionsCount} play sessions measured.</Trans>{' '}
        {withoutPlayerInputPercent >= minWithoutPlayerInputPercent && (
          <Trans>
            In {Math.round(withoutPlayerInputPercent)}% of them, the player left
            without touching or pressing anything.
          </Trans>
        )}
      </Text>
      <JourneyLegend />
      {isCompared && (
        <Text noMargin size="body-small" color="secondary">
          <Trans>
            ↓ and ↑: change of the share of sessions ending there, since the
            previous version.
          </Trans>
        </Text>
      )}
      <div>
        {steps.filter(isStepShown).map(step => (
          <JourneyRow
            key={step.name}
            name={
              step.name === otherStepsName ? i18n._(t`Other steps`) : step.name
            }
            details={getStepDetails(i18n, formatDuration, step)}
            reachedPercent={step.reachedPercent}
            endedPercent={step.endedPercent}
            endedChangeInPoints={step.endedChangeInPoints}
            isLosingMostPlayers={step.isLosingMostPlayers}
          />
        ))}
      </div>
      {(notShownStepsCount > 0 || isExpanded) && (
        <FlatButton
          primary
          label={
            isExpanded ? (
              <Trans>Show fewer steps</Trans>
            ) : (
              <Trans>Show {notShownStepsCount} more steps</Trans>
            )
          }
          onClick={() => setIsExpanded(!isExpanded)}
        />
      )}
      {!areStepsMeaningful && (
        <>
          <Text noMargin color="secondary">
            <Trans>
              This game has few scenes, so here is when players stop. To see
              where, use the actions “Mark a step of the game as reached”,
              “completed” and “failed” in the events, for example for each
              level.
            </Trans>
          </Text>
          <div>
            {durations.map(duration => (
              <JourneyRow
                key={duration.fromSeconds}
                name={formatDurationRange(
                  i18n,
                  duration.fromSeconds,
                  duration.toSeconds
                )}
                details={i18n._(
                  t`${Math.round(duration.reachedPercent)}% still playing`
                )}
                reachedPercent={duration.reachedPercent}
                endedPercent={duration.endedPercent}
                isLosingMostPlayers={duration.isLosingMostPlayers}
              />
            ))}
          </div>
        </>
      )}
      {journeyCapability &&
        (hiddenStepsCount > 0 || isHistoryLimited || areVersionsLimited) && (
          <ResponsiveLineStackLayout
            noMargin
            alignItems="center"
            justifyContent="space-between"
          >
            <Text noMargin color="secondary">
              {hiddenStepsCount > 0 && (
                <Trans>
                  {hiddenStepsCount} less reached steps are counted together.{' '}
                </Trans>
              )}
              {isHistoryLimited && (
                <Trans>
                  The last {journeyCapability.historyInDays} days are shown.{' '}
                </Trans>
              )}
              {areVersionsLimited && (
                <Trans>
                  Only the latest version of the game is shown: compare all of
                  them to know if an update helped.
                </Trans>
              )}
            </Text>
            {journeyCapability.versions === 'latest' && (
              <FlatButton
                primary
                label={<Trans>Upgrade to see more</Trans>}
                onClick={() =>
                  openSubscriptionDialog({
                    analyticsMetadata: {
                      reason: 'Player journey limits',
                      recommendedPlanId: 'gdevelop_silver',
                      placementId: 'player-journey',
                    },
                  })
                }
              />
            )}
          </ResponsiveLineStackLayout>
        )}
    </ColumnStackLayout>
  );
};

export default GameJourney;
