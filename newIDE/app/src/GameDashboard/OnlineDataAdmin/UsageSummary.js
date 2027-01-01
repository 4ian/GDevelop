// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import { I18n } from '@lingui/react';
import { ColumnStackLayout, ResponsiveLineStackLayout } from '../../UI/Layout';
import { Column, Line } from '../../UI/Grid';
import Paper from '../../UI/Paper';
import ProportionBar from '../../UI/ProportionBar';
import Text from '../../UI/Text';
import FlatButton from '../../UI/FlatButton';
import GDevelopThemeContext from '../../UI/Theme/GDevelopThemeContext';
import GetSubscriptionCard from '../../Profile/Subscription/GetSubscriptionCard';
import { SubscriptionContext } from '../../Profile/Subscription/SubscriptionContext';
import AuthenticatedUserContext from '../../Profile/AuthenticatedUserContext';
import { hasValidSubscriptionPlan } from '../../Utils/GDevelopServices/Usage';
import { type OnlineDataUsage } from '../../Utils/GDevelopServices/OnlineData';
import DataSize from './DataSize';

// The bar warns before the limit is reached.
const nearLimitPercent = 80;

const styles = {
  paper: { padding: 12, flex: 1, minWidth: 0 },
};

export const isSharedItemsLimitReached = (usage: OnlineDataUsage): boolean =>
  usage.sharedItemsCount >= usage.limits.maximumSharedItemsPerGame;

export const isSharedCountersLimitReached = (usage: OnlineDataUsage): boolean =>
  usage.sharedCountersCount >= usage.limits.maximumSharedCountersPerGame;

const UsageBar = ({
  label,
  count,
  maximumCount,
  details,
}: {|
  label: React.Node,
  count: number,
  maximumCount: number,
  details: React.Node,
|}) => {
  const gdevelopTheme = React.useContext(GDevelopThemeContext);
  const percent = Math.min(100, (100 * count) / maximumCount);
  return (
    <I18n>
      {({ i18n }) => (
        <Paper background="medium" style={styles.paper}>
          <ColumnStackLayout noMargin>
            <Line noMargin justifyContent="space-between">
              <Text noMargin>{label}</Text>
              <Text noMargin style={{ fontVariantNumeric: 'tabular-nums' }}>
                <b>{i18n.number(count)}</b> / {i18n.number(maximumCount)}
              </Text>
            </Line>
            <ProportionBar
              segments={[
                {
                  key: 'used',
                  percent,
                  color:
                    percent >= 100
                      ? gdevelopTheme.statusIndicator.error
                      : percent >= nearLimitPercent
                      ? gdevelopTheme.statusIndicator.warning
                      : gdevelopTheme.chart.dataColor1,
                },
              ]}
            />
            <Text noMargin size="body-small" color="secondary">
              {details}
            </Text>
          </ColumnStackLayout>
        </Paper>
      )}
    </I18n>
  );
};

type Props = {|
  usage: OnlineDataUsage,
|};

/** What the players stored for the game, against the limits of its owner. */
const UsageSummary = ({ usage }: Props): React.Node => {
  const { subscription } = React.useContext(AuthenticatedUserContext);
  const { openSubscriptionDialog } = React.useContext(SubscriptionContext);
  const { limits } = usage;
  const hasSubscription = hasValidSubscriptionPlan(subscription);
  const hasReachedItemsLimit = isSharedItemsLimitReached(usage);
  const hasReachedCountersLimit = isSharedCountersLimitReached(usage);

  return (
    <ColumnStackLayout noMargin>
      {(hasReachedItemsLimit || hasReachedCountersLimit) && (
        <GetSubscriptionCard
          subscriptionDialogOpeningReason="Online data limits"
          placementId="online-data"
          recommendedPlanId="gdevelop_silver"
          hideButton={hasSubscription}
        >
          <Line>
            <Column noMargin expand>
              <Text size="block-title">
                {hasReachedItemsLimit ? (
                  <Trans>Players can't publish anything new in this game</Trans>
                ) : (
                  <Trans>No other counter can be added to this game</Trans>
                )}
              </Text>
              <Text>
                {hasReachedItemsLimit ? (
                  <Trans>
                    The game has the maximum number of shared items. What is
                    already published still works. Delete items to make room for
                    new ones.
                  </Trans>
                ) : (
                  <Trans>
                    The game has the maximum number of counters. They all still
                    work. Delete one to create another.
                  </Trans>
                )}{' '}
                {!hasSubscription && (
                  <Trans>Any subscription gives higher limits.</Trans>
                )}
              </Text>
            </Column>
          </Line>
        </GetSubscriptionCard>
      )}
      <ResponsiveLineStackLayout noMargin expand alignItems="stretch">
        <UsageBar
          label={<Trans>Shared items</Trans>}
          count={usage.sharedItemsCount}
          maximumCount={limits.maximumSharedItemsPerGame}
          details={
            <Trans>
              <DataSize sizeInBytes={usage.sharedItemsSize} /> in total
            </Trans>
          }
        />
        <UsageBar
          label={<Trans>Counters</Trans>}
          count={usage.sharedCountersCount}
          maximumCount={limits.maximumSharedCountersPerGame}
          details={
            <Trans>
              {Math.max(
                0,
                limits.maximumSharedCountersPerGame - usage.sharedCountersCount
              )}{' '}
              can still be created
            </Trans>
          }
        />
      </ResponsiveLineStackLayout>
      <ResponsiveLineStackLayout
        noMargin
        alignItems="center"
        justifyContent="space-between"
      >
        <Text noMargin size="body-small" color="secondary">
          <Trans>
            For each player: {limits.maximumSavesPerPlayer} saves (
            <DataSize
              sizeInBytes={limits.maximumSavesSizePerPlayerInBytes}
            />{' '}
            in total), {limits.maximumSharedItemsPerPlayer} shared items of{' '}
            <DataSize sizeInBytes={limits.maximumSharedItemSizeInBytes} /> or
            less.
          </Trans>
        </Text>
        {!hasSubscription && !hasReachedItemsLimit && !hasReachedCountersLimit && (
          <FlatButton
            primary
            label={<Trans>Get higher limits</Trans>}
            onClick={() =>
              openSubscriptionDialog({
                analyticsMetadata: {
                  reason: 'Online data limits',
                  recommendedPlanId: 'gdevelop_silver',
                  placementId: 'online-data',
                },
              })
            }
          />
        )}
      </ResponsiveLineStackLayout>
    </ColumnStackLayout>
  );
};

export default UsageSummary;
