// @flow
import * as React from 'react';
import { Trans, t } from '@lingui/macro';
import { I18n } from '@lingui/react';
import Text from '../../UI/Text';
import TextField from '../../UI/TextField';
import AlertMessage from '../../UI/AlertMessage';
import RadioCardGroup, { type RadioCardOption } from '../../UI/RadioCardGroup';
import CopyableText from '../../UI/CopyableText';
import CodeSnippet from '../../UI/CodeSnippet';
import SegmentedControl, {
  type SegmentedControlOption,
} from '../../UI/SegmentedControl';
import { ColumnStackLayout } from '../../UI/Layout';
import {
  MAX_PERSONAL_ACCESS_TOKEN_NAME_LENGTH,
  type CreatedPersonalAccessToken,
  type PersonalAccessTokenScope,
} from '../../Utils/GDevelopServices/PersonalAccessToken';
import { PERSONAL_ACCESS_TOKEN_ENVIRONMENT_VARIABLE } from '../../MainFrame/CliLogin';
import {
  personalAccessTokenScopes,
  PersonalAccessTokenScopeChip,
} from './PersonalAccessTokenScopes';
import classes from './PersonalAccessTokensDialog.module.css';

const ONE_DAY = 24 * 60 * 60 * 1000;

export type PersonalAccessTokenCreationFormValues = {|
  name: string,
  scope: PersonalAccessTokenScope,
  // null for a token that never expires.
  daysBeforeExpiry: number | null,
|};

export const defaultPersonalAccessTokenCreationFormValues: PersonalAccessTokenCreationFormValues = {
  name: '',
  scope: 'read',
  daysBeforeExpiry: 90,
};

export const getExpiresAt = (daysBeforeExpiry: number | null): number | null =>
  daysBeforeExpiry === null ? null : Date.now() + daysBeforeExpiry * ONE_DAY;

const scopeOptions: Array<
  RadioCardOption<PersonalAccessTokenScope>
> = personalAccessTokenScopes.map(({ scope, name, description }) => ({
  value: scope,
  label: name,
  description,
  id: `personal-access-token-scope-${scope}`,
}));

const expiryOptions: Array<SegmentedControlOption<number | null>> = [
  { value: 30, label: <Trans>30 days</Trans> },
  { value: 90, label: <Trans>90 days</Trans> },
  { value: 365, label: <Trans>1 year</Trans> },
  { value: null, label: <Trans>No expiry</Trans> },
];

type FormProps = {|
  values: PersonalAccessTokenCreationFormValues,
  onChange: PersonalAccessTokenCreationFormValues => void,
  disabled: boolean,
|};

export const PersonalAccessTokenCreationForm = ({
  values,
  onChange,
  disabled,
}: FormProps): React.Node => {
  const expiresAt = getExpiresAt(values.daysBeforeExpiry);

  return (
    <I18n>
      {({ i18n }) => (
        <ColumnStackLayout noMargin>
          <TextField
            id="personal-access-token-name"
            floatingLabelText={<Trans>Name</Trans>}
            floatingLabelFixed
            translatableHintText={t`For example: Claude Code on my laptop`}
            value={values.name}
            onChange={(event, name) => onChange({ ...values, name })}
            maxLength={MAX_PERSONAL_ACCESS_TOKEN_NAME_LENGTH}
            disabled={disabled}
            fullWidth
            autoFocus="desktop"
          />
          <Text size="sub-title" noMargin>
            <Trans>Access</Trans>
          </Text>
          <RadioCardGroup
            ariaLabel={i18n._(t`Access`)}
            options={scopeOptions}
            value={values.scope}
            onChange={scope => onChange({ ...values, scope })}
            disabled={disabled}
          />
          <Text noMargin size="body-small" color="secondary">
            <Trans>
              Whatever its access, a token can never delete your account, change
              your email or password, pay, or manage tokens.
            </Trans>
          </Text>
          <Text size="sub-title" noMargin>
            <Trans>Expiry</Trans>
          </Text>
          <SegmentedControl
            id="personal-access-token-expiry"
            fullWidth
            options={expiryOptions}
            value={values.daysBeforeExpiry}
            onChange={daysBeforeExpiry =>
              onChange({ ...values, daysBeforeExpiry })
            }
            disabled={disabled}
          />
          {expiresAt ? (
            <Text noMargin size="body-small" color="secondary">
              <Trans>
                The token will stop working on{' '}
                {i18n.date(expiresAt, { dateStyle: 'long' })}.
              </Trans>
            </Text>
          ) : (
            <AlertMessage kind="warning">
              <Trans>
                A token without expiry works until you revoke it: if it leaks,
                nothing stops it. Prefer an expiry whenever you can.
              </Trans>
            </AlertMessage>
          )}
        </ColumnStackLayout>
      )}
    </I18n>
  );
};

type CreatedProps = {|
  createdPersonalAccessToken: CreatedPersonalAccessToken,
|};

export const CreatedPersonalAccessTokenDetails = ({
  createdPersonalAccessToken,
}: CreatedProps): React.Node => {
  const { token } = createdPersonalAccessToken;

  return (
    <ColumnStackLayout noMargin>
      <AlertMessage kind="warning">
        <Trans>
          Copy this token now and keep it somewhere safe: it will not be shown
          again.
        </Trans>
      </AlertMessage>
      <div className={classes.tokenTitle}>
        <Text
          noMargin
          allowBrowserAutoTranslate={false}
          style={{ overflowWrap: 'anywhere', fontWeight: 'bold' }}
        >
          {createdPersonalAccessToken.name}
        </Text>
        <PersonalAccessTokenScopeChip
          scope={createdPersonalAccessToken.scope}
        />
      </div>
      <CopyableText text={token} copyButtonId="copy-personal-access-token" />
      <Text size="sub-title" noMargin>
        <Trans>How to use it</Trans>
      </Text>
      <Text noMargin color="secondary">
        <Trans>
          Give it to GDevelop running a command or its MCP server without a
          window, in an environment variable:
        </Trans>
      </Text>
      <CodeSnippet
        code={`${PERSONAL_ACCESS_TOKEN_ENVIRONMENT_VARIABLE}=<token> gdevelop --mcp game.json`}
      />
      <Text noMargin color="secondary">
        <Trans>
          A script calling the GDevelop API sends it in this header:
        </Trans>
      </Text>
      <CodeSnippet code="Authorization: Bearer <token>" />
    </ColumnStackLayout>
  );
};
