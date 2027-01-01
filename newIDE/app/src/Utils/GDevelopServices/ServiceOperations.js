// @flow
import axios from 'axios';
import {
  GDevelopAnalyticsApi,
  GDevelopBuildApi,
  GDevelopGameApi,
  GDevelopGenerationApi,
  GDevelopPlayApi,
  GDevelopUsageApi,
  GDevelopProjectApi,
  GDevelopUserApi,
} from './ApiConfigs';
import { extractGDevelopApiErrorStatusAndCode } from './Errors';
import { delay } from '../Delay';

/**
 * A route of the GDevelop services an agent can call (a leaderboard to
 * create, the metrics of a game to read...). The list is served by the
 * backend, which builds it from the routes themselves: an operation added or
 * changed there can be called without a new version of the editor.
 */
export type ServiceOperationEffect =
  | 'read'
  | 'write'
  | 'publish'
  | 'destructive'
  | 'spend';

export type ServiceOperation = {
  id: string,
  summary: string,
  effect: ServiceOperationEffect,
  api: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  isAuthenticated: boolean,
  parameters: {
    [string]: { in: 'path' | 'query' | 'body', required: boolean, ... },
  },
  returns: string,
  signature: string,
  // What the agent is given to call it: comments, then the signature.
  definition: string,
  typeDefinitions: Array<string>,
  // The parameter of the path filled with the id of the user.
  userIdPathParameter?: string,
  // The effect of a call giving a parameter, when it is not `effect`.
  effectByParameter: { [string]: ServiceOperationEffect },
  // Told to the agent with the result: what to do with it next.
  resultUsage?: string,
  // The result has text written by players or other users.
  returnsUntrustedText: boolean,
  // By `code` of an error response: what the agent should do next.
  errors: { [string]: string },
  ...
};

export type ServiceOperationCallResult =
  // `links`: for each relation of the `Link` header of the response ("next"
  // for the next page of a list), the parameters calling the operation on it.
  | {|
      success: true,
      data: any,
      links: { [relation: string]: { [string]: any } },
      // Told to the agent with the result: what to do with it next.
      message?: string,
      // For an operation of the editor which opened a project.
      openedProject?: gdProject,
    |}
  | {| success: false, message: string |};

const baseUrlByApi: { [string]: string } = {
  'analytics-api': GDevelopAnalyticsApi.baseUrl,
  'build-api': GDevelopBuildApi.baseUrl,
  'game-api': GDevelopGameApi.baseUrl,
  'generation-api': GDevelopGenerationApi.baseUrl,
  'play-api': GDevelopPlayApi.baseUrl,
  'project-api': GDevelopProjectApi.baseUrl,
  'usage-api': GDevelopUsageApi.baseUrl,
  'user-api': GDevelopUserApi.baseUrl,
};

let serviceOperationsPromise: ?Promise<Array<ServiceOperation>> = null;

export const listServiceOperations = (): Promise<Array<ServiceOperation>> => {
  if (!serviceOperationsPromise) {
    serviceOperationsPromise = axios
      .get<any>(`${GDevelopGenerationApi.baseUrl}/service-operation`)
      .then(response => {
        if (!Array.isArray(response.data)) {
          throw new Error('Invalid response from the service operations API.');
        }
        return response.data;
      })
      .catch(error => {
        // A failure is not kept: the next call tries again.
        serviceOperationsPromise = null;
        throw error;
      });
  }
  return serviceOperationsPromise;
};

export const searchServiceOperations = async (
  search: string
): Promise<Array<ServiceOperation>> => {
  const response = await axios.get<any>(
    `${GDevelopGenerationApi.baseUrl}/service-operation`,
    { params: { search } }
  );
  if (!Array.isArray(response.data)) {
    throw new Error('Invalid response from the service operations API.');
  }
  return response.data;
};

/**
 * What an agent is given to call the operations: each one written as a
 * function, then the types they use (once each).
 */
