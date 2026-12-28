// @flow
import * as React from 'react';
import { Trans, t } from '@lingui/macro';
import { I18n } from '@lingui/react';
import { type I18n as I18nType } from '@lingui/core';
import classNames from 'classnames';
import Dialog, { DialogPrimaryButton } from '../../UI/Dialog';
import FlatButton from '../../UI/FlatButton';
import RaisedButton from '../../UI/RaisedButton';
import Text from '../../UI/Text';
import Paper from '../../UI/Paper';
import AlertMessage from '../../UI/AlertMessage';
import LeftLoader from '../../UI/LeftLoader';
import StatusChip from '../../UI/StatusChip';
import PlaceholderLoader from '../../UI/PlaceholderLoader';
import PlaceholderError from '../../UI/PlaceholderError';
import Add from '../../UI/CustomSvgIcons/Add';
import Key from '../../UI/CustomSvgIcons/Key';
import { ColumnStackLayout, LineStackLayout } from '../../UI/Layout';
import useAlertDialog from '../../UI/Alert/useAlertDialog';
import { getRelativeOrAbsoluteDisplayDate } from '../../Utils/DateDisplay';
import { extractGDevelopApiErrorStatusAndCode } from '../../Utils/GDevelopServices/Errors';
import {
  listPersonalAccessTokens,
  createPersonalAccessToken,
  deletePersonalAccessToken,
  type PersonalAccessToken,
  type CreatedPersonalAccessToken,
} from '../../Utils/GDevelopServices/PersonalAccessToken';
import AuthenticatedUserContext from '../AuthenticatedUserContext';
import CreateProfile from '../CreateProfile';
import { PersonalAccessTokenScopeChip } from './PersonalAccessTokenScopes';
import {
  PersonalAccessTokenCreationForm,
  CreatedPersonalAccessTokenDetails,
  defaultPersonalAccessTokenCreationFormValues,
  getExpiresAt,
  type PersonalAccessTokenCreationFormValues,
} from './PersonalAccessTokenCreation';
import classes from './PersonalAccessTokensDialog.module.css';

const ONE_DAY = 24 * 60 * 60 * 1000;
const EXPIRING_SOON_DAYS = 7;

const getExpiryFact = (
  i18n: I18nType,
  expiresAt: ?number
): {| text: React.Node, className?: string |} => {
  if (!expiresAt) return { text: <Trans>No expiry</Trans> };

  const date = i18n.date(expiresAt, { dateStyle: 'medium' });
  const remainingDays = Math.ceil((expiresAt - Date.now()) / ONE_DAY);
  if (remainingDays <= 0)
    return { text: <Trans>Expired on {date}</Trans>, className: classes.error };
  if (remainingDays === 1)
    return {
      text: <Trans>Expires in less than a day</Trans>,
      className: classes.warning,
    };
  if (remainingDays <= EXPIRING_SOON_DAYS)
    return {
      text: <Trans>Expires in {remainingDays} days</Trans>,
      className: classes.warning,
    };
  return { text: <Trans>Expires on {date}</Trans> };
};

type PersonalAccessTokenRowProps = {|
  i18n: I18nType,
  personalAccessToken: PersonalAccessToken,
  isRevoking: boolean,
  onRevoke: () => Promise<void>,
|};

