// @flow
import MockAdapter from 'axios-mock-adapter';
import { client } from './Play';
import { deleteSharedCounter, listSharedItems } from './OnlineData';

const requestContext = {
  getAuthorizationHeader: async () => 'Bearer fake-token',
  userId: 'fake-user-id',
  gameId: 'fake-game-id',
  isPreview: true,
};

describe('OnlineData service', () => {
  let mock;
  beforeEach(() => {
    mock = new MockAdapter(client);
  });
  afterEach(() => {
    mock.restore();
  });

  it('lists the shared items of previews, page by page', async () => {
    mock.onGet('/game/fake-game-id/shared-item').reply(200, [{ id: '1' }], {
      link:
        '</game/fake-game-id/shared-item?after=%7B%7D&perPage=50&isPreview=true>; rel="next"',
    });
    const firstPage = await listSharedItems(requestContext, {
      collection: 'my levels',
      status: null,
      forceUri: null,
    });
    expect(firstPage.sharedItems).toEqual([{ id: '1' }]);
    expect(mock.history.get[0].params).toEqual({
      userId: 'fake-user-id',
      isPreview: true,
      collection: 'my levels',
      status: undefined,
      perPage: 50,
    });

    mock
      .onGet(
        '/game/fake-game-id/shared-item?after=%7B%7D&perPage=50&isPreview=true'
      )
      .reply(200, [{ id: '2' }], {});
    const secondPage = await listSharedItems(requestContext, {
      collection: 'my levels',
      status: null,
      forceUri: firstPage.nextPageUri,
    });
    expect(secondPage).toEqual({
      sharedItems: [{ id: '2' }],
      nextPageUri: null,
    });
    expect(mock.history.get[1].params).toEqual({ userId: 'fake-user-id' });
  });

  it('calls the route of a counter whose name has special characters', async () => {
    mock.onDelete().reply(200);
    await deleteSharedCounter(requestContext, 'Votes / red? 100%');
    expect(mock.history.delete[0].url).toMatch(
      /\/game\/fake-game-id\/shared-counter\/Votes%20%2F%20red%3F%20100%25$/
    );
  });
});
