// @flow
import * as React from 'react';
import paperDecorator from '../../PaperDecorator';
import ProportionBar from '../../../UI/ProportionBar';
import GDevelopThemeContext from '../../../UI/Theme/GDevelopThemeContext';
import { ColumnStackLayout } from '../../../UI/Layout';

export default {
  title: 'UI Building Blocks/ProportionBar',
  component: ProportionBar,
  decorators: [paperDecorator],
};

export const Default = (): React.Node => {
  const { chart, statusIndicator } = React.useContext(GDevelopThemeContext);
  return (
    <ColumnStackLayout>
      {[[90, 10], [60, 30], [20, 40], [0, 100], [0, 0]].map(
        ([first, second]) => (
          <ProportionBar
            key={`${first}-${second}`}
            segments={[
              { key: 'first', percent: first, color: chart.dataColor1 },
              { key: 'second', percent: second, color: statusIndicator.error },
            ]}
          />
        )
      )}
    </ColumnStackLayout>
  );
};
