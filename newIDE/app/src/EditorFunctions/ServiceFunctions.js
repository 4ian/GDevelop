// @flow
import {
  type ServiceOperation,
  type ServiceOperationCallResult,
  listServiceOperations,
  searchServiceOperations,
  describeServiceOperations,
  callServiceOperation,
  needsUserConfirmation,
} from '../Utils/GDevelopServices/ServiceOperations';

/**
 * The two functions giving an agent (the GDevelop AI, in its scripts, and
 * the agents connected to the MCP server) access to the GDevelop services of
 * the logged in user: the leaderboards, builds, metrics, feedback... of their
 * games. The agent searches what exists, then calls it: nothing is written
 * here for a service, its operations are read from the backend.
 */
export type ServiceFunctionOutput = {|
  success: boolean,
  message?: string,
  // `search_services`: the operations found, written as functions.
  operations?: string,
  // `call_service`: what the operation returned.
  result?: any,
|};

export type ServiceFunctions = {|
  searchServices: (args: any) => Promise<ServiceFunctionOutput>,
  callService: (args: any) => Promise<ServiceFunctionOutput>,
|};

export type ServiceFunctionsDependencies = {|
  getUser: () => ?{|
    id: string,
    getAuthorizationHeader: () => Promise<string>,
  |},
  // The id of the game of the opened project: what `gameId` is when the
  // agent does not give it.
  getOpenedProjectGameId: () => string | null,
  confirmServiceOperation: (
    serviceOperation: ServiceOperation,
    parameters: { [string]: any }
  ) => Promise<boolean>,
  // Replaced in tests.
  listServiceOperations?: typeof listServiceOperations,
  searchServiceOperations?: typeof searchServiceOperations,
  callServiceOperation?: typeof callServiceOperation,
|};

export const searchServicesDescription =
  'Search what can be done with the GDevelop online services for the games of the user: leaderboards, multiplayer lobbies, builds (exports), publication on gd.games, players feedback and comments, analytics, ads earnings, plan limits. Give words describing what to do ("create leaderboard") or a domain ("leaderboards"). The operations found are written as functions: call one with `call_service`.';

export const callServiceDescription =
  'Call an operation of the GDevelop online services found with `search_services`, as the logged in user. `gameId` is the game of the opened project when not given. Deleting something or using credits asks the user to confirm.';

export const makeServiceFunctions = ({
  getUser,
  getOpenedProjectGameId,
  confirmServiceOperation,
  listServiceOperations: listOperations = listServiceOperations,
  searchServiceOperations: searchOperations = searchServiceOperations,
  callServiceOperation: callOperation = callServiceOperation,
}: ServiceFunctionsDependencies): ServiceFunctions => ({
  searchServices: async args => {
    const query = args && typeof args.query === 'string' ? args.query : '';
    if (!query.trim()) {
      return { success: false, message: 'Missing "query".' };
    }
    const serviceOperations = await searchOperations(query);
    if (!serviceOperations.length) {
      const allServiceOperations = await listOperations();
      const domains = new Set(
        allServiceOperations.map(({ id }) => id.split('.')[0])
      );
      return {
        success: true,
        message: `Nothing found for "${query}". The domains are: ${[
          ...domains,
        ].join(', ')}.`,
      };
    }
    const gameId = getOpenedProjectGameId();
    return {
      success: true,
      operations: describeServiceOperations(serviceOperations),
      message: gameId
        ? `The game of the opened project has the id "${gameId}" (the default \`gameId\`).`
        : undefined,
    };
  },

  callService: async args => {
    const operationId =
      args && typeof args.operation === 'string' ? args.operation : '';
    const givenParameters =
      args && args.parameters && typeof args.parameters === 'object'
        ? args.parameters
        : {};
    const serviceOperations = await listOperations();
    const serviceOperation = serviceOperations.find(
      ({ id }) => id === operationId
    );
    if (!serviceOperation) {
      return {
        success: false,
        message: `No operation "${operationId}": find one with \`search_services\`.`,
      };
    }

    const user = getUser();
    if (!user && serviceOperation.isAuthenticated) {
      return {
        success: false,
        message:
          'The user is not logged in to their GDevelop account: ask them to log in.',
      };
    }

    const gameId = getOpenedProjectGameId();
    const parameters =
      serviceOperation.parameters.gameId &&
      givenParameters.gameId === undefined &&
      gameId
        ? { ...givenParameters, gameId }
        : givenParameters;

    if (
      needsUserConfirmation(serviceOperation) &&
      !(await confirmServiceOperation(serviceOperation, parameters))
    ) {
      return {
        success: false,
        message: 'The user refused this operation. Do not try again.',
      };
    }

    const result: ServiceOperationCallResult = await callOperation({
      serviceOperation,
      parameters,
      getAuthorizationHeader: user
        ? user.getAuthorizationHeader
        : async () => '',
      userId: user ? user.id : '',
    });
    return result.success
      ? { success: true, result: result.data }
      : { success: false, message: result.message };
  },
});
