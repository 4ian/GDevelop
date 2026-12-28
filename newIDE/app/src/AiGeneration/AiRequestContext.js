// @flow
import * as React from 'react';
import {
  getAiRequest,
  getAiRequestStatuses,
  fetchAiSettings,
  type AiRequest,
  type AiSettings,
  type GenerationStatus,
  type AiRequestSummary,
  type AiRequestSummariesFilter,
  getAiRequestSummaries,
  getAiRequestSummary,
  updateAiRequest as apiUpdateAiRequest,
  deleteAiRequest as apiDeleteAiRequest,
  suspendAiRequest as apiSuspendAiRequest,
} from '../Utils/GDevelopServices/Generation';
import AuthenticatedUserContext from '../Profile/AuthenticatedUserContext';
import { type EditorFunctionCallResult } from '../EditorFunctions';
import Window from '../Utils/Window';
import { AI_SETTINGS_FETCH_TIMEOUT } from '../Utils/GlobalFetchTimeouts';
import { useAsyncLazyMemo } from '../Utils/UseLazyMemo';
import { retryIfFailed } from '../Utils/RetryIfFailed';
import { useInterval } from '../Utils/UseInterval';
import { useAdaptivePollingInterval } from '../Utils/UseAdaptivePollingInterval';
import { usePageBecameVisible } from '../Utils/PageVisibility';
import { useKeepPageActive } from '../Utils/UseKeepPageActive';
import useForceUpdate from '../Utils/UseForceUpdate';
import {
  aiRequestShouldBeWatched,
  aiRequestHasWorkInProgress,
  aiRequestPollSawActivity,
  getUserRequestText,
} from './AiRequestUtils';
import { type EditApprovalRequest } from './Utils';

type EditorFunctionCallResultsStorage = {|
  getEditorFunctionCallResults: (
    aiRequestId: string
  ) => Array<EditorFunctionCallResult> | null,
  addEditorFunctionCallResults: (
    aiRequestId: string,
    editorFunctionCallResults: EditorFunctionCallResult[]
  ) => EditorFunctionCallResult[],
  clearEditorFunctionCallResults: (aiRequestId: string) => void,
|};

type EditorFunctionCallResultsPerRequest = {
  [aiRequestId: string]: ?Array<EditorFunctionCallResult>,
};

const useEditorFunctionCallResultsStorage = (): EditorFunctionCallResultsStorage => {
  const editorFunctionCallResultsPerRequestRef = React.useRef<EditorFunctionCallResultsPerRequest>(
    {}
  );
  const forceUpdate = useForceUpdate();

  return {
    getEditorFunctionCallResults: React.useCallback(
      (aiRequestId: string): Array<EditorFunctionCallResult> | null =>
        editorFunctionCallResultsPerRequestRef.current[aiRequestId] || null,
      []
    ),
    addEditorFunctionCallResults: React.useCallback(
      (
        aiRequestId: string,
        editorFunctionCallResults: EditorFunctionCallResult[]
      ) => {
        const previousState = editorFunctionCallResultsPerRequestRef.current;
        const existingEditorFunctionCallResults = (
          previousState[aiRequestId] || []
        ).filter(existingEditorFunctionCallResult => {
          return !editorFunctionCallResults.some(editorFunctionCallResult => {
            return (
              editorFunctionCallResult.call_id ===
              existingEditorFunctionCallResult.call_id
            );
          });
        });

        const computedResults = [
          ...existingEditorFunctionCallResults,
          ...editorFunctionCallResults,
        ];

        // Store results in the ref so that they are visible immediately
        // to any code that calls getEditorFunctionCallResults — even within
        // the same async tick.  Without this, React 18 automatic batching
        // would defer the state update, causing other callbacks (e.g. the
        // processing effect) to read stale data and potentially re-process
        // the same function calls.
        // forceUpdate() schedules a re-render so the UI stays in sync.
        editorFunctionCallResultsPerRequestRef.current = {
          ...editorFunctionCallResultsPerRequestRef.current,
          [aiRequestId]: computedResults,
        };
        forceUpdate();

        return computedResults;
      },
      [forceUpdate]
    ),
    clearEditorFunctionCallResults: React.useCallback(
      (aiRequestId: string) => {
        editorFunctionCallResultsPerRequestRef.current = {
          ...editorFunctionCallResultsPerRequestRef.current,
          [aiRequestId]: null,
        };
        forceUpdate();
      },
      [forceUpdate]
    ),
  };
};

/**
 * The loading of an AI request known only by its id (opened from the history).
 */
export type AiRequestLoadingState = {|
  isLoading: boolean,
  error: ?Error,
|};

type AiRequestStorage = {|
  fetchAiRequestSummaries: () => Promise<void>,
  onLoadMoreAiRequestSummaries: () => Promise<void>,
  canLoadMore: boolean,
  error: ?Error,
  isLoading: boolean,
  // Which chats are fetched in the history. The summaries of the other chats
  // known are kept, the history only shows the ones matching the filter.
  aiRequestSummariesFilter: AiRequestSummariesFilter,
  setAiRequestSummariesFilter: (filter: AiRequestSummariesFilter) => void,
  // The opened game, whose chats are fetched too, to be shown first.
  aiRequestSummariesGameId: ?string,
  setAiRequestSummariesGameId: (gameId: ?string) => void,
  onLoadMoreGameAiRequestSummaries: () => Promise<void>,
  canLoadMoreGameAiRequestSummaries: boolean,
  // The chat history: the user's top-level AI requests, newest first.
  aiRequestSummaries: { [aiRequestId: string]: AiRequestSummary },
  // The AI requests loaded with their conversation: the ones opened, created
  // or running in this session, and the sub-agents of the opened one.
  aiRequests: { [aiRequestId: string]: AiRequest },
  // The AI requests being loaded to be opened, or that could not be loaded.
  aiRequestLoadingStates: { [aiRequestId: string]: AiRequestLoadingState },
  loadAiRequest: (aiRequestId: string) => Promise<void>,
  // Give a name to a chat (an empty title removes it). The name is shown right
  // away and reverted if the API refuses it.
  renameAiRequest: (aiRequestId: string, title: string) => Promise<void>,
  // Archive a chat, or restore it. Shown right away and reverted on failure.
  setAiRequestArchived: (
    aiRequestId: string,
    archived: boolean
  ) => Promise<void>,
  // Delete a chat. Removed right away, the history is refreshed on failure.
  deleteAiRequest: (aiRequestId: string) => Promise<void>,
  updateAiRequest: (
    aiRequestId: string,
    updateFn: (previousAiRequest: ?AiRequest) => AiRequest
  ) => void,
  refreshAiRequest: (aiRequestId: string) => Promise<void>,
  isSendingAiRequest: (aiRequestId: string | null) => boolean,
  getLastSendError: (aiRequestId: string | null) => ?Error,
  setSendingAiRequest: (aiRequestId: string | null, isSending: boolean) => void,
  setLastSendError: (aiRequestId: string | null, lastSendError: ?Error) => void,
  forkingState: ?{| aiRequestId: string, messageId: string |},
  setForkingState: (?{| aiRequestId: string, messageId: string |}) => void,
|};

