// @flow
import * as React from 'react';

import paperDecorator from '../../PaperDecorator';
import FixedWidthFlexContainer from '../../FixedWidthFlexContainer';
import CopyableText from '../../../UI/CopyableText';
import { ColumnStackLayout } from '../../../UI/Layout';

export default {
  title: 'UI Building Blocks/CopyableText',
  component: CopyableText,
  decorators: [paperDecorator],
};

const longText =
  '8d2f6c1ab94e7a30-Zk3vQ9pLm2Xr7TnB4wYc6HdJs1FgA5eUoK8iN0x4Qz-5c1e9b72d0a4';

// The button says "Copied" once clicked.
export const Default = (): React.Node => <CopyableText text="A1B2-C3D4-E5F6" />;

export const LongText = (): React.Node => <CopyableText text={longText} />;

// The button goes below a text too long to stay next to it.
export const InANarrowContainer = (): React.Node => (
  <FixedWidthFlexContainer width={280}>
    <ColumnStackLayout noMargin expand>
      <CopyableText text="A1B2-C3D4-E5F6" />
      <CopyableText text={longText} />
    </ColumnStackLayout>
  </FixedWidthFlexContainer>
);
