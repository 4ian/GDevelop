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
import { extractGDevelopApiErrorStatusAndCode } from '../../Utils/GDevelopServices/Errors';
import { copyTextToClipboard } from '../../Utils/Clipboard';
import Settings from '../../UI/CustomSvgIcons/Settings';
import ThreeDotsMenu from '../../UI/CustomSvgIcons/ThreeDotsMenu';
import Visibility from '../../UI/CustomSvgIcons/Visibility';
import {
  deleteSharedItem,
  getSharedItem,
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
import UntrustedName from './UntrustedName';
import SharedItemCollectionDialog from './SharedItemCollectionDialog';
import SharedItemContentDialog from './SharedItemContentDialog';
import useOnlineDataAction from './UseOnlineDataAction';

type StatusFilter = 'all' | 'reported' | SharedItemStatus;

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
  onSharedItemCollectionsChanged: () => Promise<void>,
  blockedPlayers: Array<BlockedPlayer>,
  onBlockPlayer: (playerId: string, playerName: string) => Promise<boolean>,
  onUnblockPlayer: (playerId: string) => Promise<boolean>,
  onDeletePlayerData: (
    playerId: string,
    playerName: string
  ) => Promise<boolean>,
  onSharedItemDeleted: () => Promise<void>,
  onSeePreviewData: () => void,
|};

const SharedItems = ({
  requestContext,
  sharedItemCollections,
  onSharedItemCollectionsChanged,
  blockedPlayers,
  onBlockPlayer,
  onUnblockPlayer,
  onDeletePlayerData,
  onSharedItemDeleted,
  onSeePreviewData,
}: Props): React.Node => {
  const [chosenCollection, setChosenCollection] = React.useState<string>('');
  const collectionSettings = sharedItemCollections.find(
    ({ name }) => name === chosenCollection
  );
  // A collection does not exist anymore once its last item is deleted.
  const collection = collectionSettings ? chosenCollection : '';
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [sharedItems, setSharedItems] = React.useState<?Array<SharedItem>>(
    null
  );
  const [nextPageUri, setNextPageUri] = React.useState<?string>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [hasError, setHasError] = React.useState<boolean>(false);
  const [isEditingCollection, setIsEditingCollection] = React.useState<boolean>(
    false
  );
  const [openedItem, setOpenedItem] = React.useState<?SharedItem>(null);
  const { showAlert, showDeleteConfirmation } = useAlertDialog();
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
        const page = await listSharedItems(requestContext, {
          collection,
          status: statusFilter === 'all' ? null : statusFilter,
          forceUri: pageUri,
        });
        if (loadId !== lastLoadIdRef.current) return;
        setSharedItems(previousItems => [
          ...((pageUri && previousItems) || []),
          ...page.sharedItems,
        ]);
        setNextPageUri(page.nextPageUri);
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

  // Without a new item, the item leaves the list.
  const replaceSharedItem = (itemId: string, newItem: SharedItem | null) =>
    setSharedItems(
      previousItems =>
        previousItems &&
        previousItems
          .map(sharedItem => (sharedItem.id === itemId ? newItem : sharedItem))
          .filter(Boolean)
    );

  const changeStatus = (sharedItem: SharedItem, status: SharedItemStatus) =>
    runAction(async () => {
      try {
        const updatedItem = await updateSharedItemStatus(
          requestContext,
          sharedItem.id,
          status === 'visible'
            ? // What is made visible must be what the creator saw.
              { status, updatedAt: sharedItem.updatedAt }
            : { status }
        );
        // Any other list only has the items still to be reviewed, or having
        // another status.
        replaceSharedItem(
          sharedItem.id,
          statusFilter === 'all' ? updatedItem : null
        );
      } catch (error) {
        const statusAndCode = extractGDevelopApiErrorStatusAndCode(error);
        if (!statusAndCode || statusAndCode.code !== 'shared-item/changed') {
          throw error;
        }
        const { value, ...changedItem } = await getSharedItem(
          requestContext,
          sharedItem.id
        );
        replaceSharedItem(sharedItem.id, changedItem);
        await showAlert({
          title: t`This item has changed`,
          message: t`Its author changed it since you opened this list, so it was left as it is. Look at its content again before making it visible.`,
        });
      }
    });

  const askAndDeleteSharedItem = async (sharedItem: SharedItem) => {
    const isConfirmed = await showDeleteConfirmation({
      title: t`Delete this item?`,
      header: <UntrustedName name={sharedItem.name} />,
      message: t`It will be deleted for all the players. This can't be undone.`,
      confirmButtonLabel: t`Delete`,
    });
    if (!isConfirmed) return;
    await runAction(async () => {
      await deleteSharedItem(requestContext, sharedItem.id);
      replaceSharedItem(sharedItem.id, null);
      await onSharedItemDeleted();
    });
  };

  const reloadAfter = async (action: Promise<boolean>) => {
    if (await action) await load(null);
  };

  const sortedCollections = [...sharedItemCollections].sort(
    (collection1, collection2) =>
      collection1.name.localeCompare(collection2.name)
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
              onChange={(e, i, newCollection) =>
                setChosenCollection(newCollection)
              }
            >
              <SelectOption value="" label={t`All the collections`} />
              {sortedCollections.map(({ name, itemsCount }) => (
                <SelectOption
                  key={name}
                  value={name}
                  label={`${name} (${i18n.number(itemsCount)})`}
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
              knownCollectionNames={sortedCollections.map(({ name }) => name)}
              sharedItemCollections={sharedItemCollections}
              onClose={() => setIsEditingCollection(false)}
              onSave={async (name, settings) => {
                const isSaved = await runAction(async () => {
                  await updateSharedItemCollection(
                    requestContext,
                    name,
                    settings
                  );
                  await onSharedItemCollectionsChanged();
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
