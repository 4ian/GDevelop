// @flow

import * as React from 'react';

import { action } from '@storybook/addon-actions';

import LeaderboardContext from '../Leaderboard/LeaderboardContext';
import {
  type Leaderboard,
  type LeaderboardEntry,
  type LeaderboardPeriod,
} from '../Utils/GDevelopServices/Play';

const primaryLeaderboardIndex = 2;
export const mockedLeaderboards: Leaderboard[] = Array(5)
  .fill(0)
  .map((_, index) => ({
    id: `489165zad49-a8ad6-4a984-dcz8da-hjqn983qh${index}`,
    name: `Level ${index + 1}`,
    sort: 'DESC',
    gameId: 'fakeGameId',
    startDatetime: '2021-11-18T10:19:50.417Z',
    playerUnicityDisplayChoice: index % 2 === 0 ? 'PREFER_UNIQUE' : 'FREE',
    visibility: index % 3 === 0 ? 'HIDDEN' : 'PUBLIC',
    primary: index === primaryLeaderboardIndex ? true : undefined,
    extremeAllowedScore: index % 2 === 0 ? 100 : undefined,
    ...(index === 3
      ? {
          resetSchedule: {
            every: 'week',
            dayOfWeek: 1,
            time: '09:00',
            timeZone: 'Europe/Paris',
          },
          nextResetAt: '2027-01-04T08:00:00.000Z',
        }
      : {}),
  }));
export const mockedPeriods: LeaderboardPeriod[] = [
  {
    id: 'period-3',
    leaderboardId: mockedLeaderboards[3].id,
    startDatetime: '2026-12-28T08:00:00.000Z',
  },
  {
    id: 'period-2',
    leaderboardId: mockedLeaderboards[3].id,
    startDatetime: '2026-12-21T08:00:00.000Z',
    endDatetime: '2026-12-28T08:00:00.000Z',
  },
  {
    id: 'period-1',
    leaderboardId: mockedLeaderboards[3].id,
    startDatetime: '2021-11-18T10:19:50.417Z',
    endDatetime: '2026-12-21T08:00:00.000Z',
  },
];
export const mockedEntries: LeaderboardEntry[] = Array(8)
  .fill(0)
  // $FlowFixMe[incompatible-type]
  .map((_, index) => ({
    leaderboardId: '489165zad49-a8ad6-4a984-dcz8da-hjqn983qh0',
    id: `fze8f4ze9f489ze4f9zef4${index}`,
    playerName: `player${index % 2}`,
    score: Math.round(Math.random() * 20 + 150),
    createdAt: new Date(
      1647964688856 + Math.random() * -5000000000
    ).toISOString(),
  }))
  .sort((a, b) => a.score - b.score);
const leaderboardsByIds = mockedLeaderboards.reduce((acc, leaderboard) => {
  // $FlowFixMe[prop-missing]
  acc[leaderboard.id] = leaderboard;
  return acc;
}, {});

const MockLeaderboardProvider = ({
  children,
  canFetchEntries,
}: {|
  children: React.Node,
  canFetchEntries?: boolean,
|}): React.Node => {
  const [
    currentLeaderboard,
    setCurrentLeaderboard,
  ] = React.useState<Leaderboard>(mockedLeaderboards[3]);
  const [selectedPeriodId, selectPeriod] = React.useState<?string>(null);
  return (
    <LeaderboardContext.Provider
      value={{
        leaderboards: mockedLeaderboards,
        currentLeaderboard,
        displayOnlyBestEntry:
          currentLeaderboard.playerUnicityDisplayChoice === 'PREFER_UNIQUE',
        periods: mockedPeriods.filter(
          period => period.leaderboardId === currentLeaderboard.id
        ),
        selectedPeriodId,
        browsing: {
          entries: selectedPeriodId ? mockedEntries.slice(0, 3) : mockedEntries,
          goToNextPage: null,
          goToPreviousPage: null,
          goToFirstPage: null,
        },
        setDisplayOnlyBestEntry: action('setDisplayOnlyBestEntry'),
        selectPeriod,
        createLeaderboard: () => {
          throw new Error('createLeaderboard');
        },
        listLeaderboards: action('listLeaderboards'),
        selectLeaderboard: leaderboardId => {
          // $FlowFixMe[invalid-computed-prop]
          setCurrentLeaderboard(leaderboardsByIds[leaderboardId]);
          selectPeriod(null);
        },
        updateLeaderboard: () => {
          throw new Error('updateLeaderboard');
        },
        resetLeaderboard: () => {
          throw new Error('resetLeaderboard');
        },
        deleteLeaderboard: () => {
          throw new Error('deleteLeaderboard');
        },
        deleteLeaderboardEntry: () => {
          throw new Error('deleteLeaderboardEntry');
        },
        fetchLeaderboardEntries: async () => {
          if (!canFetchEntries) throw new Error('fetchLeaderboardEntries');
        },
      }}
    >
      {children}
    </LeaderboardContext.Provider>
  );
};

export default MockLeaderboardProvider;
