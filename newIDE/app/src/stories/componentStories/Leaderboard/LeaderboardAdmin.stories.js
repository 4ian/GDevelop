// @flow
import * as React from 'react';
import { action } from '@storybook/addon-actions';

import paperDecorator from '../../PaperDecorator';
import { LeaderboardAdmin } from '../../../GameDashboard/LeaderboardAdmin';
import FixedHeightFlexContainer from '../../FixedHeightFlexContainer';
import MockLeaderboardProvider, {
  mockedLeaderboards,
} from '../../MockLeaderboardProvider';

export default {
  title: 'Leaderboard/LeaderboardAdmin',
  component: LeaderboardAdmin,
  decorators: [paperDecorator],
};

export const WithErrors = (): React.Node => (
  <MockLeaderboardProvider>
    <FixedHeightFlexContainer height={600}>
      <LeaderboardAdmin onLoading={() => action('onLoading')} />
    </FixedHeightFlexContainer>
  </MockLeaderboardProvider>
);

export const WithResetScheduleAndPastPeriods = (): React.Node => (
  <MockLeaderboardProvider canFetchEntries>
    <FixedHeightFlexContainer height={600}>
      <LeaderboardAdmin onLoading={() => action('onLoading')} />
    </FixedHeightFlexContainer>
  </MockLeaderboardProvider>
);

export const WithoutResetSchedule = (): React.Node => (
  <MockLeaderboardProvider canFetchEntries>
    <FixedHeightFlexContainer height={600}>
      <LeaderboardAdmin
        onLoading={() => action('onLoading')}
        leaderboardIdToSelectAtOpening={mockedLeaderboards[0].id}
      />
    </FixedHeightFlexContainer>
  </MockLeaderboardProvider>
);
