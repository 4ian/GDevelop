// @flow

import * as React from 'react';
import LeaderboardContext from './LeaderboardContext';
import {
  type Leaderboard,
  type LeaderboardSortOption,
  type LeaderboardEntry,
  type LeaderboardPeriod,
  type LeaderboardUpdatePayload,
  createLeaderboard as doCreateLeaderboard,
  updateLeaderboard as doUpdateLeaderboard,
  resetLeaderboard as doResetLeaderboard,
  deleteLeaderboardEntry as doDeleteLeaderboardEntry,
  deleteLeaderboard as doDeleteLeaderboard,
  listLeaderboardEntries,
  listLeaderboardPeriods,
  listGameActiveLeaderboards,
} from '../Utils/GDevelopServices/Play';
import AuthenticatedUserContext from '../Profile/AuthenticatedUserContext';
import { useInterval } from '../Utils/UseInterval';

type Props = {| gameId: string, children: React.Node |};

const pageSize = 10;

const shouldDisplayOnlyBestEntries = (leaderboard: Leaderboard) =>
  leaderboard.playerUnicityDisplayChoice === 'PREFER_UNIQUE';

type ReducerState = {|
  currentLeaderboardId: ?string,
  currentLeaderboard: ?Leaderboard,
  leaderboardsByIds: ?{| [string]: Leaderboard |},
  displayOnlyBestEntry: boolean,
  entries: ?Array<LeaderboardEntry>,
  mapPageIndexToUri: {| [number]: string |},
  pageIndex: number,
|};

type ReducerAction =
  | {| type: 'SET_LEADERBOARDS', payload: ?Array<Leaderboard> |}
  | {| type: 'SET_ENTRIES', payload: ?Array<LeaderboardEntry> |}
  | {| type: 'SET_NEXT_PAGE_URI', payload: string |}
  | {| type: 'SELECT_LEADERBOARD', payload: string |}
  | {| type: 'SET_PAGE_INDEX', payload: number |}
  | {| type: 'PURGE_NAVIGATION' |}
  | {| type: 'CHANGE_DISPLAY_ONLY_BEST_ENTRY', payload: boolean |}
  | {| type: 'UPDATE_OR_CREATE_LEADERBOARD', payload: Leaderboard |}
  | {| type: 'REMOVE_LEADERBOARD', payload: string |};

