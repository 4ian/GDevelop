// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import { type I18n as I18nType } from '@lingui/core';

import CompactPropertiesEditor from '../../CompactPropertiesEditor';
import { type Schema } from '../../PropertiesEditor/PropertiesEditorSchema';
import { Column, Spacer, marginsSize } from '../../UI/Grid';
import { type UnsavedChanges } from '../../MainFrame/UnsavedChangesContext';
import ScrollView, { type ScrollViewInterface } from '../../UI/ScrollView';
import useForceUpdate from '../../Utils/UseForceUpdate';
import ErrorBoundary from '../../UI/ErrorBoundary';
import { makeSchema } from './CompactEventsBasedObjectVariantPropertiesSchema';
import Rectangle from '../../Utils/Rectangle';
import { CompactBehaviorSharedDataPropertiesEditorList } from '../CompactScenePropertiesEditor/CompactBehaviorSharedDataPropertiesEditorList';
import { usePersistedCollapsedSection } from '../../Utils/UsePersistedCollapsedSection';
import { type ResourceManagementProps } from '../../ResourcesList/ResourceSource';
import { type HistoryHandler } from '../../VariablesList/VariablesList';

export const styles = {
  icon: {
    fontSize: 18,
  },
  scrollView: { paddingTop: marginsSize },
};

const noRefreshOfAllFields = () => {
  console.warn(
    "An instance tried to refresh all fields, but the editor doesn't support it."
  );
};

type Props = {|
  i18n: I18nType,
  unsavedChanges?: ?UnsavedChanges,
  historyHandler?: HistoryHandler,
  project: gdProject,
  eventsFunctionsExtension: gdEventsFunctionsExtension,
  eventsBasedObject: gdEventsBasedObject,
  eventsBasedObjectVariant: gdEventsBasedObjectVariant,
  getContentAABB: () => Rectangle | null,
  onEventsBasedObjectChildrenEdited: () => void,
  resourceManagementProps: ResourceManagementProps,
|};

export const CompactEventsBasedObjectVariantPropertiesEditor = ({
  i18n,
  unsavedChanges,
  historyHandler,
  project,
  eventsFunctionsExtension,
  eventsBasedObject,
  eventsBasedObjectVariant,
  getContentAABB,
  onEventsBasedObjectChildrenEdited,
  resourceManagementProps,
}: Props): React.Node => {
  const forceUpdate = useForceUpdate();

  const scrollViewRef = React.useRef<?ScrollViewInterface>(null);

  const instanceSchema = React.useMemo<Schema>(
    () =>
      makeSchema({
        i18n,
        forceUpdate,
        eventsBasedObject,
        eventsBasedObjectVariant,
        getContentAABB,
        onEventsBasedObjectChildrenEdited,
      }),
    [
      i18n,
      forceUpdate,
      eventsBasedObject,
      eventsBasedObjectVariant,
      getContentAABB,
      onEventsBasedObjectChildrenEdited,
    ]
  );

  const persistedPanelStateId =
    eventsFunctionsExtension.getName() +
    '.' +
    eventsBasedObject.getName() +
    '.' +
    eventsBasedObjectVariant.getName();

  const { isSectionFolded, toggleSectionFolded } = usePersistedCollapsedSection(
    {
      project,
      persistedPanelStateId,
      persistedPanelStateType: 'variant',
      foldedByDefault: true,
    }
  );

  return (
    <ErrorBoundary
      componentTitle={<Trans>Custom object variant properties</Trans>}
      scope="scene-editor-events-based-object-variant-properties"
    >
      <ScrollView
        ref={scrollViewRef}
        autoHideScrollbar
        style={styles.scrollView}
        key={eventsBasedObjectVariant.ptr}
      >
        <Column
          expand
          noMargin
          id="scene-editor-events-based-object-variant-properties"
        >
          <Column>
            <CompactPropertiesEditor
              unsavedChanges={unsavedChanges}
              schema={instanceSchema}
              instances={[eventsBasedObjectVariant]}
              onInstancesModified={() => onEventsBasedObjectChildrenEdited()}
              onRefreshAllFields={noRefreshOfAllFields}
            />
            <Spacer />
            <CompactBehaviorSharedDataPropertiesEditorList
              project={project}
              resourceManagementProps={resourceManagementProps}
              objectsContainer={eventsBasedObject.getObjects()}
              isFolded={isSectionFolded('behaviors')}
              toggleFolded={() => toggleSectionFolded('behaviors')}
              unsavedChanges={unsavedChanges}
              historyHandler={historyHandler}
            />
          </Column>
        </Column>
      </ScrollView>
    </ErrorBoundary>
  );
};