type AiRequestHistory = {|
  handleNavigateHistory: ({|
    direction: 'up' | 'down',
    currentText: string,
    onChangeText: (text: string) => void,
  |}) => void,
  resetNavigation: () => void,
|};

type AiRequestSendState = {|
  isSending: boolean,
  lastSendError: ?Error,
|};

type AiRequestsState = {|
  aiRequestSummaries: { [aiRequestId: string]: AiRequestSummary },
  // The next page of the recent chats, and of the chats of the opened game.
  nextPageUri: ?string,
  gameId: ?string,
  gameNextPageUri: ?string,
  aiRequests: { [aiRequestId: string]: AiRequest },
|};

const emptyAiRequestsState: AiRequestsState = {
  aiRequestSummaries: {},
  nextPageUri: null,
  gameId: null,
  gameNextPageUri: null,
  aiRequests: {},
};

const toAiRequestSummariesById = (
  aiRequestSummaries: Array<AiRequestSummary>
): { [aiRequestId: string]: AiRequestSummary } => {
  const aiRequestSummariesById: {
    [aiRequestId: string]: AiRequestSummary,
  } = {};
  aiRequestSummaries.forEach(aiRequestSummary => {
    aiRequestSummariesById[aiRequestSummary.id] = aiRequestSummary;
  });
  return aiRequestSummariesById;
};

