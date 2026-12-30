// @flow
import * as React from 'react';
import {
  type Leaderboard,
  type LeaderboardSortOption,
  type LeaderboardEntry,
  type LeaderboardPeriod,
  type LeaderboardUpdatePayload,
} from '../Utils/GDevelopServices/Play';

export type LeaderboardState = {|
  leaderboards: ?Array<Leaderboard>,
  currentLeaderboard: ?Leaderboard,
  displayOnlyBestEntry: boolean,
  periods: ?Array<LeaderboardPeriod>,
  // Not set when the entries browsed are the ones of the current period.
  selectedPeriodId: ?string,
  browsing: {|
    entries: ?Array<LeaderboardEntry>,
    goToNextPage: ?() => Promise<void>,
    goToPreviousPage: ?() => Promise<void>,
    goToFirstPage: ?() => Promise<void>,
  |},
  createLeaderboard: ({|
    name: string,
    sort: LeaderboardSortOption,
  |}) => Promise<?Leaderboard>,
  listLeaderboards: (
    ?{
      shouldClearBeforeFetching?: boolean,
    }
  ) => Promise<void>,
  selectLeaderboard: (id: string) => void,
  setDisplayOnlyBestEntry: boolean => void,
  selectPeriod: (periodId: ?string) => void,
  updateLeaderboard: (payload: LeaderboardUpdatePayload) => Promise<void>,
  resetLeaderboard: () => Promise<void>,
  deleteLeaderboard: () => Promise<void>,
  deleteLeaderboardEntry: (entryId: string) => Promise<void>,
  fetchLeaderboardEntries: () => Promise<void>,
|};

export const initialLeaderboardState = {
  leaderboards: null,
  currentLeaderboard: null,
  displayOnlyBestEntry: false,
  periods: null,
  selectedPeriodId: null,
  browsing: {
    entries: null,
    goToNextPage: null,
    goToPreviousPage: null,
    goToFirstPage: null,
  },
  createLeaderboard: async (): Promise<null> => null,
  listLeaderboards: async () => {},
  selectLeaderboard: () => {},
  setDisplayOnlyBestEntry: () => {},
  selectPeriod: () => {},
  updateLeaderboard: async () => {},
  resetLeaderboard: async () => {},
  deleteLeaderboard: async () => {},
  deleteLeaderboardEntry: async (entryId: any) => {},
  fetchLeaderboardEntries: async () => {},
};

const LeaderboardContext: React.Context<LeaderboardState> = React.createContext<LeaderboardState>(
  // $FlowFixMe[incompatible-type]
  initialLeaderboardState
);

export default LeaderboardContext;
