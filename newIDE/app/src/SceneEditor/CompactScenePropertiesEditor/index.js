// @flow
import { type I18n as I18nType } from '@lingui/core';
import * as React from 'react';
import { type UnsavedChanges } from '../../MainFrame/UnsavedChangesContext';
import VariablesList, {
  type HistoryHandler,
  type VariablesListInterface,
} from '../../VariablesList/VariablesList';
import { type ProjectScopedContainersAccessor } from '../../InstructionOrExpression/EventsScope';
import ErrorBoundary from '../../UI/ErrorBoundary';
import ScrollView, { type ScrollViewInterface } from '../../UI/ScrollView';
import { Column, LargeSpacer, Line, marginsSize } from '../../UI/Grid';
import Text from '../../UI/Text';
import { Trans } from '@lingui/macro';
import IconButton from '../../UI/IconButton';
import EventsRootVariablesFinder from '../../Utils/EventsRootVariablesFinder';
import { TopLevelCollapsibleSection } from '../../CompactPropertiesEditor/TopLevelCollapsibleSection';
import { type ResourceManagementProps } from '../../ResourcesList/ResourceSource';
import { ColumnStackLayout, LineStackLayout } from '../../UI/Layout';
import SceneIcon from '../../UI/CustomSvgIcons/Scene';
import { usePersistedScrollPosition } from '../../Utils/UsePersistedScrollPosition';
import { usePersistedCollapsedSection } from '../../Utils/UsePersistedCollapsedSection';
import Help from '../../UI/CustomSvgIcons/Help';
import { getHelpLink } from '../../Utils/HelpLink';
import Window from '../../Utils/Window';
import Link from '../../UI/Link';
import { CompactPropertiesEditorByVisibility } from '../../CompactPropertiesEditor/CompactPropertiesEditorByVisibility';
import { useForceRecompute } from '../../Utils/UseForceUpdate';
import { makeSchema } from './CompactScenePropertiesSchema';
import EmptyMessage from '../../UI/EmptyMessage';
import useVariablesContainerRefactoring from '../../VariablesList/useVariablesContainerRefactoring';
import { CompactBehaviorSharedDataPropertiesEditorList } from './CompactBehaviorSharedDataPropertiesEditorList';

export const styles = {
  icon: {
    fontSize: 18,
  },
  scrollView: {
    paddingTop: marginsSize,
    // In theory, should not be needed (the children should be responsible for not
    // overflowing the parent). In practice, even when no horizontal scroll is shown
    // on Chrome, it might happen on Safari. Prevent any scroll to be 100% sure no
    // scrollbar will be shown.
    overflowX: 'hidden',
  },
  hiddenContent: { display: 'none' },
  subPanelContentContainer: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    paddingLeft: marginsSize * 3,
    paddingRight: marginsSize,
  },
};

const sceneVariablesHelpLink = getHelpLink(
  '/all-features/variables/scene-variables'
);

type Props = {|
  project: gdProject,
  scene: gdLayout,
  resourceManagementProps: ResourceManagementProps,
  openSceneVariables: () => void,
  onBackgroundColorChanged: () => void,
  onRenderer3DWorldScaleFieldChanged: () => void,
  projectScopedContainersAccessor: ProjectScopedContainersAccessor,
  unsavedChanges?: ?UnsavedChanges,
  i18n: I18nType,
  historyHandler?: HistoryHandler,
|};

