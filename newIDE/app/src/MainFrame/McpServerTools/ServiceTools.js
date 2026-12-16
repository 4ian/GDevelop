// @flow
import { type McpServerTool } from './McpServerTool';
import {
  type ServiceFunctions,
  searchServicesDescription,
  callServiceDescription,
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
  {
    definition: {
      name: 'call_service',
      description: callServiceDescription,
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
        },
        required: ['operation'],
      },
    },
    // An agent only reading the project can still read the services, but
    // which operations are reads is only known once they are listed: the
    // tool is not given to it.
    isAvailable: ({ isReadOnly }) => !isReadOnly,
    call: async toolArguments => {
      const output = await serviceFunctions.callService(toolArguments);
      return { value: output, isError: !output.success };
    },
  },
];