const reducer = (state: ReducerState, action: ReducerAction): ReducerState => {
  switch (action.type) {
    case 'SET_LEADERBOARDS':
      const leaderboards = action.payload;
      if (!leaderboards)
        return {
          ...state,
          leaderboardsByIds: null,
          currentLeaderboardId: null,
          currentLeaderboard: null,
        };

      const leaderboardsByIds = leaderboards.reduce((acc, leaderboard) => {
        // $FlowFixMe[prop-missing]
        acc[leaderboard.id] = leaderboard;
        return acc;
      }, {});
      const shouldDefineCurrentLeaderboardIfNoneSelected =
        !state.currentLeaderboard && leaderboards && leaderboards.length > 0;
      const primaryLeaderboard = leaderboards.find(
        leaderboard => leaderboard.primary
      );
      const currentLeaderboardUpdated = state.currentLeaderboard
        ? // $FlowFixMe[invalid-computed-prop]
          leaderboardsByIds[state.currentLeaderboard.id]
        : undefined;
      const fallBackLeaderboard =
        currentLeaderboardUpdated || state.currentLeaderboard;
      const newCurrentLeaderboard = shouldDefineCurrentLeaderboardIfNoneSelected
        ? primaryLeaderboard || leaderboards[0]
        : fallBackLeaderboard;
      return {
        ...state,
        leaderboardsByIds,
        displayOnlyBestEntry: newCurrentLeaderboard
          ? shouldDisplayOnlyBestEntries(newCurrentLeaderboard)
          : false,
        currentLeaderboardId: newCurrentLeaderboard
          ? newCurrentLeaderboard.id
          : null,
        currentLeaderboard: newCurrentLeaderboard,
      };
    case 'SET_ENTRIES':
      return {
        ...state,
        entries: action.payload,
      };
    case 'PURGE_NAVIGATION':
      return {
        ...state,
        entries: null,
        pageIndex: 0,
        mapPageIndexToUri: {},
      };
    case 'SET_NEXT_PAGE_URI':
      const nextPageIndex = state.pageIndex + 1;
      return {
        ...state,
        mapPageIndexToUri: {
          ...state.mapPageIndexToUri,
          [nextPageIndex]: action.payload,
        },
      };
    case 'SET_PAGE_INDEX':
      return {
        ...state,
        pageIndex: action.payload,
      };
    case 'SELECT_LEADERBOARD':
      if (!state.leaderboardsByIds) return state;
      const leaderboard = state.leaderboardsByIds[action.payload];
      return {
        ...state,
        displayOnlyBestEntry: shouldDisplayOnlyBestEntries(leaderboard),
        currentLeaderboardId: leaderboard.id,
        currentLeaderboard: leaderboard,
      };
    case 'CHANGE_DISPLAY_ONLY_BEST_ENTRY':
      return {
        ...state,
        displayOnlyBestEntry: action.payload,
      };
    case 'UPDATE_OR_CREATE_LEADERBOARD':
      const leaderboardsByIdsWithUpdatedPrimaryFlags = {};
      if (state.leaderboardsByIds) {
        Object.entries(state.leaderboardsByIds).forEach(
          ([leaderboardId, leaderboard]) => {
            // $FlowFixMe[prop-missing]
            leaderboardsByIdsWithUpdatedPrimaryFlags[leaderboardId] = {
              ...leaderboard,
              // $FlowFixMe[incompatible-type]: known error where Flow returns mixed for object value https://github.com/facebook/flow/issues/2221
              primary: action.payload.primary ? undefined : leaderboard.primary,
            };
          }
        );
      }
      // $FlowFixMe[prop-missing]
      leaderboardsByIdsWithUpdatedPrimaryFlags[action.payload.id] =
        action.payload;

      return {
        ...state,
        displayOnlyBestEntry: shouldDisplayOnlyBestEntries(action.payload),
        leaderboardsByIds: leaderboardsByIdsWithUpdatedPrimaryFlags,
        currentLeaderboardId: action.payload.id,
        currentLeaderboard: action.payload,
      };
    case 'REMOVE_LEADERBOARD':
      const newLeaderboardsByIds = { ...state.leaderboardsByIds };
      // $FlowFixMe[prop-missing]
      delete newLeaderboardsByIds[action.payload];
      const leaderboardsIds = Object.keys(newLeaderboardsByIds);
      if (leaderboardsIds.length === 0) {
        return {
          ...state,
          displayOnlyBestEntry: false,
          leaderboardsByIds: newLeaderboardsByIds,
          currentLeaderboard: null,
          currentLeaderboardId: null,
        };
      }
      return {
        ...state,
        displayOnlyBestEntry: shouldDisplayOnlyBestEntries(
          // $FlowFixMe[invalid-computed-prop]
          newLeaderboardsByIds[leaderboardsIds[0]]
        ),
        leaderboardsByIds: newLeaderboardsByIds,
        // $FlowFixMe[invalid-computed-prop]
        currentLeaderboard: newLeaderboardsByIds[leaderboardsIds[0]],
        currentLeaderboardId: leaderboardsIds[0],
      };
    default: {
      return { ...state };
    }
  }
};

