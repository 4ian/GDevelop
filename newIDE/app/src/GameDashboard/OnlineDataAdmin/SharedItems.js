// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import { I18n } from '@lingui/react';
import { ColumnStackLayout, ResponsiveLineStackLayout } from '../../UI/Layout';
import { Line } from '../../UI/Grid';
import { EmptyPlaceholder } from '../../UI/EmptyPlaceholder';
import EmptyMessage from '../../UI/EmptyMessage';
import PlaceholderError from '../../UI/PlaceholderError';
import PlaceholderLoader from '../../UI/PlaceholderLoader';
import SelectField from '../../UI/SelectField';
import SelectOption from '../../UI/SelectOption';
import DotSeparatedList from '../../UI/DotSeparatedList';
import FlatButton from '../../UI/FlatButton';
import IconButton from '../../UI/IconButton';
import StatusChip from '../../UI/StatusChip';
import ElementWithMenu from '../../UI/Menu/ElementWithMenu';
import useAlertDialog from '../../UI/Alert/useAlertDialog';
import { copyTextToClipboard } from '../../Utils/Clipboard';
import Settings from '../../UI/CustomSvgIcons/Settings';
import ThreeDotsMenu from '../../UI/CustomSvgIcons/ThreeDotsMenu';
import Visibility from '../../UI/CustomSvgIcons/Visibility';
import {
  deleteSharedItem,
  listSharedItems,
  updateSharedItemCollection,
  updateSharedItemStatus,
  type BlockedPlayer,
  type OnlineDataRequestContext,
  type SharedItem,
  type SharedItemCollection,
  type SharedItemStatus,
} from '../../Utils/GDevelopServices/OnlineData';
import DataSize from './DataSize';
import OnlineDataRow from './OnlineDataRow';
import SharedItemCollectionDialog from './SharedItemCollectionDialog';
import SharedItemContentDialog from './SharedItemContentDialog';
import useOnlineDataAction from './UseOnlineDataAction';

type StatusFilter = 'all' | 'reported' | SharedItemStatus;

// The reported items are searched in the list of all the items.
const maximumPagesCountSearchedForReports = 10;
const reportedItemsCountPerLoad = 20;

const isMatchingStatusFilter = (
  sharedItem: SharedItem,
  statusFilter: StatusFilter
): boolean =>
  statusFilter === 'all' ||
  (statusFilter === 'reported'
    ? sharedItem.reportsCount > 0
    : sharedItem.status === statusFilter);

const loadSharedItems = async (
  requestContext: OnlineDataRequestContext,
  {
    collection,
    statusFilter,
    pageUri,
  }: {|
    collection: string,
    statusFilter: StatusFilter,
    pageUri: ?string,
  |}
): Promise<{| sharedItems: Array<SharedItem>, nextPageUri: ?string |}> => {
  const loadPage = (forceUri: ?string) =>
    listSharedItems(requestContext, {
      collection,
      status:
        statusFilter === 'all' || statusFilter === 'reported'
          ? null
          : statusFilter,
      forceUri,
    });

  if (statusFilter !== 'reported') return loadPage(pageUri);

  const reportedItems: Array<SharedItem> = [];
  let nextPageUri = pageUri;
  for (let i = 0; i < maximumPagesCountSearchedForReports; i++) {
    const page = await loadPage(nextPageUri);
    nextPageUri = page.nextPageUri;
    reportedItems.push(
      ...page.sharedItems.filter(sharedItem =>
        isMatchingStatusFilter(sharedItem, statusFilter)
      )
    );
    if (!nextPageUri || reportedItems.length >= reportedItemsCountPerLoad) {
      break;
    }
  }
  return { sharedItems: reportedItems, nextPageUri };
};

const SharedItemStatusChip = ({ status }: {| status: SharedItemStatus |}) =>
  status === 'visible' ? (
    <StatusChip size="small" tone="success" label={<Trans>Visible</Trans>} />
  ) : status === 'hidden' ? (
    <StatusChip size="small" label={<Trans>Hidden</Trans>} />
  ) : (
    <StatusChip
      size="small"
      tone="warning"
      label={<Trans>Waiting for approval</Trans>}
    />
  );

