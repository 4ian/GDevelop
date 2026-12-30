// @flow
import * as React from 'react';
import { Trans, t } from '@lingui/macro';
import type { I18n as I18nType } from '@lingui/core';
import {
  type GameJourneyMetrics,
  type GameSessionJourney,
} from '../Utils/GDevelopServices/Analytics';
import { type JourneyCapability } from '../Utils/GDevelopServices/Usage';
import { ColumnStackLayout, ResponsiveLineStackLayout } from '../UI/Layout';
import Text from '../UI/Text';
import FlatButton from '../UI/FlatButton';
import SelectField from '../UI/SelectField';
import SelectOption from '../UI/SelectOption';
import InlineCheckbox from '../UI/InlineCheckbox';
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
  type GameJourneyEventAnalytics,
} from './GameJourneyEvaluator';
import {
  getEventMedianValue,
  getGameJourneyMetricsOfSessions,
  getNextSteps,
  isSessionMatchingFilter,
  type GameSessionFilter,
} from './GameSessionJourneyEvaluator';
import { minPlayersCountForRates } from './GameAnalyticsEvaluator';

const styles = {
  row: { padding: '6px 8px', borderRadius: 4 },
  rowInGroup: { marginLeft: 20 },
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
const collapsedEventsMaxCount = 8;
const minWithoutPlayerInputPercent = 10;
const minShownPercent = 1;
// Smaller changes are mostly random.
const minShownPointsChange = 2;

const useJourneyColors = () => {
  const gdevelopTheme = React.useContext(GDevelopThemeContext);
  return {
    wentOn: gdevelopTheme.chart.dataColor1,
    // Only the line losing the most players is in a strong color.
    leftAfterCompleting: gdevelopTheme.statusIndicator.success,
    stopped: gdevelopTheme.chart.gridColor,
    stoppedTheMost: gdevelopTheme.statusIndicator.error,
    good: gdevelopTheme.statusIndicator.success,
  };
};

/** `isIncreaseGood` is null when it's neither good nor bad. */
const PointsChange = ({
  points,
  isIncreaseGood,
}: {|
  points: ?number,
  isIncreaseGood: boolean | null,
|}) => {
  const colors = useJourneyColors();
  if (!points || Math.abs(points) < minShownPointsChange) return null;
  const isIncrease = points > 0;
  return (
    <span
      style={{
        color:
          isIncreaseGood === null
            ? undefined
            : isIncrease === isIncreaseGood
            ? colors.good
            : colors.stoppedTheMost,
      }}
    >
      {' '}
      {isIncrease ? '↑' : '↓'} <Trans>{Math.abs(points)} pts</Trans>
    </span>
  );
};

const EventRow = ({
  name,
  details,
  isInGroup,
  sessionsPercent,
  changeInPoints,
}: {|
  name: string,
  details: string,
  isInGroup: boolean,
  sessionsPercent: number,
  changeInPoints: number | null,
|}) => {
  const { isMobile } = useResponsiveWindowSize();
  const colors = useJourneyColors();
  return (
    <div
      style={{
        ...styles.row,
        ...(isInGroup ? styles.rowInGroup : undefined),
      }}
    >
      <div
        style={isMobile ? styles.mobileRowContent : styles.desktopRowContent}
      >
        <div>
          <Text noMargin>
            <div style={styles.name} title={name}>
              {name}
            </div>
          </Text>
          <Text noMargin size="body-small" color="secondary">
            {details}
          </Text>
        </div>
        <ProportionBar
          segments={[
            {
              key: 'sessions',
              percent: sessionsPercent,
              color: colors.wentOn,
            },
          ]}
        />
        <Text noMargin>
          <Trans>{Math.round(sessionsPercent)}% of sessions</Trans>
          <PointsChange points={changeInPoints} isIncreaseGood={null} />
        </Text>
      </div>
    </div>
  );
};

const JourneyRow = ({
  name,
  details,
  isInGroup,
  reachedPercent,
  endedAfterCompletingPercent,
  endedPercent,
  endedChangeInPoints,
  isLosingMostPlayers,
}: {|
  name: string,
  details: React.Node,
  isInGroup?: boolean,
  reachedPercent: number,
  endedAfterCompletingPercent?: number,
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
        ...(isInGroup ? styles.rowInGroup : undefined),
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
              percent: Math.max(
                0,
                reachedPercent -
                  endedPercent -
                  (endedAfterCompletingPercent || 0)
              ),
              color: colors.wentOn,
            },
            {
              key: 'left-after-completing',
              percent: endedAfterCompletingPercent || 0,
              color: colors.leftAfterCompleting,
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
          <PointsChange points={endedChangeInPoints} isIncreaseGood={false} />
        </Text>
      </div>
    </div>
  );
};

const JourneyLegend = ({
  canCompleteSteps,
}: {|
  canCompleteSteps: boolean,
|}) => {
  const colors = useJourneyColors();
  return (
    <Text noMargin size="body-small" color="secondary">
      <span style={styles.legendItem}>
        <span
          style={{ ...styles.legendSquare, backgroundColor: colors.wentOn }}
        />
        <Trans>Reached it, and went on</Trans>
      </span>
      {canCompleteSteps && (
        <span style={styles.legendItem}>
          <span
            style={{
              ...styles.legendSquare,
              backgroundColor: colors.leftAfterCompleting,
            }}
          />
          <Trans>Stopped after completing it</Trans>
        </span>
      )}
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
  if (step.endedAfterCompletingPercent >= minShownPercent)
    details.push(
      i18n._(
        t`${Math.round(
          step.endedAfterCompletingPercent
        )}% stop after completing it`
      )
    );
  if (step.endedAfterFailingPercent >= minShownPercent)
    details.push(
      i18n._(
        t`${Math.round(step.endedAfterFailingPercent)}% stop just after failing`
      )
    );
  return details.join(' · ');
};

const formatStepName = (i18n: I18nType, name: string): string =>
  name === otherStepsName ? i18n._(t`Others`) : name;

const formatNextSteps = (
  i18n: I18nType,
  sessions: Array<GameSessionJourney>,
  key: string
): string | null => {
  const nextSteps = getNextSteps(sessions, key).filter(
    ({ percent }) => percent >= minShownPercent
  );
  if (nextSteps.length === 0) return null;
  const formattedNextSteps = nextSteps
    .map(({ step, percent }) => {
      const roundedPercent = Math.round(percent);
      if (!step) return i18n._(t`${roundedPercent}% stop playing`);
      const stepName = formatStepName(i18n, step.name);
      return `${roundedPercent}% ${stepName}`;
    })
    .join(', ');
  return i18n._(t`Then: ${formattedNextSteps}`);
};

const getEventDetails = (
  i18n: I18nType,
  event: GameJourneyEventAnalytics,
  sessions: ?Array<GameSessionJourney>
): string => {
  const details = [];
  if (event.countPerSession >= 1.05)
    details.push(
      i18n._(t`${event.countPerSession.toFixed(1)} times by session`)
    );
  const medianValue =
    sessions && !event.isGroup
      ? getEventMedianValue(sessions, event.key)
      : null;
  if (medianValue !== null)
    details.push(
      i18n._(
        t`half of the sessions have ${medianValue.toLocaleString()} or more`
      )
    );
  return details.join(' · ');
};

const getFilterValue = (filter: GameSessionFilter): string =>
  JSON.stringify(filter);

const maxFilteredItemsCount = 25;

/** The filters made of what the players of this game did, after the general ones. */
const getFilterOptions = (
  i18n: I18nType,
  { steps, events }: GameJourneyAnalytics
): Array<{| filter: GameSessionFilter, label: string |}> => {
  const options: Array<{| filter: GameSessionFilter, label: string |}> = [
    { filter: { kind: 'new-players' }, label: i18n._(t`New players`) },
    {
      filter: { kind: 'returning-players' },
      label: i18n._(t`Returning players`),
    },
    { filter: { kind: 'touch' }, label: i18n._(t`On a touch screen`) },
    { filter: { kind: 'no-touch' }, label: i18n._(t`Without a touch screen`) },
  ];
  const getLabel = ({
    name,
    group,
  }: {
    +name: string,
    +group: string | null,
    ...
  }) => (group ? `${group}: ${name}` : name);
  steps
    .filter(({ name }) => name !== otherStepsName)
    .slice(0, maxFilteredItemsCount)
    .forEach(step => {
      const { key } = step;
      const label = getLabel(step);
      options.push({
        filter: { kind: 'reached', key },
        label: i18n._(t`Reached “${label}”`),
      });
      if (step.completedPercent !== null)
        options.push({
          filter: { kind: 'completed', key },
          label: i18n._(t`Completed “${label}”`),
        });
      if (step.failedPercent !== null)
        options.push({
          filter: { kind: 'failed', key },
          label: i18n._(t`Failed “${label}”`),
        });
    });
  events
    .filter(({ name }) => name !== otherStepsName)
    .slice(0, maxFilteredItemsCount)
    .forEach(event => {
      const label = getLabel(event);
      options.push({
        filter: { kind: 'happened', key: event.key },
        label: i18n._(t`With “${label}”`),
      });
    });
  return options;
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
  loadGameSessionJourneys: () => Promise<Array<GameSessionJourney>>,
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
  loadGameSessionJourneys,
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
  const selectedGameJourneyMetrics = gameJourneyMetrics
    ? gameJourneyMetrics[selectedVersionIndex]
    : null;
  const allGameJourneyAnalytics = React.useMemo(
    () =>
      gameJourneyMetrics && selectedGameJourneyMetrics
        ? getGameJourneyAnalytics(
            selectedGameJourneyMetrics,
            gameJourneyMetrics[selectedVersionIndex + 1]
          )
        : null,
    [gameJourneyMetrics, selectedGameJourneyMetrics, selectedVersionIndex]
  );

  // The sessions are only loaded when they are needed.
  const [areNextStepsShown, setAreNextStepsShown] = React.useState<boolean>(
    false
  );
  const [filter, setFilter] = React.useState<GameSessionFilter | null>(null);
  const [
    gameSessionJourneys,
    setGameSessionJourneys,
  ] = React.useState<?Array<GameSessionJourney>>(null);
  const [
    haveSessionsFailedToLoad,
    setHaveSessionsFailedToLoad,
  ] = React.useState<boolean>(false);
  const areSessionsNeeded = areNextStepsShown || !!filter;
  React.useEffect(
    () => {
      setGameSessionJourneys(null);
      setHaveSessionsFailedToLoad(false);
      if (!areSessionsNeeded) return;
      let isCanceled = false;
      loadGameSessionJourneys().then(
        newGameSessionJourneys => {
          if (!isCanceled) setGameSessionJourneys(newGameSessionJourneys);
        },
        error => {
          console.error('Unable to load the game session journeys:', error);
          if (!isCanceled) setHaveSessionsFailedToLoad(true);
        }
      );
      return () => {
        isCanceled = true;
      };
    },
    [areSessionsNeeded, loadGameSessionJourneys]
  );
  const versionSessions = React.useMemo(
    () =>
      gameSessionJourneys && selectedGameJourneyMetrics
        ? gameSessionJourneys.filter(
            ({ version }) => version === selectedGameJourneyMetrics.version
          )
        : null,
    [gameSessionJourneys, selectedGameJourneyMetrics]
  );
  const filteredSessions = React.useMemo(
    () =>
      versionSessions && filter
        ? versionSessions.filter(session =>
            isSessionMatchingFilter(session, filter)
          )
        : versionSessions,
    [versionSessions, filter]
  );
  const filteredGameJourneyAnalytics = React.useMemo(
    () => {
      if (
        !filter ||
        !versionSessions ||
        !filteredSessions ||
        !selectedGameJourneyMetrics
      )
        return null;
      return getGameJourneyAnalytics(
        getGameJourneyMetricsOfSessions(
          selectedGameJourneyMetrics,
          filteredSessions
        ),
        getGameJourneyMetricsOfSessions(
          selectedGameJourneyMetrics,
          versionSessions.filter(session => !filteredSessions.includes(session))
        )
      );
    },
    [filter, versionSessions, filteredSessions, selectedGameJourneyMetrics]
  );
  const gameJourneyAnalytics =
    filteredGameJourneyAnalytics || allGameJourneyAnalytics;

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
  if (!allGameJourneyAnalytics || !gameJourneyAnalytics) {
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
    events,
    areStepsMeaningful,
    durations,
    hiddenStepsCount,
  } = gameJourneyAnalytics;
  if (!allGameJourneyAnalytics.hasEnoughSessions) {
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
  const notShownRowsCount =
    steps.filter((step, index) => !isStepShown(step, index)).length +
    Math.max(0, events.length - collapsedEventsMaxCount);

  const isHistoryLimited =
    !!journeyCapability && requestedDaysCount > journeyCapability.historyInDays;
  const areVersionsLimited =
    !!journeyCapability &&
    journeyCapability.versions === 'latest' &&
    playedVersionsCount > 1;

  // Only the most recent sessions are given for a game played a lot.
  const sampleFirstDay =
    versionSessions && versionSessions.length > 0
      ? new Date(
          versionSessions.map(({ isoDate }) => isoDate).sort()[0]
        ).toLocaleDateString(undefined, { timeZone: 'UTC' })
      : '';
  const canCompleteSteps = steps.some(
    ({ completedPercent }) => completedPercent !== null
  );
  const isLoadingSessions =
    areSessionsNeeded && !gameSessionJourneys && !haveSessionsFailedToLoad;
  // The sessions of a few players say nothing about the others.
  const areFilteredSessionsTooFew =
    !!filteredGameJourneyAnalytics && !hasEnoughSessions;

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
      <ResponsiveLineStackLayout noMargin alignItems="center">
        <SelectField
          value={filter ? getFilterValue(filter) : ''}
          onChange={(e, i, value: string) =>
            setFilter(value ? JSON.parse(value) : null)
          }
          disableUnderline
        >
          <SelectOption value="" label={t`All play sessions`} />
          {getFilterOptions(i18n, allGameJourneyAnalytics).map(
            ({ filter: optionFilter, label }) => (
              <SelectOption
                key={getFilterValue(optionFilter)}
                value={getFilterValue(optionFilter)}
                label={label}
                shouldNotTranslate
              />
            )
          )}
        </SelectField>
        <InlineCheckbox
          label={<Trans>Show what players do next</Trans>}
          checked={areNextStepsShown}
          onCheck={(e, checked) => setAreNextStepsShown(checked)}
        />
      </ResponsiveLineStackLayout>
      {isLoadingSessions && <PlaceholderLoader />}
      {haveSessionsFailedToLoad && (
        <Text noMargin color="error">
          <Trans>
            The play sessions can't be loaded: try again later. All of them are
            counted below.
          </Trans>
        </Text>
      )}
      {areFilteredSessionsTooFew && (
        <Text noMargin color="error">
          <Trans>
            Too few play sessions to say something: look at the shares with
            caution.
          </Trans>
        </Text>
      )}
      <Text noMargin size="body-small" color="secondary">
        {filteredGameJourneyAnalytics ? (
          <Trans>
            {sessionsCount} play sessions since {sampleFirstDay}, estimated from
            a sample of {versionSessions ? versionSessions.length : 0}.
          </Trans>
        ) : (
          <Trans>{sessionsCount} play sessions measured.</Trans>
        )}{' '}
        {withoutPlayerInputPercent >= minWithoutPlayerInputPercent && (
          <Trans>
            In {Math.round(withoutPlayerInputPercent)}% of them, the player left
            without touching or pressing anything.
          </Trans>
        )}
      </Text>
      <JourneyLegend canCompleteSteps={canCompleteSteps} />
      {isCompared && (
        <Text noMargin size="body-small" color="secondary">
          {filteredGameJourneyAnalytics ? (
            <Trans>
              ↓ and ↑: difference with the share of the other sessions.
            </Trans>
          ) : (
            <Trans>
              ↓ and ↑: change of the share of sessions ending there, since the
              previous version.
            </Trans>
          )}
        </Text>
      )}
      <div>
        {steps.filter(isStepShown).map(step => (
          <JourneyRow
            key={step.key}
            name={
              step.isGroup
                ? i18n._(t`${step.name} (all)`)
                : formatStepName(i18n, step.name)
            }
            isInGroup={!!step.group}
            details={
              <>
                {getStepDetails(i18n, formatDuration, step)}
                {areNextStepsShown && filteredSessions && (
                  <div>{formatNextSteps(i18n, filteredSessions, step.key)}</div>
                )}
              </>
            }
            reachedPercent={step.reachedPercent}
            endedAfterCompletingPercent={step.endedAfterCompletingPercent}
            endedPercent={step.endedPercent}
            endedChangeInPoints={step.endedChangeInPoints}
            isLosingMostPlayers={step.isLosingMostPlayers}
          />
        ))}
      </div>
      {!areStepsMeaningful && (
        <>
          <Text noMargin color="secondary">
            <Trans>
              This game has few scenes, so here is when players stop. To see
              where, use the actions of “Player analytics” in the events: mark
              the menus, levels or tracks of the game as reached, completed or
              failed.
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
      {events.length > 0 && (
        <>
          <Text noMargin size="sub-title">
            <Trans>What players do</Trans>
          </Text>
          <div>
            {events
              .filter(
                (event, index) => isExpanded || index < collapsedEventsMaxCount
              )
              .map(event => (
                <EventRow
                  key={event.key}
                  name={
                    event.isGroup
                      ? i18n._(t`${event.name} (all)`)
                      : formatStepName(i18n, event.name)
                  }
                  isInGroup={!!event.group}
                  details={getEventDetails(i18n, event, filteredSessions)}
                  sessionsPercent={event.sessionsPercent}
                  changeInPoints={event.changeInPoints}
                />
              ))}
          </div>
        </>
      )}
      {(notShownRowsCount > 0 || isExpanded) && (
        <FlatButton
          primary
          label={
            isExpanded ? (
              <Trans>Show less</Trans>
            ) : (
              <Trans>Show {notShownRowsCount} more</Trans>
            )
          }
          onClick={() => setIsExpanded(!isExpanded)}
        />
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
