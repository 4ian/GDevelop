// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import { I18n } from '@lingui/react';

const bytesPerKilobyte = 1024;
const bytesPerMegabyte = 1024 * 1024;

type Props = {|
  sizeInBytes: number,
|};

const DataSize = ({ sizeInBytes }: Props): React.Node => (
  <I18n>
    {({ i18n }) =>
      sizeInBytes >= bytesPerMegabyte ? (
        <Trans>
          {i18n.number(sizeInBytes / bytesPerMegabyte, {
            maximumFractionDigits: 1,
          })}{' '}
          MB
        </Trans>
      ) : (
        <Trans>
          {i18n.number(Math.ceil(sizeInBytes / bytesPerKilobyte))} KB
        </Trans>
      )
    }
  </I18n>
);

export default DataSize;
