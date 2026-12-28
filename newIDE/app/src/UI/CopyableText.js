// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import Text from './Text';
import Paper from './Paper';
import RaisedButton from './RaisedButton';
import Copy from './CustomSvgIcons/Copy';
import Check from './CustomSvgIcons/Check';
import { copyTextToClipboard } from '../Utils/Clipboard';
import classes from './CopyableText.module.css';

type Props = {|
  text: string,
  copyButtonId?: string,
|};

/**
 * A raw value to take away (a token, a key, an identifier...), displayed in
 * full in a monospaced font next to a button copying it, which then tells that
 * it was copied.
 */
const CopyableText = ({ text, copyButtonId }: Props): React.Node => {
  const [copiedText, setCopiedText] = React.useState<?string>(null);
  const isCopied = copiedText === text;

  return (
    <Paper background="dark" variant="outlined">
      <div className={classes.container}>
        <Text noMargin allowSelection allowBrowserAutoTranslate={false}>
          <span className={classes.text}>{text}</span>
        </Text>
        <RaisedButton
          id={copyButtonId}
          primary
          icon={
            isCopied ? <Check fontSize="small" /> : <Copy fontSize="small" />
          }
          label={isCopied ? <Trans>Copied</Trans> : <Trans>Copy</Trans>}
          onClick={async () => {
            await copyTextToClipboard(text);
            setCopiedText(text);
          }}
        />
      </div>
    </Paper>
  );
};

export default CopyableText;
