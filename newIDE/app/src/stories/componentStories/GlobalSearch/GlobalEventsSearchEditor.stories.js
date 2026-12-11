// @flow

import * as React from 'react';
import { action } from '@storybook/addon-actions';

import { GlobalEventsSearchEditor } from '../../../MainFrame/EditorContainers/GlobalSearch/GlobalEventsSearchEditor';
import FixedHeightFlexContainer from '../../FixedHeightFlexContainer';
import { testProject } from '../../GDevelopJsInitializerDecorator';

export default {
  title: 'GlobalSearch/GlobalEventsSearchEditor',
  component: GlobalEventsSearchEditor,
};

export const Default = (): React.Node => (
  <FixedHeightFlexContainer height={600}>
    <GlobalEventsSearchEditor
      project={testProject.project}
      onNavigateToEventFromGlobalSearch={action(
        'onNavigateToEventFromGlobalSearch'
      )}
    />
  </FixedHeightFlexContainer>
);
