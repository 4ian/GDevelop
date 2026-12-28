// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import StatusChip, { type StatusChipTone } from '../../UI/StatusChip';
import { type PersonalAccessTokenScope } from '../../Utils/GDevelopServices/PersonalAccessToken';

export const personalAccessTokenScopes: Array<{|
  scope: PersonalAccessTokenScope,
  name: React.Node,
  description: React.Node,
  tone: StatusChipTone,
|}> = [
  {
    scope: 'read',
    name: <Trans>Read only</Trans>,
    description: (
      <Trans>See your games, their analytics, feedback and earnings.</Trans>
    ),
    tone: 'success',
  },
  {
    scope: 'write',
    name: <Trans>Read and write</Trans>,
    description: <Trans>Also change and publish your games.</Trans>,
    tone: 'info',
  },
  {
    scope: 'full',
    name: <Trans>Full access</Trans>,
    description: <Trans>Also delete things and spend your credits.</Trans>,
    tone: 'warning',
  },
];

export const PersonalAccessTokenScopeChip = ({
  scope,
}: {|
  scope: PersonalAccessTokenScope,
|}): React.Node => {
  const scopeDetails = personalAccessTokenScopes.find(
    scopeDetails => scopeDetails.scope === scope
  );
  // A scope added by the API after this version of the editor.
  if (!scopeDetails) return <StatusChip size="small" label={scope} />;
  return (
    <StatusChip
      size="small"
      tone={scopeDetails.tone}
      label={scopeDetails.name}
    />
  );
};