export const useAiRequestsStorage = (): AiRequestStorage => {
  const { profile, getAuthorizationHeader } = React.useContext(
    AuthenticatedUserContext
  );

  const [state, setState] = React.useState<AiRequestsState>(
    emptyAiRequestsState
  );
  const [error, setError] = React.useState<Error | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const [aiRequestLoadingStates, setAiRequestLoadingStates] = React.useState<{
    [aiRequestId: string]: AiRequestLoadingState,
  }>({});
  const [
    aiRequestSummariesFilter,
    setAiRequestSummariesFilterState,
  ] = React.useState<AiRequestSummariesFilter>('active');
  const [forkingState, setForkingState] = React.useState<?{|
    aiRequestId: string,
    messageId: string,
  |}>(null);

  /**
   * Fetch the first pages of the recent chats and of the chats of the game (if
   * one is given), or the next page of one of them (`forceUri`).
   */
  const fetchAiRequestSummariesPages = React.useCallback(
    async ({
      filter,
      gameId,
      forceUri,
    }: {|
      filter: AiRequestSummariesFilter,
      gameId: ?string,
      forceUri?: {| list: 'recents' | 'game', uri: string |},
    |}) => {
      if (!profile) return;

      setIsLoading(true);
      setError(null);

      try {
        const [recentsPage, gamePage] = await Promise.all([
          forceUri && forceUri.list === 'game'
            ? null
            : getAiRequestSummaries(getAuthorizationHeader, {
                userId: profile.id,
                forceUri: forceUri ? forceUri.uri : null,
                filter,
              }),
          gameId && (!forceUri || forceUri.list === 'game')
            ? getAiRequestSummaries(getAuthorizationHeader, {
                userId: profile.id,
                forceUri: forceUri ? forceUri.uri : null,
                filter,
                gameId,
              })
            : null,
        ]);
        const fetchedSummaries = [
          ...(recentsPage ? recentsPage.aiRequestSummaries : []),
          ...(gamePage ? gamePage.aiRequestSummaries : []),
        ];
        setState(previousState => ({
          ...previousState,
          aiRequestSummaries: forceUri
            ? {
                // The summaries already known are the most up to date.
                ...toAiRequestSummariesById(fetchedSummaries),
                ...previousState.aiRequestSummaries,
              }
            : toAiRequestSummariesById(fetchedSummaries),
          nextPageUri: recentsPage
            ? recentsPage.nextPageUri
            : previousState.nextPageUri,
          gameNextPageUri: gamePage
            ? gamePage.nextPageUri
            : previousState.gameNextPageUri,
        }));
      } catch (err) {
        setError(err);
        console.error('Error fetching AI request summaries:', err);
      } finally {
        setIsLoading(false);
      }
    },
    [profile, getAuthorizationHeader]
  );
  const fetchAiRequestSummaries = React.useCallback(
    () =>
      fetchAiRequestSummariesPages({
        filter: aiRequestSummariesFilter,
        gameId: state.gameId,
      }),
    [fetchAiRequestSummariesPages, aiRequestSummariesFilter, state.gameId]
  );
  const setAiRequestSummariesFilter = React.useCallback(
    (filter: AiRequestSummariesFilter) => {
      setAiRequestSummariesFilterState(filter);
      fetchAiRequestSummariesPages({ filter, gameId: state.gameId });
    },
    [fetchAiRequestSummariesPages, state.gameId]
  );
  const setAiRequestSummariesGameId = React.useCallback(
    (gameId: ?string) => {
      if (gameId === state.gameId) return;
      setState(previousState => ({
        ...previousState,
        gameId,
        gameNextPageUri: null,
      }));
      if (gameId) {
        fetchAiRequestSummariesPages({
          filter: aiRequestSummariesFilter,
          gameId,
          forceUri: { list: 'game', uri: '/ai-request-summary' },
        });
      }
    },
    [fetchAiRequestSummariesPages, aiRequestSummariesFilter, state.gameId]
  );

  const onLoadMoreAiRequestSummaries = React.useCallback(
    async () => {
      if (!state.nextPageUri) return;
      await fetchAiRequestSummariesPages({
        filter: aiRequestSummariesFilter,
        gameId: state.gameId,
        forceUri: { list: 'recents', uri: state.nextPageUri },
      });
    },
    [
      fetchAiRequestSummariesPages,
      aiRequestSummariesFilter,
      state.gameId,
      state.nextPageUri,
    ]
  );
  const onLoadMoreGameAiRequestSummaries = React.useCallback(
    async () => {
      if (!state.gameNextPageUri) return;
      await fetchAiRequestSummariesPages({
        filter: aiRequestSummariesFilter,
        gameId: state.gameId,
        forceUri: { list: 'game', uri: state.gameNextPageUri },
      });
    },
    [
      fetchAiRequestSummariesPages,
      aiRequestSummariesFilter,
      state.gameId,
      state.gameNextPageUri,
    ]
  );

  const updateAiRequest = React.useCallback(
    (
      aiRequestId: string,
      updateFn: (previousAiRequest: ?AiRequest) => AiRequest
    ) => {
      setState(previousState => {
        const newAiRequest = updateFn(
          previousState.aiRequests[aiRequestId] || null
        );
        return {
          ...previousState,
          aiRequests: {
            ...previousState.aiRequests,
            [aiRequestId]: newAiRequest,
          },
          // The history shows the request as it is now (sub-agents are not
          // listed in the history).
          aiRequestSummaries: newAiRequest.parentAiRequestId
            ? previousState.aiRequestSummaries
            : {
                ...previousState.aiRequestSummaries,
                [aiRequestId]: getAiRequestSummary(newAiRequest),
              },
        };
      });
    },
    []
  );

  const refreshAiRequest = React.useCallback(
    async (aiRequestId: string): Promise<void> => {
      if (!profile) return;

      try {
        const updatedAiRequest = await getAiRequest(getAuthorizationHeader, {
          userId: profile.id,
          aiRequestId: aiRequestId,
        });
        updateAiRequest(updatedAiRequest.id, () => updatedAiRequest);
      } catch (error) {
        console.error(
          'Error while background refreshing AI request - ignoring:',
          error
        );
      }
    },
    [getAuthorizationHeader, profile, updateAiRequest]
  );

  /**
   * Load an AI request known only by its id (typically from its summary in the
   * history), so that it can be opened. The loading state is tracked per
   * request so that the UI can show the loading and offer to retry.
   *
   * A request left with work in progress (e.g. from a previous session) is
   * suspended before being stored: opening it never resumes this work.
   */
  const loadAiRequest = React.useCallback(
    async (aiRequestId: string): Promise<void> => {
      if (!profile) return;

      setAiRequestLoadingStates(previousStates => ({
        ...previousStates,
        [aiRequestId]: { isLoading: true, error: null },
      }));
      try {
        let aiRequest = await getAiRequest(getAuthorizationHeader, {
          userId: profile.id,
          aiRequestId,
        });
        if (aiRequestHasWorkInProgress(aiRequest, null)) {
          try {
            aiRequest = await apiSuspendAiRequest(getAuthorizationHeader, {
              userId: profile.id,
              aiRequestId,
            });
          } catch (error) {
            console.error(
              'Failed to suspend the AI request opened with work in progress - opening it as is:',
              error
            );
          }
        }
        updateAiRequest(aiRequestId, () => aiRequest);
        setAiRequestLoadingStates(
          ({ [aiRequestId]: _, ...otherStates }) => otherStates
        );
      } catch (error) {
        console.error('Error while loading AI request:', error);
        setAiRequestLoadingStates(previousStates => ({
          ...previousStates,
          [aiRequestId]: { isLoading: false, error },
        }));
      }
    },
    [getAuthorizationHeader, profile, updateAiRequest]
  );

  /**
   * Set the attributes the user can change on a request and on its summary,
   * when they are known.
   */
  const setUserAttributesInState = React.useCallback(
    (
      aiRequestId: string,
      attributes: {| title?: string | null, archivedAt?: string | null |}
    ) => {
      setState(previousState => {
        const aiRequest = previousState.aiRequests[aiRequestId];
        const aiRequestSummary = previousState.aiRequestSummaries[aiRequestId];
        return {
          ...previousState,
          aiRequests: aiRequest
            ? {
                ...previousState.aiRequests,
                [aiRequestId]: { ...aiRequest, ...attributes },
              }
            : previousState.aiRequests,
          aiRequestSummaries: aiRequestSummary
            ? {
                ...previousState.aiRequestSummaries,
                [aiRequestId]: { ...aiRequestSummary, ...attributes },
              }
            : previousState.aiRequestSummaries,
        };
      });
    },
    []
  );

  const renameAiRequest = React.useCallback(
    async (aiRequestId: string, title: string): Promise<void> => {
      if (!profile) return;
      const newTitle = title.trim() || null;
      const aiRequestSummary = state.aiRequestSummaries[aiRequestId];
      const previousTitle =
        (aiRequestSummary && aiRequestSummary.title) || null;
      if (previousTitle === newTitle) return;

      // Optimistic update: the new name is shown right away.
      setUserAttributesInState(aiRequestId, { title: newTitle });

      try {
        await retryIfFailed({ times: 2 }, () =>
          apiUpdateAiRequest(getAuthorizationHeader, {
            userId: profile.id,
            aiRequestId,
            title: newTitle,
          })
        );
      } catch (error) {
        console.error(
          'Error while renaming the AI request - reverting:',
          error
        );
        setUserAttributesInState(aiRequestId, { title: previousTitle });
      }
    },
    [
      getAuthorizationHeader,
      profile,
      state.aiRequestSummaries,
      setUserAttributesInState,
    ]
  );

  const setAiRequestArchived = React.useCallback(
    async (aiRequestId: string, archived: boolean): Promise<void> => {
      if (!profile) return;
      const aiRequestSummary = state.aiRequestSummaries[aiRequestId];
      const previousArchivedAt =
        (aiRequestSummary && aiRequestSummary.archivedAt) || null;
      if (!!previousArchivedAt === archived) return;

      // Optimistic update: the chat moves right away. The date is then the one
      // set by the API.
      setUserAttributesInState(aiRequestId, {
        archivedAt: archived ? new Date().toISOString() : null,
      });

      try {
        const updatedAiRequest = await retryIfFailed({ times: 2 }, () =>
          apiUpdateAiRequest(getAuthorizationHeader, {
            userId: profile.id,
            aiRequestId,
            archived,
          })
        );
        setUserAttributesInState(aiRequestId, {
          archivedAt: updatedAiRequest.archivedAt || null,
        });
      } catch (error) {
        console.error(
          'Error while archiving or restoring the AI request - reverting:',
          error
        );
        setUserAttributesInState(aiRequestId, {
          archivedAt: previousArchivedAt,
        });
      }
    },
    [
      getAuthorizationHeader,
      profile,
      state.aiRequestSummaries,
      setUserAttributesInState,
    ]
  );

  const deleteAiRequest = React.useCallback(
    async (aiRequestId: string): Promise<void> => {
      if (!profile) return;

      // Optimistic update: the chat disappears right away.
      setState(previousState => {
        const {
          [aiRequestId]: _deletedAiRequest,
          ...aiRequests
        } = previousState.aiRequests;
        const {
          [aiRequestId]: _deletedAiRequestSummary,
          ...aiRequestSummaries
        } = previousState.aiRequestSummaries;
        return { ...previousState, aiRequests, aiRequestSummaries };
      });

      try {
        await retryIfFailed({ times: 2 }, () =>
          apiDeleteAiRequest(getAuthorizationHeader, {
            userId: profile.id,
            aiRequestId,
          })
        );
      } catch (error) {
        console.error(
          'Error while deleting the AI request - refreshing the history:',
          error
        );
        fetchAiRequestSummaries();
      }
    },
    [getAuthorizationHeader, profile, fetchAiRequestSummaries]
  );

  React.useEffect(
    () => {
      // Reset AI requests when the user logs out.
      if (!profile) {
        setState(emptyAiRequestsState);
        setAiRequestLoadingStates({});
      }
    },
    [profile]
  );

  // Store send states in a ref so that isSendingAiRequest reads are
  // immediately consistent — even within the same async tick.
  // Without this, React 18 automatic batching would defer the state
  // update from setSendingAiRequest, causing guards (e.g. in
  // onSendMessage) to read stale data and potentially trigger
  // duplicate API calls.
  // forceUpdate() schedules a re-render so the UI stays in sync.
  const aiRequestSendStatesRef = React.useRef<{
    [string]: AiRequestSendState,
  }>({});
  const forceUpdateForSendStates = useForceUpdate();
  const isSendingAiRequest = React.useCallback(
    (aiRequestId: string | null) =>
      !!aiRequestSendStatesRef.current[aiRequestId || ''] &&
      aiRequestSendStatesRef.current[aiRequestId || ''].isSending,
    []
  );
  const getLastSendError = React.useCallback(
    (aiRequestId: string | null) =>
      (aiRequestSendStatesRef.current[aiRequestId || ''] &&
        aiRequestSendStatesRef.current[aiRequestId || ''].lastSendError) ||
      null,
    []
  );
  const setSendingAiRequest = React.useCallback(
    (aiRequestId: string | null, isSending: boolean) => {
      const aiRequestIdToSet: string = aiRequestId || '';
      aiRequestSendStatesRef.current = {
        ...aiRequestSendStatesRef.current,
        [aiRequestIdToSet]: {
          isSending,
          lastSendError: null,
        },
      };
      forceUpdateForSendStates();
    },
    [forceUpdateForSendStates]
  );
  const setLastSendError = React.useCallback(
    (aiRequestId: string | null, lastSendError: ?Error) => {
      const aiRequestIdToSet: string = aiRequestId || '';
      aiRequestSendStatesRef.current = {
        ...aiRequestSendStatesRef.current,
        [aiRequestIdToSet]: {
          isSending: false,
          lastSendError,
        },
      };
      forceUpdateForSendStates();
    },
    [forceUpdateForSendStates]
  );

  return {
    fetchAiRequestSummaries,
    onLoadMoreAiRequestSummaries,
    canLoadMore: !!state.nextPageUri,
    error,
    isLoading,
    aiRequestSummariesFilter,
    setAiRequestSummariesFilter,
    aiRequestSummariesGameId: state.gameId,
    setAiRequestSummariesGameId,
    onLoadMoreGameAiRequestSummaries,
    canLoadMoreGameAiRequestSummaries: !!state.gameNextPageUri,
    aiRequestSummaries: state.aiRequestSummaries,
    aiRequests: state.aiRequests,
    aiRequestLoadingStates,
    loadAiRequest,
    renameAiRequest,
    setAiRequestArchived,
    deleteAiRequest,
    updateAiRequest,
    refreshAiRequest,
    isSendingAiRequest,
    setSendingAiRequest,
    setLastSendError,
    getLastSendError,
    forkingState,
    setForkingState,
  };
};

