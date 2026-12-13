// @flow
import * as React from 'react';
import { Trans, t } from '@lingui/macro';
import Dialog from '../UI/Dialog';
import FlatButton from '../UI/FlatButton';
import Text from '../UI/Text';
import Toggle from '../UI/Toggle';
import AlertMessage from '../UI/AlertMessage';
import PlaceholderLoader from '../UI/PlaceholderLoader';
import PlaceholderError from '../UI/PlaceholderError';
import { ColumnStackLayout } from '../UI/Layout';
import useAlertDialog from '../UI/Alert/useAlertDialog';
import AuthenticatedUserContext from '../Profile/AuthenticatedUserContext';
import { type Game } from '../Utils/GDevelopServices/Game';
import {
  getGameNotificationPreferences,
  updateGameNotificationPreferences,
  type NotificationPreferences,
  type NotificationPreferenceType,
} from '../Utils/GDevelopServices/NotificationPreferences';

const emailPreferenceTypes: Array<{|
  type: NotificationPreferenceType,
  label: React.Node,
|}> = [
  {
    type: 'game-feedback',
    label: <Trans>A player sends feedback about the game</Trans>,
  },
  {
    type: 'game-comment',
    label: <Trans>A player comments on the game page on gd.games</Trans>,
  },
];

type Props = {|
  game: Game,
  onClose: () => void,
|};

const GameNotificationPreferencesDialog = ({
  game,
  onClose,
}: Props): React.Node => {
  const { getAuthorizationHeader, profile } = React.useContext(
    AuthenticatedUserContext
  );
  const { showAlert } = useAlertDialog();
  const [
    notificationPreferences,
    setNotificationPreferences,
  ] = React.useState<?NotificationPreferences>(null);
  const [isErrored, setIsErrored] = React.useState<boolean>(false);
  const [isUpdating, setIsUpdating] = React.useState<boolean>(false);
  const userId = profile ? profile.id : null;

  const fetchNotificationPreferences = React.useCallback(
    async () => {
      if (!userId) return;
      setIsErrored(false);
      try {
        setNotificationPreferences(
          await getGameNotificationPreferences(getAuthorizationHeader, {
            userId,
            gameId: game.id,
          })
        );
      } catch (error) {
        console.error('Unable to load the notification preferences.', error);
        setIsErrored(true);
      }
    },
    [getAuthorizationHeader, userId, game.id]
  );

  React.useEffect(
    () => {
      fetchNotificationPreferences();
    },
    [fetchNotificationPreferences]
  );

  const onToggleEmail = async (
    type: NotificationPreferenceType,
    enabled: boolean
  ) => {
    if (!userId) return;
    setIsUpdating(true);
    try {
      setNotificationPreferences(
        await updateGameNotificationPreferences(getAuthorizationHeader, {
          userId,
          gameId: game.id,
          email: { [type]: enabled },
        })
      );
    } catch (error) {
      console.error('Unable to update the notification preferences.', error);
      showAlert({
        title: t`Unable to change your notifications`,
        message: t`Verify your internet connection or try again later.`,
      });
    }
    setIsUpdating(false);
  };

  return (
    <Dialog
      title={<Trans>Notifications for {game.gameName}</Trans>}
      actions={[
        <FlatButton
          key="close"
          label={<Trans>Close</Trans>}
          onClick={onClose}
        />,
      ]}
      onRequestClose={onClose}
      maxWidth="sm"
      open
    >
      {isErrored ? (
        <PlaceholderError onRetry={fetchNotificationPreferences}>
          <Trans>Can't load your notifications for this game.</Trans>{' '}
          <Trans>Verify your internet connection or try again later.</Trans>
        </PlaceholderError>
      ) : !notificationPreferences ? (
        <PlaceholderLoader />
      ) : (
        <ColumnStackLayout noMargin>
          {!game.acceptsGameComments && (
            <AlertMessage kind="info">
              <Trans>
                Player feedback is turned off for this game: you won't receive
                anything until you turn it on.
              </Trans>
            </AlertMessage>
          )}
          <Text size="sub-title" noMargin>
            <Trans>Send me an email when</Trans>
          </Text>
          {emailPreferenceTypes.map(({ type, label }) => (
            <Toggle
              key={type}
              label={label}
              labelPosition="right"
              toggled={!!notificationPreferences.email[type]}
              onToggle={(e, enabled) => {
                onToggleEmail(type, enabled);
              }}
              disabled={isUpdating}
            />
          ))}
          <Text color="secondary" noMargin>
            <Trans>
              This only applies to this game and to you: other owners of the
              game have their own settings.
            </Trans>
          </Text>
        </ColumnStackLayout>
      )}
    </Dialog>
  );
};

export default GameNotificationPreferencesDialog;