export const describeServiceOperations = (
  serviceOperations: Array<ServiceOperation>
): string => {
  const typeDefinitions = new Set<string>();
  serviceOperations.forEach(serviceOperation =>
    serviceOperation.typeDefinitions.forEach(typeDefinition =>
      typeDefinitions.add(typeDefinition)
    )
  );
  return [
    ...serviceOperations.map(({ definition }) => definition),
    ...typeDefinitions,
  ].join('\n');
};

// From what asks the least care to what asks the most.
const orderedEffects: Array<ServiceOperationEffect> = [
  'read',
  'write',
  'publish',
  'destructive',
  'spend',
];

/**
 * What a call changes: the effect of the operation, or of the parameters
 * given when one of them does more (publishing a build of a game is not like
 * changing its description).
 */
export const getServiceOperationCallEffect = (
  serviceOperation: ServiceOperation,
  parameters: { [string]: any }
): ServiceOperationEffect =>
  Object.keys(parameters)
    .filter(name => parameters[name] !== undefined)
    .map(name => {
      const effect = serviceOperation.effectByParameter[name];
      // Nothing is spent by a flag (`payWithCredits`) which is not set.
      return effect === 'spend' && parameters[name] === false ? null : effect;
    })
    .filter(Boolean)
    .reduce(
      (strongestEffect, effect) =>
        orderedEffects.indexOf(effect) > orderedEffects.indexOf(strongestEffect)
          ? effect
          : strongestEffect,
      serviceOperation.effect
    );

/**
 * A call showing something to other people, changing something that the user
 * can't get back, or using their credits.
 */
export const needsUserConfirmation = (
  effect: ServiceOperationEffect
): boolean =>
  effect === 'publish' || effect === 'destructive' || effect === 'spend';

/**
 * Call an operation with the parameters given by an agent, as the logged in
 * user. Errors are explained so that the agent can correct its call.
 */
/**
 * The links of a `Link` header (RFC 8288), each as the parameters calling
 * the operation on it: the given ones, changed by the query of the link.
 */
const getLinksParameters = (
  linkHeader: ?string,
  serviceOperation: ServiceOperation,
  parameters: { [string]: any }
): { [relation: string]: { [string]: any } } => {
  const links: { [relation: string]: { [string]: any } } = {};
  (linkHeader || '').split(',').forEach(link => {
    const match = link.match(/<[^>?]*\??([^>]*)>\s*;\s*rel="?([\w-]+)"?/);
    if (!match) return;
    const linkParameters = { ...parameters };
    new URLSearchParams(match[1]).forEach((value, name) => {
      if (serviceOperation.parameters[name]) linkParameters[name] = value;
    });
    links[match[2]] = linkParameters;
  });
  return links;
};

// A call answered without a status (an error of the gateway sent without
// CORS headers, a throttled or lost request) is tried again, when calling it
// twice changes nothing more than calling it once.
const retriedMethods = ['GET', 'PUT', 'DELETE'];
const MAX_RETRIES_COUNT = 2;
const callNotMadeMessageStart = 'The call could not be made';

export const isCallNotMadeMessage = (message: ?string): boolean =>
  !!message && message.startsWith(callNotMadeMessageStart);

