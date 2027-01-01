// @flow
import * as React from 'react';
import paperDecorator from '../../../PaperDecorator';
import AlertProvider from '../../../../UI/Alert/AlertProvider';
import AuthenticatedUserContext from '../../../../Profile/AuthenticatedUserContext';
import {
  fakeAuthenticatedUserWithNoSubscription,
  fakeSilverAuthenticatedUser,
} from '../../../../fixtures/GDevelopServicesTestData';
import OnlineDataAdmin from '../../../../GameDashboard/OnlineDataAdmin';
import { fakeGameId, mockOnlineDataRoutes } from './OnlineDataFixtures';

export default {
  title: 'GameDashboard/OnlineData/OnlineDataAdmin',
  component: OnlineDataAdmin,
  decorators: [paperDecorator],
};

const OnlineDataAdminStory = ({
  isEmpty,
  isLimitReached,
  hasSubscription,
  hasError,
}: {|
  isEmpty?: boolean,
  isLimitReached?: boolean,
  hasSubscription?: boolean,
  hasError?: boolean,
|}) => {
  const [isMockReady, setIsMockReady] = React.useState(false);
  React.useEffect(
    () => {
      const restoreRoutes = mockOnlineDataRoutes({
        isEmpty,
        isLimitReached,
        hasSubscription,
        hasError,
      });
      setIsMockReady(true);
      return restoreRoutes;
    },
    [isEmpty, isLimitReached, hasSubscription, hasError]
  );

  return (
    <AuthenticatedUserContext.Provider
      value={
        hasSubscription
          ? fakeSilverAuthenticatedUser
          : fakeAuthenticatedUserWithNoSubscription
      }
    >
      <AlertProvider>
        {isMockReady && <OnlineDataAdmin gameId={fakeGameId} />}
      </AlertProvider>
    </AuthenticatedUserContext.Provider>
  );
};

export const Default = (): React.Node => <OnlineDataAdminStory />;
export const WithSubscription = (): React.Node => (
  <OnlineDataAdminStory hasSubscription />
);
export const Empty = (): React.Node => <OnlineDataAdminStory isEmpty />;
export const LimitReached = (): React.Node => (
  <OnlineDataAdminStory isLimitReached />
);
export const WithError = (): React.Node => <OnlineDataAdminStory hasError />;
