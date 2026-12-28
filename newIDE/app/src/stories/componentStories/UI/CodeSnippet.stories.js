// @flow
import * as React from 'react';

import paperDecorator from '../../PaperDecorator';
import FixedWidthFlexContainer from '../../FixedWidthFlexContainer';
import CodeSnippet from '../../../UI/CodeSnippet';

export default {
  title: 'UI Building Blocks/CodeSnippet',
  component: CodeSnippet,
  decorators: [paperDecorator],
};

export const Default = (): React.Node => (
  <CodeSnippet code="Authorization: Bearer <token>" />
);

export const SeveralLines = (): React.Node => (
  <CodeSnippet
    code={`cd my-game
npm install
  npm run build -- --target web`}
  />
);

// A line too long scrolls instead of being wrapped or widening the container.
export const InANarrowContainer = (): React.Node => (
  <FixedWidthFlexContainer width={280}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <CodeSnippet code="NODE_ENV=production npm run build -- --target web --output ./dist" />
    </div>
  </FixedWidthFlexContainer>
);
