// @flow
import * as React from 'react';
import Text from '../../UI/Text';

/**
 * A name chosen by a player, as plain text. To be used as the header of a
 * confirmation: its message is displayed as Markdown, so a name written in it
 * could add a link or load an image.
 */
const UntrustedName = ({ name }: {| name: string |}): React.Node => (
  <Text
    size="sub-title"
    allowBrowserAutoTranslate={false}
    style={{ overflowWrap: 'anywhere' }}
  >
    {name}
  </Text>
);

export default UntrustedName;
