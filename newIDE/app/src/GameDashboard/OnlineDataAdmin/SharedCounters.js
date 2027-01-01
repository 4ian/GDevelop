// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import { I18n } from '@lingui/react';
import { ColumnStackLayout } from '../../UI/Layout';
import { Line } from '../../UI/Grid';
import { EmptyPlaceholder } from '../../UI/EmptyPlaceholder';
import EmptyMessage from '../../UI/EmptyMessage';
import DotSeparatedList from '../../UI/DotSeparatedList';
import FlatButton from '../../UI/FlatButton';
import RaisedButton from '../../UI/RaisedButton';
import IconButton from '../../UI/IconButton';
import Text from '../../UI/Text';
import useAlertDialog from '../../UI/Alert/useAlertDialog';
import Add from '../../UI/CustomSvgIcons/Add';
import Edit from '../../UI/CustomSvgIcons/Edit';
import Trash from '../../UI/CustomSvgIcons/Trash';
import {
  createSharedCounter,
  deleteSharedCounter,
  updateSharedCounter,
  type OnlineDataRequestContext,
  type SharedCounter,
} from '../../Utils/GDevelopServices/OnlineData';
import OnlineDataRow from './OnlineDataRow';
import UntrustedName from './UntrustedName';
import SharedCounterDialog from './SharedCounterDialog';
import useOnlineDataAction from './UseOnlineDataAction';

type Props = {|
  requestContext: OnlineDataRequestContext,
  sharedCounters: Array<SharedCounter>,
  /** Increased by previews, but not existing for the players of the game. */
  missingSharedCounters: Array<SharedCounter>,
  isLimitReached: boolean,
  onSharedCountersChanged: () => Promise<void>,
|};

const SharedCounters = ({
  requestContext,
  sharedCounters,
  missingSharedCounters,
  isLimitReached,
  onSharedCountersChanged,
}: Props): React.Node => {
  // 'new' when a counter is being added.
  const [editedCounter, setEditedCounter] = React.useState<
    SharedCounter | 'new' | null
  >(null);
  const { showDeleteConfirmation } = useAlertDialog();
  const { isRunningAction, runAction } = useOnlineDataAction();

  const askAndDeleteCounter = async ({ name }: SharedCounter) => {
    const isConfirmed = await showDeleteConfirmation({
      title: t`Delete this counter?`,
      header: <UntrustedName name={name} />,
      message: t`Its value will be lost, and the games increasing it will have no effect. This can't be undone.`,
      confirmButtonLabel: t`Delete`,
    });
    if (!isConfirmed) return;
    await runAction(async () => {
      await deleteSharedCounter(requestContext, name);
      await onSharedCountersChanged();
    });
  };

  const saveCounter = async ({
    name,
    value,
    maximumIncrement,
  }: {|
    name: string,
    value: number,
    maximumIncrement: number,
  |}) => {
    const isSaved = await runAction(async () => {
      if (editedCounter && editedCounter !== 'new') {
        await updateSharedCounter(requestContext, editedCounter.name, {
          // Only sent if changed: players can have increased it meanwhile.
          ...(value !== editedCounter.value ? { value } : undefined),
          maximumIncrement,
        });
      } else {
        await createSharedCounter(requestContext, {
          name,
          value,
          maximumIncrement,
        });
      }
      await onSharedCountersChanged();
    });
    if (isSaved) setEditedCounter(null);
  };

  return (
    <I18n>
      {({ i18n }) => (
        <ColumnStackLayout noMargin>
          {missingSharedCounters.length > 0 && (
            <ColumnStackLayout noMargin>
              <Text size="sub-title" noMargin>
                <Trans>Used in previews, but missing in the game</Trans>
              </Text>
              <Text color="secondary" noMargin>
                <Trans>
                  Previews create their counters on their own. Add these ones
                  for the players of your game.
                </Trans>
              </Text>
              {missingSharedCounters.map(({ name, maximumIncrement }) => (
                <OnlineDataRow
                  key={name}
                  title={name}
                  details={
                    <Trans>
                      Up to {i18n.number(maximumIncrement)} added at once
                    </Trans>
                  }
                  actions={
                    <FlatButton
                      primary
                      leftIcon={<Add fontSize="small" />}
                      label={<Trans>Add to the game</Trans>}
                      disabled={isRunningAction || isLimitReached}
                      onClick={() => {
                        runAction(async () => {
                          await createSharedCounter(requestContext, {
                            name,
                            maximumIncrement,
                          });
                          await onSharedCountersChanged();
                        });
                      }}
                    />
                  }
                />
              ))}
            </ColumnStackLayout>
          )}
          {sharedCounters.length > 0 ? (
            <ColumnStackLayout noMargin>
              <Line noMargin alignItems="center" justifyContent="space-between">
                <Text size="sub-title" noMargin>
                  {requestContext.isPreview ? (
                    <Trans>Counters of previews</Trans>
                  ) : (
                    <Trans>Counters of the game</Trans>
                  )}
                </Text>
                {!requestContext.isPreview && (
                  <RaisedButton
                    primary
                    icon={<Add fontSize="small" />}
                    label={<Trans>Add a counter</Trans>}
                    disabled={isLimitReached}
                    onClick={() => setEditedCounter('new')}
                  />
                )}
              </Line>
              {sharedCounters.map(sharedCounter => (
                <OnlineDataRow
                  key={sharedCounter.name}
                  title={sharedCounter.name}
                  details={
                    <DotSeparatedList>
                      <Trans>
                        Up to {i18n.number(sharedCounter.maximumIncrement)}{' '}
                        added at once
                      </Trans>
                      <Trans>
                        Updated on {i18n.date(sharedCounter.updatedAt)}
                      </Trans>
                    </DotSeparatedList>
                  }
                  actions={
                    <>
                      <Text
                        noMargin
                        size="block-title"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {i18n.number(sharedCounter.value)}
                      </Text>
                      <IconButton
                        size="small"
                        disabled={isRunningAction}
                        tooltip={t`Edit`}
                        onClick={() => setEditedCounter(sharedCounter)}
                      >
                        <Edit />
                      </IconButton>
                      <IconButton
                        size="small"
                        disabled={isRunningAction}
                        tooltip={t`Delete`}
                        onClick={() => {
                          askAndDeleteCounter(sharedCounter);
                        }}
                      >
                        <Trash />
                      </IconButton>
                    </>
                  }
                />
              ))}
            </ColumnStackLayout>
          ) : requestContext.isPreview ? (
            <EmptyMessage>
              <Trans>
                No counter was increased by a preview in the last 30 days.
              </Trans>
            </EmptyMessage>
          ) : missingSharedCounters.length === 0 ? (
            <EmptyPlaceholder
              title={<Trans>Count things with all your players</Trans>}
              description={
                <Trans>
                  Votes, enemies defeated by everyone, a goal to reach
                  together... Add a counter here, then increase it with the
                  action "Add to a shared counter" in your events.
                </Trans>
              }
              helpPagePath="/all-features/online-data"
              actionLabel={<Trans>Add a counter</Trans>}
              onAction={() => setEditedCounter('new')}
            />
          ) : null}
          {editedCounter && (
            <SharedCounterDialog
              sharedCounter={editedCounter === 'new' ? null : editedCounter}
              onSave={saveCounter}
              onClose={() => setEditedCounter(null)}
            />
          )}
        </ColumnStackLayout>
      )}
    </I18n>
  );
};

export default SharedCounters;
