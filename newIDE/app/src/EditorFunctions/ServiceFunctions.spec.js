// @flow
import { makeServiceFunctions } from './ServiceFunctions';
import {
  type ServiceOperation,
  callServiceOperation,
} from '../Utils/GDevelopServices/ServiceOperations';
import axios from 'axios';

jest.mock('axios');
// $FlowFixMe[method-unbinding] - mocked by jest.
const mockedAxiosRequest: JestMockFn<any, any> = (axios.request: any);

const createFakeServiceOperation = (
  overrides: Partial<ServiceOperation>
): ServiceOperation => ({
  id: 'leaderboards.createLeaderboard',
  summary: 'Create a leaderboard for a game of the user.',
  effect: 'write',
  api: 'play-api',
  method: 'POST',
  path: 'game/{gameId}/leaderboard',
  isAuthenticated: true,
  parameters: {
    gameId: { in: 'path', required: true },
    name: { in: 'body', required: true },
    sort: { in: 'body', required: false },
  },
  returns: 'Leaderboard',
  signature:
    'leaderboards.createLeaderboard({ gameId: string, name: string, sort?: "ASC" | "DESC" }): Leaderboard',
  returnedTypeDefinitions: ['interface Leaderboard { id: string; }'],
  ...overrides,
});

const fakeDeleteLeaderboard = createFakeServiceOperation({
  id: 'leaderboards.deleteLeaderboard',
  summary: 'Delete a leaderboard and all its entries.',
  effect: 'destructive',
  method: 'DELETE',
  path: 'game/{gameId}/leaderboard/{leaderboardId}',
  parameters: {
    gameId: { in: 'path', required: true },
    leaderboardId: { in: 'path', required: true },
  },
  signature:
    'leaderboards.deleteLeaderboard({ gameId: string, leaderboardId: string }): Leaderboard',
});

const fakeListGameAdEarnings = createFakeServiceOperation({
  id: 'earnings.listGameAdEarnings',
  effect: 'read',
  api: 'usage-api',
  method: 'GET',
  path: 'game-ad-earning',
  parameters: {
    gameId: { in: 'query', required: true },
    startIsoDate: { in: 'query', required: true },
  },
});

const makeFakeServiceFunctions = ({
  isLoggedIn = true,
  doesUserConfirm = true,
}: {| isLoggedIn?: boolean, doesUserConfirm?: boolean |} = {}) => {
  const confirmServiceOperation: JestMockFn<any, Promise<boolean>> = jest.fn(
    async () => doesUserConfirm
  );
  const serviceOperations = [
    createFakeServiceOperation({}),
    fakeDeleteLeaderboard,
    fakeListGameAdEarnings,
  ];
  const serviceFunctions = makeServiceFunctions({
    getUser: () =>
      isLoggedIn
        ? {
            id: 'fake-user-id',
            getAuthorizationHeader: async () => 'Bearer fake-token',
          }
        : null,
    getOpenedProjectGameId: () => 'fake-game-id',
    confirmServiceOperation,
    listServiceOperations: async () => serviceOperations,
    searchServiceOperations: async search =>
      serviceOperations.filter(({ id }) => id.includes(search)),
    callServiceOperation,
  });
  return { serviceFunctions, confirmServiceOperation };
};