export const useAiRequestHistory = (
  aiRequestStorage: AiRequestStorage
): AiRequestHistory => {
  const { aiRequestSummaries } = aiRequestStorage;
  const [historyIndex, setHistoryIndex] = React.useState<number>(-1);
  const [savedCurrentText, setSavedCurrentText] = React.useState<string>('');
  // The history browsed with the up/down arrows: the first message of each
  // conversation, from the oldest to the most recent.
  const requestsHistory = React.useMemo(
    () =>
      Object.keys(aiRequestSummaries)
        .map(aiRequestId => aiRequestSummaries[aiRequestId])
        .sort(
          (a, b) =>
            new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()
        )
        .map(({ firstUserMessage }) =>
          firstUserMessage ? getUserRequestText(firstUserMessage) : ''
        )
        .filter(text => text !== ''),
    [aiRequestSummaries]
  );

  const handleNavigateHistory = React.useCallback(
    ({
      direction,
      currentText,
      onChangeText,
    }: {
      direction: 'up' | 'down',
      currentText: string,
      onChangeText: (text: string) => void,
    }) => {
      if (direction === 'up') {
        // Save current text when starting navigation,
        // so we can restore it if going back to current.
        if (historyIndex === -1) {
          setSavedCurrentText(currentText);
        }

        const newIndex = historyIndex + 1;
        if (newIndex < requestsHistory.length) {
          setHistoryIndex(newIndex);
          const historicalText =
            requestsHistory[requestsHistory.length - 1 - newIndex];
          onChangeText(historicalText);
        }
      } else if (direction === 'down') {
        const newIndex = historyIndex - 1;

        if (newIndex === -1) {
          // We're at the end of the history. Restore the saved current text.
          setHistoryIndex(-1);
          onChangeText(savedCurrentText);
        } else if (newIndex >= 0) {
          setHistoryIndex(newIndex);
          const historicalText =
            requestsHistory[requestsHistory.length - 1 - newIndex];
          onChangeText(historicalText);
        }
      }
    },
    [historyIndex, requestsHistory, savedCurrentText]
  );

  const resetNavigation = React.useCallback(() => {
    setHistoryIndex(-1);
    setSavedCurrentText('');
  }, []);

  return {
    handleNavigateHistory,
    resetNavigation,
  };
};

export type ActiveSubAgent = {|
  parentAiRequestId: string,
  callId: string,
|};

type QueuedEditApproval = {|
  request: EditApprovalRequest,
  resolve: boolean => void,
|};

export type AiRequestContextState = {|
  aiRequestStorage: AiRequestStorage,
  aiRequestHistory: AiRequestHistory,
  editorFunctionCallResultsStorage: EditorFunctionCallResultsStorage,
  getAiSettings: () => AiSettings | null,
  isFetchingSuggestions: boolean,
  setIsFetchingSuggestions: (value: boolean) => void,
  /**
   * The inline "Apply this edit?" approval currently shown in the chat (auto-edit
   * off), or null. While non-null, the watch/polling loop is suspended.
   */
  pendingEditApproval: EditApprovalRequest | null,
  /**
   * Request an inline edit approval: shows the prompt and resolves to the user's
   * Apply (true) / Cancel (false) choice. Passed to the function-call processing.
   */
  requestEditApproval: (request: EditApprovalRequest) => Promise<boolean>,
  /** Resolve the current edit approval prompt (Apply: true, Cancel: false). */
  resolveEditApproval: (accepted: boolean) => void,
  selectedAiRequestId: string | null,
  setSelectedAiRequestId: (aiRequestId: string | null) => void,
  // True while the AI opens a project: its chat then stays on the request,
  // where a project opened by the user starts a new chat.
  isAiOpeningProjectRef: { current: boolean },
  selectedAiRequest: AiRequest | null,
  /**
   * The requests left by the user while they were working: they are still
   * watched, and their function calls are still run, like the selected one.
   */
  backgroundAiRequestIds: Array<string>,
  keepAiRequestInBackground: (aiRequestId: string) => void,
  /**
   * Returns the selected AI request and the ones kept in the background which
   * still have work in progress (server working, sub-agents running, or
   * function calls left to process), the selected one first.
   */
  getWorkingAiRequests: () => Array<AiRequest>,
  /**
   * Returns the first of the AI requests with work in progress. Works even
   * when the Ask AI editor is closed, since the request lives in this provider —
   * used to guard destructive actions (e.g. closing the project).
   */
  getWorkingAiRequest: () => AiRequest | null,
  /**
   * Suspend a running AI request. Safe to call from anywhere, including when the
   * Ask AI editor is not mounted.
   */
  suspendAiRequest: (aiRequestId: string) => Promise<void>,
  activeSubAgents: { [subAgentAiRequestId: string]: ActiveSubAgent },
  activateSubAgent: (
    subAgentAiRequestId: string,
    parentAiRequestId: string,
    callId: string
  ) => void,
|};

