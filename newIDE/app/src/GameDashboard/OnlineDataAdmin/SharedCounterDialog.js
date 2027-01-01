// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import Dialog, { DialogPrimaryButton } from '../../UI/Dialog';
import FlatButton from '../../UI/FlatButton';
import { ColumnStackLayout } from '../../UI/Layout';
import SemiControlledTextField from '../../UI/SemiControlledTextField';
import { type SharedCounter } from '../../Utils/GDevelopServices/OnlineData';

const maximumNameLength = 50;
const defaultMaximumIncrement = 10;

const isInteger = (text: string, minimum: number): boolean =>
  /^-?\d+$/.test(text.trim()) &&
  Number.isSafeInteger(Number(text)) &&
  Number(text) >= minimum;

type Props = {|
  /** Not set to create a counter. */
  sharedCounter: ?SharedCounter,
  onSave: ({|
    name: string,
    value: number,
    maximumIncrement: number,
  |}) => Promise<void>,
  onClose: () => void,
|};

const SharedCounterDialog = ({
  sharedCounter,
  onSave,
  onClose,
}: Props): React.Node => {
  const [name, setName] = React.useState<string>(
    sharedCounter ? sharedCounter.name : ''
  );
  const [value, setValue] = React.useState<string>(
    String(sharedCounter ? sharedCounter.value : 0)
  );
  const [maximumIncrement, setMaximumIncrement] = React.useState<string>(
    String(
      sharedCounter ? sharedCounter.maximumIncrement : defaultMaximumIncrement
    )
  );
  const [isSaving, setIsSaving] = React.useState<boolean>(false);

  const isValueValid = isInteger(value, 0);
  const isMaximumIncrementValid = isInteger(maximumIncrement, 1);
  const canSave =
    !!name.trim() && isValueValid && isMaximumIncrementValid && !isSaving;

  const save = async () => {
    if (!canSave) return;
    setIsSaving(true);
    await onSave({
      name: name.trim(),
      value: Number(value),
      maximumIncrement: Number(maximumIncrement),
    });
    setIsSaving(false);
  };

  return (
    <Dialog
      title={
        sharedCounter ? (
          <Trans>Edit the counter "{sharedCounter.name}"</Trans>
        ) : (
          <Trans>Add a counter</Trans>
        )
      }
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
          label={sharedCounter ? <Trans>Save</Trans> : <Trans>Add</Trans>}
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
        {!sharedCounter && (
          <SemiControlledTextField
            fullWidth
            autoFocus="desktop"
            floatingLabelText={<Trans>Name</Trans>}
            translatableHintText={t`As written in the action increasing it`}
            value={name}
            maxLength={maximumNameLength}
            onChange={setName}
          />
        )}
        <SemiControlledTextField
          fullWidth
          type="number"
          min={0}
          floatingLabelText={
            sharedCounter ? <Trans>Value</Trans> : <Trans>Starts at</Trans>
          }
          value={value}
          errorText={
            isValueValid ? null : (
              <Trans>Enter a whole number, 0 or more.</Trans>
            )
          }
          onChange={setValue}
        />
        <SemiControlledTextField
          fullWidth
          type="number"
          min={1}
          floatingLabelText={<Trans>Maximum added at once by a player</Trans>}
          value={maximumIncrement}
          errorText={
            isMaximumIncrementValid ? null : (
              <Trans>Enter a whole number, 1 or more.</Trans>
            )
          }
          onChange={setMaximumIncrement}
        />
      </ColumnStackLayout>
    </Dialog>
  );
};

export default SharedCounterDialog;
