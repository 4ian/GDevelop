// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import { ColumnStackLayout, ResponsiveLineStackLayout } from '../../UI/Layout';
import { Column } from '../../UI/Grid';
import { Tabs } from '../../UI/Tabs';
import AlertMessage from '../../UI/AlertMessage';
import PlaceholderError from '../../UI/PlaceholderError';
import PlaceholderLoader from '../../UI/PlaceholderLoader';
import SegmentedControl from '../../UI/SegmentedControl';
import Text from '../../UI/Text';
import { useResponsiveWindowSize } from '../../UI/Responsive/ResponsiveWindowMeasurer';
import useAlertDialog from '../../UI/Alert/useAlertDialog';
import AuthenticatedUserContext from '../../Profile/AuthenticatedUserContext';
import {
  blockPlayer,
  deletePlayerData,
  getOnlineDataUsage,
  listBlockedPlayers,
  listSharedCounters,
  listSharedItemCollections,
  unblockPlayer,
  type BlockedPlayer,
  type OnlineDataRequestContext,
  type OnlineDataUsage,
  type SharedCounter,
  type SharedItemCollection,
} from '../../Utils/GDevelopServices/OnlineData';
import PlayersData from './PlayersData';
import SharedCounters from './SharedCounters';
import SharedItems from './SharedItems';
import UntrustedName from './UntrustedName';
import UsageSummary, { isSharedCountersLimitReached } from './UsageSummary';
import useOnlineDataAction from './UseOnlineDataAction';

type OnlineDataTab = 'shared-items' | 'shared-counters' | 'players';

type OnlineData = {|
  usage: OnlineDataUsage,
  sharedItemCollections: Array<SharedItemCollection>,
  sharedCounters: Array<SharedCounter>,
  missingSharedCounters: Array<SharedCounter>,
  blockedPlayers: Array<BlockedPlayer>,
|};

const loadCounters = async (
  requestContext: OnlineDataRequestContext
): Promise<{|
  usage: OnlineDataUsage,
  sharedCounters: Array<SharedCounter>,
  missingSharedCounters: Array<SharedCounter>,
|}> => {
  const [usage, sharedCounters, previewSharedCounters] = await Promise.all([
    getOnlineDataUsage(requestContext),
    listSharedCounters(requestContext),
    requestContext.isPreview
      ? ([]: Array<SharedCounter>)
      : listSharedCounters({ ...requestContext, isPreview: true }),
  ]);
  const sharedCounterNames = new Set(sharedCounters.map(({ name }) => name));
  return {
    usage,
    sharedCounters,
    missingSharedCounters: previewSharedCounters.filter(
      ({ name }) => !sharedCounterNames.has(name)
    ),
  };
};

const loadOnlineData = async (
  requestContext: OnlineDataRequestContext
): Promise<OnlineData> => {
  const [counters, sharedItemCollections, blockedPlayers] = await Promise.all([
    loadCounters(requestContext),
    listSharedItemCollections(requestContext),
    listBlockedPlayers(requestContext),
  ]);
  return { ...counters, sharedItemCollections, blockedPlayers };
};

type ContentProps = {|
  requestContext: OnlineDataRequestContext,
  currentTab: OnlineDataTab,
  setCurrentTab: OnlineDataTab => void,
  onSeePreviewData: () => void,
|};