const PersonalAccessTokenRow = ({
  i18n,
  personalAccessToken,
  isRevoking,
  onRevoke,
}: PersonalAccessTokenRowProps) => {
  const { expiresAt, lastUsedAt } = personalAccessToken;
  const isExpired = !!expiresAt && expiresAt <= Date.now();
  const expiryFact = getExpiryFact(i18n, expiresAt);

  return (
    <Paper background="medium" variant="outlined">
      <div
        className={classNames({
          [classes.token]: true,
          [classes.expired]: isExpired,
        })}
      >
        <span className={classes.tokenIcon}>
          <Key />
        </span>
        <div className={classes.tokenDetails}>
          <div className={classes.tokenTitle}>
            <Text
              noMargin
              allowBrowserAutoTranslate={false}
              style={{ overflowWrap: 'anywhere', fontWeight: 'bold' }}
            >
              {personalAccessToken.name}
            </Text>
            <PersonalAccessTokenScopeChip scope={personalAccessToken.scope} />
            {isExpired && (
              <StatusChip
                size="small"
                tone="error"
                label={<Trans>Expired</Trans>}
              />
            )}
          </div>
          <Text noMargin size="body-small" color="secondary">
            <span className={classes.facts}>
              <span className={classNames(classes.fact, classes.secretText)}>
                gdpat_…{personalAccessToken.tokenEnd}
              </span>
              <span className={classes.fact}>
                <Trans>
                  Created on{' '}
                  {i18n.date(personalAccessToken.createdAt, {
                    dateStyle: 'medium',
                  })}
                </Trans>
              </span>
              <span className={classNames(classes.fact, expiryFact.className)}>
                {expiryFact.text}
              </span>
              <span className={classes.fact}>
                {!lastUsedAt ? (
                  <Trans>Never used</Trans>
                ) : Date.now() - lastUsedAt < 7 * ONE_DAY ? (
                  <Trans>
                    Last used:{' '}
                    {getRelativeOrAbsoluteDisplayDate({
                      i18n,
                      dateAsNumber: lastUsedAt,
                      relativeLimit: 'currentWeek',
                      sameDayFormat: 'timeAgo',
                      sameWeekFormat: 'timeAgo',
                      dayBeforeFormat: 'yesterday',
                    })}
                  </Trans>
                ) : (
                  <Trans>
                    Last used on{' '}
                    {i18n.date(lastUsedAt, { dateStyle: 'medium' })}
                  </Trans>
                )}
              </span>
            </span>
          </Text>
        </div>
        <FlatButton
          label={
            <LeftLoader isLoading={isRevoking}>
              <Trans>Revoke</Trans>
            </LeftLoader>
          }
          disabled={isRevoking}
          onClick={onRevoke}
        />
      </div>
    </Paper>
  );
};

type Props = {|
  onClose: () => void,
|};

/**
 * Where a user creates, sees and revokes the tokens giving a program access to
 * their account.
 */
