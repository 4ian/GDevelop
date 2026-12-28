// @flow
import {
  type AiRequest,
  type AiRequestMessage,
  type AiRequestMessageAssistantFunctionCall,
  type AiRequestFunctionCallOutput,
  type AiRequestPlan,
  type AiRequestSummary,
  type AiRequestUserMessage,
} from '../Utils/GDevelopServices/Generation';
import { type EditorFunctionCallResult } from '../EditorFunctions';
import { type RelatedAiRequestLastMessages } from '../EditorFunctions';

/** The text typed by the user in one of their messages. */
export const getUserRequestText = (message: AiRequestUserMessage): string =>
  message.content
    .filter(content => content.type === 'user_request')
    .map(content => content.text)
    .join(' ');

/**
 * The name of a chat: the title the user gave to it, or its first message
 * otherwise. Empty when the chat has neither.
 */
export const getAiRequestSummaryTitle = (
  aiRequestSummary: AiRequestSummary
): string =>
  aiRequestSummary.title ||
  (aiRequestSummary.firstUserMessage
    ? getUserRequestText(aiRequestSummary.firstUserMessage)
    : '');

/**
 * Maximum number of times a failed AI request can be continued without making
 * any progress in between - kept in sync with the API, which is what really
 * enforces it.
 */
export const MAX_AI_REQUEST_RETRIES_IN_A_ROW = 3;

/**
 * Whether the API would still accept to continue this failed request, so that
 * a retry is only offered when it can work. Like the API, the retries only
 * count while nothing was written to the conversation in between.
 */
export const canRetryAiRequest = (aiRequest: AiRequest): boolean =>
  aiRequest.status === 'error' &&
  !(
    aiRequest.retriedAfterMessagesCount === (aiRequest.output || []).length &&
    (aiRequest.retriesInARowCount || 0) >= MAX_AI_REQUEST_RETRIES_IN_A_ROW
  );

export const getFunctionCallToFunctionCallOutputMap = ({
  aiRequest,
}: {|
  aiRequest: AiRequest,
|}): Map<
  AiRequestMessageAssistantFunctionCall,
  AiRequestFunctionCallOutput | null
> => {
  // Maps each function call to its corresponding output (or null if no output)
  const functionCallsToOutputs = new Map<
    AiRequestMessageAssistantFunctionCall,
    AiRequestFunctionCallOutput | null
  >();

  // Track function calls by their call_id to match with outputs
  const functionCallsByCallId = new Map<
    string,
    AiRequestMessageAssistantFunctionCall
  >();

  // Process messages in a single loop
  const output = aiRequest.output || [];
  for (let i = 0; i < output.length; i++) {
    const message = output[i];

    if (message.type === 'message' && message.role === 'assistant') {
      // Process function calls in this message
      message.content.forEach(content => {
        if (content.type === 'function_call') {
          // Initialize with null output - will be updated if we find a matching output
          functionCallsToOutputs.set(content, null);

          // Store function call by call_id for later matching
          functionCallsByCallId.set(content.call_id, content);
        }
      });
    } else if (message.type === 'function_call_output') {
      // Find the corresponding function calls with this call_id
      const functionCall = functionCallsByCallId.get(message.call_id);
      functionCallsByCallId.delete(message.call_id);

      // Match with the most recent function call with this call_id
      if (functionCall) {
        functionCallsToOutputs.set(functionCall, message);
      }
    }
  }

  return functionCallsToOutputs;
};

