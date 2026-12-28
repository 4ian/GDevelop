// @flow
import MockAdapter from 'axios-mock-adapter';
import {
  client,
  getPersonalAccessTokenUserId,
  createPersonalAccessToken,
  deletePersonalAccessToken,
} from './PersonalAccessToken';

const getAuthorizationHeader = async () => 'Bearer fake-firebase-token';

describe('PersonalAccessToken', () => {
  describe('getPersonalAccessTokenUserId', () => {
    it('gives the user of a token', () => {
      expect(getPersonalAccessTokenUserId('gdpat_user1_tokenId_secret')).toBe(
        'user1'
      );
    });

    it('gives a user id containing underscores', () => {
      expect(
        getPersonalAccessTokenUserId('gdpat_some_user_id_tokenId_secret')
      ).toBe('some_user_id');
    });

    it('gives nothing for anything else than a complete token', () => {
      expect(getPersonalAccessTokenUserId('')).toBe(null);
      expect(getPersonalAccessTokenUserId('eyJhbGciOi.firebase.token')).toBe(
        null
      );
      expect(getPersonalAccessTokenUserId('gdpat_tokenId_secret')).toBe(null);
      expect(getPersonalAccessTokenUserId('gdpat__tokenId_secret')).toBe(null);
      expect(getPersonalAccessTokenUserId('gdpat_user1_tokenId_')).toBe(null);
    });
  });

  describe('API calls', () => {
    const mock = new MockAdapter(client);
    afterEach(() => mock.reset());

    it('creates a token for the user', async () => {
      mock.onPost('/personal-access-token').reply(201, {
        id: 'tokenId',
        token: 'gdpat_user1_tokenId_secret',
      });

      const createdPersonalAccessToken = await createPersonalAccessToken(
        getAuthorizationHeader,
        { userId: 'user1', name: 'My script', scope: 'read', expiresAt: null }
      );

      expect(createdPersonalAccessToken.token).toBe(
        'gdpat_user1_tokenId_secret'
      );
      const request = mock.history.post[0];
      expect(JSON.parse(request.data)).toEqual({
        name: 'My script',
        scope: 'read',
        expiresAt: null,
      });
      expect(request.params).toEqual({ userId: 'user1' });
      expect(request.headers.Authorization).toBe('Bearer fake-firebase-token');
    });

    it('refuses an answer without the token', async () => {
      mock.onPost('/personal-access-token').reply(201, { id: 'tokenId' });

      await expect(
        createPersonalAccessToken(getAuthorizationHeader, {
          userId: 'user1',
          name: 'My script',
          scope: 'read',
          expiresAt: null,
        })
      ).rejects.toThrow();
    });

    it('revokes a token', async () => {
      mock.onDelete('/personal-access-token/tokenId').reply(200, {});

      await deletePersonalAccessToken(getAuthorizationHeader, {
        userId: 'user1',
        personalAccessTokenId: 'tokenId',
      });

      expect(mock.history.delete).toHaveLength(1);
      expect(mock.history.delete[0].params).toEqual({ userId: 'user1' });
    });
  });
});
