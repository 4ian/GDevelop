// @flow
import * as React from 'react';

import paperDecorator from '../../PaperDecorator';
import FixedWidthFlexContainer from '../../FixedWidthFlexContainer';
import DotSeparatedList from '../../../UI/DotSeparatedList';
import Text from '../../../UI/Text';

export default {
  title: 'UI Building Blocks/DotSeparatedList',
  component: DotSeparatedList,
  decorators: [paperDecorator],
};

const renderItems = () => [
  'Platformer',
  'Created on Mar 4, 2026',
  'Last edited: 2 hours ago',
  '12 scenes',
  '148 objects',
];

export const Default = (): React.Node => (
  <Text noMargin size="body-small" color="secondary">
    <DotSeparatedList>{renderItems()}</DotSeparatedList>
  </Text>
);

export const SingleItem = (): React.Node => (
  <Text noMargin color="secondary">
    <DotSeparatedList>Platformer</DotSeparatedList>
  </Text>
);

// An item that is not displayed has no dot.
export const WithConditionalAndStyledItems = (): React.Node => (
  <Text noMargin>
    <DotSeparatedList>
      <b>Platformer</b>
      {null}
      {false && 'Never displayed'}
      <i>12 scenes</i>
    </DotSeparatedList>
  </Text>
);

// No line starts with a dot, wherever the items wrap.
export const InNarrowContainers = (): React.Node => (
  <>
    {[420, 300, 180].map(width => (
      <FixedWidthFlexContainer key={width} width={width}>
        <Text size="body-small" color="secondary">
          <DotSeparatedList>{renderItems()}</DotSeparatedList>
        </Text>
      </FixedWidthFlexContainer>
    ))}
  </>
);
