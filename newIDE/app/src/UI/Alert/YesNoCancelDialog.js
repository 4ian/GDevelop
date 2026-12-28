// @flow
import * as React from 'react';
import { I18n } from '@lingui/react';
import { Trans } from '@lingui/macro';
import { type MessageDescriptor } from '../../Utils/i18n/MessageDescriptor.flow';

import Dialog, { DialogPrimaryButton } from '../Dialog';
import FlatButton from '../FlatButton';
import { MarkdownText } from '../MarkdownText';
import Text from '../Text';

type Props = {|
  open: boolean,
  title: MessageDescriptor,
  message: MessageDescriptor,
  header?: React.Node,
  onClickYes: () => void,
  onClickNo: () => void,
  onClickCancel: () => void,
  yesButtonLabel?: MessageDescriptor,
  noButtonLabel?: MessageDescriptor,
  cancelButtonLabel?: MessageDescriptor,
|};

function YesNoCancelDialog(props: Props): React.Node {
  return (
    <I18n>
      {({ i18n }) => (
        <Dialog
          id="yes-no-cancel-dialog"
          title={i18n._(props.title)}
          open={props.open}
          actions={[
            <FlatButton
              id="yes-no-cancel-dialog-no-button"
              key="no"
              keyboardFocused
              label={
                props.noButtonLabel ? (
                  i18n._(props.noButtonLabel)
                ) : (
                  <Trans>No</Trans>
                )
              }
              onClick={props.onClickNo}
            />,
            <DialogPrimaryButton
              id="yes-no-cancel-dialog-yes-button"
              key="yes"
              label={
                props.yesButtonLabel ? (
                  i18n._(props.yesButtonLabel)
                ) : (
                  <Trans>Yes</Trans>
                )
              }
              onClick={props.onClickYes}
              primary
            />,
          ]}
          secondaryActions={[
            <FlatButton
              id="yes-no-cancel-dialog-cancel-button"
              key="cancel"
              keyboardFocused
              label={
                props.cancelButtonLabel ? (
                  i18n._(props.cancelButtonLabel)
                ) : (
                  <Trans>Cancel</Trans>
                )
              }
              onClick={props.onClickCancel}
            />,
          ]}
          maxWidth="xs"
          fullscreen="never-even-on-mobile"
          onRequestClose={props.onClickCancel}
          onApply={props.onClickYes}
        >
          {props.header}
          <Text displayAsBlockContainer>
            <MarkdownText translatableSource={props.message} isStandaloneText />
          </Text>
        </Dialog>
      )}
    </I18n>
  );
}

export default YesNoCancelDialog;
