// @flow
import axios from 'axios';
import { GDevelopPlayApi } from './ApiConfigs';

import { type AuthenticatedUser } from '../../Profile/AuthenticatedUserContext';
import { rgbOrHexToRGBString } from '../ColorTransformer';
import {
  ensureIsArray,
  ensureIsArrayOrNull,
  ensureIsNullOrObjectHasProperty,
  ensureObjectHasProperty,
  ensureIsString,
  ensureIsObjectWithPropertyOfType,
} from '../DataValidator';

export type LeaderboardSortOption = 'ASC' | 'DESC';
export type LeaderboardVisibilityOption = 'HIDDEN' | 'PUBLIC';
export type LeaderboardPlayerUnicityDisplayOption =
  | 'FREE'
  | 'PREFER_UNIQUE'
  | 'PREFER_NON_UNIQUE';

export type LeaderboardScoreFormattingCustom = {|
  type: 'custom',
  prefix: string,
  suffix: string,
  precision: number,
|};

export type LeaderboardScoreFormattingTimeUnit =
  | 'hour'
  | 'minute'
  | 'second'
  | 'millisecond';

export type LeaderboardScoreFormattingTime = {|
  type: 'time',
  smallestUnit: LeaderboardScoreFormattingTimeUnit,
  biggestUnit: LeaderboardScoreFormattingTimeUnit,
|};

export type LeaderboardScoreFormatting =
  | LeaderboardScoreFormattingCustom
  | LeaderboardScoreFormattingTime;

export interface LeaderboardTheme {
  backgroundColor: string;
  textColor: string;
  highlightBackgroundColor: string;
  highlightTextColor: string;
}

export type LeaderboardCustomizationSettings = {|
  defaultDisplayedEntriesNumber?: number,
  scoreTitle: string,
  scoreFormatting: LeaderboardScoreFormatting,
  theme?: LeaderboardTheme,
  useCustomCss?: boolean,
  customCss?: string,
|};

export type LeaderboardResetSchedule = {|
  every: 'days' | 'week' | 'month',
  // Only with 'days': 1 to 90.
  daysCount?: number,
  // Only with 'week': 1 (Monday) to 7 (Sunday).
  dayOfWeek?: number,
  // Only with 'month': 1 to 28.
  dayOfMonth?: number,
  // Written 'HH:mm' (24 hours), on a clock of `timeZone`.
  time: string,
  // An IANA name, like 'Europe/Paris'.
  timeZone: string,
|};

export type Leaderboard = {|
  id: string,
  gameId: string,
  name: string,
  sort: LeaderboardSortOption,
  startDatetime: string,
  deletedAt?: string,
  playerUnicityDisplayChoice: LeaderboardPlayerUnicityDisplayOption,
  visibility: LeaderboardVisibilityOption,
  customizationSettings?: LeaderboardCustomizationSettings,
  primary?: boolean,
  resetLaunchedAt?: string,
  extremeAllowedScore?: number,
  ignoreCustomPlayerNames?: boolean,
  autoPlayerNamePrefix?: string,
  disableLoginInLeaderboard?: string,
  resetSchedule?: LeaderboardResetSchedule,
  nextResetAt?: string,
|};

export type LeaderboardUpdatePayload = {|
  name?: string,
  sort?: LeaderboardSortOption,
  playerUnicityDisplayChoice?: LeaderboardPlayerUnicityDisplayOption,
  visibility?: LeaderboardVisibilityOption,
  customizationSettings?: LeaderboardCustomizationSettings,
  primary?: boolean,
  extremeAllowedScore?: number | null,
  ignoreCustomPlayerNames?: boolean,
  autoPlayerNamePrefix?: string,
  disableLoginInLeaderboard?: boolean,
  // null removes the schedule.
  resetSchedule?: LeaderboardResetSchedule | null,
|};

// The entries of a leaderboard between two resets.
export type LeaderboardPeriod = {|
  id: string,
  leaderboardId: string,
  startDatetime: string,
  // Not set for the current period.
  endDatetime?: string,
|};

export type LeaderboardEntry = {|
  id: string,
  leaderboardId: string,
  playerId?: string,
  playerName: string,
  createdAt: string,
  score: number,
|};

export type LobbyConfiguration = {|
  gameId: string,
  maxPlayers: number,
  minPlayers: number,
  canJoinAfterStart: boolean,
|};

export const shortenUuidForDisplay = (uuid: string): string =>
  `${uuid.split('-')[0]}-...`;

