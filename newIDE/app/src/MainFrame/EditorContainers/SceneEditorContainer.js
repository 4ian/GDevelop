// @flow
import * as React from 'react';
import { prepareInstancesEditorSettings } from '../../InstancesEditor/InstancesEditorSettings';
import SceneEditor from '../../SceneEditor';
import {
  serializeToJSObject,
  unserializeFromJSObject,
} from '../../Utils/Serializer';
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
import { ProjectScopedContainersAccessor } from '../../InstructionOrExpression/EventsScope';
import { type ObjectWithContext } from '../../ObjectsList/EnumerateObjects';
import {
  switchToSceneEdition,
  setEditorHotReloadNeeded,
  type HotReloadSteps,
  switchInGameEditorIfNoHotReloadIsNeeded,
} from '../../EmbeddedGame/EmbeddedGameFrame';
import PreferencesContext from '../../MainFrame/Preferences/PreferencesContext';

export class SceneEditorContainer extends React.Component<RenderEditorContainerProps> {
  editor: ?SceneEditor;
  // Not an inline function: React would set the ref to null at each render of
  // this container, while the editor setState callbacks (saving the UI
  // settings) run.
  _setEditorRef = (editor: ?SceneEditor) => {
    this.editor = editor;
  };
  _projectScopedContainersAccessor: ProjectScopedContainersAccessor | null = null;

  constructor(props: RenderEditorContainerProps) {
    super(props);
    this._rebuildProjectScopedContainersAccessor();
  }

  getProject(): ?gdProject {
    return this.props.project;
  }

  shouldComponentUpdate(nextProps: RenderEditorContainerProps): any {
    if (!this.props.isActive && nextProps.isActive) {
      this._setPreviewedLayout();
    }
    // This optimization is a bit more cautious than the traditional one, to still allow
    // children, and in particular SceneEditor and InstancesEditor, to be notified when isActive
    // goes from true to false (in which case PIXI rendering is halted). If isActive was false
    // and remains false, it's safe to stop update here (PIXI rendering is already halted).
    return this.props.isActive || nextProps.isActive;
  }

  componentDidUpdate(prevProps: RenderEditorContainerProps): void {
    if (
      this.props.project !== prevProps.project ||
      this.props.projectItemName !== prevProps.projectItemName
    ) {
      this._rebuildProjectScopedContainersAccessor();
    }
  }

  componentDidMount() {
    if (this.props.isActive) {
      this._setPreviewedLayout();
    }
  }

  _setPreviewedLayout() {
    const { projectItemName } = this.props;
    this.props.setPreviewedLayout({
      layoutName: projectItemName || null,
      externalLayoutName: null,
      eventsBasedObjectType: null,
      eventsBasedObjectVariantName: null,
    });
  }

  _rebuildProjectScopedContainersAccessor() {
    const { project } = this.props;
    const scene = this.getLayout();
    if (scene && project) {
      this._projectScopedContainersAccessor = new ProjectScopedContainersAccessor(
        {
          project,
          layout: scene,
        }
      );
    } else {
      this._projectScopedContainersAccessor = null;
    }
  }

  notifyChangesToInGameEditor(hotReloadSteps: HotReloadSteps) {
    this._switchToSceneEdition(hotReloadSteps);
  }

  _switchToSceneEdition(hotReloadSteps: HotReloadSteps): void {
    const { projectItemName, editorId } = this.props;
    this._setPreviewedLayout();
    if (
      this.props.gameEditorMode === 'embedded-game' &&
      projectItemName &&
      // Avoid to hot-reload the editor every time an image is edited with Pixi.
      (!this.editor || !this.editor.isEditingObject())
    ) {
      switchToSceneEdition({
        ...hotReloadSteps,
        editorId,
        sceneName: projectItemName,
        externalLayoutName: null,
        eventsBasedObjectType: null,
        eventsBasedObjectVariantName: null,
      });
      if (this.editor) {
        this.editor.onEditorReloaded();
      }
    } else {
      setEditorHotReloadNeeded(hotReloadSteps);
    }
  }

  switchInGameEditorIfNoHotReloadIsNeeded() {
    const { projectItemName, editorId } = this.props;
    if (!projectItemName) {
      return;
    }
    switchInGameEditorIfNoHotReloadIsNeeded({
      editorId,
      sceneName: projectItemName,
      externalLayoutName: null,
      eventsBasedObjectType: null,
      eventsBasedObjectVariantName: null,
    });
  }

