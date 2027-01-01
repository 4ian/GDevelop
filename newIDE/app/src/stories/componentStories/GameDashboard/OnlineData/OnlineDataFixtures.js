// @flow
import MockAdapter from 'axios-mock-adapter';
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
    playerId: 'speedy-marc-id',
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
    playerId: 'long-name-id',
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

/**
 * Answers like the API, keeping the changes until the page is reloaded.
 * Returns the function to stop answering.
 */
export const mockOnlineDataRoutes = ({
  isEmpty = false,
  isLimitReached = false,
  hasSubscription = false,
  hasError = false,
  areItemsChangedOnceListed = false,
}: {|
  isEmpty?: boolean,
  isLimitReached?: boolean,
  hasSubscription?: boolean,
  hasError?: boolean,
  areItemsChangedOnceListed?: boolean,
|}): (() => void) => {
  const mock = new MockAdapter(client, { delayResponse: 100 });
  if (hasError) {
    mock.onAny().reply(500);
    return () => mock.restore();
  }

  let sharedItems = isEmpty ? [] : fakeSharedItems;
  let collectionsSettings = isEmpty
    ? []
    : [{ name: 'levels', isApprovalRequired: true, isClosed: false }];
  let sharedCounters = isEmpty
    ? []
    : [
        createFakeSharedCounter({}),
        createFakeSharedCounter({
          name: 'Votes for the red team',
          value: 842,
          maximumIncrement: 1,
        }),
      ];
  const previewSharedCounters = isEmpty
    ? []
    : [
        ...sharedCounters,
        createFakeSharedCounter({ name: 'Trees planted', value: 3 }),
      ];
  let blockedPlayerIds = isEmpty ? [] : ['blocked-player-id'];

  const getLastPartOfPath = (url: string) =>
    decodeURIComponent(url.split('/').pop() || '');
  const gamePath = `/game/${fakeGameId}`;
  const onPathWithId = (path: string) => new RegExp(`${gamePath}/${path}/.+`);

  mock
    .onGet(`${gamePath}/online-data-usage`)
    .reply(() => [
      200,
      {
        gameId: fakeGameId,
        sharedItemsCount: isLimitReached
          ? 10000
          : isEmpty
          ? 0
          : 8416 + sharedItems.length,
        sharedItemsSize: isEmpty ? 0 : 214 * 1024 * 1024,
        sharedCountersCount: isLimitReached ? 10 : sharedCounters.length,
        limits: (hasSubscription
          ? limitsForSilverUser
          : limitsForNoSubscriptionUser
        ).capabilities.onlineData,
      },
    ])
    .onGet(`${gamePath}/shared-item`)
    .reply(({ params: { collection, status } }) => {
      const listedItems = sharedItems.filter(
        item =>
          (!collection || item.collection === collection) &&
          (!status ||
            (status === 'reported'
              ? item.reportsCount > 0
              : item.status === status))
      );
      if (areItemsChangedOnceListed) {
        sharedItems = sharedItems.map(item => ({
          ...item,
          name: `${item.name} (new version)`,
          updatedAt: item.updatedAt + 1000,
        }));
      }
      return [
        200,
        listedItems,
        isEmpty || collection || status
          ? {}
          : { link: `<${gamePath}/shared-item?after=next-page>; rel="next"` },
      ];
    })
    .onGet(`${gamePath}/shared-item?after=next-page`)
    .reply(
      200,
      [createFakeSharedItem({ id: 'item-5', name: 'On the second page' })],
      {}
    )
    .onGet(onPathWithId('shared-item'))
    .reply(({ url }) => [
      200,
      {
        ...sharedItems.find(({ id }) => id === getLastPartOfPath(url)),
        value: {
          blocks: [{ x: 0, y: 128, type: 'grass' }, { x: 64, y: 128 }],
        },
      },
    ])
    .onPatch(onPathWithId('shared-item'))
    .reply(({ url, data }) => {
      const { status, updatedAt } = JSON.parse(data);
      const item = sharedItems.find(({ id }) => id === getLastPartOfPath(url));
      if (!item) return [404];
      if (updatedAt && updatedAt !== item.updatedAt) {
        return [409, { code: 'shared-item/changed' }];
      }
      const updatedItem = {
        ...item,
        status,
        reportsCount: status === 'visible' ? 0 : item.reportsCount,
      };
      sharedItems = sharedItems.map(item =>
        item.id === updatedItem.id ? updatedItem : item
      );
      return [200, updatedItem];
    })
    .onDelete(onPathWithId('shared-item'))
    .reply(({ url }) => {
      sharedItems = sharedItems.filter(
        ({ id }) => id !== getLastPartOfPath(url)
      );
      return [200];
    })
    .onGet(`${gamePath}/shared-item-collection`)
    .reply(() => [
      200,
      [
        ...new Set([
          ...collectionsSettings.map(({ name }) => name),
          ...sharedItems.map(({ collection }) => collection),
        ]),
      ].map(name => ({
        gameId: fakeGameId,
        name,
        isApprovalRequired: false,
        isClosed: false,
        ...collectionsSettings.find(settings => settings.name === name),
        itemsCount: sharedItems.filter(({ collection }) => collection === name)
          .length,
      })),
    ])
    .onPut(onPathWithId('shared-item-collection'))
    .reply(({ url, data }) => {
      const settings = { name: getLastPartOfPath(url), ...JSON.parse(data) };
      collectionsSettings = [
        ...collectionsSettings.filter(({ name }) => name !== settings.name),
        settings,
      ];
      return [200, settings];
    })
    .onGet(`${gamePath}/shared-counter`)
    .reply(({ params }) => [
      200,
      params.isPreview ? previewSharedCounters : sharedCounters,
    ])
    .onPost(`${gamePath}/shared-counter`)
    .reply(({ data }) => {
      const counter = createFakeSharedCounter({
        value: 0,
        ...JSON.parse(data),
      });
      if (sharedCounters.some(({ name }) => name === counter.name)) {
        return [409, { code: 'shared-counter/already-exists' }];
      }
      sharedCounters = [...sharedCounters, counter];
      return [201, counter];
    })
    .onPatch(onPathWithId('shared-counter'))
    .reply(({ url, data }) => {
      const name = getLastPartOfPath(url);
      sharedCounters = sharedCounters.map(counter =>
        counter.name === name ? { ...counter, ...JSON.parse(data) } : counter
      );
      return [200, sharedCounters.find(counter => counter.name === name)];
    })
    .onDelete(onPathWithId('shared-counter'))
    .reply(({ url }) => {
      sharedCounters = sharedCounters.filter(
        ({ name }) => name !== getLastPartOfPath(url)
      );
      return [200];
    })
    .onGet(`${gamePath}/blocked-player`)
    .reply(() => [
      200,
      blockedPlayerIds.map(playerId => ({
        gameId: fakeGameId,
        playerId,
        createdAt: Date.UTC(2026, 11, 28),
      })),
    ])
    .onPut(onPathWithId('blocked-player'))
    .reply(({ url }) => {
      const playerId = getLastPartOfPath(url);
      blockedPlayerIds = [...blockedPlayerIds, playerId];
      sharedItems = sharedItems.map(item =>
        item.playerId === playerId ? { ...item, status: 'hidden' } : item
      );
      return [200, { gameId: fakeGameId, playerId, createdAt: Date.now() }];
    })
    .onDelete(onPathWithId('blocked-player'))
    .reply(({ url }) => {
      blockedPlayerIds = blockedPlayerIds.filter(
        playerId => playerId !== getLastPartOfPath(url)
      );
      return [200];
    })
    .onDelete(onPathWithId('player-data'))
    .reply(({ url }) => {
      sharedItems = sharedItems.filter(
        ({ playerId }) => playerId !== getLastPartOfPath(url)
      );
      return [200];
    })
    .onAny()
    .reply(config => {
      console.error(`Unexpected call to ${config.url} (${config.method})`);
      return [504];
    });
  return () => mock.restore();
};
