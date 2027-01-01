// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import Dialog, { DialogPrimaryButton } from '../../UI/Dialog';
import FlatButton from '../../UI/FlatButton';
import { ColumnStackLayout } from '../../UI/Layout';
import Checkbox from '../../UI/Checkbox';
import Text from '../../UI/Text';
import SemiControlledAutoComplete from '../../UI/SemiControlledAutoComplete';
import { type SharedItemCollection } from '../../Utils/GDevelopServices/OnlineData';

type Props = {|
  /** Empty to let the creator choose the collection. */
  initialCollectionName: string,
  knownCollectionNames: Array<string>,
  sharedItemCollections: Array<SharedItemCollection>,
  onSave: (
    name: string,
    settings: {| isApprovalRequired: boolean, isClosed: boolean |}
  ) => Promise<void>,
  onClose: () => void,
|};

const SharedItemCollectionDialog = ({
  initialCollectionName,
  knownCollectionNames,
  sharedItemCollections,
  onSave,
  onClose,
}: Props): React.Node => {
  const [name, setName] = React.useState<string>(initialCollectionName);
  const [isSaving, setIsSaving] = React.useState<boolean>(false);
  const trimmedName = name.trim();
  const savedSettings = sharedItemCollections.find(
    collection => collection.name === trimmedName
  );
  // Null until changed: what is saved for the chosen collection is shown.
  const [changedSettings, setChangedSettings] = React.useState<?{|
    isApprovalRequired: boolean,
    isClosed: boolean,
  |}>(null);
  const { isApprovalRequired, isClosed } = changedSettings ||
    savedSettings || { isApprovalRequired: false, isClosed: false };

  const canSave = !!trimmedName && !!changedSettings && !isSaving;
  const save = async () => {
    if (!canSave) return;
    setIsSaving(true);
    await onSave(trimmedName, { isApprovalRequired, isClosed });
    setIsSaving(false);
  };

  return (
    <Dialog
      title={<Trans>Collection settings</Trans>}
      open
      maxWidth="sm"
      actions={[
        <FlatButton
          label={<Trans>Cancel</Trans>}
          disabled={isSaving}
          onClick={onClose}
          key="cancel"
        />,
        <DialogPrimaryButton
          primary
          label={<Trans>Save</Trans>}
          disabled={!canSave}
          onClick={save}
          key="save"
        />,
      ]}
      cannotBeDismissed={isSaving}
      onRequestClose={onClose}
      onApply={save}
    >
      <ColumnStackLayout noMargin>
        {initialCollectionName ? (
          <Text noMargin allowBrowserAutoTranslate={false} size="sub-title">
            {initialCollectionName}
          </Text>
        ) : (
          <SemiControlledAutoComplete
            fullWidth
            floatingLabelText={<Trans>Name of the collection</Trans>}
            hintText={t`As written in the action publishing the items`}
            value={name}
            commitOnInputChange
            onChange={newName => {
              setName(newName);
              setChangedSettings(null);
            }}
            dataSource={knownCollectionNames.map(collectionName => ({
              text: collectionName,
              value: collectionName,
            }))}
            openOnFocus
          />
        )}
        <Checkbox
          label={<Trans>Approve the new items before they are visible</Trans>}
          checked={isApprovalRequired}
          disabled={isSaving || !trimmedName}
          onCheck={(e, checked) =>
            setChangedSettings({ isApprovalRequired: checked, isClosed })
          }
          tooltipOrHelperText={
            <Trans>
              Other players only see an item once you have approved it here.
            </Trans>
          }
        />
        <Checkbox
          label={<Trans>Close the collection</Trans>}
          checked={isClosed}
          disabled={isSaving || !trimmedName}
          onCheck={(e, checked) =>
            setChangedSettings({ isApprovalRequired, isClosed: checked })
          }
          tooltipOrHelperText={
            <Trans>
              Players can't publish anything new in it. The items it already has
              can still be seen.
            </Trans>
          }
        />
      </ColumnStackLayout>
    </Dialog>
  );
};

export default SharedItemCollectionDialog;