  updateToolbar() {
    if (this.editor) {
      this.editor.updateToolbar();
    } else {
      // Clear the toolbar if the editor is not ready yet to avoid showing stale toolbar
      // from the previous editor (e.g., HomePage when opening scene from home page)
      this.props.setToolbar(null);
    }
  }

  forceUpdateEditor() {
    const { editor } = this;
    if (editor) {
      editor.forceUpdateObjectsList();
      editor.forceUpdateObjectGroupsList();
      editor.forceUpdateLayersList();
    }
  }

  onEventsBasedObjectChildrenEdited(
    eventsBasedObject: gdEventsBasedObject,
    options?: {| editedObject?: ?gdObject, hasResourceChanged?: boolean |}
  ) {
    const { editor } = this;
    if (editor) {
      // Update the edited object and every custom object that includes it.
      editor.forceUpdateCustomObjectRenderedInstances(
        eventsBasedObject,
        options
      );
    }
  }

  onSceneObjectEdited(
    scene: gdLayout,
    objectWithContext: ObjectWithContext,
    hasResourceChanged?: boolean
  ) {
    const layout = this.getLayout();
    if (!layout) {
      return;
    }
    if (layout !== scene && !objectWithContext.global) {
      return;
    }
    const { editor } = this;
    if (editor) {
      // Update instances of the object as it was modified in an editor.
      editor.forceUpdateRenderedInstancesOfObject(
        objectWithContext.object,
        hasResourceChanged
      );
    }
  }

  onSceneObjectsDeleted(scene: gdLayout) {
    const layout = this.getLayout();
    if (!layout) {
      return;
    }
    if (layout !== scene) {
      return;
    }
    const { editor } = this;
    if (editor) {
      editor.forceUpdateObjectsList();
    }
  }

  onSceneEventsModifiedOutsideEditor(changes: SceneEventsOutsideEditorChanges) {
    // No thing to be done.
  }

  selectAllInsideEditor() {
    // No thing to be done.
  }

  selectObjectByName(objectName: string) {
    if (this.editor) {
      this.editor.selectObjectByName(objectName);
    }
  }

  onInstancesModifiedOutsideEditor(changes: InstancesOutsideEditorChanges) {
    if (changes.externalLayout || changes.scene !== this.getLayout()) {
      return;
    }

    if (this.editor) {
      this.editor.onInstancesModifiedOutsideEditor();
    }
  }

  onObjectsModifiedOutsideEditor(changes: ObjectsOutsideEditorChanges) {
    if (changes.scene !== this.getLayout()) {
      return;
    }

    if (this.editor) {
      this.editor.onObjectsModifiedOutsideEditor();
    }
  }

  onWillDeleteObject(changes: WillDeleteObjectChanges) {
    if (changes.scene !== this.getLayout()) {
      return;
    }

    if (this.editor) {
      this.editor.onWillDeleteObject(changes);
    }
  }

  onExtensionsModifiedOutsideEditor(changes: ExtensionsOutsideEditorChanges) {
    const { project } = this.props;
    const { editor } = this;
    if (!project || !editor) return;

    // The custom objects of the changed extensions may be rendered differently
    // now (children, area or properties changed).
    for (const extensionName of changes.extensionNames) {
      if (!project.hasEventsFunctionsExtensionNamed(extensionName)) continue;
      const eventsBasedObjects = project
        .getEventsFunctionsExtension(extensionName)
        .getEventsBasedObjects();
      for (let index = 0; index < eventsBasedObjects.getCount(); index++) {
        editor.forceUpdateCustomObjectRenderedInstances(
          eventsBasedObjects.getAt(index)
        );
      }
    }
  }

  onObjectGroupsModifiedOutsideEditor(
    changes: ObjectGroupsOutsideEditorChanges
  ) {
    if (changes.scene !== this.getLayout()) {
      return;
    }

    if (this.editor) {
      this.editor.onObjectGroupsModifiedOutsideEditor();
    }
  }

  getLayout(): ?gdLayout {
    const { project, projectItemName } = this.props;
    if (
      !project ||
      !projectItemName ||
      !project.hasLayoutNamed(projectItemName)
    )
      return null;

    return project.getLayout(projectItemName);
  }

