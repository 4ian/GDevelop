// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import { I18n } from '@lingui/react';
import { ColumnStackLayout, TextFieldWithButtonLayout } from '../../UI/Layout';
import FlatButton from '../../UI/FlatButton';
import RaisedButton from '../../UI/RaisedButton';
import SemiControlledTextField from '../../UI/SemiControlledTextField';
import Text from '../../UI/Text';
import { type BlockedPlayer } from '../../Utils/GDevelopServices/OnlineData';
import OnlineDataRow from './OnlineDataRow';

type Props = {|
  blockedPlayers: Array<BlockedPlayer>,
  isRunningAction: boolean,
  onUnblockPlayer: (playerId: string) => Promise<boolean>,
  onDeletePlayerData: (playerId: string) => Promise<boolean>,
|};

const PlayersData = ({
  blockedPlayers,
  isRunningAction,
  onUnblockPlayer,
  onDeletePlayerData,
}: Props): React.Node => {
  const [playerId, setPlayerId] = React.useState<string>('');
  const trimmedPlayerId = playerId.trim();

  return (
    <I18n>
      {({ i18n }) => (
        <ColumnStackLayout noMargin>
          <Text size="sub-title" noMargin>
            <Trans>Delete the data of a player</Trans>
          </Text>
          <Text color="secondary" noMargin>
            <Trans>
              For a player who asks for it: their saves, streaks, shared items
              and likes in this game are deleted. Their id is given by the
              expression PlayerAuthentication::UserID(), and by the menu of each
              item they shared.
            </Trans>
          </Text>
          <TextFieldWithButtonLayout
            renderTextField={() => (
              <SemiControlledTextField
                fullWidth
                floatingLabelText={<Trans>Player id</Trans>}
                translatableHintText={t`Paste the id of the player`}
                value={playerId}
                onChange={setPlayerId}
                disabled={isRunningAction}
              />
            )}
            renderButton={style => (
              <RaisedButton
                color="danger"
                style={style}
                label={<Trans>Delete their data</Trans>}
                disabled={!trimmedPlayerId || isRunningAction}
                onClick={async () => {
                  if (await onDeletePlayerData(trimmedPlayerId)) {
                    setPlayerId('');
                  }
                }}
              />
            )}
          />
          <Text size="sub-title">
            <Trans>Blocked players</Trans>
          </Text>
          <Text color="secondary" noMargin>
            {blockedPlayers.length ? (
              <Trans>
                They can't publish, like or report, and their items are hidden.
              </Trans>
            ) : (
              <Trans>
                No player is blocked. To stop a player from publishing, block
                them from the menu of one of their shared items.
              </Trans>
            )}
          </Text>
          {blockedPlayers.map(blockedPlayer => (
            <OnlineDataRow
              key={blockedPlayer.playerId}
              title={blockedPlayer.playerId}
              details={
                <Trans>Blocked on {i18n.date(blockedPlayer.createdAt)}</Trans>
              }
              actions={
                <FlatButton
                  label={<Trans>Unblock</Trans>}
                  disabled={isRunningAction}
                  onClick={() => {
                    onUnblockPlayer(blockedPlayer.playerId);
                  }}
                />
              }
            />
          ))}
        </ColumnStackLayout>
      )}
    </I18n>
  );
};

export default PlayersData;
