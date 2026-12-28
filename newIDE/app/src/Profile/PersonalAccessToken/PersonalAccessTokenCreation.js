// @flow
import * as React from 'react';
import { Trans, t } from '@lingui/macro';
import { I18n } from '@lingui/react';
import classNames from 'classnames';
import Text from '../../UI/Text';
import Paper from '../../UI/Paper';
import TextField from '../../UI/TextField';
import AlertMessage from '../../UI/AlertMessage';
import RaisedButton from '../../UI/RaisedButton';
import SegmentedControl, {
  type SegmentedControlOption,
} from '../../UI/SegmentedControl';
import Copy from '../../UI/CustomSvgIcons/Copy';
import Check from '../../UI/CustomSvgIcons/Check';
import { ColumnStackLayout } from '../../UI/Layout';
import { copyTextToClipboard } from '../../Utils/Clipboard';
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
const monospaceFontFamily = '"Lucida Console", Monaco, monospace';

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
          <div role="radiogroup" className={classes.scopes}>
            {personalAccessTokenScopes.map(({ scope, name, description }) => (
              <button
                key={scope}
                id={`personal-access-token-scope-${scope}`}
                type="button"
                role="radio"
                aria-checked={scope === values.scope}
                disabled={disabled}
                className={classNames({
                  [classes.scope]: true,
                  [classes.selected]: scope === values.scope,
                })}
                onClick={() => onChange({ ...values, scope })}
              >
                <span className={classes.radio} />
                <span>
                  <Text noMargin>{name}</Text>
                  <Text noMargin size="body-small" color="secondary">
                    {description}
                  </Text>
                </span>
              </button>
            ))}
          </div>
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

const CodeBlock = ({ children }: {| children: string |}) => (
  <Paper background="dark" variant="outlined" style={{ overflow: 'hidden' }}>
    <div className={classes.code}>
      <Text
        noMargin
        allowSelection
        allowBrowserAutoTranslate={false}
        size="body-small"
        style={{ fontFamily: monospaceFontFamily, whiteSpace: 'nowrap' }}
      >
        {children}
      </Text>
    </div>
  </Paper>
);

type CreatedProps = {|
  createdPersonalAccessToken: CreatedPersonalAccessToken,
|};

export const CreatedPersonalAccessTokenDetails = ({
  createdPersonalAccessToken,
}: CreatedProps): React.Node => {
  const [isCopied, setIsCopied] = React.useState(false);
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
      <Paper background="dark" variant="outlined">
        <div className={classes.secret}>
          <Text noMargin allowSelection allowBrowserAutoTranslate={false}>
            <span className={classes.secretText}>{token}</span>
          </Text>
          <RaisedButton
            id="copy-personal-access-token"
            primary
            icon={
              isCopied ? <Check fontSize="small" /> : <Copy fontSize="small" />
            }
            label={isCopied ? <Trans>Copied</Trans> : <Trans>Copy</Trans>}
            onClick={async () => {
              await copyTextToClipboard(token);
              setIsCopied(true);
            }}
          />
        </div>
      </Paper>
      <Text size="sub-title" noMargin>
        <Trans>How to use it</Trans>
      </Text>
      <Text noMargin color="secondary">
        <Trans>
          Give it to GDevelop running a command or its MCP server without a
          window, in an environment variable:
        </Trans>
      </Text>
      <CodeBlock>
        {`${PERSONAL_ACCESS_TOKEN_ENVIRONMENT_VARIABLE}=<token> gdevelop --mcp game.json`}
      </CodeBlock>
      <Text noMargin color="secondary">
        <Trans>
          A script calling the GDevelop API sends it in this header:
        </Trans>
      </Text>
      <CodeBlock>{'Authorization: Bearer <token>'}</CodeBlock>
    </ColumnStackLayout>
  );
};