export const initialAiRequestContextState: AiRequestContextState = {
  aiRequestStorage: {
    fetchAiRequestSummaries: async () => {},
    onLoadMoreAiRequestSummaries: async () => {},
    canLoadMore: true,
    error: null,
    isLoading: false,
    aiRequestSummariesFilter: 'active',
    setAiRequestSummariesFilter: () => {},
    aiRequestSummariesGameId: null,
    setAiRequestSummariesGameId: () => {},
    onLoadMoreGameAiRequestSummaries: async () => {},
    canLoadMoreGameAiRequestSummaries: false,
    aiRequestSummaries: {},
    aiRequests: {},
    aiRequestLoadingStates: {},
    loadAiRequest: async () => {},
    renameAiRequest: async () => {},
    setAiRequestArchived: async () => {},
    deleteAiRequest: async () => {},
    updateAiRequest: () => {},
    refreshAiRequest: async () => {},
    isSendingAiRequest: () => false,
    getLastSendError: () => null,
    setSendingAiRequest: () => {},
    setLastSendError: () => {},
    forkingState: null,
    setForkingState: () => {},
  },
  aiRequestHistory: {
    handleNavigateHistory: ({ direction, currentText, onChangeText }) => {},
    resetNavigation: () => {},
  },
  editorFunctionCallResultsStorage: {
    getEditorFunctionCallResults: () => [],
    addEditorFunctionCallResults: () => [],
    clearEditorFunctionCallResults: () => {},
  },
  getAiSettings: () => null,
  isFetchingSuggestions: false,
  setIsFetchingSuggestions: () => {},
  pendingEditApproval: null,
  requestEditApproval: async () => false,
  resolveEditApproval: () => {},
  selectedAiRequestId: null,
  setSelectedAiRequestId: () => {},
  isAiOpeningProjectRef: { current: false },
  selectedAiRequest: null,
  backgroundAiRequestIds: [],
  keepAiRequestInBackground: () => {},
  getWorkingAiRequests: () => [],
  getWorkingAiRequest: () => null,
  suspendAiRequest: async () => {},
  activeSubAgents: {},
  activateSubAgent: () => {},
};
export const AiRequestContext: React.Context<AiRequestContextState> = React.createContext<AiRequestContextState>(
  initialAiRequestContextState
);

type AiRequestProviderProps = {|
  children: React.Node,
|};

// Merge an incremental fetch (only the messages from `outputFromMessageId` onward)
// back onto the cached request. When the response isn't an incremental slice
// of what we have (no cache, unknown id, or the backend returned the full
// output), we just use the fetched request as-is.
export const mergeIncrementalAiRequest = (
  previousAiRequest: ?AiRequest,
  fetchedAiRequest: AiRequest,
  outputFromMessageId: ?string
): AiRequest => {
  const fetchedOutput = fetchedAiRequest.output || [];
  const previousOutput = previousAiRequest && previousAiRequest.output;
  const isIncrementalSlice =
    !!outputFromMessageId &&
    !!previousOutput &&
    fetchedOutput.length > 0 &&
    fetchedOutput[0].messageId === outputFromMessageId;
  if (!isIncrementalSlice || !previousOutput) return fetchedAiRequest;

  const spliceIndex = previousOutput.findIndex(
    message => message.messageId === outputFromMessageId
  );
  if (spliceIndex === -1) return fetchedAiRequest;

  return {
    ...fetchedAiRequest,
    output: [...previousOutput.slice(0, spliceIndex), ...fetchedOutput],
  };
};

