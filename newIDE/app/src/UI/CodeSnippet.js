// @flow
import * as React from 'react';
import Text from './Text';
import Paper from './Paper';
import classes from './CodeSnippet.module.css';

type Props = {|
  code: string,
|};

/**
 * A command, a header or a few lines of any language to read or select, in a
 * monospaced font. Lines are never wrapped: a long one scrolls.
 * Use `LightweightJavaScriptCodeBlock` to display JavaScript.
 */
const CodeSnippet = ({ code }: Props): React.Node => (
  <Paper background="dark" variant="outlined" style={{ overflow: 'hidden' }}>
    <div className={classes.container}>
      <Text
        noMargin
        allowSelection
        allowBrowserAutoTranslate={false}
        size="body-small"
      >
        <span className={classes.code}>{code}</span>
      </Text>
    </div>
  </Paper>
);

export default CodeSnippet;
