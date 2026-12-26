/**
 * @flow
 * @jest-environment jsdom
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { I18nProvider } from '@lingui/react';
import { setupI18n } from '@lingui/core';
import { t } from '@lingui/macro';
import DragAndDropContextProvider from '../UI/DragAndDrop/DragAndDropContextProvider';
import { emptyStorageProvider } from '../ProjectsStorage/ProjectStorageProviders';
import { type ResourceManagementProps } from './ResourceSource';
import {
  type Preferences,
  type ResourcesListViewMode,
} from '../MainFrame/Preferences/PreferencesContext';

jest.mock('react-virtualized', () => {
  const actual = jest.requireActual<any>('react-virtualized');
  return {
    ...actual,
    AutoSizer: ({ children }: any) => children({ width: 320, height: 400 }),
  };
});

if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

// Required after the matchMedia setup because PreferencesContext reads
// `window.matchMedia` at module evaluation time.
const PreferencesContextModule = require('../MainFrame/Preferences/PreferencesContext');
const PreferencesContext = PreferencesContextModule.default;
const initialPreferences = PreferencesContextModule.initialPreferences;
const ResourcesList = require('./index').default;

const gd: libGDevelop = global.gd;
const i18n = setupI18n({ language: 'en', catalogs: { en: { messages: {} } } });

const createProjectWithMixedResources = (): gdProject => {
  const project = gd.ProjectHelper.createNewGDJSProject();
  const resourcesManager = project.getResourcesManager();

  const add = (resource: gdResource, name: string, file: string) => {
    resource.setName(name);
    resource.setFile(file);
    resourcesManager.addResource(resource);
    resource.delete();
  };

  add(
    new gd.ImageResource(),
    'assets/sprites/hero.png',
    'assets/sprites/hero.png'
  );
  add(
    new gd.ImageResource(),
    'assets/sprites/enemy.png',
    'assets/sprites/enemy.png'
  );
  add(new gd.AudioResource(), 'assets/audio/jump.wav', 'assets/audio/jump.wav');
  add(
    new gd.SpineResource(),
    'assets/characters/boss.json',
    'assets/characters/boss.json'
  );
  add(
    new gd.JsonResource(),
    'assets/data/levels.json',
    'assets/data/levels.json'
  );

  return project;
};

describe('ResourcesList resource type filter', () => {
  let container: ?HTMLDivElement = null;
  let root: any = null;

  beforeEach(() => {
    const newContainer = document.createElement('div');
    if (document.body) {
      document.body.appendChild(newContainer);
    }
    container = newContainer;
    root = createRoot(newContainer);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
  });

  const renderResourcesList = (
    project: gdProject,
    viewMode: ResourcesListViewMode = 'flat-list',
    resourceManagementProps?: ResourceManagementProps
  ) => {
    // $FlowFixMe[incompatible-type]
    const preferences: Preferences = {
      ...initialPreferences,
      // $FlowFixMe[incompatible-type]
      values: {
        ...initialPreferences.values,
        resourcesListViewMode: viewMode,
      },
    };

    act(() => {
      root.render(
        <I18nProvider language="en" i18n={i18n}>
          <PreferencesContext.Provider value={preferences}>
            <DragAndDropContextProvider>
              <ResourcesList
                project={project}
                selectedResources={[]}
                onSelectResources={jest.fn()}
                onDeleteResources={jest.fn()}
                onRenameResource={jest.fn()}
                fileMetadata={null}
                onRemoveUnusedResources={jest.fn()}
                onRemoveAllResourcesWithInvalidPath={jest.fn()}
                resourceManagementProps={resourceManagementProps}
              />
            </DragAndDropContextProvider>
          </PreferencesContext.Provider>
        </I18nProvider>
      );
    });
  };

  it('disables the filter button when the project has no resources', () => {
    const emptyProject = gd.ProjectHelper.createNewGDJSProject();
    try {
      renderResourcesList(emptyProject);
      const currentContainer = container;
      if (!currentContainer) throw new Error('Expected container');

      const filterButton = currentContainer.querySelector(
        '#resources-filter-by-type-button'
      );
      if (!(filterButton instanceof HTMLButtonElement)) {
        throw new Error('Expected filter button');
      }
      expect(filterButton.disabled).toBe(true);
    } finally {
      emptyProject.delete();
    }
  });

  it('lists only present resource kinds with counts, filters flat list and folder tree, and clears empty state', () => {
    const project = createProjectWithMixedResources();
    try {
      renderResourcesList(project, 'flat-list');
      const currentContainer = container;
      const body = document.body;
      if (!currentContainer || !body) {
        throw new Error('Expected DOM container');
      }

      expect(currentContainer.textContent).toContain('assets/sprites/hero.png');
      expect(currentContainer.textContent).toContain('assets/audio/jump.wav');
      expect(currentContainer.textContent).toContain(
        'assets/characters/boss.json'
      );
      expect(currentContainer.textContent).toContain('assets/data/levels.json');

      const filterButton = currentContainer.querySelector(
        '#resources-filter-by-type-button'
      );
      if (!(filterButton instanceof HTMLButtonElement)) {
        throw new Error('Expected filter button');
      }
      expect(filterButton.disabled).toBe(false);

      act(() => {
        filterButton.click();
      });

      const menuItems = Array.from(body.querySelectorAll('[role="menuitem"]'));
      const menuLabels = menuItems.map(item => (item.textContent || '').trim());
      expect(menuLabels).toEqual([
        'All resource types (5)',
        'Audio (1)',
        'Image (2)',
        'Json (1)',
        'Spine skeleton (1)',
      ]);

      const spineItem = menuItems.find(item =>
        (item.textContent || '').includes('Spine skeleton (1)')
      );
      if (!(spineItem instanceof HTMLElement)) {
        throw new Error('Expected Spine skeleton menu item');
      }
      act(() => {
        spineItem.click();
      });

      expect(currentContainer.textContent).toContain(
        'assets/characters/boss.json'
      );
      expect(currentContainer.textContent).not.toContain(
        'assets/data/levels.json'
      );
      expect(currentContainer.textContent).not.toContain(
        'assets/sprites/hero.png'
      );

      // Combine with non-matching search text to trigger the empty filtered state
      const searchInput = currentContainer.querySelector('input[type="text"]');
      if (!(searchInput instanceof HTMLInputElement)) {
        throw new Error('Expected search input');
      }
      const descriptor = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      );
      const nativeValueSetter = descriptor ? descriptor.set : null;
      if (!nativeValueSetter) {
        throw new Error('Expected native input value setter');
      }
      act(() => {
        nativeValueSetter.call(searchInput, 'hero');
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      });

      expect(currentContainer.textContent).toContain(
        'No resources match your search and type filter.'
      );

      const clearButton = Array.from(
        currentContainer.querySelectorAll('button')
      ).find(btn =>
        (btn.textContent || '').includes('Clear search and filter')
      );
      if (!(clearButton instanceof HTMLButtonElement)) {
        throw new Error('Expected clear button');
      }
      act(() => {
        clearButton.click();
      });

      expect(searchInput.value).toBe('');
      expect(currentContainer.textContent).toContain('assets/sprites/hero.png');
      expect(currentContainer.textContent).toContain('assets/data/levels.json');
    } finally {
      project.delete();
    }
  });

  it('auto-expands matching folders in folder view when filtering by resource type', () => {
    const project = createProjectWithMixedResources();
    try {
      renderResourcesList(project, 'folder-tree');
      const currentContainer = container;
      const body = document.body;
      if (!currentContainer || !body) {
        throw new Error('Expected DOM container');
      }

      const filterButton = currentContainer.querySelector(
        '#resources-filter-by-type-button'
      );
      if (!(filterButton instanceof HTMLButtonElement)) {
        throw new Error('Expected filter button');
      }
      act(() => {
        filterButton.click();
      });

      const audioItem = Array.from(
        body.querySelectorAll('[role="menuitem"]')
      ).find(item => (item.textContent || '').includes('Audio (1)'));
      if (!(audioItem instanceof HTMLElement)) {
        throw new Error('Expected Audio menu item');
      }
      act(() => {
        audioItem.click();
      });

      expect(currentContainer.textContent).toContain('assets');
      expect(currentContainer.textContent).toContain('audio');
      expect(currentContainer.textContent).toContain('jump.wav');
      expect(currentContainer.textContent).not.toContain('sprites');
      expect(currentContainer.textContent).not.toContain('characters');
    } finally {
      project.delete();
    }
  });

  it('replaces a resource file from the context menu', async () => {
    const project = createProjectWithMixedResources();
    try {
      const chosenImage = new gd.ImageResource();
      chosenImage.setName('assets/sprites/hero_v2.png');
      chosenImage.setFile('assets/sprites/hero_v2.png');

      const onChooseResource = jest.fn<any, any>(async () => ({
        selectedResources: ([chosenImage]: Array<gdResource>),
        selectedSourceName: 'local-file-opener-image',
      }));
      const resourceManagementProps: ResourceManagementProps = {
        getStorageProvider: () => ({
          ...emptyStorageProvider,
          internalName: 'LocalFile',
        }),
        onFetchNewlyAddedResources: jest.fn<[], Promise<void>>(async () => {}),
        resourceSources: [
          {
            name: 'local-file-opener-image',
            displayName: t`File(s) from your device`,
            displayTab: 'import',
            onlyForStorageProvider: 'LocalFile',
            shouldCreateResource: true,
            shouldGuessAnimationsFromName: true,
            kind: 'image',
            renderComponent: () => null,
          },
        ],
        onChooseResource,
        resourceExternalEditors: [],
        getStorageProviderResourceOperations: () => null,
        canInstallPrivateAsset: () => false,
        onNewResourcesAdded: jest.fn<[], void>(),
        onResourceUsageChanged: jest.fn<[], void>(),
        resourceCustomPropertyConfigs: [],
      };

      renderResourcesList(project, 'flat-list', resourceManagementProps);
      const currentContainer = container;
      const body = document.body;
      if (!currentContainer || !body) {
        throw new Error('Expected DOM container');
      }

      const menuButtons = currentContainer.querySelectorAll(
        'button[aria-label="menu"]'
      );
      const firstRowMenuButton = menuButtons[0];
      if (!(firstRowMenuButton instanceof HTMLButtonElement)) {
        throw new Error('Expected row menu button');
      }

      act(() => {
        firstRowMenuButton.click();
      });

      const replaceMenuItem = Array.from(
        body.querySelectorAll('[role="menuitem"]')
      ).find(item => (item.textContent || '').includes('Replace file...'));
      if (!(replaceMenuItem instanceof HTMLElement)) {
        throw new Error('Expected Replace file... menu item');
      }

      await act(async () => {
        replaceMenuItem.click();
      });

      expect(onChooseResource).toHaveBeenCalledWith({
        initialSourceName: 'local-file-opener-image',
        multiSelection: false,
        resourceKind: 'image',
        destinationFolderRelativePath: 'assets/sprites',
      });
      const updatedHero = project
        .getResourcesManager()
        .getResource('assets/sprites/hero.png');
      expect(updatedHero.getName()).toBe('assets/sprites/hero.png');
      expect(updatedHero.getFile()).toBe('assets/sprites/hero_v2.png');
    } finally {
      project.delete();
    }
  });
});
