// @flow
import * as React from 'react';

import muiDecorator from '../../ThemeDecorator';
import paperDecorator from '../../PaperDecorator';

import CompactPropertiesEditor from '../../../CompactPropertiesEditor';
import Layers from '../../../UI/CustomSvgIcons/Layers';

export default {
  title: 'CompactPropertiesEditor',
  component: CompactPropertiesEditor,
  decorators: [paperDecorator, muiDecorator],
};

const description =
  'Minimum floor to ceiling height that will still allow the floor area to be considered *walkable*.';

export const WithAndWithoutDescriptions = (): React.Node => {
  const [values, setValues] = React.useState<{ [string]: any }>({
    cellSize: 10,
    walkableDepth: 50,
    longName: 5,
    longNameWithDescription: 30,
    enabled: true,
    areaName: 'Ground',
    layer: 'Base layer',
  });
  const makeField = (
    name: string,
    label: string,
    valueType: string,
    withDescription: boolean,
    extra?: any
  ): any => ({
    name,
    getLabel: () => label,
    valueType,
    getValue: () => values[name],
    setValue: (instance: any, newValue: any) =>
      setValues(values => ({ ...values, [name]: newValue })),
    getDescription: withDescription ? () => description : undefined,
    ...extra,
  });

  return (
    <div style={{ width: 260 }}>
      <CompactPropertiesEditor
        schema={[
          makeField('cellSize', 'Cell size', 'number', false),
          makeField('walkableDepth', 'Walkable depth', 'number', true),
          makeField(
            'longName',
            'A very long property name that is truncated',
            'number',
            false
          ),
          makeField(
            'longNameWithDescription',
            'A very long property name with a description',
            'number',
            true
          ),
          makeField('enabled', 'Enabled', 'boolean', true),
          makeField('areaName', 'Area name', 'string', false),
          makeField('layer', 'Layer', 'string', true, {
            renderLeftIcon: className => <Layers className={className} />,
          }),
        ]}
        instances={[{}]}
        onRefreshAllFields={() => {}}
      />
    </div>
  );
};