export const getFunctionCallsToProcess = ({
  aiRequest,
  editorFunctionCallResults,
}: {|
  aiRequest: AiRequest,
  editorFunctionCallResults: Array<EditorFunctionCallResult> | null,
|}): Array<AiRequestMessageAssistantFunctionCall> => {
  const functionCallsToProcess: AiRequestMessageAssistantFunctionCall[] = [];
  const appliedFunctionCallIds = new Set<string>();
  const alreadyProcessedFunctionCallIds = new Set<string>();

  // Track already applied function calls
  (editorFunctionCallResults || []).forEach(functionCallOutput => {
    appliedFunctionCallIds.add(functionCallOutput.call_id);
  });

  // Process from the end and collect function calls until we hit a message with no function calls
  let foundFunctionCall = false;

  const output = aiRequest.output || [];
  for (let i = output.length - 1; i >= 0; i--) {
    const message = output[i];

    // Track already processed function call outputs
    if (message.type === 'function_call_output') {
      alreadyProcessedFunctionCallIds.add(message.call_id);
    }

    // Collect function calls that need processing
    if (message.type === 'message' && message.role === 'assistant') {
      const functionCalls = message.content.filter(
        content => content.type === 'function_call'
      );

      if (functionCalls.length > 0) {
        foundFunctionCall = true;

        // Add new unique function calls that haven't been processed or applied
        for (let j = functionCalls.length - 1; j >= 0; j--) {
          const functionCall = functionCalls[j];
          if (functionCall.type !== 'function_call') continue;

          // A function call which launched a sub-agent AI request is not processed by the editor.
          if (functionCall.subAgentAiRequestId) continue;

          if (
            !alreadyProcessedFunctionCallIds.has(functionCall.call_id) &&
            !appliedFunctionCallIds.has(functionCall.call_id)
          ) {
            functionCallsToProcess.unshift(functionCall); // Add to beginning to preserve original order
          }
        }
      } else if (foundFunctionCall) {
        // If we've found function calls and now hit a message with no function calls, stop
        break;
      }
    }
  }

  return functionCallsToProcess;
};

/**
 * Returns all sub-agent function calls (those with a subAgentAiRequestId) in
 * the AI request output, regardless of whether their sub-agent has completed.
 */
export const getAllSubAgentFunctionCalls = ({
  aiRequest,
}: {|
  aiRequest: AiRequest,
|}): Array<AiRequestMessageAssistantFunctionCall> => {
  const subAgentCalls: AiRequestMessageAssistantFunctionCall[] = [];

  const output = aiRequest.output || [];
  for (let i = 0; i < output.length; i++) {
    const message = output[i];
    if (message.type === 'message' && message.role === 'assistant') {
      for (const content of message.content) {
        if (content.type === 'function_call' && content.subAgentAiRequestId) {
          subAgentCalls.push(content);
        }
      }
    }
  }

  return subAgentCalls;
};

/**
 * Determine which kind of sub-agent an AI request is, by looking at the call
 * that launched it in its parent request (`run_edit_agent` vs
 * `run_explorer_agent`). Returns null for a top-level request (no parent) or
 * when the parent/launching call cannot be resolved.
 *
 * Used to gate script behavior by mode: an explorer sub-agent's `run_script`
 * is read-only, so it is neither exposed mutating functions nor gated behind
 * the edit approval.
 */
export const getSubAgentKind = ({
  aiRequest,
  aiRequests,
}: {|
  aiRequest: AiRequest,
  aiRequests: { [string]: AiRequest },
|}): 'edit' | 'explorer' | null => {
  if (!aiRequest.parentAiRequestId) return null;
  const parentRequest = aiRequests[aiRequest.parentAiRequestId] || null;
  if (!parentRequest) return null;
  const launchingCall = getAllSubAgentFunctionCalls({
    aiRequest: parentRequest,
  }).find(functionCall => functionCall.subAgentAiRequestId === aiRequest.id);
  if (!launchingCall) return null;
  if (launchingCall.name === 'run_explorer_agent') return 'explorer';
  if (launchingCall.name === 'run_edit_agent') return 'edit';
  return null;
};

/**
 * Returns sub-agent function calls (those with a subAgentAiRequestId)
 * that don't yet have a corresponding function_call_output in the AI request output.
 */
export const getPendingSubAgentFunctionCalls = ({
  aiRequest,
}: {|
  aiRequest: AiRequest,
|}): Array<AiRequestMessageAssistantFunctionCall> => {
  const processedCallIds = new Set<string>();
  const output = aiRequest.output || [];
  for (let i = 0; i < output.length; i++) {
    const message = output[i];
    if (message.type === 'function_call_output') {
      processedCallIds.add(message.call_id);
    }
  }

  return getAllSubAgentFunctionCalls({ aiRequest }).filter(
    call => !processedCallIds.has(call.call_id)
  );
};