describe('ServiceFunctions', () => {
  beforeEach(() => {
    mockedAxiosRequest.mockReset();
    mockedAxiosRequest.mockResolvedValue({ data: { id: 'new-leaderboard' } });
  });

  describe('call_service', () => {
    it('calls the route of the operation as the user, on the game of the opened project', async () => {
      const { serviceFunctions } = makeFakeServiceFunctions();

      const output = await serviceFunctions.callService({
        operation: 'leaderboards.createLeaderboard',
        parameters: { name: 'Best times', sort: 'ASC' },
      });

      expect(output).toEqual({
        success: true,
        result: { id: 'new-leaderboard' },
      });
      expect(mockedAxiosRequest).toHaveBeenCalledWith({
        method: 'POST',
        url: expect.stringMatching(/\/play\/game\/fake-game-id\/leaderboard$/),
        params: { userId: 'fake-user-id' },
        data: { name: 'Best times', sort: 'ASC' },
        headers: { Authorization: 'Bearer fake-token' },
      });
    });

    it('sends the parameters of a GET in the query', async () => {
      const { serviceFunctions } = makeFakeServiceFunctions();

      await serviceFunctions.callService({
        operation: 'earnings.listGameAdEarnings',
        parameters: { gameId: 'other-game-id', startIsoDate: '2026-12-01' },
      });

      expect(mockedAxiosRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'GET',
          url: expect.stringMatching(/\/usage\/game-ad-earning$/),
          params: {
            gameId: 'other-game-id',
            startIsoDate: '2026-12-01',
            userId: 'fake-user-id',
          },
          data: undefined,
        })
      );
    });

    it('explains the wrong parameters without calling the route', async () => {
      const { serviceFunctions } = makeFakeServiceFunctions();

      const output = await serviceFunctions.callService({
        operation: 'leaderboards.createLeaderboard',
        parameters: { title: 'Best times' },
      });

      expect(output.success).toBe(false);
      expect(output.message).toContain('Unknown parameters: title.');
      expect(output.message).toContain('Missing parameters: name.');
      expect(output.message).toContain(
        'Expected: leaderboards.createLeaderboard('
      );
      expect(mockedAxiosRequest).not.toHaveBeenCalled();
    });

    it('asks the user before a destructive operation, and does nothing when refused', async () => {
      const {
        serviceFunctions,
        confirmServiceOperation,
      } = makeFakeServiceFunctions({ doesUserConfirm: false });

      const output = await serviceFunctions.callService({
        operation: 'leaderboards.deleteLeaderboard',
        parameters: { leaderboardId: 'fake-leaderboard-id' },
      });

      expect(confirmServiceOperation).toHaveBeenCalledWith(
        fakeDeleteLeaderboard,
        { gameId: 'fake-game-id', leaderboardId: 'fake-leaderboard-id' }
      );
      expect(output.success).toBe(false);
      expect(mockedAxiosRequest).not.toHaveBeenCalled();
    });

    it('does a destructive operation once the user confirmed', async () => {
      const { serviceFunctions } = makeFakeServiceFunctions();

      const output = await serviceFunctions.callService({
        operation: 'leaderboards.deleteLeaderboard',
        parameters: { leaderboardId: 'fake-leaderboard-id' },
      });

      expect(output.success).toBe(true);
      expect(mockedAxiosRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'DELETE',
          url: expect.stringMatching(
            /\/play\/game\/fake-game-id\/leaderboard\/fake-leaderboard-id$/
          ),
        })
      );
    });

    it('does not ask the user for a read or a write that can be changed back', async () => {
      const {
        serviceFunctions,
        confirmServiceOperation,
      } = makeFakeServiceFunctions();

      await serviceFunctions.callService({
        operation: 'leaderboards.createLeaderboard',
        parameters: { name: 'Best times' },
      });

      expect(confirmServiceOperation).not.toHaveBeenCalled();
    });

    it('tells when the user is not logged in', async () => {
      const { serviceFunctions } = makeFakeServiceFunctions({
        isLoggedIn: false,
      });

      const output = await serviceFunctions.callService({
        operation: 'leaderboards.createLeaderboard',
        parameters: { name: 'Best times' },
      });

      expect(output.success).toBe(false);
      expect(output.message).toContain('not logged in');
      expect(mockedAxiosRequest).not.toHaveBeenCalled();
    });

    it('tells what a refusal of the backend means, with its code', async () => {
      mockedAxiosRequest.mockRejectedValue({
        response: {
          status: 403,
          data: { code: 'leaderboard-creation/too-many-leaderboards' },
        },
      });
      const { serviceFunctions } = makeFakeServiceFunctions();

      const output = await serviceFunctions.callService({
        operation: 'leaderboards.createLeaderboard',
        parameters: { name: 'Best times' },
      });

      expect(output.success).toBe(false);
      expect(output.message).toContain(
        'leaderboard-creation/too-many-leaderboards'
      );
    });

    it('refuses an operation which is not in the list', async () => {
      const { serviceFunctions } = makeFakeServiceFunctions();

      const output = await serviceFunctions.callService({
        operation: 'user.deleteAccount',
        parameters: {},
      });

      expect(output.success).toBe(false);
      expect(mockedAxiosRequest).not.toHaveBeenCalled();
    });
  });

  describe('search_services', () => {
    it('gives the operations found as functions, their types once, and the game of the project', async () => {
      const { serviceFunctions } = makeFakeServiceFunctions();

      const output = await serviceFunctions.searchServices({
        query: 'leaderboards',
      });

      expect(output).toEqual({
        success: true,
        operations: [
          '// Create a leaderboard for a game of the user. (write)',
          'leaderboards.createLeaderboard({ gameId: string, name: string, sort?: "ASC" | "DESC" }): Leaderboard',
          '// Delete a leaderboard and all its entries. (destructive)',
          'leaderboards.deleteLeaderboard({ gameId: string, leaderboardId: string }): Leaderboard',
          'interface Leaderboard { id: string; }',
        ].join('\n'),
        message:
          'The game of the opened project has the id "fake-game-id" (the default `gameId`).',
      });
    });

    it('lists the domains when nothing is found', async () => {
      const { serviceFunctions } = makeFakeServiceFunctions();

      const output = await serviceFunctions.searchServices({
        query: 'teleportation',
      });

      expect(output.message).toBe(
        'Nothing found for "teleportation". The domains are: leaderboards, earnings.'
      );
    });
  });
});
