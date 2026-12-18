// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import { type UnsavedChanges } from '../../MainFrame/UnsavedChangesContext';
import { type HistoryHandler } from '../../VariablesList/VariablesList';
import { Column } from '../../UI/Grid';
import { CompactBehaviorSharedDataPropertiesEditor } from './CompactBehaviorSharedDataPropertiesEditor';
import { CollapsibleSubPanel } from '../../ObjectEditor/CompactObjectPropertiesEditor';
import { TopLevelCollapsibleSection } from '../../CompactPropertiesEditor/TopLevelCollapsibleSection';
import { type ResourceManagementProps } from '../../ResourcesList/ResourceSource';
import { ColumnStackLayout } from '../../UI/Layout';
import { IconContainer } from '../../UI/IconContainer';
import EmptyMessage from '../../UI/EmptyMessage';
import propertiesMapToSchema from '../../PropertiesEditor/PropertiesMapToSchema';
import useForceUpdate from '../../Utils/UseForceUpdate';

const gd: libGDevelop = global.gd;

const noop = () => {};

type Props = {|
  project: gdProject,
  objectsContainer: gdObjectsContainer,
  isFolded: boolean,
  toggleFolded: () => void,
  resourceManagementProps: ResourceManagementProps,
  unsavedChanges?: ?UnsavedChanges,
  historyHandler?: HistoryHandler,
|};

export const CompactBehaviorSharedDataPropertiesEditorList = ({
  project,
  resourceManagementProps,
  objectsContainer,
  isFolded,
  toggleFolded,
  unsavedChanges,
  historyHandler,
}: Props): React.Node => {
  const forceUpdate = useForceUpdate();

  const allVisibleBehaviors = objectsContainer
    .getAllBehaviorSharedDataNames()
    .toJSArray()
    .map(behaviorName => objectsContainer.getBehaviorSharedData(behaviorName))
    .filter(
      behaviorSharedData =>
        behaviorSharedData
          .getProperties()
          .keys()
          .size() > 0
    );

  return (
    <TopLevelCollapsibleSection
      title={<Trans>Behaviors</Trans>}
      isFolded={isFolded}
      toggleFolded={toggleFolded}
      renderContent={() =>
        allVisibleBehaviors.length === 0 ? (
          <Column>
            <EmptyMessage>
              <Trans>
                No behavior on this scene has properties that can be configured.
                Behaviors are added on objects, and their scene-wide properties,
                if any, are displayed here.
              </Trans>
            </EmptyMessage>
          </Column>
        ) : (
          <ColumnStackLayout noMargin>
            {allVisibleBehaviors.map(behaviorSharedData => {
              const behaviorTypeName = behaviorSharedData.getTypeName();
              const behaviorMetadata = gd.MetadataProvider.getBehaviorMetadata(
                gd.JsPlatform.get(),
                behaviorTypeName
              );
              const iconUrl = behaviorMetadata.getIconFilename();

              const isEmpty =
                propertiesMapToSchema({
                  properties: behaviorSharedData.getProperties(),
                  defaultValueProperties: behaviorMetadata
                    ? behaviorMetadata.getSharedProperties()
                    : null,
                  getPropertyValue: () => '',
                  onUpdateProperty: noop,
                  layersContainer: null,
                  shouldDisabledFieldsWithMixedValues: false,
                }).length === 0;
              return (
                !isEmpty && (
                  <CollapsibleSubPanel
                    key={behaviorSharedData.ptr}
                    renderContent={() => (
                      <CompactBehaviorSharedDataPropertiesEditor
                        project={project}
                        behaviorMetadata={behaviorMetadata}
                        behaviorSharedData={behaviorSharedData}
                        resourceManagementProps={resourceManagementProps}
                        unsavedChanges={unsavedChanges}
                      />
                    )}
                    isFolded={behaviorSharedData.isFolded()}
                    toggleFolded={() => {
                      behaviorSharedData.setFolded(
                        !behaviorSharedData.isFolded()
                      );
                      forceUpdate();
                    }}
                    titleIcon={
                      iconUrl ? (
                        <IconContainer
                          src={iconUrl}
                          alt={behaviorMetadata.getFullName()}
                          size={16}
                        />
                      ) : null
                    }
                    title={behaviorSharedData.getName()}
                  />
                )
              );
            })}
          </ColumnStackLayout>
        )
      }
    />
  );
};
