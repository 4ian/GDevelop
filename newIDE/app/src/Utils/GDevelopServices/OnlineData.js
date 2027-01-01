// @flow
import { client, extractNextPageUriFromLinkHeader } from './Play';
import {
  ensureIsArray,
  ensureIsObject,
  ensureObjectHasProperty,
} from '../DataValidator';
import { type OnlineDataCapability } from './Usage';

export type SharedItemStatus = 'visible' | 'hidden' | 'waiting-for-approval';

/** Something published by a player of a game (a level, a character...). */
export type SharedItem = {|
  id: string,
  gameId: string,
  collection: string,
  name: string,
  playerId: string,
  playerName: string,
  size: number,
  likesCount: number,
  reportsCount: number,
  status: SharedItemStatus,
  createdAt: number,
  updatedAt: number,
  // Only when a single item is read.
  value?: any,
|};

/** The settings of a collection, which are the default ones if it is not listed. */
export type SharedItemCollection = {|
  gameId: string,
  name: string,
  isApprovalRequired: boolean,
  isClosed: boolean,
|};

export type SharedCounter = {|
  gameId: string,
  name: string,
  value: number,
  maximumIncrement: number,
  updatedAt: number,
|};

export type BlockedPlayer = {|
  gameId: string,
  playerId: string,
  createdAt: number,
|};

export type OnlineDataUsage = {|
  gameId: string,
  sharedItemsCount: number,
  sharedItemsSize: number,
  sharedCountersCount: number,
  limits: OnlineDataCapability,
|};

/** What every request of a creator about the online data of a game needs. */
export type OnlineDataRequestContext = {|
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId: string,
  // The data written by the previews of the game is kept separately.
  isPreview: boolean,
|};

const request = async (
  {
    getAuthorizationHeader,
    userId,
    gameId,
    isPreview,
  }: OnlineDataRequestContext,
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  { params, body }: {| params?: Object, body?: Object |} = {}
): Promise<any> =>
  client.request({
    method,
    url: `/game/${gameId}/${path}`,
    params: { userId, isPreview: isPreview || undefined, ...params },
    data: body,
    headers: { Authorization: await getAuthorizationHeader() },
  });

export const listSharedItems = async (
  context: OnlineDataRequestContext,
  {
    collection,
    status,
    forceUri,
  }: {|
    collection: ?string,
    status: ?SharedItemStatus,
    forceUri: ?string,
  |}
): Promise<{|
  sharedItems: Array<SharedItem>,
  nextPageUri: ?string,
|}> => {
  const response = forceUri
    ? await client.get(forceUri, {
        params: { userId: context.userId },
        headers: { Authorization: await context.getAuthorizationHeader() },
      })
    : await request(context, 'get', 'shared-item', {
        params: {
          collection: collection || undefined,
          status: status || undefined,
          perPage: 50,
        },
      });
  return {
    sharedItems: ensureIsArray({
      data: response.data,
      endpointName: '/game/{id}/shared-item of Play API',
    }),
    nextPageUri: response.headers.link
      ? extractNextPageUriFromLinkHeader(response.headers.link)
      : null,
  };
};

export const getSharedItem = async (
  context: OnlineDataRequestContext,
  itemId: string
): Promise<SharedItem> => {
  const response = await request(context, 'get', `shared-item/${itemId}`);
  return ensureObjectHasProperty({
    data: response.data,
    propertyName: 'id',
    endpointName: '/game/{id}/shared-item/{id} of Play API',
  });
};

export const updateSharedItemStatus = async (
  context: OnlineDataRequestContext,
  itemId: string,
  status: SharedItemStatus
): Promise<SharedItem> => {
  const response = await request(context, 'patch', `shared-item/${itemId}`, {
    body: { status },
  });
  return ensureObjectHasProperty({
    data: response.data,
    propertyName: 'id',
    endpointName: '/game/{id}/shared-item/{id} of Play API',
  });
};