// $FlowFixMe[cannot-resolve-name]
export const client: Axios = axios.create({
  baseURL: GDevelopPlayApi.baseUrl,
});

export const listGameActiveLeaderboards = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId: string
): Promise<?Array<Leaderboard>> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.get(`/game/${gameId}/leaderboard`, {
    headers: { Authorization: authorizationHeader },
    params: { userId, deleted: 'false' },
  });
  return ensureIsArrayOrNull({
    data: response.data,
    endpointName: '/game/{id}/leaderboard of Play API',
  });
};

export const extractNextPageUriFromLinkHeader = (
  linkHeader: string
): ?string => {
  const links = linkHeader.split(',').map(link => link.trim());
  const mapRelationToUri = links.reduce((acc, link) => {
    const relationRegexMatch = link.match(/;\srel="(\w*)"/);
    const uriMatch = link.match(/^<(.*)>/);
    if (acc && relationRegexMatch && uriMatch) {
      // $FlowFixMe[prop-missing]
      acc[relationRegexMatch[1]] = uriMatch[1];
    }
    return acc;
  }, {});
  // $FlowFixMe[incompatible-type]
  if (Object.keys(mapRelationToUri).includes('next')) {
    // $FlowFixMe[prop-missing]
    return mapRelationToUri.next;
  }
  return null;
};

export const listLeaderboardEntries = async (
  gameId: string,
  leaderboardId: string,
  options: {|
    pageSize: number,
    onlyBestEntry: boolean,
    forceUri: ?string,
    periodId?: ?string,
  |}
): Promise<{|
  entries: LeaderboardEntry[],
  nextPageUri: ?string,
|}> => {
  const uri =
    options.forceUri || `/game/${gameId}/leaderboard/${leaderboardId}/entry`;
  // $FlowFixMe[incompatible-type]
  const response = await client.get(uri, {
    params: options.forceUri
      ? null
      : {
          onlyBestEntry: options.onlyBestEntry,
          perPage: options.pageSize,
          periodId: options.periodId || undefined,
        },
  });
  const nextPageUri = response.headers.link
    ? extractNextPageUriFromLinkHeader(response.headers.link)
    : null;
  return {
    entries: ensureIsArray({
      data: response.data,
      endpointName: '/game/{id}/leaderboard/{id}/entry of Play API',
    }),
    nextPageUri,
  };
};

export const listLeaderboardPeriods = async (
  gameId: string,
  leaderboardId: string
): Promise<Array<LeaderboardPeriod>> => {
  const response = await client.get(
    `/game/${gameId}/leaderboard/${leaderboardId}/period`
  );
  return ensureIsArray({
    data: response.data,
    endpointName: '/game/{id}/leaderboard/{id}/period of Play API',
  });
};