export const getFunctionCallNameByCallId = ({
  aiRequest,
  callId,
}: {|
  aiRequest: AiRequest,
  callId: string,
|}): string | null => {
  const output = aiRequest.output || [];
  for (let i = 0; i < output.length; i++) {
    const message = output[i];
    if (message.type === 'message' && message.role === 'assistant') {
      for (const content of message.content) {
        if (content.type === 'function_call' && content.call_id === callId) {
          return content.name;
        }
      }
    }
  }
  return null;
};

/**
 * Extract the latest plan from the AI request if it exists and should be displayed.
 * Returns null if no plan should be displayed (no plan exists, or all tasks are done/voided).
 */
export const getLatestActivePlan = (
  aiRequest: AiRequest
): AiRequestPlan | null => {
  let latestPlan = null;
  const outputMessages = aiRequest.output || [];
  for (let i = outputMessages.length - 1; i >= 0; i--) {
    const message = outputMessages[i];
    if (message.type === 'function_call_output' && message.output) {
      try {
        const output = JSON.parse(message.output);
        if (output && output.plan && output.plan.tasks) {
          latestPlan = output.plan;
          break;
        }
      } catch (e) {
        // Ignore parse errors
      }
    }
  }

  if (!latestPlan) return null;

  const hasActiveTasks = latestPlan.tasks.some(
    task => task.status !== 'done' && task.status !== 'voided'
  );

  if (!hasActiveTasks) return null;

  return latestPlan;
};

/**
 * Returns true if the AI request needs to be polled for updates:
 * - The server is actively processing (status === 'working')
 * - OR the request is 'ready' but has sub-agent calls without a
 *   function_call_output yet (sub-agents are still running and the backend
 *   will add output to the parent when they complete)
 */
export const aiRequestShouldBeWatched = (aiRequest: AiRequest): boolean => {
  if (aiRequest.status === 'working') return true;
  if (aiRequest.status === 'ready') {
    return getPendingSubAgentFunctionCalls({ aiRequest }).length > 0;
  }
  return false;
};

/**
 * Whether a poll observed activity (a status change or new messages) for an AI
 * request, used to drive adaptive polling.
 *
 * A full fetch is incremental from the last already-known message, which is
 * echoed back: so when there was a known message, a returned count > 1 means at
 * least one new message; when there was no known message yet, every returned
 * message is new.
 */
export const aiRequestPollSawActivity = (
  previousAiRequest: ?AiRequest,
  fetchedAiRequest: AiRequest
): boolean => {
  const previousOutput = (previousAiRequest && previousAiRequest.output) || [];
  const lastKnownMessage =
    previousOutput.length > 0
      ? previousOutput[previousOutput.length - 1]
      : null;
  const wasIncrementalFetch = !!(
    lastKnownMessage && lastKnownMessage.messageId
  );
  const fetchedMessageCount =
    (fetchedAiRequest.output && fetchedAiRequest.output.length) || 0;
  const newMessageCount = wasIncrementalFetch
    ? Math.max(0, fetchedMessageCount - 1)
    : fetchedMessageCount;

  const previousStatus = previousAiRequest ? previousAiRequest.status : null;
  return fetchedAiRequest.status !== previousStatus || newMessageCount > 0;
};

// TODO: can we merge these two functions?

/**
 * Returns true if the AI request has work in progress that should be suspended:
 * - The server is actively processing (status === 'working')
 * - OR the request has sub-agent calls still running
 * - OR the request is ready with function calls that still need to be processed and sent back
 */
export const aiRequestHasWorkInProgress = (
  aiRequest: AiRequest,
  editorFunctionCallResults: Array<EditorFunctionCallResult> | null
): boolean => {
  if (aiRequest.status === 'working') return true;
  // A function call is either being processed or has been processed by the editor but not yet sent back
  // (e.g. generateEvents that finished execution but the output hasn't been sent back to the AI with the follow-up request).
  // This means there's still work in progress from the AI perspective, even if the editor is not actively working on a function call.
  if (
    editorFunctionCallResults &&
    editorFunctionCallResults.some(
      r => r.status === 'finished' || r.status === 'working'
    )
  )
    return true;
  if (aiRequest.status === 'ready') {
    if (getPendingSubAgentFunctionCalls({ aiRequest }).length > 0) return true;
    return (
      getFunctionCallsToProcess({
        aiRequest,
        editorFunctionCallResults,
      }).length > 0
    );
  }
  return false;
};