const OnlineDataAdminContent = ({
  requestContext,
  currentTab,
  setCurrentTab,
  onSeePreviewData,
}: ContentProps) => {
  const [onlineData, setOnlineData] = React.useState<?OnlineData>(null);
  const [hasError, setHasError] = React.useState<boolean>(false);
  const { showConfirmation, showDeleteConfirmation } = useAlertDialog();
  const { isRunningAction, runAction } = useOnlineDataAction();

  const load = React.useCallback(
    async () => {
      setHasError(false);
      try {
        setOnlineData(await loadOnlineData(requestContext));
      } catch (error) {
        console.error('Unable to load the online data of a game:', error);
        setHasError(true);
      }
    },
    [requestContext]
  );
  React.useEffect(
    () => {
      load();
    },
    [load]
  );

  const updateOnlineData = (changes: Partial<OnlineData>) =>
    setOnlineData(
      previousOnlineData =>
        previousOnlineData && { ...previousOnlineData, ...changes }
    );

  // After a change which was done: the former counts stay if this fails.
  const refreshCounts = async () => {
    try {
      const [usage, sharedItemCollections] = await Promise.all([
        getOnlineDataUsage(requestContext),
        listSharedItemCollections(requestContext),
      ]);
      updateOnlineData({ usage, sharedItemCollections });
    } catch (error) {
      console.error('Unable to refresh the counts of online data:', error);
    }
  };

  const onBlockPlayer = async (playerId: string, playerName: string) => {
    const isConfirmed = await showConfirmation({
      title: t`Block this player?`,
      header: <UntrustedName name={playerName} />,
      message: t`They won't be able to publish, like or report in this game, and their items will be hidden. You can unblock them at any time.`,
      confirmButtonLabel: t`Block`,
    });
    if (!isConfirmed) return false;
    return runAction(async () => {
      await blockPlayer(requestContext, playerId);
      updateOnlineData({
        blockedPlayers: await listBlockedPlayers(requestContext),
      });
    });
  };

  const onUnblockPlayer = (playerId: string) =>
    runAction(async () => {
      await unblockPlayer(requestContext, playerId);
      updateOnlineData({
        blockedPlayers: await listBlockedPlayers(requestContext),
      });
    });

  const onDeletePlayerData = async (playerId: string, playerName?: string) => {
    const isConfirmed = await showDeleteConfirmation({
      title: t`Delete the data of this player?`,
      header: <UntrustedName name={playerName || playerId} />,
      message: t`Their saves, streaks, shared items and likes in this game will be deleted. This can't be undone.`,
      confirmButtonLabel: t`Delete`,
    });
    if (!isConfirmed) return false;
    return runAction(async () => {
      await deletePlayerData(requestContext, playerId);
      await refreshCounts();
    });
  };

  if (hasError) {
    return (
      <PlaceholderError onRetry={load}>
        <Trans>
          The online data of the game could not be loaded. Verify your internet
          connection or try again later.
        </Trans>
      </PlaceholderError>
    );
  }
  if (!onlineData) return <PlaceholderLoader />;

  const {
    usage,
    sharedItemCollections,
    sharedCounters,
    missingSharedCounters,
    blockedPlayers,
  } = onlineData;

  return (
    <ColumnStackLayout noMargin>
      <UsageSummary usage={usage} />
      <Tabs
        value={currentTab}
        onChange={setCurrentTab}
        options={[
          { value: 'shared-items', label: <Trans>Shared items</Trans> },
          { value: 'shared-counters', label: <Trans>Counters</Trans> },
          { value: 'players', label: <Trans>Players</Trans> },
        ]}
      />
      {currentTab === 'shared-items' ? (
        <SharedItems
          requestContext={requestContext}
          sharedItemCollections={sharedItemCollections}
          onSharedItemCollectionsChanged={refreshCounts}
          blockedPlayers={blockedPlayers}
          onBlockPlayer={onBlockPlayer}
          onUnblockPlayer={onUnblockPlayer}
          onDeletePlayerData={onDeletePlayerData}
          onSharedItemDeleted={refreshCounts}
          onSeePreviewData={onSeePreviewData}
        />
      ) : currentTab === 'shared-counters' ? (
        <SharedCounters
          requestContext={requestContext}
          sharedCounters={sharedCounters}
          missingSharedCounters={missingSharedCounters}
          isLimitReached={isSharedCountersLimitReached(usage)}
          onSharedCountersChanged={async () =>
            updateOnlineData({ ...(await loadCounters(requestContext)) })
          }
        />
      ) : (
        <PlayersData
          blockedPlayers={blockedPlayers}
          isRunningAction={isRunningAction}
          onUnblockPlayer={onUnblockPlayer}
          onDeletePlayerData={onDeletePlayerData}
        />
      )}
    </ColumnStackLayout>
  );
};

type Props = {|
  gameId: string,
|};

/** What the players of a game store online, and what its creator can do with it. */
const OnlineDataAdmin = ({ gameId }: Props): React.Node => {
  const { getAuthorizationHeader, profile } = React.useContext(
    AuthenticatedUserContext
  );
  const { isMobile } = useResponsiveWindowSize();
  const [isPreview, setIsPreview] = React.useState<boolean>(false);
  const [currentTab, setCurrentTab] = React.useState<OnlineDataTab>(
    'shared-items'
  );
  const userId = profile ? profile.id : null;
  const requestContext = React.useMemo(
    () =>
      userId ? { getAuthorizationHeader, userId, gameId, isPreview } : null,
    [getAuthorizationHeader, userId, gameId, isPreview]
  );
  if (!requestContext) return null;

  return (
    <ColumnStackLayout noMargin expand>
      <ResponsiveLineStackLayout
        noMargin
        alignItems="center"
        justifyContent="space-between"
      >
        <Column noMargin>
          <Text size="block-title" noMargin>
            <Trans>Online data</Trans>
          </Text>
          <Text color="secondary" noMargin>
            <Trans>
              What your players share with each other, and the counters they
              increase together.
            </Trans>
          </Text>
        </Column>
        <SegmentedControl
          fullWidth={isMobile}
          value={isPreview ? 'previews' : 'game'}
          onChange={value => setIsPreview(value === 'previews')}
          options={[
            { value: 'game', label: <Trans>Game</Trans> },
            { value: 'previews', label: <Trans>Previews</Trans> },
          ]}
        />
      </ResponsiveLineStackLayout>
      {isPreview && (
        <AlertMessage kind="info">
          <Trans>
            This data only comes from the previews of the game. Players never
            see it, and it is deleted after 30 days.
          </Trans>
        </AlertMessage>
      )}
      <OnlineDataAdminContent
        key={isPreview ? 'previews' : 'game'}
        requestContext={requestContext}
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        onSeePreviewData={() => setIsPreview(true)}
      />
    </ColumnStackLayout>
  );
};

export default OnlineDataAdmin;