export const createLeaderboard = async (
  authenticatedUser: AuthenticatedUser,
  gameId: string,
  { name, sort }: {| name: string, sort: LeaderboardSortOption |}
): Promise<?Leaderboard> => {
  const { getAuthorizationHeader, firebaseUser } = authenticatedUser;
  if (!firebaseUser) return;

  const { uid: userId } = firebaseUser;
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.post(
    `/game/${gameId}/leaderboard`,
    {
      name,
      sort,
    },
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureIsNullOrObjectHasProperty({
    data: response.data,
    propertyName: 'id',
    endpointName: '/game/{id}/leaderboard of Play API',
  });
};

type LeaderboardDuplicationPayload = {|
  sourceLeaderboardId: string,
  sourceGameId: string,
|};

export const duplicateLeaderboard = async (
  authenticatedUser: AuthenticatedUser,
  gameId: string,
  payload: LeaderboardDuplicationPayload
): Promise<Leaderboard> => {
  const { getAuthorizationHeader, firebaseUser } = authenticatedUser;
  if (!firebaseUser) throw new Error('User is not authenticated.');

  const { uid: userId } = firebaseUser;
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.post(
    `/game/${gameId}/leaderboard/action/copy`,
    payload,
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureObjectHasProperty({
    data: response.data,
    propertyName: 'id',
    endpointName: '/game/{id}/leaderboard/action/copy of Play API',
  });
};

export const updateLeaderboard = async (
  authenticatedUser: AuthenticatedUser,
  gameId: string,
  leaderboardId: string,
  payload: LeaderboardUpdatePayload
): Promise<?Leaderboard> => {
  const { getAuthorizationHeader, firebaseUser } = authenticatedUser;
  if (!firebaseUser) return;

  const { uid: userId } = firebaseUser;
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.patch(
    `/game/${gameId}/leaderboard/${leaderboardId}`,
    payload,
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureIsNullOrObjectHasProperty({
    data: response.data,
    propertyName: 'id',
    endpointName: '/game/{id}/leaderboard/{id} of Play API',
  });
};

export const resetLeaderboard = async (
  authenticatedUser: AuthenticatedUser,
  gameId: string,
  leaderboardId: string
): Promise<?Leaderboard> => {
  const { getAuthorizationHeader, firebaseUser } = authenticatedUser;
  if (!firebaseUser) return;

  const { uid: userId } = firebaseUser;
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.put(
    `/game/${gameId}/leaderboard/${leaderboardId}/reset`,
    {},
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureIsNullOrObjectHasProperty({
    data: response.data,
    propertyName: 'id',
    endpointName: '/game/{id}/leaderboard/{id}/reset of Play API',
  });
};

export const deleteLeaderboard = async (
  authenticatedUser: AuthenticatedUser,
  gameId: string,
  leaderboardId: string
): Promise<?Leaderboard> => {
  const { getAuthorizationHeader, firebaseUser } = authenticatedUser;
  if (!firebaseUser) return;

  const { uid: userId } = firebaseUser;
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.delete(
    `/game/${gameId}/leaderboard/${leaderboardId}`,
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureIsNullOrObjectHasProperty({
    data: response.data,
    propertyName: 'id',
    endpointName: '/game/{id}/leaderboard/{id} of Play API',
  });
};

export const deleteLeaderboardEntry = async (
  authenticatedUser: AuthenticatedUser,
  gameId: string,
  leaderboardId: string,
  entryId: string
): Promise<?Leaderboard> => {
  const { getAuthorizationHeader, firebaseUser } = authenticatedUser;
  if (!firebaseUser) return;

  const { uid: userId } = firebaseUser;
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.delete(
    `/game/${gameId}/leaderboard/${leaderboardId}/entry/${entryId}`,
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureIsNullOrObjectHasProperty({
    data: response.data,
    propertyName: 'id',
    endpointName: '/game/{id}/leaderboard/{id}/entry/{id} of Play API',
  });
};

// 2 types of comments. Feedback is private, Review is public.
export type CommentType = 'FEEDBACK' | 'REVIEW';

export type GameRatings = {
  version: number,
  visuals: number,
  sound: number,
  fun: number,
  easeOfUse: number,
};

export type Comment = {
  id: string,
  type: CommentType,
  gameId: string,
  buildId?: string,
  text: string,
  ratings?: GameRatings,
  playerId?: string,
  playerName?: string,
  contact?: string,
  createdAt: number,
  processedAt?: number,
  updatedAt: number,
  qualityRatingPerRole?: {
    owner?: string,
  },
};

export const listComments = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  {
    gameId,
    type,
  }: {|
    gameId: string,
    type: 'FEEDBACK' | 'REVIEW',
  |}
): Promise<Array<Comment>> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.get(`/game/${gameId}/comment`, {
        params: {
          userId,
          type,
        },
        headers: {
          Authorization: authorizationHeader,
        },
      })
    )
    .then(response =>
      ensureIsArray({
        data: response.data,
        endpointName: '/game/{id}/comment of Play API',
      })
    );
};

export const canCommentBeRatedByOwner = (comment: Comment): boolean => {
  if (!comment.text) return false;

  return true;
};

export const updateComment = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  {
    gameId,
    commentId,
    processed,
    qualityRating,
  }: {|
    gameId: string,
    commentId: string,
    processed?: boolean,
    qualityRating?: string,
  |}
): Promise<any> => {
  return getAuthorizationHeader()
    .then(authorizationHeader =>
      client.patch(
        `/game/${gameId}/comment/${commentId}`,
        { processed, qualityRating },
        {
          params: { userId },
          headers: {
            Authorization: authorizationHeader,
          },
        }
      )
    )
    .then(response =>
      ensureIsNullOrObjectHasProperty({
        data: response.data,
        propertyName: 'id',
        endpointName: '/game/{id}/comment/{id} of Play API',
      })
    );
};

export const canUserCustomizeLeaderboardTheme = (
  authenticatedUser: AuthenticatedUser
): {|
  canUseTheme: boolean,
  canUseCustomCss: boolean,
|} => {
  const { limits } = authenticatedUser;
  return {
    canUseTheme:
      !!limits &&
      !!limits.capabilities.leaderboards &&
      (limits.capabilities.leaderboards.themeCustomizationCapabilities ===
        'BASIC' ||
        limits.capabilities.leaderboards.themeCustomizationCapabilities ===
          'FULL'),
    canUseCustomCss:
      !!limits &&
      !!limits.capabilities.leaderboards &&
      !!limits.capabilities.leaderboards.canUseCustomCss,
  };
};

export const getRGBLeaderboardTheme = (
  leaderboardCustomizationSettings: ?LeaderboardCustomizationSettings
): LeaderboardTheme => {
  const defaultBackgroundColor = '#d0d1ff';
  const defaultTextColor = '#000000';
  const defaultHighlightBackgroundColor = '#5763dd';
  const defaultHighlightTextColor = '#ffffff';

  const hexLeaderboardTheme =
    leaderboardCustomizationSettings && leaderboardCustomizationSettings.theme
      ? {
          backgroundColor:
            leaderboardCustomizationSettings.theme.backgroundColor,
          textColor: leaderboardCustomizationSettings.theme.textColor,
          highlightBackgroundColor:
            leaderboardCustomizationSettings.theme.highlightBackgroundColor,
          highlightTextColor:
            leaderboardCustomizationSettings.theme.highlightTextColor,
        }
      : {
          backgroundColor: defaultBackgroundColor,
          textColor: defaultTextColor,
          highlightBackgroundColor: defaultHighlightBackgroundColor,
          highlightTextColor: defaultHighlightTextColor,
        };
  return {
    backgroundColor: rgbOrHexToRGBString(hexLeaderboardTheme.backgroundColor),
    textColor: rgbOrHexToRGBString(hexLeaderboardTheme.textColor),
    highlightBackgroundColor: rgbOrHexToRGBString(
      hexLeaderboardTheme.highlightBackgroundColor
    ),
    highlightTextColor: rgbOrHexToRGBString(
      hexLeaderboardTheme.highlightTextColor
    ),
  };
};

export const getLobbyConfiguration = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  {
    gameId,
  }: {|
    gameId: string,
  |}
): Promise<LobbyConfiguration> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.get(`/game/${gameId}/lobby-configuration`, {
    params: { userId },
    headers: {
      Authorization: authorizationHeader,
    },
  });
  return ensureIsObjectWithPropertyOfType({
    data: response.data,
    propertyName: 'maxPlayers',
    propertyType: 'number',
    endpointName: '/game/{id}/lobby-configuration of Play API',
  });
};

