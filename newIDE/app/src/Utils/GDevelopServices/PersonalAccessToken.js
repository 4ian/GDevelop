// @flow
import axios from 'axios';
import { GDevelopUserApi } from './ApiConfigs';
import { ensureIsArray, ensureObjectHasProperty } from '../DataValidator';

// $FlowFixMe[value-as-type]
export const client: axios = axios.create({
  baseURL: GDevelopUserApi.baseUrl,
});

export type PersonalAccessTokenScope = 'read' | 'write' | 'full';

export type PersonalAccessToken = {|
  id: string,
  userId: string,
  name: string,
  scope: PersonalAccessTokenScope,
  createdAt: number,
  expiresAt?: number,
  lastUsedAt?: number,
  // The last characters of the token, to recognise it.
  tokenEnd: string,
|};

export type CreatedPersonalAccessToken = {|
  ...PersonalAccessToken,
  // The secret token: the API only gives it when the token is created.
  token: string,
|};

export const MAX_PERSONAL_ACCESS_TOKEN_NAME_LENGTH = 60;

const PERSONAL_ACCESS_TOKEN_PREFIX = 'gdpat_';

/**
 * Gives the user owning a token ("gdpat_<userId>_<tokenId>_<secret>"). It is
 * read from the right as a user id can contain underscores, unlike the id of
 * the token and its secret.
 */
export const getPersonalAccessTokenUserId = (token: string): string | null => {
  if (!token.startsWith(PERSONAL_ACCESS_TOKEN_PREFIX)) return null;
  const parts = token.slice(PERSONAL_ACCESS_TOKEN_PREFIX.length).split('_');
  if (parts.length < 3) return null;
  const [tokenId, secret] = parts.slice(-2);
  const userId = parts.slice(0, -2).join('_');
  return userId && tokenId && secret ? userId : null;
};

export const listPersonalAccessTokens = async (
  getAuthorizationHeader: () => Promise<string>,
  { userId }: {| userId: string |}
): Promise<Array<PersonalAccessToken>> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.get('/personal-access-token', {
    headers: { Authorization: authorizationHeader },
    params: { userId },
  });
  return ensureIsArray({
    data: response.data,
    endpointName: '/personal-access-token of User API',
  });
};

export const createPersonalAccessToken = async (
  getAuthorizationHeader: () => Promise<string>,
  {
    userId,
    name,
    scope,
    expiresAt,
  }: {|
    userId: string,
    name: string,
    scope: PersonalAccessTokenScope,
    // null for a token that never expires.
    expiresAt: number | null,
  |}
): Promise<CreatedPersonalAccessToken> => {
  const authorizationHeader = await getAuthorizationHeader();
  const response = await client.post(
    '/personal-access-token',
    { name, scope, expiresAt },
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
  return ensureObjectHasProperty({
    data: response.data,
    propertyName: 'token',
    endpointName: '/personal-access-token of User API',
  });
};

export const deletePersonalAccessToken = async (
  getAuthorizationHeader: () => Promise<string>,
  {
    userId,
    personalAccessTokenId,
  }: {| userId: string, personalAccessTokenId: string |}
): Promise<void> => {
  const authorizationHeader = await getAuthorizationHeader();
  await client.delete(
    `/personal-access-token/${encodeURIComponent(personalAccessTokenId)}`,
    {
      headers: { Authorization: authorizationHeader },
      params: { userId },
    }
  );
};