export const deleteSharedItem = async (
  context: OnlineDataRequestContext,
  itemId: string
): Promise<void> => {
  await request(context, 'delete', `shared-item/${itemId}`);
};

export const listSharedItemCollections = async (
  context: OnlineDataRequestContext
): Promise<Array<SharedItemCollection>> => {
  const response = await request(context, 'get', 'shared-item-collection');
  return ensureIsArray({
    data: response.data,
    endpointName: '/game/{id}/shared-item-collection of Play API',
  });
};

export const updateSharedItemCollection = async (
  context: OnlineDataRequestContext,
  name: string,
  settings: {| isApprovalRequired: boolean, isClosed: boolean |}
): Promise<SharedItemCollection> => {
  const response = await request(
    context,
    'put',
    `shared-item-collection/${encodeURIComponent(name)}`,
    { body: settings }
  );
  return ensureObjectHasProperty({
    data: response.data,
    propertyName: 'name',
    endpointName: '/game/{id}/shared-item-collection/{name} of Play API',
  });
};

export const listSharedCounters = async (
  context: OnlineDataRequestContext
): Promise<Array<SharedCounter>> => {
  const response = await request(context, 'get', 'shared-counter');
  return ensureIsArray({
    data: response.data,
    endpointName: '/game/{id}/shared-counter of Play API',
  });
};

export const createSharedCounter = async (
  context: OnlineDataRequestContext,
  counter: {| name: string, maximumIncrement: number, value?: number |}
): Promise<SharedCounter> => {
  const response = await request(context, 'post', 'shared-counter', {
    body: counter,
  });
  return ensureObjectHasProperty({
    data: response.data,
    propertyName: 'name',
    endpointName: '/game/{id}/shared-counter of Play API',
  });
};

export const updateSharedCounter = async (
  context: OnlineDataRequestContext,
  name: string,
  changes: {| value?: number, maximumIncrement?: number |}
): Promise<SharedCounter> => {
  const response = await request(
    context,
    'patch',
    `shared-counter/${encodeURIComponent(name)}`,
    { body: changes }
  );
  return ensureObjectHasProperty({
    data: response.data,
    propertyName: 'name',
    endpointName: '/game/{id}/shared-counter/{name} of Play API',
  });
};

export const deleteSharedCounter = async (
  context: OnlineDataRequestContext,
  name: string
): Promise<void> => {
  await request(
    context,
    'delete',
    `shared-counter/${encodeURIComponent(name)}`
  );
};

export const listBlockedPlayers = async (
  context: OnlineDataRequestContext
): Promise<Array<BlockedPlayer>> => {
  const response = await request(context, 'get', 'blocked-player');
  return ensureIsArray({
    data: response.data,
    endpointName: '/game/{id}/blocked-player of Play API',
  });
};

export const blockPlayer = async (
  context: OnlineDataRequestContext,
  playerId: string
): Promise<BlockedPlayer> => {
  const response = await request(
    context,
    'put',
    `blocked-player/${encodeURIComponent(playerId)}`
  );
  return ensureObjectHasProperty({
    data: response.data,
    propertyName: 'playerId',
    endpointName: '/game/{id}/blocked-player/{id} of Play API',
  });
};

export const unblockPlayer = async (
  context: OnlineDataRequestContext,
  playerId: string
): Promise<void> => {
  await request(
    context,
    'delete',
    `blocked-player/${encodeURIComponent(playerId)}`
  );
};

export const getOnlineDataUsage = async (
  context: OnlineDataRequestContext
): Promise<OnlineDataUsage> => {
  const response = await request(context, 'get', 'online-data-usage');
  return ensureIsObject({
    data: response.data,
    endpointName: '/game/{id}/online-data-usage of Play API',
  });
};

/** Delete the saves, streaks, shared items and likes of a player in a game. */
export const deletePlayerData = async (
  context: OnlineDataRequestContext,
  playerId: string
): Promise<void> => {
  await request(
    context,
    'delete',
    `player-data/${encodeURIComponent(playerId)}`
  );
};