const LeaderboardProvider = ({ gameId, children }: Props): React.Node => {
  const authenticatedUser = React.useContext(AuthenticatedUserContext);
  // Ensure that only one request for leaderboards list is sent at the same time.
  const isListingLeaderboards = React.useRef(false);
  const { getAuthorizationHeader, profile } = authenticatedUser;

  const [
    {
      currentLeaderboardId,
      currentLeaderboard,
      leaderboardsByIds,
      displayOnlyBestEntry,
      entries,
      mapPageIndexToUri,
      pageIndex,
    },
    dispatch,
  ] = React.useReducer<ReducerState, ReducerAction>(reducer, {
    currentLeaderboardId: null,
    currentLeaderboard: null,
    leaderboardsByIds: null,
    displayOnlyBestEntry: false,
    entries: null,
    mapPageIndexToUri: {},
    pageIndex: 0,
  });

  const [periods, setPeriods] = React.useState<?Array<LeaderboardPeriod>>(null);
  const [selectedPeriodId, selectPeriod] = React.useState<?string>(null);
  // The periods kept while they are listed again can be the ones of the
  // leaderboard selected before.
  const currentLeaderboardPeriods = periods
    ? periods.filter(period => period.leaderboardId === currentLeaderboardId)
    : null;
  const selectedPastPeriodId =
    currentLeaderboardPeriods &&
    currentLeaderboardPeriods.some(
      period => period.id === selectedPeriodId && !!period.endDatetime
    )
      ? selectedPeriodId
      : null;

  const listLeaderboards = React.useCallback(
    async (options: ?{ shouldClearBeforeFetching?: boolean }) => {
      if (!profile) return;
      if (!isListingLeaderboards.current) {
        isListingLeaderboards.current = true;
        try {
          if (options && options.shouldClearBeforeFetching)
            dispatch({ type: 'SET_LEADERBOARDS', payload: null });
          const fetchedLeaderboards = await listGameActiveLeaderboards(
            getAuthorizationHeader,
            profile.id,
            gameId
          );
          if (!fetchedLeaderboards) return;
          fetchedLeaderboards.sort((a, b) => a.name.localeCompare(b.name));
          dispatch({
            type: 'SET_LEADERBOARDS',
            payload: fetchedLeaderboards,
          });
        } finally {
          isListingLeaderboards.current = false;
        }
      }
    },
    [gameId, getAuthorizationHeader, profile]
  );

  const createLeaderboard = React.useCallback(
    async (creationPayload: {|
      name: string,
      sort: LeaderboardSortOption,
    |}) => {
      dispatch({ type: 'SET_ENTRIES', payload: null });
      const newLeaderboard = await doCreateLeaderboard(
        authenticatedUser,
        gameId,
        creationPayload
      );
      if (!newLeaderboard) return;

      dispatch({
        type: 'UPDATE_OR_CREATE_LEADERBOARD',
        payload: newLeaderboard,
      });
    },
    [gameId, authenticatedUser]
  );

  const fetchEntries = React.useCallback(
    async (options?: {| uri?: ?string |}) => {
      if (!currentLeaderboardId) return;

      const uriToUse = options && options.uri ? options.uri : null;

      dispatch({ type: 'SET_ENTRIES', payload: null });
      const data = await listLeaderboardEntries(gameId, currentLeaderboardId, {
        pageSize,
        onlyBestEntry: displayOnlyBestEntry,
        forceUri: uriToUse,
        periodId: selectedPastPeriodId,
      });
      if (!data) return;
      const fetchedEntries: LeaderboardEntry[] = data.entries;

      if (data.nextPageUri) {
        dispatch({ type: 'SET_NEXT_PAGE_URI', payload: data.nextPageUri });
      }

      dispatch({ type: 'SET_ENTRIES', payload: fetchedEntries });
    },
    [currentLeaderboardId, displayOnlyBestEntry, gameId, selectedPastPeriodId]
  );

  const selectLeaderboard = React.useCallback((leaderboardId: string) => {
    dispatch({ type: 'SELECT_LEADERBOARD', payload: leaderboardId });
  }, []);

  const setDisplayOnlyBestEntry = React.useCallback((newValue: boolean) => {
    dispatch({ type: 'CHANGE_DISPLAY_ONLY_BEST_ENTRY', payload: newValue });
  }, []);

  const updateLeaderboard = async (attributes: LeaderboardUpdatePayload) => {
    if (!currentLeaderboardId) return;
    if (attributes.sort) dispatch({ type: 'PURGE_NAVIGATION' }); // When changing playerUnicityDisplayChoice, it will change the displayOnlyBestEntry state variable, which will purge navigation.
    const updatedLeaderboard = await doUpdateLeaderboard(
      authenticatedUser,
      gameId,
      currentLeaderboardId,
      attributes
    );
    if (!updatedLeaderboard) return;

    dispatch({
      type: 'UPDATE_OR_CREATE_LEADERBOARD',
      payload: updatedLeaderboard,
    });

    if (attributes.sort) await fetchEntries();
  };

  const resetLeaderboard = async () => {
    if (!currentLeaderboardId) return;
    dispatch({ type: 'PURGE_NAVIGATION' });
    const updatedLeaderboard = await doResetLeaderboard(
      authenticatedUser,
      gameId,
      currentLeaderboardId
    );
    if (!updatedLeaderboard) return;

    dispatch({
      type: 'UPDATE_OR_CREATE_LEADERBOARD',
      payload: updatedLeaderboard,
    });
    fetchEntries();
  };

  const deleteLeaderboard = async () => {
    if (!currentLeaderboardId || !leaderboardsByIds) return;
    dispatch({ type: 'PURGE_NAVIGATION' });
    await doDeleteLeaderboard(authenticatedUser, gameId, currentLeaderboardId);
    dispatch({ type: 'REMOVE_LEADERBOARD', payload: currentLeaderboardId });
  };

  const deleteLeaderboardEntry = async (entryId: string) => {
    if (!currentLeaderboardId) return;
    await doDeleteLeaderboardEntry(
      authenticatedUser,
      gameId,
      currentLeaderboardId,
      entryId
    );
    fetchEntries({ uri: pageIndex > 0 ? mapPageIndexToUri[pageIndex] : null });
  };

  // --- Navigation ---

  const navigateToNextPage = React.useCallback(
    async () => {
      const nextPageUri = mapPageIndexToUri[pageIndex + 1];
      if (!nextPageUri) return;
      dispatch({ type: 'SET_PAGE_INDEX', payload: pageIndex + 1 });
      await fetchEntries({ uri: nextPageUri });
    },
    [fetchEntries, mapPageIndexToUri, pageIndex]
  );

  const navigateToPreviousPage = React.useCallback(
    async () => {
      if (pageIndex === 1) {
        dispatch({ type: 'SET_PAGE_INDEX', payload: 0 });
        await fetchEntries();
      } else {
        const previousPageUri = mapPageIndexToUri[pageIndex - 1];
        if (!previousPageUri) return;
        dispatch({ type: 'SET_PAGE_INDEX', payload: pageIndex - 1 });
        await fetchEntries({ uri: previousPageUri });
      }
    },
    [fetchEntries, mapPageIndexToUri, pageIndex]
  );

  const navigateToFirstPage = React.useCallback(
    async () => {
      dispatch({ type: 'SET_PAGE_INDEX', payload: 0 });
      await fetchEntries();
    },
    [fetchEntries]
  );

  // --- Effects ---

  React.useEffect(
    () => {
      dispatch({ type: 'SET_LEADERBOARDS', payload: null });
      dispatch({ type: 'PURGE_NAVIGATION' });
    },
    [gameId]
  );

  React.useEffect(
    () => {
      if (!currentLeaderboardId || !gameId) return;
      dispatch({ type: 'PURGE_NAVIGATION' });
      fetchEntries();
    },
    [currentLeaderboardId, displayOnlyBestEntry, fetchEntries, gameId]
  );

  const currentLeaderboardStartDatetime = currentLeaderboard
    ? currentLeaderboard.startDatetime
    : null;
  React.useEffect(
    () => {
      if (!currentLeaderboardId) return;
      let isOutdated = false;
      listLeaderboardPeriods(gameId, currentLeaderboardId).then(
        fetchedPeriods => {
          if (!isOutdated) setPeriods(fetchedPeriods);
        },
        error => {
          console.error(
            'Unable to list the periods of the leaderboard:',
            error
          );
        }
      );
      return () => {
        isOutdated = true;
      };
    },
    // A reset starts a new period, and changes the start of the leaderboard.
    [gameId, currentLeaderboardId, currentLeaderboardStartDatetime]
  );

  const currentLeaderboardNextResetAt = currentLeaderboard
    ? currentLeaderboard.nextResetAt
    : null;
  React.useEffect(
    () => {
      // The scheduled reset of a leaderboard is done when its entries are read
      // after the time of the reset: the leaderboard read before is outdated.
      if (
        entries &&
        currentLeaderboardNextResetAt &&
        new Date(currentLeaderboardNextResetAt).getTime() <= Date.now()
      )
        listLeaderboards().catch(error => {
          console.error('Unable to refresh the leaderboards:', error);
        });
    },
    [entries, currentLeaderboardNextResetAt, listLeaderboards]
  );

  const previousCurrentLeaderboardId = React.useRef<?string>(null);
  const previousCurrentLeaderboardResetLaunchedAt = React.useRef<?string>(null);

  React.useEffect(
    () => {
      if (
        previousCurrentLeaderboardId.current === currentLeaderboardId &&
        !!previousCurrentLeaderboardResetLaunchedAt.current &&
        !!currentLeaderboard &&
        !currentLeaderboard.resetLaunchedAt
      ) {
        fetchEntries();
      }
      previousCurrentLeaderboardId.current = currentLeaderboardId;
      previousCurrentLeaderboardResetLaunchedAt.current = currentLeaderboard
        ? currentLeaderboard.resetLaunchedAt
        : null;
    },
    [currentLeaderboard, currentLeaderboardId, fetchEntries]
  );

  useInterval(
    () => {
      listLeaderboards({ shouldClearBeforeFetching: false });
    },
    !leaderboardsByIds ||
      Object.values(leaderboardsByIds).every(
        // $FlowFixMe[incompatible-type]
        (leaderboard: Leaderboard) => !leaderboard.resetLaunchedAt
      )
      ? null
      : 5000
  );

  return (
    <LeaderboardContext.Provider
      value={{
        leaderboards: !!leaderboardsByIds
          ? // $FlowFixMe[incompatible-type]
            Object.values(leaderboardsByIds)
          : null,
        currentLeaderboard,
        displayOnlyBestEntry,
        periods: currentLeaderboardPeriods,
        selectedPeriodId: selectedPastPeriodId,
        browsing: {
          entries,
          goToNextPage: !!mapPageIndexToUri[pageIndex + 1]
            ? navigateToNextPage
            : null,
          goToPreviousPage:
            pageIndex === 1 || !!mapPageIndexToUri[pageIndex - 1]
              ? navigateToPreviousPage
              : null,
          goToFirstPage: pageIndex === 0 ? null : navigateToFirstPage,
        },
        setDisplayOnlyBestEntry,
        selectPeriod,
        createLeaderboard,
        listLeaderboards,
        selectLeaderboard,
        updateLeaderboard,
        resetLeaderboard,
        deleteLeaderboard,
        deleteLeaderboardEntry,
        fetchLeaderboardEntries: fetchEntries,
      }}
    >
      {children}
    </LeaderboardContext.Provider>
  );
};

export default LeaderboardProvider;
