// @flow
import { client } from './Notification';
import { ensureIsObject } from '../DataValidator';

export type NotificationPreferenceType =
  | 'game-feedback'
  | 'game-comment'
  | 'game-comment-reply';

export type NotificationChannelPreferences = {
  [NotificationPreferenceType]: boolean,
};

export type NotificationPreferences = {|
  userId: string,
  scopeType: 'game',
  scopeId: string,
  email: NotificationChannelPreferences,
|};

export const getGameNotificationPreferences = async (
  getAuthorizationHeader: () => Promise<string>,
  { userId, gameId }: {| userId: string, gameId: string |}
): Promise<NotificationPreferences> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.get(
    `/notification-preferences/game/${gameId}`,
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureIsObject({
    data: response.data,
    endpointName: '/notification-preferences/game/{id} of User API',
  });
};

export const updateGameNotificationPreferences = async (
  getAuthorizationHeader: () => Promise<string>,
  {
    userId,
    gameId,
    email,
  }: {|
    userId: string,
    gameId: string,
    email: NotificationChannelPreferences,
  |}
): Promise<NotificationPreferences> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.patch(
    `/notification-preferences/game/${gameId}`,
    { email },
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureIsObject({
    data: response.data,
    endpointName: '/notification-preferences/game/{id} of User API',
  });
};