/**
 * The request changing the project. Only one does it at a time: its changes
 * are made from the project as it was described to it, so two requests
 * changing the project in the same period would overwrite each other.
 */
export type ProjectWriter = {|
  // Never a sub-agent: the request the user talks to.
  aiRequestId: string,
  // The batches of function calls of this request, or of its sub-agents,
  // being run by the editor.
  runningBatchesCount: number,
|};

/**
 * Whether another request can start changing the project: the request which
 * was changing it has nothing left to do (its turn is finished, or it was
 * stopped) and the editor is not running any of its function calls anymore.
 */
export const isProjectWriterDone = ({
  projectWriter,
  aiRequest,
  editorFunctionCallResults,
}: {|
  projectWriter: ProjectWriter,
  aiRequest: ?AiRequest,
  editorFunctionCallResults: Array<EditorFunctionCallResult> | null,
|}): boolean =>
  projectWriter.runningBatchesCount === 0 &&
  (!aiRequest ||
    !aiRequestHasWorkInProgress(aiRequest, editorFunctionCallResults));

/** The id of the request the user talks to, for a request or a sub-agent. */
export const getRootAiRequestId = (
  aiRequest: AiRequest,
  aiRequests: { [string]: AiRequest }
): string => {
  let rootAiRequest = aiRequest;
  // Bounded, in case of a cycle in corrupted data.
  for (let depth = 0; depth < 10; depth++) {
    const parentAiRequestId = rootAiRequest.parentAiRequestId;
    if (!parentAiRequestId) return rootAiRequest.id;
    const parentAiRequest = aiRequests[parentAiRequestId];
    if (!parentAiRequest) return parentAiRequestId;
    rootAiRequest = parentAiRequest;
  }
  return rootAiRequest.id;
};

export const getFunctionCallOutputsFromEditorFunctionCallResults = (
  editorFunctionCallResults: Array<EditorFunctionCallResult> | null
): {|
  hasUnfinishedResult: boolean,
  functionCallOutputs: Array<AiRequestFunctionCallOutput>,
|} => {
  if (!editorFunctionCallResults)
    return { hasUnfinishedResult: false, functionCallOutputs: [] };

  let hasUnfinishedResult = false;
  const functionCallOutputs = editorFunctionCallResults
    .map(functionCallOutput => {
      if (functionCallOutput.status === 'finished') {
        return {
          type: 'function_call_output',
          call_id: functionCallOutput.call_id,
          output: JSON.stringify({
            success: functionCallOutput.success,
            ...functionCallOutput.output,
          }),
        };
      }

      hasUnfinishedResult = true;
      return null;
    })
    .filter(Boolean);

  return {
    // $FlowFixMe[incompatible-type]
    functionCallOutputs,
    hasUnfinishedResult,
  };
};

/**
 * Extract the last user message and last assistant messages from an AI request's
 * output, to provide context for enhanced LLM reranking (e.g., asset search).
 *
 * Collects up to 5 assistant `output_text` messages from the end of the conversation,
 * stopping when the last user message is reached.
 */
export const getLastMessagesFromAiRequestOutput = (
  output: Array<AiRequestMessage>
): RelatedAiRequestLastMessages => {
  let lastUserMessage: string | null = null;
  const lastAssistantMessages: string[] = [];

  for (let i = output.length - 1; i >= 0; i--) {
    const message = output[i];
    if (message.type === 'message' && message.role === 'user') {
      const textContent = message.content.find(c => c.type === 'user_request');
      if (textContent) {
        lastUserMessage = textContent.text;
      }
      break;
    }
    if (message.type === 'message' && message.role === 'assistant') {
      for (const content of message.content) {
        if (
          content.type === 'output_text' &&
          lastAssistantMessages.length < 5
        ) {
          lastAssistantMessages.push(content.text);
        }
      }
    }
  }

  return {
    lastUserMessage,
    lastAssistantMessages,
  };
};