  saveUiSettings = () => {
    const layout = this.getLayout();
    const editor = this.editor;

    if (editor && layout) {
      unserializeFromJSObject(
        layout.getAssociatedEditorSettings(),
        editor.getInstancesEditorSettings()
      );
    }
  };

  render(): any {
    const { project, projectItemName, isActive } = this.props;
    const layout = this.getLayout();

    const projectScopedContainersAccessor = this
      ._projectScopedContainersAccessor;
    if (!project || !layout || !projectScopedContainersAccessor) {
      //TODO: Error component
      return <div>No layout called {projectItemName} found!</div>;
    }

    return (
      <PreferencesContext.Consumer>
        {({ values, getUseRealTime2DEditor }) => (
          <SceneEditor
            editorId={this.props.editorId}
            gameEditorMode={this.props.gameEditorMode}
            setGameEditorMode={this.props.setGameEditorMode}
            setEditorMode={this.props.setEditorMode}
            onRestartInGameEditor={this.props.onRestartInGameEditor}
            showRestartInGameEditorAfterErrorButton={
              this.props.showRestartInGameEditorAfterErrorButton
            }
            setToolbar={this.props.setToolbar}
            resourceManagementProps={this.props.resourceManagementProps}
            unsavedChanges={this.props.unsavedChanges}
            ref={this._setEditorRef}
            project={project}
            projectScopedContainersAccessor={projectScopedContainersAccessor}
            layout={layout}
            eventsFunctionsExtension={null}
            eventsBasedObject={null}
            eventsBasedObjectVariant={null}
            globalObjectsContainer={project.getObjects()}
            objectsContainer={layout.getObjects()}
            layersContainer={layout.getLayers()}
            initialInstances={layout.getInitialInstances()}
            getInitialInstancesEditorSettings={() =>
              prepareInstancesEditorSettings(
                serializeToJSObject(layout.getAssociatedEditorSettings()),
                Math.max(
                  project.getGameResolutionWidth(),
                  project.getGameResolutionHeight()
                )
              )
            }
            saveUiSettings={this.saveUiSettings}
            shouldUseRealTime2DEditor={getUseRealTime2DEditor()}
            doubleClickBehavior={values.sceneEditorDoubleClickBehavior}
            onOpenEvents={this.props.onOpenEvents}
            isActive={isActive}
            previewDebuggerServer={this.props.previewDebuggerServer}
            hotReloadPreviewButtonProps={this.props.hotReloadPreviewButtonProps}
            openBehaviorEvents={this.props.openBehaviorEvents}
            onExtractAsExternalLayout={this.props.onExtractAsExternalLayout}
            onExtractAsEventBasedObject={this.props.onExtractAsEventBasedObject}
            onOpenEventBasedObjectEditor={
              this.props.onOpenEventBasedObjectEditor
            }
            onOpenEventBasedObjectVariantEditor={
              this.props.onOpenEventBasedObjectVariantEditor
            }
            onWillInstallExtension={this.props.onWillInstallExtension}
            onExtensionInstalled={this.props.onExtensionInstalled}
            onCreateNewExtensionWithBehavior={
              this.props.onCreateNewExtensionWithBehavior
            }
            onDeleteEventsBasedObjectVariant={
              this.props.onDeleteEventsBasedObjectVariant
            }
            onEffectAdded={this.props.onEffectAdded}
            onLayerRenamedOrRemoved={this.props.onLayerRenamedOrRemoved}
            onObjectListsModified={this.props.onObjectListsModified}
            onObjectEdited={(objectWithContext, hasResourceChanged) =>
              this.props.onSceneObjectEdited(
                layout,
                objectWithContext,
                hasResourceChanged
              )
            }
            onObjectsDeleted={() => this.props.onSceneObjectsDeleted(layout)}
            triggerHotReloadInGameEditorIfNeeded={
              this.props.triggerHotReloadInGameEditorIfNeeded
            }
            // It's only used to refresh events-based object variants.
            onObjectGroupEdited={() => {}}
            onObjectGroupsDeleted={() => {}}
            onEventsBasedObjectChildrenEdited={
              this.props.onEventsBasedObjectChildrenEdited
            }
          />
        )}
      </PreferencesContext.Consumer>
    );
  }
}

export const renderSceneEditorContainer = (
  props: RenderEditorContainerPropsWithRef
): React.Node => <SceneEditorContainer {...props} />;