export const callServiceOperation = async ({
  serviceOperation,
  parameters,
  getAuthorizationHeader,
  userId,
  retryDelayInMs = 500,
}: {|
  serviceOperation: ServiceOperation,
  parameters: { [string]: any },
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
  // Replaced in tests.
  retryDelayInMs?: number,
|}): Promise<ServiceOperationCallResult> => {
  const baseUrl = baseUrlByApi[serviceOperation.api];
  if (!baseUrl) {
    return {
      success: false,
      message: `"${
        serviceOperation.id
      }" can't be called by this version of GDevelop.`,
    };
  }

  const unknownNames = Object.keys(parameters).filter(
    name => !serviceOperation.parameters[name]
  );
  const missingNames = Object.keys(serviceOperation.parameters).filter(
    name =>
      serviceOperation.parameters[name].required &&
      (parameters[name] === undefined || parameters[name] === null)
  );
  if (unknownNames.length || missingNames.length) {
    return {
      success: false,
      message: [
        unknownNames.length
          ? `Unknown parameters: ${unknownNames.join(', ')}.`
          : '',
        missingNames.length
          ? `Missing parameters: ${missingNames.join(', ')}.`
          : '',
        `Expected: ${serviceOperation.signature}`,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }

  // Even encoded, these are resolved as relative paths: the call would reach
  // another route.
  const invalidPathNames = Object.keys(parameters).filter(
    name =>
      serviceOperation.parameters[name].in === 'path' &&
      ['', '.', '..'].includes(String(parameters[name]))
  );
  if (invalidPathNames.length) {
    return {
      success: false,
      message: `Invalid value for: ${invalidPathNames.join(', ')}.`,
    };
  }

  let path = serviceOperation.userIdPathParameter
    ? serviceOperation.path.replace(
        `{${serviceOperation.userIdPathParameter}}`,
        encodeURIComponent(userId)
      )
    : serviceOperation.path;
  const query: { [string]: any } = {};
  const body: { [string]: any } = {};
  Object.keys(parameters).forEach(name => {
    const value = parameters[name];
    const location = serviceOperation.parameters[name].in;
    if (location === 'path') {
      path = path.replace(`{${name}}`, encodeURIComponent(String(value)));
    } else if (location === 'query') {
      query[name] =
        value && typeof value === 'object' ? JSON.stringify(value) : value;
    } else {
      body[name] = value;
    }
  });

  const requestQuery: { [string]: any } = { ...query };
  if (serviceOperation.isAuthenticated) requestQuery.userId = userId;

  try {
    const hasBody =
      serviceOperation.method !== 'GET' && serviceOperation.method !== 'DELETE';
    const request = async (retriesCount: number): Promise<any> => {
      try {
        return await axios.request({
          method: serviceOperation.method,
          url: `${baseUrl}/${path}`,
          params: requestQuery,
          data: hasBody ? body : undefined,
          headers: serviceOperation.isAuthenticated
            ? { Authorization: await getAuthorizationHeader() }
            : {},
        });
      } catch (error) {
        if (
          retriesCount >= MAX_RETRIES_COUNT ||
          !retriedMethods.includes(serviceOperation.method) ||
          extractGDevelopApiErrorStatusAndCode(error)
        ) {
          throw error;
        }
        await delay(retryDelayInMs * (retriesCount + 1));
        return request(retriesCount + 1);
      }
    };
    const response = await request(0);
    return {
      success: true,
      data: response.data,
      links: getLinksParameters(
        response.headers ? response.headers.link : null,
        serviceOperation,
        parameters
      ),
    };
  } catch (error) {
    const statusAndCode = extractGDevelopApiErrorStatusAndCode(error);
    if (!statusAndCode) {
      return {
        success: false,
        message: `${callNotMadeMessageStart} (${error.message ||
          'network error'}). Try again.`,
      };
    }
    const responseData = error.response ? error.response.data : null;
    const details = statusAndCode.code
      ? `code "${statusAndCode.code}"`
      : responseData
      ? JSON.stringify(responseData).slice(0, 500)
      : 'no details';
    const whatToDo = statusAndCode.code
      ? serviceOperation.errors[statusAndCode.code]
      : null;
    if (whatToDo) {
      return { success: false, message: `Refused (${details}). ${whatToDo}` };
    }
    return {
      success: false,
      message:
        statusAndCode.status === 403
          ? `Refused (${details}): the user does not own this game, or their plan does not allow it.`
          : statusAndCode.status === 404
          ? `Not found (${details}): check the ids. A game must be registered (games.registerGame) before it has leaderboards, builds or metrics.`
          : `Failed with status ${statusAndCode.status} (${details}).`,
    };
  }
};