type Props = {|
  requestContext: OnlineDataRequestContext,
  sharedItemCollections: Array<SharedItemCollection>,
  onSharedItemCollectionUpdated: (collection: SharedItemCollection) => void,
  blockedPlayers: Array<BlockedPlayer>,
  onBlockPlayer: (playerId: string, playerName: string) => Promise<boolean>,
  onUnblockPlayer: (playerId: string) => Promise<boolean>,
  onDeletePlayerData: (
    playerId: string,
    playerName: string
  ) => Promise<boolean>,
  onSharedItemDeleted: () => void,
  onSeePreviewData: () => void,
|};

const SharedItems = ({
  requestContext,
  sharedItemCollections,
  onSharedItemCollectionUpdated,
  blockedPlayers,
  onBlockPlayer,
  onUnblockPlayer,
  onDeletePlayerData,
  onSharedItemDeleted,
  onSeePreviewData,
}: Props): React.Node => {
  const [collection, setCollection] = React.useState<string>('');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [sharedItems, setSharedItems] = React.useState<?Array<SharedItem>>(
    null
  );
  const [nextPageUri, setNextPageUri] = React.useState<?string>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [hasError, setHasError] = React.useState<boolean>(false);
  const [loadedCollectionNames, setLoadedCollectionNames] = React.useState<
    Array<string>
  >([]);
  const [isEditingCollection, setIsEditingCollection] = React.useState<boolean>(
    false
  );
  const [openedItem, setOpenedItem] = React.useState<?SharedItem>(null);
  const { showDeleteConfirmation } = useAlertDialog();
  const { isRunningAction, runAction } = useOnlineDataAction();

  // Only the answer to the last request is shown, when the filters change fast.
  const lastLoadIdRef = React.useRef<number>(0);
  const load = React.useCallback(
    async (pageUri: ?string) => {
      const loadId = ++lastLoadIdRef.current;
      setIsLoading(true);
      setHasError(false);
      if (!pageUri) setSharedItems(null);
      try {
        const page = await loadSharedItems(requestContext, {
          collection,
          statusFilter,
          pageUri,
        });
        if (loadId !== lastLoadIdRef.current) return;
        setSharedItems(previousItems => [
          ...((pageUri && previousItems) || []),
          ...page.sharedItems,
        ]);
        setNextPageUri(page.nextPageUri);
        setLoadedCollectionNames(names => [
          ...new Set([
            ...names,
            ...page.sharedItems.map(sharedItem => sharedItem.collection),
          ]),
        ]);
      } catch (error) {
        if (loadId !== lastLoadIdRef.current) return;
        console.error('Unable to load the shared items of a game:', error);
        setHasError(true);
      }
      setIsLoading(false);
    },
    [requestContext, collection, statusFilter]
  );
  React.useEffect(
    () => {
      load(null);
    },
    [load]
  );

  const replaceSharedItem = (itemId: string, newItem: SharedItem | null) =>
    setSharedItems(
      previousItems =>
        previousItems &&
        previousItems
          .map(sharedItem => (sharedItem.id === itemId ? newItem : sharedItem))
          .filter(Boolean)
          .filter(sharedItem =>
            isMatchingStatusFilter(sharedItem, statusFilter)
          )
    );

  const changeStatus = (sharedItem: SharedItem, status: SharedItemStatus) =>
    runAction(async () => {
      await updateSharedItemStatus(requestContext, sharedItem.id, status);
      replaceSharedItem(sharedItem.id, { ...sharedItem, status });
    });

  const askAndDeleteSharedItem = async (sharedItem: SharedItem) => {
    const isConfirmed = await showDeleteConfirmation({
      title: t`Delete this item?`,
      message: t`"${
        sharedItem.name
      }" will be deleted for all the players. This can't be undone.`,
    });
    if (!isConfirmed) return;
    await runAction(async () => {
      await deleteSharedItem(requestContext, sharedItem.id);
      replaceSharedItem(sharedItem.id, null);
      onSharedItemDeleted();
    });
  };

  const reloadAfter = async (action: Promise<boolean>) => {
    if (await action) await load(null);
  };

  const collectionNames = [
    ...new Set([
      ...sharedItemCollections.map(({ name }) => name),
      ...loadedCollectionNames,
    ]),
  ].sort((name1, name2) => name1.localeCompare(name2));
  const collectionSettings = sharedItemCollections.find(
    ({ name }) => name === collection
  );
  const hasFilter = !!collection || statusFilter !== 'all';
  const hasNothing =
    !hasFilter && !!sharedItems && !sharedItems.length && !nextPageUri;

  return (
    <I18n>
      {({ i18n }) => (
        <ColumnStackLayout noMargin>
          <ResponsiveLineStackLayout noMargin alignItems="flex-end">
            <SelectField
              fullWidth
              floatingLabelText={<Trans>Collection</Trans>}
              value={collection}
              onChange={(e, i, newCollection) => setCollection(newCollection)}
            >
              <SelectOption value="" label={t`All the collections`} />
              {collectionNames.map(name => (
                <SelectOption
                  key={name}
                  value={name}
                  label={name}
                  shouldNotTranslate
                />
              ))}
            </SelectField>
            <SelectField
              fullWidth
              floatingLabelText={<Trans>Show</Trans>}
              value={statusFilter}
              onChange={(e, i, newStatusFilter) => {
                // $FlowFixMe[incompatible-type] - one of the options below.
                setStatusFilter(newStatusFilter);
              }}
            >
              <SelectOption value="all" label={t`All the items`} />
              <SelectOption value="visible" label={t`Visible`} />
              <SelectOption value="hidden" label={t`Hidden`} />
              <SelectOption
                value="waiting-for-approval"
                label={t`Waiting for approval`}
              />
              <SelectOption value="reported" label={t`Reported by players`} />
            </SelectField>
            <FlatButton
              leftIcon={<Settings fontSize="small" />}
              label={<Trans>Collection settings</Trans>}
              onClick={() => setIsEditingCollection(true)}
              style={{ flexShrink: 0 }}
            />
          </ResponsiveLineStackLayout>
          {collectionSettings &&
            (collectionSettings.isApprovalRequired ||
              collectionSettings.isClosed) && (
              <Line noMargin>
                {collectionSettings.isApprovalRequired && (
                  <StatusChip
                    size="small"
                    tone="info"
                    label={<Trans>New items need your approval</Trans>}
                  />
                )}
                &nbsp;
                {collectionSettings.isClosed && (
                  <StatusChip
                    size="small"
                    tone="info"
                    label={<Trans>Closed to new items</Trans>}
                  />
                )}
              </Line>
            )}
          {hasNothing ? (
            requestContext.isPreview ? (
              <EmptyMessage>
                <Trans>
                  Nothing was published from a preview in the last 30 days.
                </Trans>
              </EmptyMessage>
            ) : (
              <EmptyPlaceholder
                title={<Trans>Let players share what they make</Trans>}
                description={
                  <Trans>
                    Levels, characters, replays... Use the action "Publish a
                    shared item" in your events, then launch a preview to try
                    it. What your players publish will be listed here.
                  </Trans>
                }
                helpPagePath="/all-features/online-data"
                actionLabel={<Trans>See the data of previews</Trans>}
                actionIcon={<Visibility />}
                onAction={onSeePreviewData}
              />
            )
          ) : (
            <ColumnStackLayout noMargin>
              {(sharedItems || []).map(sharedItem => {
                const { playerId, playerName, status } = sharedItem;
                const isPlayerBlocked = blockedPlayers.some(
                  blockedPlayer => blockedPlayer.playerId === playerId
                );
                return (
                  <OnlineDataRow
                    key={sharedItem.id}
                    title={sharedItem.name}
                    chips={
                      <>
                        <SharedItemStatusChip status={status} />
                        {sharedItem.reportsCount > 0 && (
                          <StatusChip
                            size="small"
                            tone="error"
                            label={
                              sharedItem.reportsCount === 1 ? (
                                <Trans>1 report</Trans>
                              ) : (
                                <Trans>{sharedItem.reportsCount} reports</Trans>
                              )
                            }
                          />
                        )}
                        {isPlayerBlocked && (
                          <StatusChip
                            size="small"
                            label={<Trans>Blocked player</Trans>}
                          />
                        )}
                      </>
                    }
                    details={
                      <DotSeparatedList>
                        <span className="notranslate">
                          {sharedItem.collection}
                        </span>
                        <Trans>
                          by <span className="notranslate">{playerName}</span>
                        </Trans>
                        <span>{i18n.date(sharedItem.createdAt)}</span>
                        {sharedItem.likesCount === 1 ? (
                          <Trans>1 like</Trans>
                        ) : (
                          <Trans>{sharedItem.likesCount} likes</Trans>
                        )}
                        <DataSize sizeInBytes={sharedItem.size} />
                      </DotSeparatedList>
                    }
                    actions={
                      <>
                        <FlatButton
                          primary={status !== 'visible'}
                          disabled={isRunningAction}
                          label={
                            status === 'visible' ? (
                              <Trans>Hide</Trans>
                            ) : status === 'hidden' ? (
                              <Trans>Show</Trans>
                            ) : (
                              <Trans>Approve</Trans>
                            )
                          }
                          onClick={() => {
                            changeStatus(
                              sharedItem,
                              status === 'visible' ? 'hidden' : 'visible'
                            );
                          }}
                        />
                        <ElementWithMenu
                          element={
                            <IconButton
                              size="small"
                              disabled={isRunningAction}
                              tooltip={t`More actions`}
                            >
                              <ThreeDotsMenu />
                            </IconButton>
                          }
                          buildMenuTemplate={() => [
                            {
                              label: i18n._(t`See the content`),
                              click: () => setOpenedItem(sharedItem),
                            },
                            {
                              label: i18n._(t`Hide`),
                              visible: status === 'waiting-for-approval',
                              click: () => {
                                changeStatus(sharedItem, 'hidden');
                              },
                            },
                            {
                              label: i18n._(t`Copy the player id`),
                              click: () => copyTextToClipboard(playerId),
                            },
                            { type: 'separator' },
                            isPlayerBlocked
                              ? {
                                  label: i18n._(t`Unblock the player`),
                                  click: () => {
                                    reloadAfter(onUnblockPlayer(playerId));
                                  },
                                }
                              : {
                                  label: i18n._(t`Block the player`),
                                  click: () => {
                                    reloadAfter(
                                      onBlockPlayer(playerId, playerName)
                                    );
                                  },
                                },
                            {
                              label: i18n._(t`Delete all data of the player`),
                              click: () => {
                                reloadAfter(
                                  onDeletePlayerData(playerId, playerName)
                                );
                              },
                            },
                            { type: 'separator' },
                            {
                              label: i18n._(t`Delete the item`),
                              click: () => {
                                askAndDeleteSharedItem(sharedItem);
                              },
                            },
                          ]}
                        />
                      </>
                    }
                  />
                );
              })}
              {hasError ? (
                <PlaceholderError
                  onRetry={() =>
                    load(sharedItems && sharedItems.length ? nextPageUri : null)
                  }
                >
                  <Trans>
                    The items could not be loaded. Verify your internet
                    connection or try again later.
                  </Trans>
                </PlaceholderError>
              ) : isLoading ? (
                <PlaceholderLoader />
              ) : (
                <>
                  {sharedItems && !sharedItems.length && (
                    <EmptyMessage>
                      {nextPageUri ? (
                        <Trans>
                          Nothing found in the last items published.
                        </Trans>
                      ) : (
                        <Trans>No items match these filters.</Trans>
                      )}
                    </EmptyMessage>
                  )}
                  {nextPageUri && (
                    <Line noMargin justifyContent="center">
                      <FlatButton
                        primary
                        label={<Trans>Load more</Trans>}
                        onClick={() => load(nextPageUri)}
                      />
                    </Line>
                  )}
                </>
              )}
            </ColumnStackLayout>
          )}
          {isEditingCollection && (
            <SharedItemCollectionDialog
              initialCollectionName={collection}
              knownCollectionNames={collectionNames}
              sharedItemCollections={sharedItemCollections}
              onClose={() => setIsEditingCollection(false)}
              onSave={async (name, settings) => {
                const isSaved = await runAction(async () => {
                  onSharedItemCollectionUpdated(
                    await updateSharedItemCollection(
                      requestContext,
                      name,
                      settings
                    )
                  );
                });
                if (isSaved) setIsEditingCollection(false);
              }}
            />
          )}
          {openedItem && (
            <SharedItemContentDialog
              requestContext={requestContext}
              sharedItem={openedItem}
              onClose={() => setOpenedItem(null)}
            />
          )}
        </ColumnStackLayout>
      )}
    </I18n>
  );
};

export default SharedItems;
