// @flow
import { type McpServerTool } from './McpServerTool';
import {
  type ServiceFunctions,
  searchServicesDescription,
  callServiceDescription,
  callServiceReadOnlyDescription,
} from '../../EditorFunctions/ServiceFunctions';

/**
 * The GDevelop services of the logged in user (leaderboards, builds,
 * metrics, feedback...), for the agents connected to the MCP server: the
 * same two functions as the GDevelop AI.
 */
export const makeServiceTools = (
  serviceFunctions: ServiceFunctions
): Array<McpServerTool> => [
  {
    definition: {
      name: 'search_services',
      description: searchServicesDescription,
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'Words describing what to do, like "create leaderboard" or "players feedback", or a domain.',
          },
        },
        required: ['query'],
      },
      annotations: { readOnlyHint: true },
    },
    isAvailable: () => true,
    call: async toolArguments => {
      const output = await serviceFunctions.searchServices(toolArguments);
      return { value: output, isError: !output.success };
    },
  },
  ...[false, true].map(isForReadOnlyAgents => ({
    definition: {
      name: 'call_service',
      description: isForReadOnlyAgents
        ? callServiceReadOnlyDescription
        : callServiceDescription,
      inputSchema: {
        type: 'object',
        properties: {
          operation: {
            type: 'string',
            description:
              'The id of the operation, like "leaderboards.createLeaderboard".',
          },
          parameters: {
            type: 'object',
            description: 'The parameters of the operation.',
          },
          link: {
            type: 'string',
            description:
              'To follow a link of a previous result, like its `links.next` for the next page of a list: this link, with the same parameters.',
          },
        },
        required: ['operation'],
      },
      ...(isForReadOnlyAgents ? { annotations: { readOnlyHint: true } } : {}),
    },
    // An agent only reading the project can read the services too (list the
    // leaderboards, the feedback...), and nothing else.
    isAvailable: ({ isReadOnly }) => isReadOnly === isForReadOnlyAgents,
    call: async toolArguments => {
      const output = await serviceFunctions.callService(toolArguments, {
        onlyReads: isForReadOnlyAgents,
      });
      return { value: output, isError: !output.success };
    },
  })),
];