export const CompactScenePropertiesEditor = ({
  project,
  resourceManagementProps,
  scene,
  openSceneVariables,
  onBackgroundColorChanged,
  onRenderer3DWorldScaleFieldChanged,
  projectScopedContainersAccessor,
  unsavedChanges,
  i18n,
  historyHandler,
}: Props): React.Node => {
  const variablesListRef = React.useRef<?VariablesListInterface>(null);

  const helpLink = getHelpLink('/interface/scene-editor/');

  const [schemaRecomputeTrigger, forceRecomputeSchema] = useForceRecompute();
  const scrollViewRef = React.useRef<?ScrollViewInterface>(null);
  const scrollKey = 'scene-' + scene.ptr;

  const persistedPanelStateId = scene.getName();

  const onScroll = usePersistedScrollPosition({
    project,
    scrollViewRef,
    scrollKey,
    persistedPanelStateId,
    persistedPanelStateType: 'scene',
  });
  const {
    isSectionFolded,
    setSectionFolded,
    toggleSectionFolded,
  } = usePersistedCollapsedSection({
    project,
    persistedPanelStateId,
    persistedPanelStateType: 'scene',
    foldedByDefault: true,
  });

  // Variable refactoring: snapshot on mount, apply on unmount/scene change.
  const { onVariablesUpdated } = useVariablesContainerRefactoring({
    project,
    variablesContainer: scene.getVariables(),
    initialInstances: null,
    objectName: null,
    eventsBasedObject: null,
    enabled: true,
    objectGroup: null,
    objectsContainer: null,
    globalObjectsContainer: null,
  });

  const propertiesSchema = React.useMemo(
    () => {
      if (schemaRecomputeTrigger) {
        // schemaRecomputeTrigger allows to invalidate the schema when required.
      }
      return makeSchema({
        i18n,
        onBackgroundColorChanged,
        onRenderer3DWorldScaleFieldChanged,
      });
    },
    [
      schemaRecomputeTrigger,
      i18n,
      onBackgroundColorChanged,
      onRenderer3DWorldScaleFieldChanged,
    ]
  );

  return (
    <ErrorBoundary
      componentTitle={<Trans>Scene properties</Trans>}
      scope="scene-editor-scene-properties"
    >
      <ScrollView
        ref={scrollViewRef}
        autoHideScrollbar
        style={styles.scrollView}
        key={scrollKey}
        onScroll={onScroll}
      >
        <Column expand noMargin id="scene-properties-editor" noOverflowParent>
          <ColumnStackLayout expand noOverflowParent>
            <LineStackLayout
              noMargin
              alignItems="center"
              justifyContent="space-between"
            >
              <LineStackLayout noMargin alignItems="center">
                <SceneIcon style={styles.icon} />
                <Text size="body" noMargin>
                  {scene.getName()}
                </Text>
                {helpLink && (
                  <IconButton
                    size="small"
                    onClick={() => {
                      Window.openExternalURL(helpLink);
                    }}
                  >
                    <Help style={styles.icon} />
                  </IconButton>
                )}
              </LineStackLayout>
            </LineStackLayout>
          </ColumnStackLayout>
          <TopLevelCollapsibleSection
            title={<Trans>Properties</Trans>}
            isFolded={isSectionFolded('properties')}
            toggleFolded={() => toggleSectionFolded('properties')}
            renderContent={() => (
              <ColumnStackLayout noMargin noOverflowParent>
                <CompactPropertiesEditorByVisibility
                  project={project}
                  schema={propertiesSchema}
                  instances={[scene]}
                  onInstancesModified={() => {
                    // TODO: undo/redo?
                  }}
                  resourceManagementProps={resourceManagementProps}
                  placeholder=""
                  onRefreshAllFields={forceRecomputeSchema}
                />
              </ColumnStackLayout>
            )}
          />
          <CompactBehaviorSharedDataPropertiesEditorList
            project={project}
            resourceManagementProps={resourceManagementProps}
            objectsContainer={scene.getObjects()}
            isFolded={isSectionFolded('behaviors')}
            toggleFolded={() => toggleSectionFolded('behaviors')}
            unsavedChanges={unsavedChanges}
            historyHandler={historyHandler}
          />
          <TopLevelCollapsibleSection
            title={<Trans>Scene Variables</Trans>}
            isFolded={isSectionFolded('variables')}
            toggleFolded={() => toggleSectionFolded('variables')}
            onOpenFullEditor={() => openSceneVariables()}
            onAdd={() => {
              if (variablesListRef.current) {
                variablesListRef.current.addVariable();
              }
              setSectionFolded('variables', false);
            }}
            renderContentAsHiddenWhenFolded={
              true /* Allows to keep a ref to the variables list for add button to work. */
            }
            noContentMargin
            renderContent={() => (
              <VariablesList
                ref={variablesListRef}
                projectScopedContainersAccessor={
                  projectScopedContainersAccessor
                }
                directlyStoreValueChangesWhileEditing
                variablesContainer={scene.getVariables()}
                areObjectVariables
                size="compact"
                onComputeAllVariableNames={() =>
                  EventsRootVariablesFinder.findAllLayoutVariables(
                    project.getCurrentPlatform(),
                    project,
                    scene
                  )
                }
                historyHandler={historyHandler}
                onVariablesUpdated={onVariablesUpdated}
                toolbarIconStyle={styles.icon}
                compactEmptyPlaceholderText={
                  <Trans>
                    There are no{' '}
                    <Link
                      href={sceneVariablesHelpLink}
                      onClick={() =>
                        Window.openExternalURL(sceneVariablesHelpLink)
                      }
                    >
                      variables
                    </Link>{' '}
                    on this scene.
                  </Trans>
                }
                isListLocked={false}
              />
            )}
          />
          <LargeSpacer />
          <Line>
            <EmptyMessage>
              <Trans>
                Click on an instance on the canvas or an object in the list to
                display their properties.
              </Trans>
            </EmptyMessage>
          </Line>
        </Column>
      </ScrollView>
    </ErrorBoundary>
  );
};
