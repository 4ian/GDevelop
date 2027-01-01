// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import Dialog from '../../UI/Dialog';
import FlatButton from '../../UI/FlatButton';
import CodeSnippet from '../../UI/CodeSnippet';
import PlaceholderError from '../../UI/PlaceholderError';
import PlaceholderLoader from '../../UI/PlaceholderLoader';
import {
  getSharedItem,
  type OnlineDataRequestContext,
  type SharedItem,
} from '../../Utils/GDevelopServices/OnlineData';

type Props = {|
  requestContext: OnlineDataRequestContext,
  sharedItem: SharedItem,
  onClose: () => void,
|};

/** What a player published, to decide if it can stay visible. */
const SharedItemContentDialog = ({
  requestContext,
  sharedItem,
  onClose,
}: Props): React.Node => {
  const [content, setContent] = React.useState<?string>(null);
  const [hasError, setHasError] = React.useState<boolean>(false);

  const loadContent = React.useCallback(
    async () => {
      setHasError(false);
      try {
        const { value } = await getSharedItem(requestContext, sharedItem.id);
        setContent(
          typeof value === 'string'
            ? value
            : JSON.stringify(value, null, 2) || ''
        );
      } catch (error) {
        console.error('Unable to load the content of a shared item:', error);
        setHasError(true);
      }
    },
    [requestContext, sharedItem.id]
  );
  React.useEffect(
    () => {
      loadContent();
    },
    [loadContent]
  );

  return (
    <Dialog
      title={sharedItem.name}
      open
      maxWidth="md"
      actions={[
        <FlatButton
          label={<Trans>Close</Trans>}
          onClick={onClose}
          key="close"
        />,
      ]}
      onRequestClose={onClose}
    >
      {hasError ? (
        <PlaceholderError onRetry={loadContent}>
          <Trans>The content could not be loaded.</Trans>
        </PlaceholderError>
      ) : content === null || content === undefined ? (
        <PlaceholderLoader />
      ) : (
        <CodeSnippet code={content} />
      )}
    </Dialog>
  );
};

export default SharedItemContentDialog;