const PersonalAccessTokensDialog = ({ onClose }: Props): React.Node => {
  const {
    profile,
    loginState,
    getAuthorizationHeader,
    onOpenLoginDialog,
    onOpenCreateAccountDialog,
  } = React.useContext(AuthenticatedUserContext);
  const userId = profile ? profile.id : null;
  const { showConfirmation, showAlert } = useAlertDialog();

  const [
    personalAccessTokens,
    setPersonalAccessTokens,
  ] = React.useState<?Array<PersonalAccessToken>>(null);
  const [hasLoadingError, setHasLoadingError] = React.useState(false);
  const [revokingTokenId, setRevokingTokenId] = React.useState<?string>(null);
  // Set when the user is filling the form to create a token.
  const [
    creationFormValues,
    setCreationFormValues,
  ] = React.useState<?PersonalAccessTokenCreationFormValues>(null);
  const [isCreating, setIsCreating] = React.useState(false);
  const [creationError, setCreationError] = React.useState<
    null | 'too-many-tokens' | 'unknown'
  >(null);
  // Set while the user is shown the token they just created.
  const [
    createdPersonalAccessToken,
    setCreatedPersonalAccessToken,
  ] = React.useState<?CreatedPersonalAccessToken>(null);

  const fetchPersonalAccessTokens = React.useCallback(
    async () => {
      if (!userId) return;
      setHasLoadingError(false);
      try {
        setPersonalAccessTokens(
          await listPersonalAccessTokens(getAuthorizationHeader, { userId })
        );
      } catch (error) {
        console.error('Unable to load the personal access tokens:', error);
        setHasLoadingError(true);
      }
    },
    [userId, getAuthorizationHeader]
  );
  React.useEffect(
    () => {
      fetchPersonalAccessTokens();
    },
    [fetchPersonalAccessTokens]
  );

  const openCreationForm = () => {
    setCreationError(null);
    setCreationFormValues(defaultPersonalAccessTokenCreationFormValues);
  };

  const canCreate =
    !!creationFormValues && !!creationFormValues.name.trim() && !isCreating;
  const onCreate = async () => {
    if (!userId || !creationFormValues || !canCreate) return;
    setIsCreating(true);
    setCreationError(null);
    try {
      const newPersonalAccessToken = await createPersonalAccessToken(
        getAuthorizationHeader,
        {
          userId,
          name: creationFormValues.name.trim(),
          scope: creationFormValues.scope,
          expiresAt: getExpiresAt(creationFormValues.daysBeforeExpiry),
        }
      );
      const { token, ...personalAccessToken } = newPersonalAccessToken;
      setPersonalAccessTokens(personalAccessTokens => [
        personalAccessToken,
        ...(personalAccessTokens || []),
      ]);
      setCreatedPersonalAccessToken(newPersonalAccessToken);
      setCreationFormValues(null);
    } catch (error) {
      console.error('Unable to create the personal access token:', error);
      const extractedStatusAndCode = extractGDevelopApiErrorStatusAndCode(
        error
      );
      setCreationError(
        extractedStatusAndCode &&
          extractedStatusAndCode.code ===
            'personal-access-token-creation/too-many-tokens'
          ? 'too-many-tokens'
          : 'unknown'
      );
    } finally {
      setIsCreating(false);
    }
  };

  const onRevoke = async (personalAccessToken: PersonalAccessToken) => {
    if (!userId) return;
    const { name } = personalAccessToken;
    const answer = await showConfirmation({
      title: t`Revoke this token?`,
      message: t`What uses "${name}" will not be able to access your account anymore. This can't be undone.`,
      confirmButtonLabel: t`Revoke`,
      level: 'warning',
    });
    if (!answer) return;

    setRevokingTokenId(personalAccessToken.id);
    try {
      await deletePersonalAccessToken(getAuthorizationHeader, {
        userId,
        personalAccessTokenId: personalAccessToken.id,
      });
    } catch (error) {
      const extractedStatusAndCode = extractGDevelopApiErrorStatusAndCode(
        error
      );
      // A token not found was already revoked (from another device).
      if (!extractedStatusAndCode || extractedStatusAndCode.status !== 404) {
        console.error('Unable to revoke the personal access token:', error);
        await showAlert({
          title: t`The token was not revoked`,
          message: t`Check your internet connection and try again.`,
        });
        return;
      }
    } finally {
      setRevokingTokenId(null);
    }
    setPersonalAccessTokens(personalAccessTokens =>
      (personalAccessTokens || []).filter(
        ({ id }) => id !== personalAccessToken.id
      )
    );
  };

  if (createdPersonalAccessToken) {
    return (
      <Dialog
        title={<Trans>Your new token</Trans>}
        open
        maxWidth="sm"
        // The token can't be shown again: it must not be closed by mistake.
        cannotBeDismissed
        actions={[
          <DialogPrimaryButton
            key="done"
            id="personal-access-token-done"
            primary
            label={<Trans>I copied it</Trans>}
            onClick={() => setCreatedPersonalAccessToken(null)}
          />,
        ]}
      >
        <CreatedPersonalAccessTokenDetails
          createdPersonalAccessToken={createdPersonalAccessToken}
        />
      </Dialog>
    );
  }

  if (creationFormValues) {
    const onCancel = () => setCreationFormValues(null);
    return (
      <Dialog
        title={<Trans>New personal access token</Trans>}
        open
        maxWidth="sm"
        cannotBeDismissed={isCreating}
        onRequestClose={onCancel}
        onApply={onCreate}
        actions={[
          <FlatButton
            key="cancel"
            label={<Trans>Cancel</Trans>}
            disabled={isCreating}
            onClick={onCancel}
          />,
          <LeftLoader key="create" isLoading={isCreating}>
            <DialogPrimaryButton
              id="create-personal-access-token"
              primary
              label={<Trans>Create the token</Trans>}
              disabled={!canCreate}
              onClick={onCreate}
            />
          </LeftLoader>,
        ]}
      >
        <ColumnStackLayout noMargin>
          {creationError && (
            <AlertMessage kind="error">
              {creationError === 'too-many-tokens' ? (
                <Trans>
                  You have reached the maximum number of tokens. Revoke one you
                  don't use anymore to create a new one.
                </Trans>
              ) : (
                <Trans>
                  The token could not be created. Check your internet connection
                  and try again.
                </Trans>
              )}
            </AlertMessage>
          )}
          <PersonalAccessTokenCreationForm
            values={creationFormValues}
            onChange={setCreationFormValues}
            disabled={isCreating}
          />
        </ColumnStackLayout>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={<Trans>Personal access tokens</Trans>}
      open
      maxWidth="sm"
      onRequestClose={onClose}
      actions={[
        <FlatButton
          key="close"
          label={<Trans>Close</Trans>}
          primary
          onClick={onClose}
        />,
      ]}
    >
      {!userId ? (
        loginState === 'done' ? (
          <CreateProfile
            onOpenLoginDialog={onOpenLoginDialog}
            onOpenCreateAccountDialog={onOpenCreateAccountDialog}
            message={
              <Trans>
                Log in to your account to create and manage your personal access
                tokens.
              </Trans>
            }
          />
        ) : (
          <PlaceholderLoader />
        )
      ) : (
        <ColumnStackLayout noMargin>
          <Text noMargin color="secondary">
            <Trans>
              A token connects an external AI agent, the MCP server of GDevelop
              or a script to your account, without sharing your password. Give
              each tool its own token with only the access it needs: you can
              revoke it at any time.
            </Trans>
          </Text>
          {hasLoadingError ? (
            <PlaceholderError onRetry={fetchPersonalAccessTokens}>
              <Trans>
                Your tokens could not be loaded. Check your internet connection
                and try again.
              </Trans>
            </PlaceholderError>
          ) : !personalAccessTokens ? (
            <PlaceholderLoader />
          ) : personalAccessTokens.length === 0 ? (
            <Paper background="medium" variant="outlined">
              <div className={classes.emptyState}>
                <span className={classNames(classes.tokenIcon, classes.large)}>
                  <Key />
                </span>
                <Text size="block-title" noMargin>
                  <Trans>No token yet</Trans>
                </Text>
                <Text noMargin color="secondary">
                  <Trans>
                    Create your first token to let a tool work with your games.
                    It is shown only once, when you create it.
                  </Trans>
                </Text>
                <RaisedButton
                  id="new-personal-access-token"
                  primary
                  icon={<Add fontSize="small" />}
                  label={<Trans>Create a token</Trans>}
                  onClick={openCreationForm}
                />
              </div>
            </Paper>
          ) : (
            <I18n>
              {({ i18n }) => (
                <ColumnStackLayout noMargin>
                  <LineStackLayout
                    noMargin
                    alignItems="center"
                    justifyContent="space-between"
                  >
                    <Text size="sub-title" noMargin>
                      <Trans>Your tokens</Trans>
                    </Text>
                    <RaisedButton
                      id="new-personal-access-token"
                      primary
                      icon={<Add fontSize="small" />}
                      label={<Trans>New token</Trans>}
                      onClick={openCreationForm}
                    />
                  </LineStackLayout>
                  {personalAccessTokens.map(personalAccessToken => (
                    <PersonalAccessTokenRow
                      key={personalAccessToken.id}
                      i18n={i18n}
                      personalAccessToken={personalAccessToken}
                      isRevoking={revokingTokenId === personalAccessToken.id}
                      onRevoke={() => onRevoke(personalAccessToken)}
                    />
                  ))}
                </ColumnStackLayout>
              )}
            </I18n>
          )}
        </ColumnStackLayout>
      )}
    </Dialog>
  );
};

export default PersonalAccessTokensDialog;
