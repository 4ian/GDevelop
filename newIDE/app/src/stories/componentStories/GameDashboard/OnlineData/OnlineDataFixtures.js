// @flow
import MockAdapter from 'axios-mock-adapter';
import { action } from '@storybook/addon-actions';
import { client } from '../../../../Utils/GDevelopServices/Play';
import {
  type OnlineDataRequestContext,
  type SharedCounter,
  type SharedItem,
} from '../../../../Utils/GDevelopServices/OnlineData';
import {
  limitsForNoSubscriptionUser,
  limitsForSilverUser,
} from '../../../../fixtures/GDevelopServicesTestData';

export const fakeGameId = 'fake-game-id';

const createFakeSharedItem = (overrides: Partial<SharedItem>): SharedItem => ({
  id: 'item-1',
  gameId: fakeGameId,
  collection: 'levels',
  name: 'The floating castle',
  playerId: '5f0c2e1a-77c1-4a53-9f52-0c7b0f0f7a11',
  playerName: 'Anna',
  size: 18200,
  likesCount: 128,
  reportsCount: 0,
  status: 'visible',
  createdAt: Date.UTC(2026, 11, 20),
  updatedAt: Date.UTC(2026, 11, 20),
  ...overrides,
});

const fakeSharedItems = [
  createFakeSharedItem({}),
  createFakeSharedItem({
    id: 'item-2',
    name: 'Lava run (hard!)',
    playerName: 'Speedy_Marc',
    status: 'waiting-for-approval',
    likesCount: 0,
    size: 42000,
  }),
  createFakeSharedItem({
    id: 'item-3',
    name: '<b>FREE COINS</b> www.example.com',
    playerId: 'blocked-player-id',
    playerName: 'xXx',
    status: 'hidden',
    likesCount: 1,
    reportsCount: 3,
    size: 300,
  }),
  createFakeSharedItem({
    id: 'item-4',
    collection: 'characters',
    name: 'A name as long as the fifty characters allowed!!!!',
    playerName: 'A player with quite a long name',
    reportsCount: 1,
    size: 2100,
  }),
];

export const createFakeSharedCounter = (
  overrides: Partial<SharedCounter>
): SharedCounter => ({
  gameId: fakeGameId,
  name: 'Bosses defeated',
  value: 1284302,
  maximumIncrement: 10,
  updatedAt: Date.UTC(2026, 11, 31),
  ...overrides,
});

export const fakeRequestContext: OnlineDataRequestContext = {
  getAuthorizationHeader: async () => 'Bearer fake-token',
  userId: 'fake-user-id',
  gameId: fakeGameId,
  isPreview: false,
};

/** Returns the function stopping to answer instead of the API. */
export const mockOnlineDataRoutes = ({
  isEmpty = false,
  isLimitReached = false,
  hasSubscription = false,
  hasError = false,
}: {|
  isEmpty?: boolean,
  isLimitReached?: boolean,
  hasSubscription?: boolean,
  hasError?: boolean,
|}): (() => void) => {
  const mock = new MockAdapter(client, { delayResponse: 100 });
  if (hasError) {
    mock.onAny().reply(500);
    return () => mock.restore();
  }
  const limits = (hasSubscription
    ? limitsForSilverUser
    : limitsForNoSubscriptionUser
  ).capabilities.onlineData;
  const counters = [
    createFakeSharedCounter({}),
    createFakeSharedCounter({
      name: 'Votes for the red team',
      value: 842,
      maximumIncrement: 1,
    }),
  ];

  mock
    .onGet(`/game/${fakeGameId}/online-data-usage`)
    .reply(200, {
      gameId: fakeGameId,
      sharedItemsCount: isLimitReached ? 10000 : isEmpty ? 0 : 8420,
      sharedItemsSize: isEmpty ? 0 : 214 * 1024 * 1024,
      sharedCountersCount: isEmpty ? 0 : isLimitReached ? 10 : 2,
      limits,
    })
    .onGet(`/game/${fakeGameId}/shared-item`)
    .reply(({ params }) => {
      if (isEmpty) return [200, [], {}];
      const { collection, status } = params;
      return [
        200,
        fakeSharedItems.filter(
          item =>
            (!collection || item.collection === collection) &&
            (!status || item.status === status)
        ),
        collection || status
          ? {}
          : {
              link: `</game/${fakeGameId}/shared-item?after=next-page>; rel="next"`,
            },
      ];
    })
    .onGet(`/game/${fakeGameId}/shared-item?after=next-page`)
    .reply(200, [
      createFakeSharedItem({ id: 'item-5', name: 'On the second page' }),
    ])
    .onGet(new RegExp(`/game/${fakeGameId}/shared-item/.*`))
    .reply(200, {
      ...fakeSharedItems[0],
      value: {
        name: 'The floating castle',
        blocks: [{ x: 0, y: 128, type: 'grass' }, { x: 64, y: 128 }],
      },
    })
    .onGet(`/game/${fakeGameId}/shared-item-collection`)
    .reply(
      200,
      isEmpty
        ? []
        : [
            {
              gameId: fakeGameId,
              name: 'levels',
              isApprovalRequired: true,
              isClosed: false,
            },
          ]
    )
    .onGet(`/game/${fakeGameId}/shared-counter`)
    .reply(({ params }) => [
      200,
      isEmpty
        ? []
        : params.isPreview
        ? [...counters, createFakeSharedCounter({ name: 'Trees planted' })]
        : counters,
    ])
    .onGet(`/game/${fakeGameId}/blocked-player`)
    .reply(
      200,
      isEmpty
        ? []
        : [
            {
              gameId: fakeGameId,
              playerId: 'blocked-player-id',
              createdAt: Date.UTC(2026, 11, 28),
            },
          ]
    )
    .onAny()
    .reply(({ method, url, data, params }) => {
      action(`${method} ${url}`)(data, params);
      const body = data ? JSON.parse(data) : {};
      return [
        200,
        { id: 'item-1', name: 'levels', playerId: 'player-id', ...body },
      ];
    });
  return () => mock.restore();
};