export const AiRequestProvider = ({
  children,
}: AiRequestProviderProps): React.MixedElement => {
  const editorFunctionCallResultsStorage = useEditorFunctionCallResultsStorage();
  const aiRequestStorage = useAiRequestsStorage();
  const aiRequestHistory = useAiRequestHistory(aiRequestStorage);

  const { profile, getAuthorizationHeader } = React.useContext(
    AuthenticatedUserContext
  );
  const isAiOpeningProjectRef = React.useRef<boolean>(false);
  const [selectedAiRequestId, setSelectedAiRequestId] = React.useState<
    string | null
  >(null);
  const {
    aiRequests,
    updateAiRequest,
    aiRequestLoadingStates,
    loadAiRequest,
  } = aiRequestStorage;
  const selectedAiRequest =
    (selectedAiRequestId && aiRequests[selectedAiRequestId]) || null;

  // A chat is selected as soon as the user opens it, even if only its summary
  // is known (from the history): load it then. A failed loading is kept as is
  // for the user to retry.
  React.useEffect(
    () => {
      if (!selectedAiRequestId || selectedAiRequest) return;
      const loadingState = aiRequestLoadingStates[selectedAiRequestId];
      if (loadingState && (loadingState.isLoading || loadingState.error))
        return;
      loadAiRequest(selectedAiRequestId);
    },
    [
      selectedAiRequestId,
      selectedAiRequest,
      aiRequestLoadingStates,
      loadAiRequest,
    ]
  );

  const [backgroundAiRequestIds, setBackgroundAiRequestIds] = React.useState<
    Array<string>
  >([]);
  // Also in a ref, to be read by the effects run when the selection changes.
  const backgroundAiRequestIdsRef = React.useRef<Array<string>>([]);
  const setBackgroundAiRequestIdsAndRef = React.useCallback(
    (aiRequestIds: Array<string>) => {
      backgroundAiRequestIdsRef.current = aiRequestIds;
      setBackgroundAiRequestIds(aiRequestIds);
    },
    []
  );
  const keepAiRequestInBackground = React.useCallback(
    (aiRequestId: string) => {
      if (backgroundAiRequestIdsRef.current.includes(aiRequestId)) return;
      setBackgroundAiRequestIdsAndRef([
        ...backgroundAiRequestIdsRef.current,
        aiRequestId,
      ]);
    },
    [setBackgroundAiRequestIdsAndRef]
  );
  React.useEffect(
    () => {
      // The selected request is watched as such.
      if (
        selectedAiRequestId &&
        backgroundAiRequestIdsRef.current.includes(selectedAiRequestId)
      )
        setBackgroundAiRequestIdsAndRef(
          backgroundAiRequestIdsRef.current.filter(
            aiRequestId => aiRequestId !== selectedAiRequestId
          )
        );
    },
    [selectedAiRequestId, setBackgroundAiRequestIdsAndRef]
  );
  const backgroundAiRequests = React.useMemo(
    () =>
      backgroundAiRequestIds
        .map(aiRequestId => aiRequests[aiRequestId])
        .filter(Boolean),
    [backgroundAiRequestIds, aiRequests]
  );
  const hasBackgroundAiRequestToWatch = backgroundAiRequests.some(
    aiRequestShouldBeWatched
  );

  React.useEffect(
    () => {
      // Nothing can be selected when logged out (the AI requests are reset).
      if (!profile) {
        setSelectedAiRequestId(null);
        setBackgroundAiRequestIdsAndRef([]);
      }
    },
    [profile, setBackgroundAiRequestIdsAndRef]
  );

  const [shouldWatchRequest, setShouldWatchRequest] = React.useState<boolean>(
    false
  );

  // Inline "Apply this edit?" approval shown in the chat when auto-edit is off
  // and the AI is about to modify the project. `requestEditApproval` (passed to
  // the function-call processing) stores the resolver and shows the prompt; the
  // chat's Apply/Cancel buttons call `resolveEditApproval`. It lives here, next
  // to the watch loop, so polling can be paused while the prompt is shown — the
  // backend is only waiting for the function call outputs we haven't sent yet,
  // so there is nothing new to poll for until the user answers.
  const [
    pendingEditApproval,
    setPendingEditApproval,
  ] = React.useState<EditApprovalRequest | null>(null);
  const editApprovalResolverRef = React.useRef<(boolean => void) | null>(null);
  // Sub-agents run in parallel (for example, one gameplay tester per
  // `run_tests` call) and each asks for its own approval: the ones arriving
  // while a prompt is shown wait for it to be answered.
  const queuedEditApprovalsRef = React.useRef<Array<QueuedEditApproval>>([]);
  const showEditApproval = React.useCallback(
    (queuedEditApproval: ?QueuedEditApproval) => {
      editApprovalResolverRef.current = queuedEditApproval
        ? queuedEditApproval.resolve
        : null;
      setPendingEditApproval(
        queuedEditApproval ? queuedEditApproval.request : null
      );
    },
    []
  );
  // Dismissing leaves the promises of the dismissed prompts unresolved: their
  // calls stay locked by the processing, as the request is being suspended.
  const dismissEditApprovals = React.useCallback(
    () => {
      queuedEditApprovalsRef.current = [];
      showEditApproval(null);
    },
    [showEditApproval]
  );
  const requestEditApproval = React.useCallback(
    (request: EditApprovalRequest): Promise<boolean> =>
      new Promise(resolve => {
        if (editApprovalResolverRef.current) {
          queuedEditApprovalsRef.current.push({ request, resolve });
          return;
        }
        showEditApproval({ request, resolve });
      }),
    [showEditApproval]
  );
  const resolveEditApproval = React.useCallback(
    (accepted: boolean) => {
      const resolver = editApprovalResolverRef.current;
      // A refusal suspends the whole flow (see `useProcessFunctionCalls`): the
      // other approvals waiting are not asked anymore.
      if (accepted) {
        showEditApproval(queuedEditApprovalsRef.current.shift());
      } else {
        dismissEditApprovals();
      }
      if (resolver) resolver(accepted);
    },
    [showEditApproval, dismissEditApprovals]
  );
  const [
    isFetchingSuggestions,
    setIsFetchingSuggestions,
  ] = React.useState<boolean>(false);
  const lastFullFetchTimeRef = React.useRef<number>(0);

  // Every status change (new tool call to run, agent finished/errored,
  // sub-agent launched...) is caught by polling for status changes, which
  // then fetches the latest messages of an AiRequest. Still do a fetch
  // manually once in a while as a fail-safe.
  const fullFetchIntervalInMs = 7000;

  // The selected AI request and its active sub-agents are watched together by a
  // single polling loop defined further below (see `onWatch`), so that a parent
  // request and all its sub-agents are status-polled in one batched request per
  // tick instead of one request per entity. The interval is adaptive (see
  // useAdaptivePollingInterval): fast while the agent produces output, backing
  // off during idle waits to cut polling requests.
  const baseWatchPollingIntervalInMs =
    (selectedAiRequest &&
      selectedAiRequest.toolOptions &&
      selectedAiRequest.toolOptions.watchPollingIntervalInMs) ||
    1400;
  const {
    intervalInMs: currentWatchPollingIntervalInMs,
    reportTick: reportWatchPollingTick,
    resetToBase: resetWatchPollingInterval,
  } = useAdaptivePollingInterval({
    baseIntervalInMs: baseWatchPollingIntervalInMs,
    maxIntervalInMs: Math.max(baseWatchPollingIntervalInMs, 5000),
  });

  // Reset to the fast interval when a new request becomes watched or changes, so
  // the first updates are picked up quickly. These deps are stable during polling.
  React.useEffect(
    () => {
      resetWatchPollingInterval();
    },
    [selectedAiRequestId, shouldWatchRequest, resetWatchPollingInterval]
  );

  React.useEffect(
    () => {
      if (
        selectedAiRequestId &&
        selectedAiRequest &&
        aiRequestShouldBeWatched(selectedAiRequest)
      ) {
        setShouldWatchRequest(true);
      } else {
        setShouldWatchRequest(false);
      }

      return () => {
        setShouldWatchRequest(false);
      };
    },
    [selectedAiRequestId, selectedAiRequest]
  );

  // --- Sub-agent tracking & polling ---
  // Use a ref-backed map for immediate consistency (same pattern as send states).
  const activeSubAgentsRef = React.useRef<{
    [subAgentAiRequestId: string]: ActiveSubAgent,
  }>({});
  const forceUpdateForSubAgents = useForceUpdate();

  const activateSubAgent = React.useCallback(
    (
      subAgentAiRequestId: string,
      parentAiRequestId: string,
      callId: string
    ) => {
      if (activeSubAgentsRef.current[subAgentAiRequestId]) return;
      activeSubAgentsRef.current = {
        ...activeSubAgentsRef.current,
        [subAgentAiRequestId]: { parentAiRequestId, callId },
      };
      forceUpdateForSubAgents();
    },
    [forceUpdateForSubAgents]
  );

  const subAgentLastFullFetchTimeRef = React.useRef<{
    [subAgentAiRequestId: string]: number,
  }>({});

  const removeSubAgent = React.useCallback(
    (subAgentAiRequestId: string) => {
      delete subAgentLastFullFetchTimeRef.current[subAgentAiRequestId];
      const { [subAgentAiRequestId]: _, ...rest } = activeSubAgentsRef.current;
      activeSubAgentsRef.current = rest;
      forceUpdateForSubAgents();
    },
    [forceUpdateForSubAgents]
  );

  const removeSubAgentsOfRequest = React.useCallback(
    (aiRequestId: string): Array<string> => {
      const subAgents = activeSubAgentsRef.current;
      const subAgentIds = Object.keys(subAgents).filter(
        id => subAgents[id].parentAiRequestId === aiRequestId
      );
      if (subAgentIds.length > 0) {
        subAgentIds.forEach(id => {
          delete subAgentLastFullFetchTimeRef.current[id];
        });
        const remaining = { ...activeSubAgentsRef.current };
        subAgentIds.forEach(id => delete remaining[id]);
        activeSubAgentsRef.current = remaining;
        forceUpdateForSubAgents();
      }

      return subAgentIds;
    },
    [forceUpdateForSubAgents]
  );

  const hasActiveSubAgents = Object.keys(activeSubAgentsRef.current).length > 0;

  /**
   * Remove a sub-agent only when the parent AI request has received a
   * function_call_output for the sub-agent's call. Until that point the
   * sub-agent must stay active (its own function calls can be processed by the editor).
   */
  const removeSubAgentIfDone = React.useCallback(
    (subAgentId: string) => {
      const subAgentInfo = activeSubAgentsRef.current[subAgentId];
      if (!subAgentInfo) return;

      const parentRequest = aiRequests[subAgentInfo.parentAiRequestId];
      if (!parentRequest) return;

      const parentOutput = parentRequest.output || [];
      const hasOutputForSubAgent = parentOutput.some(
        message =>
          message.type === 'function_call_output' &&
          message.call_id === subAgentInfo.callId
      );

      if (hasOutputForSubAgent) {
        removeSubAgent(subAgentId);
        console.info(
          `Removed sub-agent #${subAgentId} of parent #${
            subAgentInfo.parentAiRequestId
          } as done.`
        );
      }
    },
    [aiRequests, removeSubAgent]
  );

  // Watch loop for the selected AI request and all its active
  // sub-agents.
  // All the status-only checks for a given tick are batched
  // into a single request instead of one request per entity.
  const onWatch = async () => {
    if (!profile) return;
    const now = Date.now();

    // Set to true whenever this tick observes activity (a status change or new
    // messages). Used at the end of the tick to drive the adaptive interval.
    let sawChangeThisTick = false;

    const clearFetchingSuggestionsIfDone = (aiRequest: AiRequest) => {
      if (!isFetchingSuggestions) return;
      const output = aiRequest.output || [];
      const lastMessage = output.length > 0 ? output[output.length - 1] : null;
      const hasSuggestions =
        lastMessage &&
        ((lastMessage.type === 'message' && lastMessage.role === 'assistant') ||
          lastMessage.type === 'function_call_output') &&
        lastMessage.suggestions;
      if (aiRequest.status === 'ready' || hasSuggestions) {
        setIsFetchingSuggestions(false);
      }
    };

    const subAgentIds = Object.keys(activeSubAgentsRef.current);
    const subAgentIdSet = new Set(subAgentIds);

    const doFullFetch = async (aiRequestId: string) => {
      const isSubAgent = subAgentIdSet.has(aiRequestId);
      if (aiRequestId === selectedAiRequestId) {
        lastFullFetchTimeRef.current = now;
      } else {
        subAgentLastFullFetchTimeRef.current[aiRequestId] = now;
      }
      // Only fetch the messages we don't have yet: ask for everything from the
      // last message we already have onward (re-fetched so its in-place
      // updates, like suggestions, are picked up).
      const previousAiRequest = aiRequests[aiRequestId];
      const currentOutput = (previousAiRequest || {}).output;
      const lastMessage =
        currentOutput && currentOutput.length > 0
          ? currentOutput[currentOutput.length - 1]
          : null;
      const outputFromMessageId =
        (lastMessage && lastMessage.messageId) || undefined;
      const fetchedAiRequest = await retryIfFailed({ times: 2 }, () =>
        getAiRequest(getAuthorizationHeader, {
          userId: profile.id,
          aiRequestId,
          outputFromMessageId,
        })
      );
      // Drive the adaptive polling interval: fast while there is activity.
      if (aiRequestPollSawActivity(previousAiRequest, fetchedAiRequest)) {
        sawChangeThisTick = true;
      }
      updateAiRequest(aiRequestId, previousAiRequestToMerge =>
        mergeIncrementalAiRequest(
          previousAiRequestToMerge,
          fetchedAiRequest,
          outputFromMessageId
        )
      );
      if (isSubAgent) {
        if (
          fetchedAiRequest.status === 'ready' ||
          fetchedAiRequest.status === 'error'
        ) {
          removeSubAgentIfDone(aiRequestId);
        }
      } else if (aiRequestId === selectedAiRequestId) {
        clearFetchingSuggestionsIfDone(fetchedAiRequest);
      }
    };

    // Decide, per watched entity, whether it is due for a full fetch or only a
    // status check this tick.
    const fullFetchPromises: Array<Promise<void>> = [];
    const statusOnlyIds: Array<string> = [];

    const watchParent =
      !!selectedAiRequestId &&
      !!selectedAiRequest &&
      aiRequestShouldBeWatched(selectedAiRequest);
    if (watchParent && selectedAiRequestId) {
      if (now - lastFullFetchTimeRef.current >= fullFetchIntervalInMs) {
        fullFetchPromises.push(doFullFetch(selectedAiRequestId));
      } else {
        statusOnlyIds.push(selectedAiRequestId);
      }
    }
    // The requests kept in the background are watched like the sub-agents.
    const backgroundAiRequestIdsToWatch = backgroundAiRequests
      .filter(aiRequestShouldBeWatched)
      .map(aiRequest => aiRequest.id);
    for (const subAgentId of [
      ...backgroundAiRequestIdsToWatch,
      ...subAgentIds,
    ]) {
      const lastFullFetch =
        subAgentLastFullFetchTimeRef.current[subAgentId] || 0;
      if (now - lastFullFetch >= fullFetchIntervalInMs) {
        fullFetchPromises.push(doFullFetch(subAgentId));
      } else {
        statusOnlyIds.push(subAgentId);
      }
    }

    // Batch all status-only checks into a single request. For any entity whose
    // status changed, do a full fetch immediately to pick up the new messages.
    const statusOnlyPromise = (async () => {
      if (statusOnlyIds.length === 0) return;
      const statuses = await getAiRequestStatuses(getAuthorizationHeader, {
        userId: profile.id,
        aiRequestIds: statusOnlyIds,
      });
      const statusById: Map<string, GenerationStatus> = new Map(
        statuses.map(({ id, status }) => [id, status])
      );
      await Promise.all(
        statusOnlyIds.map(async aiRequestId => {
          const newStatus = statusById.get(aiRequestId);
          // Missing from the response (not found / not visible): leave as-is.
          if (newStatus === undefined) return;
          const currentRequest = aiRequests[aiRequestId];
          // Only status-polled entities are already in storage; if not, a full
          // fetch will populate it on a later tick. Nothing to merge into here.
          if (!currentRequest) return;
          if (newStatus !== currentRequest.status) {
            // Status changed — full fetch immediately to pick up new messages.
            sawChangeThisTick = true;
            await doFullFetch(aiRequestId);
          } else {
            updateAiRequest(aiRequestId, prevRequest => ({
              ...(prevRequest || currentRequest),
              status: newStatus,
            }));
          }
        })
      );
    })();

    try {
      await Promise.all([...fullFetchPromises, statusOnlyPromise]);
    } catch (error) {
      console.warn(
        'Error while watching AI requests. Ignoring and will retry on the next interval.',
        error
      );
    }

    // Adapt the polling interval based on whether this tick saw any activity.
    reportWatchPollingTick(sawChangeThisTick);
  };

  // Kept in a ref so the visibility effect below can run the latest watch
  // loop without re-registering a listener on every render.
  const onWatchRef = React.useRef(onWatch);
  onWatchRef.current = onWatch;

  // A request kept in the background does not wait for the edit approval
  // shown in the selected chat.
  const isWatching =
    ((shouldWatchRequest || hasActiveSubAgents) && !pendingEditApproval) ||
    hasBackgroundAiRequestToWatch;

  useInterval(
    () => {
      onWatch();
    },
    isWatching ? currentWatchPollingIntervalInMs : null
  );

  // Catch up immediately when the user comes back to the editor. While the
  // page is hidden, the browser throttles the watch loop (down to one wake
  // up per minute after a few minutes in the background), and the adaptive
  // interval has had every reason to back off to its maximum: without this,
  // returning to the editor would show a stale conversation for seconds.
  usePageBecameVisible(() => {
    if (!isWatching) return;
    resetWatchPollingInterval();
    // Force the next tick to be a full fetch, so the messages produced
    // while the editor was in the background are all picked up at once.
    lastFullFetchTimeRef.current = 0;
    onWatchRef.current();
  });

  // Clear sub-agents when the parent request is suspended.
  React.useEffect(
    () => {
      [selectedAiRequest, ...backgroundAiRequests].forEach(aiRequest => {
        if (!aiRequest || aiRequest.status !== 'suspended') return;
        const subAgentIds = removeSubAgentsOfRequest(aiRequest.id);
        if (subAgentIds.length > 0) {
          console.info(
            `Removed ${subAgentIds.length} sub-agents of parent #${
              aiRequest.id
            } as suspended.`
          );
        }
      });
    },
    [selectedAiRequest, backgroundAiRequests, removeSubAgentsOfRequest]
  );
  // Clear sub-agents when the selected AI request is changed.
  React.useEffect(
    () => {
      if (!selectedAiRequestId) return;
      return () => {
        // Its sub-agents go on with a request kept in the background.
        if (backgroundAiRequestIdsRef.current.includes(selectedAiRequestId))
          return;
        const subAgentIds = removeSubAgentsOfRequest(selectedAiRequestId);
        if (subAgentIds.length > 0) {
          console.info(
            `Removed ${
              subAgentIds.length
            } sub-agents of parent #${selectedAiRequestId} as selected AI request changed.`
          );
        }
      };
    },
    [selectedAiRequestId, removeSubAgentsOfRequest]
  );

  const environment = Window.isDev() ? 'staging' : 'live';
  const getAiSettings = useAsyncLazyMemo(
    React.useCallback(
      async (): Promise<AiSettings | null> => {
        try {
          const aiSettings = await retryIfFailed({ times: 2 }, () =>
            fetchAiSettings({
              environment,
            })
          );

          return aiSettings;
        } catch (error) {
          console.error('Error while fetching AI settings:', error);
          return null;
        }
      },
      [environment]
    )
  );

  React.useEffect(
    () => {
      const timeoutId = setTimeout(() => {
        getAiSettings();
      }, AI_SETTINGS_FETCH_TIMEOUT);
      return () => clearTimeout(timeoutId);
    },
    [getAiSettings]
  );

  const activeSubAgents = activeSubAgentsRef.current;

  const {
    getEditorFunctionCallResults,
    clearEditorFunctionCallResults,
  } = editorFunctionCallResultsStorage;

  const getWorkingAiRequests = React.useCallback(
    (): Array<AiRequest> =>
      [selectedAiRequest, ...backgroundAiRequests]
        .filter(Boolean)
        .filter(aiRequest =>
          aiRequestHasWorkInProgress(
            aiRequest,
            getEditorFunctionCallResults(aiRequest.id) || []
          )
        ),
    [selectedAiRequest, backgroundAiRequests, getEditorFunctionCallResults]
  );
  const getWorkingAiRequest = React.useCallback(
    (): AiRequest | null => getWorkingAiRequests()[0] || null,
    [getWorkingAiRequests]
  );

  // Keep the app running at full speed while the AI is working, even if the
  // user goes to another tab or covers the window: the whole agent loop
  // (polling for the next turn, running the editor functions, sending their
  // results back) lives in this page, so a throttled or frozen page means a
  // paused AI request.
  useKeepPageActive(!!getWorkingAiRequest());

  const suspendAiRequest = React.useCallback(
    async (aiRequestId: string): Promise<void> => {
      if (!profile) return;
      dismissEditApprovals();

      // Optimistic update: mark as suspended locally immediately so any in-flight
      // async code sees the suspended status on the next render.
      const currentRequest = aiRequests[aiRequestId];
      if (currentRequest) {
        updateAiRequest(aiRequestId, () => ({
          ...currentRequest,
          status: 'suspended',
        }));
        clearEditorFunctionCallResults(aiRequestId);
      }

      const suspendedRequest = await apiSuspendAiRequest(
        getAuthorizationHeader,
        {
          userId: profile.id,
          aiRequestId,
        }
      );
      updateAiRequest(suspendedRequest.id, () => suspendedRequest);
    },
    [
      profile,
      dismissEditApprovals,
      aiRequests,
      getAuthorizationHeader,
      updateAiRequest,
      clearEditorFunctionCallResults,
    ]
  );

  const state = React.useMemo(
    (): AiRequestContextState => ({
      aiRequestStorage,
      aiRequestHistory,
      editorFunctionCallResultsStorage,
      getAiSettings,
      isFetchingSuggestions,
      setIsFetchingSuggestions,
      pendingEditApproval,
      requestEditApproval,
      resolveEditApproval,
      selectedAiRequestId,
      setSelectedAiRequestId,
      isAiOpeningProjectRef,
      selectedAiRequest,
      backgroundAiRequestIds,
      keepAiRequestInBackground,
      getWorkingAiRequests,
      getWorkingAiRequest,
      suspendAiRequest,
      activeSubAgents,
      activateSubAgent,
    }),
    [
      aiRequestStorage,
      aiRequestHistory,
      editorFunctionCallResultsStorage,
      getAiSettings,
      isFetchingSuggestions,
      setIsFetchingSuggestions,
      pendingEditApproval,
      requestEditApproval,
      resolveEditApproval,
      selectedAiRequestId,
      setSelectedAiRequestId,
      isAiOpeningProjectRef,
      selectedAiRequest,
      backgroundAiRequestIds,
      keepAiRequestInBackground,
      getWorkingAiRequests,
      getWorkingAiRequest,
      suspendAiRequest,
      activeSubAgents,
      activateSubAgent,
    ]
  );

  return (
    <AiRequestContext.Provider value={state}>
      {children}
    </AiRequestContext.Provider>
  );
};
