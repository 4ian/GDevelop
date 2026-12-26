// @flow
import * as React from 'react';
import { action } from '@storybook/addon-actions';
import paperDecorator from '../../PaperDecorator';
import { testProject } from '../../GDevelopJsInitializerDecorator';
import ResourcesList from '../../../ResourcesList';
import ValueStateHolder from '../../ValueStateHolder';
import DragAndDropContextProvider from '../../../UI/DragAndDrop/DragAndDropContextProvider';
import PreferencesContext, {
  initialPreferences,
  type Preferences,
  type ResourcesListViewMode,
} from '../../../MainFrame/Preferences/PreferencesContext';

const gd: libGDevelop = global.gd;

export default {
  title: 'ResourcesList/ResourcesList',
  component: ResourcesList,
  decorators: [paperDecorator],
};

const FolderHierarchyStoryContent = ({
  initialViewMode,
}: {|
  initialViewMode: ResourcesListViewMode,
|}): React.Node => {
  const [viewMode, setViewMode] = React.useState<ResourcesListViewMode>(
    initialViewMode
  );
  // $FlowFixMe[incompatible-type]
  const preferences: Preferences = React.useMemo(
    () => ({
      ...initialPreferences,
      // $FlowFixMe[incompatible-type]
      values: {
        ...initialPreferences.values,
        resourcesListViewMode: viewMode,
      },
      setResourcesListViewMode: setViewMode,
    }),
    [viewMode]
  );

  const project = React.useMemo(() => {
    const newProject = gd.ProjectHelper.createNewGDJSProject();
    const resourcesManager = newProject.getResourcesManager();

    const addResource = (
      kind: 'image' | 'audio' | 'json' | 'spine' | 'atlas' | 'bitmapFont',
      name: string,
      file: string
    ) => {
      const resource =
        kind === 'audio'
          ? new gd.AudioResource()
          : kind === 'json'
          ? new gd.JsonResource()
          : kind === 'spine'
          ? new gd.SpineResource()
          : kind === 'atlas'
          ? new gd.AtlasResource()
          : kind === 'bitmapFont'
          ? new gd.BitmapFontResource()
          : new gd.ImageResource();
      resource.setName(name);
      resource.setFile(file);
      resourcesManager.addResource(resource);
      resource.delete();
    };

    addResource(
      'image',
      'assets/sprites/hero/idle.png',
      'assets/sprites/hero/idle.png'
    );
    addResource(
      'image',
      'assets/sprites/hero/run_1.png',
      'assets/sprites/hero/run_1.png'
    );
    addResource(
      'image',
      'assets/sprites/hero/run_2.png',
      'assets/sprites/hero/run_2.png'
    );
    addResource(
      'image',
      'assets/sprites/enemies/slime.png',
      'assets/sprites/enemies/slime.png'
    );
    addResource(
      'image',
      'assets/ui/button_play.png',
      'assets/ui/button_play.png'
    );
    addResource(
      'audio',
      'assets/audio/sfx/jump.wav',
      'assets/audio/sfx/jump.wav'
    );
    addResource(
      'audio',
      'assets/audio/music/theme.mp3',
      'assets/audio/music/theme.mp3'
    );
    addResource('json', 'LevelConfig', 'assets/data/level_1.json');
    addResource(
      'spine',
      'assets/characters/hero/hero.json',
      'assets/characters/hero/hero.json'
    );
    addResource(
      'atlas',
      'assets/characters/hero/hero.atlas',
      'assets/characters/hero/hero.atlas'
    );
    addResource(
      'bitmapFont',
      'assets/fonts/score.fnt',
      'assets/fonts/score.fnt'
    );
    addResource('image', 'project_icon.png', 'project_icon.png');

    return newProject;
  }, []);

  React.useEffect(
    () => () => {
      project.delete();
    },
    [project]
  );

  return (
    <PreferencesContext.Provider value={preferences}>
      <DragAndDropContextProvider>
        <div style={{ height: 360, width: 340, display: 'flex' }}>
          <ValueStateHolder
            initialValue={[]}
            render={(value, onChange) => (
              <ResourcesList
                onSelectResources={onChange}
                selectedResources={value}
                onDeleteResources={action('onDeleteResources')}
                onRenameResource={action('onRenameResource')}
                project={project}
                onRemoveUnusedResources={action('onRemoveUnusedResources')}
                onRemoveAllResourcesWithInvalidPath={action(
                  'onRemoveAllResourcesWithInvalidPath'
                )}
                fileMetadata={null}
              />
            )}
          />
        </div>
      </DragAndDropContextProvider>
    </PreferencesContext.Provider>
  );
};

export const Default = (): React.Node => (
  <DragAndDropContextProvider>
    <div style={{ height: 260, width: 340, display: 'flex' }}>
      <ValueStateHolder
        initialValue={[]}
        render={(value, onChange) => (
          <ResourcesList
            onSelectResources={onChange}
            selectedResources={value}
            onDeleteResources={action('onDeleteResources')}
            onRenameResource={action('onRenameResource')}
            project={testProject.project}
            onRemoveUnusedResources={action('onRemoveUnusedResources')}
            onRemoveAllResourcesWithInvalidPath={action(
              'onRemoveAllResourcesWithInvalidPath'
            )}
            fileMetadata={null}
          />
        )}
      />
    </div>
  </DragAndDropContextProvider>
);

export const WithNestedFolders = (): React.Node => (
  <FolderHierarchyStoryContent initialViewMode="folder-tree" />
);

export const FlatListView = (): React.Node => (
  <FolderHierarchyStoryContent initialViewMode="flat-list" />
);
