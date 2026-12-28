// @flow
import * as React from 'react';
import { action } from '@storybook/addon-actions';
import MockAdapter from 'axios-mock-adapter';

import paperDecorator from '../../PaperDecorator';
import alertDecorator from '../../AlertDecorator';
import PersonalAccessTokensDialog from '../../../Profile/PersonalAccessToken/PersonalAccessTokensDialog';
import {
  PersonalAccessTokenCreationForm,
  CreatedPersonalAccessTokenDetails,
  defaultPersonalAccessTokenCreationFormValues,
  type PersonalAccessTokenCreationFormValues,
} from '../../../Profile/PersonalAccessToken/PersonalAccessTokenCreation';
import AuthenticatedUserContext, {
  type AuthenticatedUser,
} from '../../../Profile/AuthenticatedUserContext';
import {
  fakeSilverAuthenticatedUser,
  fakeNotAuthenticatedUser,
} from '../../../fixtures/GDevelopServicesTestData';
import {
  client as personalAccessTokenApiAxiosClient,
  type PersonalAccessToken,
  type CreatedPersonalAccessToken,
} from '../../../Utils/GDevelopServices/PersonalAccessToken';

export default {
  title: 'Profile/PersonalAccessTokensDialog',
  component: PersonalAccessTokensDialog,
  decorators: [alertDecorator, paperDecorator],
};

const ONE_DAY = 24 * 60 * 60 * 1000;

const createFakePersonalAccessToken = (
  attributes: Partial<PersonalAccessToken>
): PersonalAccessToken => ({
  id: 'fake-token-id',
  userId: 'indie-user',
  name: 'Claude Code on my laptop',
  scope: 'read',
  createdAt: Date.now() - 12 * ONE_DAY,
  expiresAt: Date.now() + 78 * ONE_DAY,
  tokenEnd: 'x4Qz',
  ...attributes,
});

const personalAccessTokens: Array<PersonalAccessToken> = [
  createFakePersonalAccessToken({
    id: 'token-1',
    lastUsedAt: Date.now() - 2 * 60 * 60 * 1000,
  }),
  createFakePersonalAccessToken({
    id: 'token-2',
    name: 'Weekly analytics script',
    scope: 'write',
    createdAt: Date.now() - 86 * ONE_DAY,
    expiresAt: Date.now() + 4 * ONE_DAY,
    lastUsedAt: Date.now() - 3 * ONE_DAY,
    tokenEnd: 'm0Pa',
  }),
  createFakePersonalAccessToken({
    id: 'token-3',
    name: 'Build server',
    scope: 'full',
    createdAt: Date.now() - 200 * ONE_DAY,
    expiresAt: undefined,
    tokenEnd: 'Lk72',
  }),
  createFakePersonalAccessToken({
    id: 'token-4',
    name: 'An old experiment with a very long name to check how it is wrapped',
    scope: 'write',
    createdAt: Date.now() - 400 * ONE_DAY,
    expiresAt: Date.now() - 35 * ONE_DAY,
    lastUsedAt: Date.now() - 300 * ONE_DAY,
    tokenEnd: '9fTb',
  }),
];

const createdPersonalAccessToken: CreatedPersonalAccessToken = {
  ...createFakePersonalAccessToken({ id: 'new-token', createdAt: Date.now() }),
  token:
    'gdpat_indie-user_8d2f6c1ab94e_Zk3vQ9pLm2Xr7TnB4wYc6HdJs1FgA5eUoK8iN0x4Qz',
};

const mockPersonalAccessTokenApi = ({
  listReply,
  creationReply,
}: {|
  listReply: [number, any],
  creationReply?: [number, any],
|}) => {
  const mock = new MockAdapter(personalAccessTokenApiAxiosClient, {
    delayResponse: 300,
  });
  mock.onGet('/personal-access-token').reply(...listReply);
  mock
    .onPost('/personal-access-token')
    .reply(...(creationReply || [201, createdPersonalAccessToken]));
  mock.onDelete(/\/personal-access-token\/.+/).reply(config => {
    action('revoke')(config.url);
    return [200, {}];
  });
};

const PersonalAccessTokensDialogWithUser = ({
  authenticatedUser,
}: {|
  authenticatedUser?: AuthenticatedUser,
|}) => (
  <AuthenticatedUserContext.Provider
    value={authenticatedUser || fakeSilverAuthenticatedUser}
  >
    <PersonalAccessTokensDialog onClose={() => action('close')()} />
  </AuthenticatedUserContext.Provider>
);

export const NoToken = (): React.Node => {
  mockPersonalAccessTokenApi({ listReply: [200, []] });
  return <PersonalAccessTokensDialogWithUser />;
};

export const WithTokens = (): React.Node => {
  mockPersonalAccessTokenApi({ listReply: [200, personalAccessTokens] });
  return <PersonalAccessTokensDialogWithUser />;
};

export const TooManyTokensAtCreation = (): React.Node => {
  mockPersonalAccessTokenApi({
    listReply: [200, personalAccessTokens],
    creationReply: [
      409,
      { code: 'personal-access-token-creation/too-many-tokens' },
    ],
  });
  return <PersonalAccessTokensDialogWithUser />;
};

export const LoadingError = (): React.Node => {
  mockPersonalAccessTokenApi({ listReply: [500, null] });
  return <PersonalAccessTokensDialogWithUser />;
};

export const NotAuthenticated = (): React.Node => {
  mockPersonalAccessTokenApi({ listReply: [200, []] });
  return (
    <PersonalAccessTokensDialogWithUser
      authenticatedUser={fakeNotAuthenticatedUser}
    />
  );
};

const CreationForm = ({
  initialValues,
}: {|
  initialValues: PersonalAccessTokenCreationFormValues,
|}) => {
  const [values, setValues] = React.useState(initialValues);
  return (
    <PersonalAccessTokenCreationForm
      values={values}
      onChange={setValues}
      disabled={false}
    />
  );
};

export const Creation = (): React.Node => (
  <CreationForm initialValues={defaultPersonalAccessTokenCreationFormValues} />
);

export const CreationWithFullAccessAndNoExpiry = (): React.Node => (
  <CreationForm
    initialValues={{
      name: 'Build server',
      scope: 'full',
      daysBeforeExpiry: null,
    }}
  />
);

export const JustCreated = (): React.Node => (
  <CreatedPersonalAccessTokenDetails
    createdPersonalAccessToken={createdPersonalAccessToken}
  />
);
