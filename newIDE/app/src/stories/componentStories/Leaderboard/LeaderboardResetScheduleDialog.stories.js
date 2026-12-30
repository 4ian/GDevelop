// @flow
import * as React from 'react';
import { action } from '@storybook/addon-actions';

import paperDecorator from '../../PaperDecorator';
import LeaderboardResetScheduleDialog from '../../../GameDashboard/LeaderboardAdmin/LeaderboardResetScheduleDialog';
import { type LeaderboardResetSchedule } from '../../../Utils/GDevelopServices/Play';
import { mockedLeaderboards } from '../../MockLeaderboardProvider';

export default {
  title: 'Leaderboard/LeaderboardResetScheduleDialog',
  component: LeaderboardResetScheduleDialog,
  decorators: [paperDecorator],
};

const renderDialog = (resetSchedule?: LeaderboardResetSchedule) => (
  <LeaderboardResetScheduleDialog
    leaderboard={{ ...mockedLeaderboards[0], resetSchedule }}
    onClose={action('onClose')}
    onSave={async resetSchedule => action('onSave')(resetSchedule)}
  />
);

export const WithoutSchedule = (): React.Node => renderDialog();

export const EveryWeek = (): React.Node =>
  renderDialog({
    every: 'week',
    dayOfWeek: 1,
    time: '09:00',
    timeZone: 'Europe/Paris',
  });

export const EveryMonth = (): React.Node =>
  renderDialog({
    every: 'month',
    dayOfMonth: 15,
    time: '00:00',
    timeZone: 'UTC',
  });

export const EveryFewDays = (): React.Node =>
  renderDialog({
    every: 'days',
    daysCount: 3,
    time: '18:30',
    timeZone: 'America/New_York',
  });
