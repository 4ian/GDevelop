// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import { I18n } from '@lingui/react';
import AlertMessage from '../UI/AlertMessage';
import Checkbox from '../UI/Checkbox';
import { ColumnStackLayout } from '../UI/Layout';
import SemiControlledTextField from '../UI/SemiControlledTextField';
import Text from '../UI/Text';

type Props = {|
  areCloudSavesEnabled: boolean,
  onChangeCloudSavesEnabled: boolean => void,
  /** Separated by commas. */
  deviceOnlyStorageNames: string,
  onChangeDeviceOnlyStorageNames: string => void,
  isStorageSharedWithOtherGames: boolean,
  onChangeStorageSharedWithOtherGames: boolean => void,
|};

/** The project properties about what the game saves for its players. */
const StoredDataProperties = ({
  areCloudSavesEnabled,
  onChangeCloudSavesEnabled,
  deviceOnlyStorageNames,
  onChangeDeviceOnlyStorageNames,
  isStorageSharedWithOtherGames,
  onChangeStorageSharedWithOtherGames,
}: Props): React.Node => (
  <I18n>
    {({ i18n }) => (
      <ColumnStackLayout noMargin>
        <Text size="block-title">
          <Trans>Cloud saves</Trans>
        </Text>
        <Checkbox
          label={
            <Trans>
              Save the progress of players online, so that they find it on all
              their devices
            </Trans>
          }
          checked={areCloudSavesEnabled && !isStorageSharedWithOtherGames}
          disabled={isStorageSharedWithOtherGames}
          onCheck={(e, checked) => onChangeCloudSavesEnabled(checked)}
          tooltipOrHelperText={
            <Trans>
              What the game saves with the storage and Save State actions is
              sent online when the player is logged in. This is automatic on
              gd.games. Elsewhere, use the action "Open authentication window"
              to let them log in.
            </Trans>
          }
        />
        {isStorageSharedWithOtherGames ? (
          <AlertMessage kind="info">
            <Trans>
              Cloud saves are not available when stored data is shared with
              other games (see the option below).
            </Trans>
          </AlertMessage>
        ) : (
          areCloudSavesEnabled && (
            <SemiControlledTextField
              fullWidth
              floatingLabelText={
                <Trans>Storages kept on the device only</Trans>
              }
              translatableHintText={t`For example: Settings, Controls`}
              helperMarkdownText={i18n._(
                t`The names of the storages not to send online, separated by commas. Useful for what depends on the device, like the volume.`
              )}
              value={deviceOnlyStorageNames}
              onChange={onChangeDeviceOnlyStorageNames}
            />
          )
        )}
        <Text size="block-title">
          <Trans>Stored data</Trans>
        </Text>
        <Checkbox
          label={
            <Trans>
              Share stored data with the other games of the same website
            </Trans>
          }
          checked={isStorageSharedWithOtherGames}
          onCheck={(e, checked) => onChangeStorageSharedWithOtherGames(checked)}
          tooltipOrHelperText={
            <Trans>
              For example, for a game to read the progress of its prequel. Both
              games need this option, and any other game of the website can then
              change this data.
            </Trans>
          }
        />
      </ColumnStackLayout>
    )}
  </I18n>
);

export default StoredDataProperties;
