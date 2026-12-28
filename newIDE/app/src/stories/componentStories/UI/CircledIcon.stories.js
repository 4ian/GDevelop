// @flow
import * as React from 'react';

import paperDecorator from '../../PaperDecorator';
import CircledIcon from '../../../UI/CircledIcon';
import { LineStackLayout } from '../../../UI/Layout';
import Key from '../../../UI/CustomSvgIcons/Key';
import Add from '../../../UI/CustomSvgIcons/Add';

export default {
  title: 'UI Building Blocks/CircledIcon',
  component: CircledIcon,
  decorators: [paperDecorator],
};

export const Default = (): React.Node => (
  <LineStackLayout noMargin alignItems="center">
    <CircledIcon>
      <Key />
    </CircledIcon>
    <CircledIcon>
      <Add />
    </CircledIcon>
  </LineStackLayout>
);

export const Large = (): React.Node => (
  <LineStackLayout noMargin alignItems="center">
    <CircledIcon size="large">
      <Key />
    </CircledIcon>
    <CircledIcon size="large">
      <Add />
    </CircledIcon>
  </LineStackLayout>
);