export const updateLobbyConfiguration = async (
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  {
    gameId,
    maxPlayers,
    minPlayers,
    canJoinAfterStart,
  }: {|
    gameId: string,
    maxPlayers: number,
    minPlayers: number,
    canJoinAfterStart: boolean,
  |}
): Promise<LobbyConfiguration> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.patch(
    `/game/${gameId}/lobby-configuration`,
    { maxPlayers, minPlayers, canJoinAfterStart },
    {
      params: { userId },
      headers: {
        Authorization: authorizationHeader,
      },
    }
  );
  return ensureIsObjectWithPropertyOfType({
    data: response.data,
    propertyName: 'maxPlayers',
    propertyType: 'number',
    endpointName: '/game/{id}/lobby-configuration of Play API',
  });
};

export const duplicateLobbyConfiguration = async ({
  getAuthorizationHeader,
  userId,
  gameId,
  sourceGameId,
}: {|
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId: string,
  sourceGameId: string,
|}): Promise<LobbyConfiguration> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.post(
    `/game/${gameId}/lobby-configuration/action/copy`,
    { sourceGameId },
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureIsObjectWithPropertyOfType({
    data: response.data,
    propertyName: 'maxPlayers',
    propertyType: 'number',
    endpointName: '/game/{id}/lobby-configuration/action/copy of Play API',
  });
};

export const getPlayerToken = async ({
  getAuthorizationHeader,
  userId,
  gameId,
}: {
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  gameId: string,
}): Promise<string> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.post(
    `/game/${gameId}/player-token`,
    {},
    {
      headers: {
        Authorization: authorizationHeader,
      },
      // The online data of players is only accessible with an expiring token.
      params: {
        userId,
        isExpiring: true,
      },
    }
  );
  return ensureIsString({
    data: response.data,
    endpointName: '/game/{id}/player-token of Play API',
  });
};
