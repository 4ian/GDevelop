// @flow
import React from 'react';
import {
  type RenderEditorContainerProps,
  type RenderEditorContainerPropsWithRef,
} from './BaseEditor';
import {
  type SceneEventsOutsideEditorChanges,
  type InstancesOutsideEditorChanges,
  type ObjectsOutsideEditorChanges,
  type ObjectGroupsOutsideEditorChanges,
  type WillDeleteObjectChanges,
  type ExtensionsOutsideEditorChanges,
} from '../../EditorFunctions/OutsideEditorChanges';
import ResourcesEditor from '../../ResourcesEditor';
import { type ObjectWithContext } from '../../ObjectsList/EnumerateObjects';
import {
  setEditorHotReloadNeeded,
  type HotReloadSteps,
} from '../../EmbeddedGame/EmbeddedGameFrame';

export class ResourcesEditorContainer extends React.Component<RenderEditorContainerProps> {
  editor: ?ResourcesEditor;

  shouldComponentUpdate(nextProps: RenderEditorContainerProps): any {
    // We stop updates when the component is inactive.
    // If it's active, was active or becoming active again we let update propagate.
    // Especially important to note that when becoming inactive, a "last" update is allowed.
    return this.props.isActive || nextProps.isActive;
  }

  getProject(): ?gdProject {
    return this.props.project;
  }

  getLayout(): ?gdLayout {
    return null;
  }

  updateToolbar() {
    if (this.editor) {
      this.editor.updateToolbar();
    } else {
      // Clear the toolbar if the editor is not ready yet to avoid showing stale toolbar
      // from the previous editor (e.g., HomePage)
      this.props.setToolbar(null);
    }
  }

  forceUpdateEditor() {
    // No updates to be done.
  }

  onEventsBasedObjectChildrenEdited(
    eventsBasedObject: gdEventsBasedObject,
    options?: {| editedObject?: ?gdObject, hasResourceChanged?: boolean |}
  ) {
    if (this.editor) this.editor.refreshResourcesList();
  }

  onSceneObjectEdited(
    scene: gdLayout,
    objectWithContext: ObjectWithContext,
    hasResourceChanged?: boolean
  ) {
    if (this.editor) this.editor.refreshResourcesList();
  }

  onSceneObjectsDeleted(scene: gdLayout) {
    if (this.editor) this.editor.refreshResourcesList();
  }

  onSceneEventsModifiedOutsideEditor(changes: SceneEventsOutsideEditorChanges) {
    if (this.editor) this.editor.refreshResourcesList();
  }

  selectAllInsideEditor() {
    // No thing to be done.
  }

  notifyChangesToInGameEditor(hotReloadSteps: HotReloadSteps) {
    setEditorHotReloadNeeded(hotReloadSteps);
  }

  switchInGameEditorIfNoHotReloadIsNeeded() {}

  onInstancesModifiedOutsideEditor(changes: InstancesOutsideEditorChanges) {
    // No thing to be done.
  }

  onObjectsModifiedOutsideEditor(changes: ObjectsOutsideEditorChanges) {
    if (this.editor) this.editor.refreshResourcesList();
  }

  onWillDeleteObject(changes: WillDeleteObjectChanges) {
    // No thing to be done.
  }

  onExtensionsModifiedOutsideEditor(changes: ExtensionsOutsideEditorChanges) {
    if (this.editor) this.editor.refreshResourcesList();
  }

  onObjectGroupsModifiedOutsideEditor(
    changes: ObjectGroupsOutsideEditorChanges
  ) {
    // No thing to be done.
  }

  componentDidUpdate(prevProps: RenderEditorContainerProps) {
    if (
      this.editor &&
      this.props.isActive &&
      prevProps.isActive !== this.props.isActive
    )
      this.editor.refreshResourcesList();
  }

  render(): any {
    const { project } = this.props;
    if (!project) return null;

    return (
      <ResourcesEditor
        isActive={this.props.isActive}
        setToolbar={this.props.setToolbar}
        onDeleteResource={this.props.onDeleteResource}
        onRenameResource={this.props.onRenameResource}
        resourceManagementProps={this.props.resourceManagementProps}
        ref={editor => (this.editor = editor)}
        fileMetadata={this.props.fileMetadata}
        project={project}
        storageProvider={this.props.storageProvider}
        onOpenLayout={this.props.onOpenLayout}
        onOpenCustomObjectEditor={this.props.onOpenCustomObjectEditor}
        onNavigateToEventFromGlobalSearch={
          this.props.onNavigateToEventFromGlobalSearch
        }
        onOpenEventsFunctionsExtension={
          this.props.onOpenEventsFunctionsExtension
        }
      />
    );
  }
}

export const renderResourcesEditorContainer = (
  props: RenderEditorContainerPropsWithRef
): React.Node => <ResourcesEditorContainer {...props} />;
