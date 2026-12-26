// @flow
import axios from 'axios';
import {
  GDevelopAnalyticsApi,
  GDevelopBuildApi,
  GDevelopGameApi,
  GDevelopGenerationApi,
  GDevelopPlayApi,
  GDevelopUsageApi,
  GDevelopUserApi,
} from './ApiConfigs';
import { extractGDevelopApiErrorStatusAndCode } from './Errors';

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
  // `links`: the related URIs given by the `Link` header of the response, by
  // relation ("next" for the next page of a list).
  | {| success: true, data: any, links: { [relation: string]: string } |}
  | {| success: false, message: string |};

const baseUrlByApi: { [string]: string } = {
  'analytics-api': GDevelopAnalyticsApi.baseUrl,
  'build-api': GDevelopBuildApi.baseUrl,
  'game-api': GDevelopGameApi.baseUrl,
  'play-api': GDevelopPlayApi.baseUrl,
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
    .map(name => serviceOperation.effectByParameter[name])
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
/** The URIs of a `Link` header (RFC 8288), by relation. */
const parseLinkHeader = (
  linkHeader: ?string
): { [relation: string]: string } => {
  const links: { [relation: string]: string } = {};
  (linkHeader || '').split(',').forEach(link => {
    const match = link.match(/<([^>]*)>\s*;\s*rel="?([\w-]+)"?/);
    if (match) links[match[2]] = match[1];
  });
  return links;
};

export const callServiceOperation = async ({
  serviceOperation,
  parameters,
  getAuthorizationHeader,
  userId,
  linkUri,
}: {|
  serviceOperation: ServiceOperation,
  parameters: { [string]: any },
  // A link given by a previous call, to request instead of the route.
  linkUri?: ?string,
  getAuthorizationHeader: () => Promise<string>,
  userId: string,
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

  // A link is only followed on the route of the operation itself, so that
  // it can't be used to call something else.
  if (linkUri && linkUri.split('?')[0] !== `/${path}`) {
    return {
      success: false,
      message: `This "link" is not one of "${serviceOperation.id}".`,
    };
  }

  const requestQuery: { [string]: any } = linkUri ? {} : query;
  if (serviceOperation.isAuthenticated) requestQuery.userId = userId;

  try {
    const hasBody =
      serviceOperation.method !== 'GET' && serviceOperation.method !== 'DELETE';
    const response = await axios.request({
      method: serviceOperation.method,
      url: linkUri ? `${baseUrl}${linkUri}` : `${baseUrl}/${path}`,
      params: requestQuery,
      data: hasBody ? body : undefined,
      headers: serviceOperation.isAuthenticated
        ? { Authorization: await getAuthorizationHeader() }
        : {},
    });
    return {
      success: true,
      data: response.data,
      links: parseLinkHeader(response.headers ? response.headers.link : null),
    };
  } catch (error) {
    const statusAndCode = extractGDevelopApiErrorStatusAndCode(error);
    if (!statusAndCode) {
      return {
        success: false,
        message: `The call could not be made (${error.message ||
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
