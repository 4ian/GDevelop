// @flow
import { I18n } from '@lingui/react';
import { type I18n as I18nType } from '@lingui/core';
import { Trans, t } from '@lingui/macro';

import * as React from 'react';
import { AutoSizer } from 'react-virtualized';
import Background from '../UI/Background';
import CompactSearchBar from '../UI/CompactSearchBar';
import CompactToggleButtons from '../UI/CompactToggleButtons';
import Folder from '../UI/CustomSvgIcons/Folder';
import Filter from '../UI/CustomSvgIcons/Filter';
import InstancesList from '../UI/CustomSvgIcons/InstancesList';
import DotBadge from '../UI/DotBadge';
import EmptyMessage from '../UI/EmptyMessage';
import FlatButton from '../UI/FlatButton';
import IconButton from '../UI/IconButton';
import ElementWithMenu from '../UI/Menu/ElementWithMenu';
import KeyboardShortcuts from '../UI/KeyboardShortcuts';
import TreeView, { type TreeViewInterface } from '../UI/TreeView';
import PreferencesContext from '../MainFrame/Preferences/PreferencesContext';
import {
  countResourcesByKind,
  filterResourcesList,
  toggleResourceKindFilter,
} from './EnumerateResources';
import {
  buildResourceFolderTree,
  createEmptyResourceFolderTree,
  computeFolderErrorStatusByPath,
  collectFolderResources,
  collectFolderAndSubfolderIds,
  getAncestorFolderIdsForLeaf,
  getRenamedResourceNameInFolder,
  getResourceTreeItemId,
  dropDescendantsOfRemovedFolders,
  getInitiallyOpenedFolderIds,
  type ResourceTreeViewItem,
  type ResourceFolderTreeViewItem,
} from './ResourceFolderTree';
import {
  getResourceFilePathStatus,
  isPathInProjectFolder,
  getAvailableResourceSourcesForResource,
  chooseAndReplaceResourceFile,
} from './ResourceUtils';
import { type MenuItemTemplate } from '../UI/Menu/Menu.flow';
import {
  type ResourceKind,
  type ResourceManagementProps,
  type ResourceSource,
  allResourceKindsAndMetadata,
} from './ResourceSource';
import { triggerOnResourceExternallyChanged } from '../MainFrame/ResourcesWatcher';
import {
  type FileMetadata,
  type ResourcesActionsMenuBuilder,
} from '../ProjectsStorage';
import ResourcesLoader from '../ResourcesLoader';
import { Column } from '../UI/Grid';
import { ColumnStackLayout, LineStackLayout } from '../UI/Layout';
import InfoBar from '../UI/Messages/InfoBar';
import useForceUpdate from '../Utils/UseForceUpdate';
import Model3DRendererContext from './ResourcePreview/Model3DRendererContext';
import { useOnResource3DPreviewRendered } from './ResourcePreview/Resource3DPreviewContext';
import SortableVirtualizedItemList from '../UI/SortableVirtualizedItemList';
import { type ItemSelectionEvent } from '../UI/SortableVirtualizedItemList/ItemRow';
import optionalRequire from '../Utils/OptionalRequire';
import { copyTextToClipboard } from '../Utils/Clipboard';
import { type HTMLDataset } from '../Utils/HTMLDataset';

const fs = optionalRequire('fs');
const path = optionalRequire('path');
// Use @electron/remote so opened OS file manager windows come to the foreground.
const remote = optionalRequire('@electron/remote');
const shell = remote ? remote.shell : null;

const styles = {
  listContainer: {
    flex: 1,
    outline: 'none',
    position: 'relative',
  },
  emptyFilteredStateContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  emptyFilteredMessage: {
    flex: 'none',
    padding: 0,
  },
};

const EMPTY_FOLDER_TREE = createEmptyResourceFolderTree();
const getResourceName = (resource: gdResource) => resource.getName();
const getResourceData = (resource: gdResource): HTMLDataset =>
  resource.getKind() === 'model3D' ? { modelName: resource.getName() } : {};
const getTreeItemData = (item: ResourceTreeViewItem): HTMLDataset =>
  item.kind === 'resource' ? getResourceData(item.resource) : {};
const getTreeItemId = (item: ResourceTreeViewItem): string => item.id;
const getTreeItemName = (item: ResourceTreeViewItem): string => item.name;
const getTreeItemChildren = (
  item: ResourceTreeViewItem
): ?Array<ResourceTreeViewItem> =>
  item.kind === 'folder' ? item.children : null;
const canDragTreeItem = (): boolean => false;
const canMoveSelectionToTreeItem = (): boolean => false;
const noopMoveSelectionToTreeItem = () => {};
const arrowKeyNavigationProps = {
  onGetItemInside: (item: ResourceTreeViewItem): ?ResourceTreeViewItem =>
    item.kind === 'folder' && item.children.length > 0
      ? item.children[0]
      : null,
  onGetItemOutside: (item: ResourceTreeViewItem): ?ResourceTreeViewItem =>
    item.parent,
};

const getResolvedLocalFolderPath = (
  project: gdProject,
  folderRelativePath: string
): ?string => {
  if (!fs || !path) return null;
  const projectFile = project.getProjectFile();
  if (!projectFile) return null;

  const resolvedPath = path.resolve(
    path.dirname(projectFile),
    folderRelativePath
  );
  if (!isPathInProjectFolder(project, resolvedPath)) return null;
  if (!fs.existsSync(resolvedPath)) return null;
  return resolvedPath;
};

export const getDefaultResourceThumbnail = (resource: gdResource): string => {
  switch (resource.getKind()) {
    case 'audio':
      return 'res/actions/music24.png';
    case 'json':
    case 'tilemap':
    case 'tileset':
    case 'spine':
      return 'res/actions/fichier24.png';
    case 'video':
      return 'JsPlatform/Extensions/videoicon24.png';
    case 'font':
      return 'res/actions/font24.png';
    // $FlowFixMe[invalid-compare]
    case 'bitmapFont':
      return 'JsPlatform/Extensions/bitmapfont32.png';
    case 'model3D':
      return 'JsPlatform/Extensions/3d_model.svg';
    // $FlowFixMe[invalid-compare]
    case 'javascript':
      return 'res/javascript.svg';
    default:
      return 'res/unknown32.png';
  }
};

export type ResourcesListInterface = {|
  forceUpdateList: () => void,
  checkMissingPaths: () => void,
  focusList: () => void,
|};

type Props = {|
  project: gdProject,
  selectedResources: Array<gdResource>,
  onSelectResources: (resources: Array<gdResource>) => void,
  onDeleteResources: (resources: Array<gdResource>) => Promise<void>,
  onRenameResource: (resource: gdResource, newName: string) => void,
  fileMetadata: ?FileMetadata,
  onRemoveUnusedResources: ResourceKind => void,
  onRemoveAllResourcesWithInvalidPath: () => void,
  getResourceActionsSpecificToStorageProvider?: ?ResourcesActionsMenuBuilder,
  resourceManagementProps?: ResourceManagementProps,
|};

const ResourcesList: React.ComponentType<{
  ...Props,
  +ref?: React.RefSetter<ResourcesListInterface>,
  // $FlowFixMe[incompatible-type]
}> = React.memo<Props, ResourcesListInterface>(
  // $FlowFixMe[incompatible-type]
  // $FlowFixMe[incompatible-exact]
  React.forwardRef<Props, ResourcesListInterface>(
    (
      {
        project,
        selectedResources,
        onSelectResources,
        onDeleteResources,
        onRenameResource,
        fileMetadata,
        onRemoveUnusedResources,
        getResourceActionsSpecificToStorageProvider,
        resourceManagementProps,
      }: Props,
      ref
    ) => {
      const forceUpdate = useForceUpdate();
      const {
        values: { resourcesListViewMode: viewMode },
        setResourcesListViewMode: setViewMode,
      } = React.useContext(PreferencesContext);

      const [renamedResource, setRenamedResource] = React.useState(null);
      const [searchText, setSearchText] = React.useState('');
      const [selectedResourceKinds, setSelectedResourceKinds] = React.useState<
        Array<ResourceKind>
      >([]);
      const [resourcesWithErrors, setResourcesWithErrors] = React.useState<{
        [string]: '' | 'error' | 'warning',
      }>({});
      const [infoBarContent, setInfoBarContent] = React.useState<?{|
        message: React.Node,
        actionLabel?: React.Node,
        onActionClick?: () => Promise<void> | void,
      |}>(null);
      const [selectedFolderPaths, setSelectedFolderPaths] = React.useState<
        Array<string>
      >([]);
      const sortableListRef = React.useRef<?SortableVirtualizedItemList<gdResource>>(
        null
      );
      const treeViewRef = React.useRef<?TreeViewInterface<ResourceTreeViewItem>>(
        null
      );
      const listContainerRef = React.useRef<?HTMLDivElement>(null);
      const isNavigatingRef = React.useRef(false);
      // Names are used instead of gdResource instances because the list of
      // instances is re-created at each render.
      const selectionAnchorResourceNameRef = React.useRef<?string>(null);
      const focusedResourceNameRef = React.useRef<?string>(null);

      const resourcesManager = project.getResourcesManager();
      // Calculate on every render to avoid stale data after deletion/rename
      const allResourcesList = resourcesManager
        .getAllResourceNames()
        .toJSArray()
        .map(resourceName => resourcesManager.getResource(resourceName));
      const resourceCountsByKind = countResourcesByKind(allResourcesList);
      const hasActiveKindFilter = selectedResourceKinds.length > 0;
      const isFiltering = !!searchText || hasActiveKindFilter;
      const filteredList = filterResourcesList(
        allResourcesList,
        searchText,
        selectedResourceKinds
      );

      const folderTree =
        viewMode === 'folder-tree'
          ? buildResourceFolderTree(filteredList)
          : EMPTY_FOLDER_TREE;
      const folderErrorStatusByPath = React.useMemo(
        () =>
          viewMode === 'folder-tree'
            ? computeFolderErrorStatusByPath(
                folderTree.items,
                resourcesWithErrors
              )
            : new Map(),
        [viewMode, folderTree, resourcesWithErrors]
      );
      const initiallyOpenedFolderIds = React.useMemo<Array<string>>(
        () => {
          if (viewMode !== 'folder-tree') return [];
          const fullTree = isFiltering
            ? buildResourceFolderTree(allResourcesList)
            : folderTree;
          return getInitiallyOpenedFolderIds({
            tree: fullTree,
            totalResourceCount: allResourcesList.length,
            selectedResources,
          });
        },
        // Recompute only when switching project or entering folder-tree view
        // so manual expand/collapse state is kept while in folder-tree view.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [project.ptr, viewMode]
      );

      const selectedResourceNameSet = React.useMemo(
        () => new Set(selectedResources.map(resource => resource.getName())),
        [selectedResources]
      );

      const activeSelectedFolderPaths = React.useMemo(
        () =>
          selectedFolderPaths.filter(folderPath => {
            const folderItem = folderTree.folderByPath.get(folderPath);
            if (!folderItem) return false;
            const folderResources = collectFolderResources(folderItem);
            return (
              folderResources.length > 0 &&
              folderResources.every(resource =>
                selectedResourceNameSet.has(resource.getName())
              )
            );
          }),
        [selectedFolderPaths, folderTree, selectedResourceNameSet]
      );

      const selectedTreeItems: Array<ResourceTreeViewItem> = React.useMemo(
        () => {
          const items: Array<ResourceTreeViewItem> = [];
          activeSelectedFolderPaths.forEach(folderPath => {
            const folderItem = folderTree.folderByPath.get(folderPath);
            if (folderItem) items.push(folderItem);
          });
          selectedResources.forEach(resource => {
            const leafItem = folderTree.leafByResourceName.get(
              resource.getName()
            );
            if (leafItem) items.push(leafItem);
          });
          return items;
        },
        [activeSelectedFolderPaths, folderTree, selectedResources]
      );

      const isResourceSelected = React.useCallback(
        (resource: gdResource) =>
          selectedResourceNameSet.has(resource.getName()),
        [selectedResourceNameSet]
      );

      const getFilteredListIndex = React.useCallback(
        (resourceName: ?string) =>
          resourceName
            ? filteredList.findIndex(
                resource => resource.getName() === resourceName
              )
            : -1,
        [filteredList]
      );

      const selectRange = React.useCallback(
        (anchorIndex: number, targetIndex: number) => {
          onSelectResources(
            filteredList.slice(
              Math.min(anchorIndex, targetIndex),
              Math.max(anchorIndex, targetIndex) + 1
            )
          );
        },
        [filteredList, onSelectResources]
      );

      const onItemSelected = React.useCallback(
        (resource: ?gdResource, event?: ItemSelectionEvent) => {
          setSelectedFolderPaths([]);
          if (!resource) {
            selectionAnchorResourceNameRef.current = null;
            focusedResourceNameRef.current = null;
            onSelectResources([]);
            return;
          }
          const resourceName = resource.getName();
          focusedResourceNameRef.current = resourceName;

          if (event && event.shiftKey) {
            const anchorIndex = getFilteredListIndex(
              selectionAnchorResourceNameRef.current
            );
            const targetIndex = getFilteredListIndex(resourceName);
            if (anchorIndex !== -1 && targetIndex !== -1) {
              selectRange(anchorIndex, targetIndex);
              return;
            }
          }

          selectionAnchorResourceNameRef.current = resourceName;
          if (event && (event.ctrlKey || event.metaKey)) {
            onSelectResources(
              isResourceSelected(resource)
                ? selectedResources.filter(
                    selectedResource =>
                      selectedResource.getName() !== resourceName
                  )
                : [...selectedResources, resource]
            );
            return;
          }

          const isTheOnlySelectedResource =
            selectedResources.length === 1 && isResourceSelected(resource);
          onSelectResources(isTheOnlySelectedResource ? [] : [resource]);
        },
        [
          selectedResources,
          onSelectResources,
          isResourceSelected,
          getFilteredListIndex,
          selectRange,
        ]
      );

      const onSelectTreeItems = React.useCallback(
        (
          items: Array<ResourceTreeViewItem>,
          removedItems?: Array<ResourceTreeViewItem>
        ) => {
          const reconciledItems = dropDescendantsOfRemovedFolders(
            items,
            removedItems
          );

          const nextFolderPaths: Array<string> = [];
          const nextResources: Array<gdResource> = [];
          const seenResourceNames: Set<string> = new Set();

          reconciledItems.forEach(item => {
            if (item.kind === 'folder') {
              nextFolderPaths.push(item.path);
              collectFolderResources(item).forEach(resource => {
                const name = resource.getName();
                if (!seenResourceNames.has(name)) {
                  seenResourceNames.add(name);
                  nextResources.push(resource);
                }
              });
            } else {
              const name = item.resource.getName();
              if (!seenResourceNames.has(name)) {
                seenResourceNames.add(name);
                nextResources.push(item.resource);
              }
            }
          });

          setSelectedFolderPaths(nextFolderPaths);
          const firstResourceName =
            nextResources.length > 0 ? nextResources[0].getName() : null;
          focusedResourceNameRef.current = firstResourceName;
          selectionAnchorResourceNameRef.current = firstResourceName;
          onSelectResources(nextResources);
        },
        [onSelectResources]
      );

      const selectAll = React.useCallback(
        () => {
          setSelectedFolderPaths(Array.from(folderTree.folderByPath.keys()));
          onSelectResources(filteredList);
        },
        [filteredList, folderTree, onSelectResources]
      );

      const deselectAll = React.useCallback(
        () => {
          onItemSelected(null);
        },
        [onItemSelected]
      );

      const deleteResource = React.useCallback(
        (resource: gdResource) => {
          // Delete the whole selection if the resource is part of it.
          onDeleteResources(
            isResourceSelected(resource) ? selectedResources : [resource]
          );
        },
        [onDeleteResources, isResourceSelected, selectedResources]
      );

      const deleteSelection = React.useCallback(
        () => {
          if (selectedResources.length) onDeleteResources(selectedResources);
        },
        [onDeleteResources, selectedResources]
      );

      const editName = React.useCallback(
        (resource: ?gdResource) => {
          if (viewMode === 'folder-tree') {
            const treeView = treeViewRef.current;
            if (!resource || !treeView) return;
            const leafItem = folderTree.leafByResourceName.get(
              resource.getName()
            );
            if (leafItem) {
              const ancestorIds = getAncestorFolderIdsForLeaf(leafItem);
              if (ancestorIds.length > 0) {
                treeView.openItems(ancestorIds);
              }
              treeView.renameItemFromId(
                getResourceTreeItemId(resource.getName())
              );
            }
            return;
          }

          // $FlowFixMe[incompatible-type]
          setRenamedResource(resource);
          if (sortableListRef.current)
            sortableListRef.current.forceUpdateGrid();
        },
        [viewMode, folderTree]
      );

      const getResourceThumbnail = React.useCallback(
        (resource: gdResource) => {
          switch (resource.getKind()) {
            case 'image':
              return ResourcesLoader.getResourceFullUrl(
                project,
                resource.getName(),
                {}
              );
            case 'model3D':
              return (
                ResourcesLoader.getModel3DPreviewUrl(
                  project,
                  resource.getName()
                ) || getDefaultResourceThumbnail(resource)
              );
            default:
              return getDefaultResourceThumbnail(resource);
          }
        },
        [project]
      );

      const sharedModel3DRenderer = React.useContext(Model3DRendererContext);
      const preloadHoveredModel = (event: SyntheticPointerEvent<>) => {
        // On touch screens, there is no hovering: a tap would preload the model
        // and nothing would free it.
        if (event.pointerType !== 'mouse') return;
        if (!sharedModel3DRenderer || !(event.target instanceof Element))
          return;
        const row = event.target.closest('[data-model-name]');
        const modelName = row && row.getAttribute('data-model-name');
        if (
          modelName &&
          // Don't load again the displayed model.
          !selectedResources.some(resource => resource.getName() === modelName)
        ) {
          sharedModel3DRenderer.preloadModel(project, modelName);
        } else {
          sharedModel3DRenderer.cancelPreloading();
        }
      };

      const getTreeItemThumbnail = React.useCallback(
        (item: ResourceTreeViewItem): ?string => {
          if (item.kind === 'folder') return 'FOLDER';
          return getResourceThumbnail(item.resource);
        },
        [getResourceThumbnail]
      );

      const getTreeItemErrorStatus = React.useCallback(
        (item: ResourceTreeViewItem): '' | 'error' | 'warning' => {
          if (item.kind === 'resource') {
            const status = resourcesWithErrors[item.resource.getName()];
            return status === 'error' || status === 'warning' ? status : '';
          }

          return folderErrorStatusByPath.get(item.path) || '';
        },
        [resourcesWithErrors, folderErrorStatusByPath]
      );

      const forceUpdateList = React.useCallback(
        () => {
          // Force re-render of component
          forceUpdate();
          // Force active virtualized list to re-render with updated data
          if (sortableListRef.current)
            sortableListRef.current.forceUpdateGrid();
          if (treeViewRef.current) treeViewRef.current.forceUpdateList();
        },
        [forceUpdate]
      );
      useOnResource3DPreviewRendered(
        React.useCallback(() => {
          if (sortableListRef.current)
            sortableListRef.current.forceUpdateGrid();
          if (treeViewRef.current) treeViewRef.current.forceUpdateList();
        }, [])
      );

      const focusList = React.useCallback(() => {
        const container = listContainerRef.current;
        if (!container) return;
        const focusableTreeElement = container.querySelector('[tabindex="0"]');
        if (focusableTreeElement instanceof HTMLElement) {
          focusableTreeElement.focus();
        } else {
          container.focus();
        }
      }, []);

      const renameResource = React.useCallback(
        (resource: gdResource, newName: string) => {
          setRenamedResource(null);
          onRenameResource(resource, newName);
        },
        [onRenameResource]
      );

      const onRenameTreeItem = React.useCallback(
        (item: ResourceTreeViewItem, newDisplayName: string) => {
          if (item.kind !== 'resource') return;
          const resolvedNewName = getRenamedResourceNameInFolder(
            item.resource,
            item.folderPath,
            newDisplayName
          );
          onRenameResource(item.resource, resolvedNewName);
        },
        [onRenameResource]
      );

      const moveSelector = React.useCallback(
        (delta: number, extendSelection: boolean) => {
          const resourceCount = filteredList.length;
          if (resourceCount === 0) return;

          const currentIndex = getFilteredListIndex(
            focusedResourceNameRef.current
          );
          // If the focused resource is not in the filtered list, select the first one.
          const nextIndex =
            currentIndex === -1
              ? 0
              : Math.max(0, Math.min(resourceCount - 1, currentIndex + delta));
          const nextResource = filteredList[nextIndex];
          focusedResourceNameRef.current = nextResource.getName();

          const anchorIndex = getFilteredListIndex(
            selectionAnchorResourceNameRef.current
          );
          if (extendSelection && anchorIndex !== -1) {
            selectRange(anchorIndex, nextIndex);
            return;
          }

          selectionAnchorResourceNameRef.current = nextResource.getName();
          onSelectResources([nextResource]);
        },
        [filteredList, onSelectResources, getFilteredListIndex, selectRange]
      );

      const handleKeyDown = React.useCallback(
        (event: KeyboardEvent) => {
          if (viewMode === 'folder-tree') {
            // TreeView natively handles ArrowUp/ArrowDown/ArrowLeft/ArrowRight.
            keyboardShortcutsRef.current.onKeyDown(event);
            return;
          }

          // Check if we should handle arrow key navigation
          const isArrowKey =
            event.key === 'ArrowDown' || event.key === 'ArrowUp';

          // Always prevent default scroll behavior for arrow keys
          if (isArrowKey && !renamedResource) {
            event.preventDefault();
          }

          const shouldNavigate =
            isArrowKey && !renamedResource && !isNavigatingRef.current;

          if (shouldNavigate) {
            // Throttle navigation to allow list to scroll and render
            isNavigatingRef.current = true;
            moveSelector(event.key === 'ArrowDown' ? 1 : -1, event.shiftKey);

            setTimeout(() => {
              isNavigatingRef.current = false;
            }, 5); // Throttle to avoid too many updates when holding down the key.
            return;
          }

          // Handle other keyboard shortcuts (skip if arrow key already handled)
          if (!isArrowKey || renamedResource) {
            keyboardShortcutsRef.current.onKeyDown(event);
          }
        },
        [moveSelector, renamedResource, viewMode]
      );

      const moveSelectionTo = React.useCallback(
        (destinationResource: gdResource) => {
          const destinationName = destinationResource.getName();
          const selectedNames = new Set(
            selectedResources
              .map(resource => resource.getName())
              .filter(name => name !== destinationName)
          );
          if (selectedNames.size === 0) return;

          const resourcesManager = project.getResourcesManager();
          const allNames = resourcesManager.getAllResourceNames().toJSArray();
          const destinationIndex = allNames.indexOf(destinationName);
          if (destinationIndex === -1) return;

          // Like a single resource move: the selection lands after the
          // destination when moved down, before it when moved up.
          const isMovingDown =
            allNames.findIndex(name => selectedNames.has(name)) <
            destinationIndex;
          const remainingNames = allNames.filter(
            name => !selectedNames.has(name)
          );
          const insertionIndex =
            remainingNames.indexOf(destinationName) + (isMovingDown ? 1 : 0);
          const newOrder = [
            ...remainingNames.slice(0, insertionIndex),
            ...allNames.filter(name => selectedNames.has(name)),
            ...remainingNames.slice(insertionIndex),
          ];
          newOrder.forEach((name, index) => {
            const position = resourcesManager.getResourcePosition(name);
            if (position !== index)
              resourcesManager.moveResource(position, index);
          });
          forceUpdateList();
        },
        [project, selectedResources, forceUpdateList]
      );

      const checkMissingPaths = React.useCallback(
        () => {
          const resourcesManager = project.getResourcesManager();
          const resourceNames = resourcesManager
            .getAllResourceNames()
            .toJSArray();
          const newResourcesWithErrors: {
            [string]: '' | 'error' | 'warning',
          } = {};
          resourceNames.forEach(resourceName => {
            const status = getResourceFilePathStatus(project, resourceName);
            newResourcesWithErrors[resourceName] =
              status === 'error' || status === 'warning' ? status : '';
          });
          setResourcesWithErrors(newResourcesWithErrors);
          forceUpdateList();
        },
        [project, forceUpdateList]
      );

      const replaceResourceFile = React.useCallback(
        async (
          resource: gdResource,
          initialResourceSource: ResourceSource
        ): Promise<void> => {
          if (!resourceManagementProps) return;
          await chooseAndReplaceResourceFile({
            project,
            resource,
            initialResourceSource,
            resourceManagementProps,
            onResourceExternallyChanged: triggerOnResourceExternallyChanged,
            onResourcePathUpdated: checkMissingPaths,
          });
        },
        [project, resourceManagementProps, checkMissingPaths]
      );

      const renderResourceMenuTemplate = React.useCallback(
        (i18n: I18nType) => (
          resource: gdResource,
          _index: number
        ): Array<MenuItemTemplate> => {
          const selectedResourcesCount =
            isResourceSelected(resource) && selectedResources.length > 1
              ? selectedResources.length
              : 1;
          if (selectedResourcesCount > 1) {
            // Other actions only apply to a single resource.
            return [
              {
                label: i18n._(t`Delete ${selectedResourcesCount} resources`),
                click: () => deleteResource(resource),
              },
            ];
          }

          const availableResourceSources = getAvailableResourceSourcesForResource(
            resourceManagementProps,
            // $FlowFixMe[incompatible-type]
            resource.getKind()
          );

          let menu = [
            {
              label: i18n._(t`Rename`),
              click: () => editName(resource),
            },
            ...(availableResourceSources.length === 1
              ? [
                  {
                    label: i18n._(t`Replace file...`),
                    click: () => {
                      replaceResourceFile(
                        resource,
                        availableResourceSources[0]
                      );
                    },
                  },
                ]
              : availableResourceSources.length > 1
              ? [
                  {
                    label: i18n._(t`Replace file...`),
                    submenu: availableResourceSources.map(source => ({
                      label: i18n._(source.displayName),
                      click: () => {
                        replaceResourceFile(resource, source);
                      },
                    })),
                  },
                ]
              : []),
            {
              label: i18n._(t`Delete`),
              click: () => deleteResource(resource),
            },
            { type: 'separator' },
            {
              label: i18n._(t`Remove unused...`),
              submenu: allResourceKindsAndMetadata
                .map(({ displayName, kind }) => ({
                  label: i18n._(displayName),
                  click: () => {
                    // $FlowFixMe[incompatible-type]
                    onRemoveUnusedResources(kind);
                  },
                }))
                .concat([
                  {
                    label: i18n._(t`Resources (any kind)`),
                    click: () => {
                      allResourceKindsAndMetadata.forEach(
                        resourceKindAndMetadata => {
                          // $FlowFixMe[incompatible-type]
                          onRemoveUnusedResources(resourceKindAndMetadata.kind);
                        }
                      );
                    },
                  },
                ]),
            },
          ];
          if (getResourceActionsSpecificToStorageProvider && fileMetadata) {
            menu.push({ type: 'separator' });
            // $FlowFixMe[incompatible-type]
            menu = menu.concat(
              getResourceActionsSpecificToStorageProvider({
                project,
                fileMetadata,
                resource,
                i18n,
                // $FlowFixMe[incompatible-type]
                informUser: setInfoBarContent,
                updateInterface: () => forceUpdateList(),
                cleanUserSelectionOfResources: () => onSelectResources([]),
              })
            );
          }
          // $FlowFixMe[incompatible-type]
          return menu;
        },
        [
          project,
          fileMetadata,
          editName,
          replaceResourceFile,
          resourceManagementProps,
          deleteResource,
          onRemoveUnusedResources,
          getResourceActionsSpecificToStorageProvider,
          onSelectResources,
          forceUpdateList,
          isResourceSelected,
          selectedResources,
        ]
      );

      const renderFolderMenuTemplate = React.useCallback(
        (i18n: I18nType) => (
          folderItem: ResourceFolderTreeViewItem
        ): Array<MenuItemTemplate> => {
          const allSubfolderIds = collectFolderAndSubfolderIds(folderItem);
          const folderResources = collectFolderResources(folderItem);
          const areAllFolderResourcesSelected =
            folderResources.length > 0 &&
            folderResources.every(isResourceSelected);
          const resourcesToDelete =
            areAllFolderResourcesSelected &&
            selectedResources.length > folderResources.length
              ? selectedResources
              : folderResources;
          const deleteCount = resourcesToDelete.length;

          const menu: Array<MenuItemTemplate> = [
            {
              label: i18n._(t`Expand all sub folders`),
              enabled: !isFiltering,
              click: () => {
                if (treeViewRef.current) {
                  treeViewRef.current.openItems(allSubfolderIds);
                }
              },
            },
            {
              label: i18n._(t`Collapse all sub folders`),
              enabled: !isFiltering,
              click: () => {
                if (treeViewRef.current) {
                  treeViewRef.current.closeItems(allSubfolderIds);
                }
              },
            },
          ];

          const resolvedFolderPath = getResolvedLocalFolderPath(
            project,
            folderItem.path
          );
          if (resolvedFolderPath) {
            menu.push({ type: 'separator' });
            if (shell) {
              menu.push({
                label: i18n._(t`Open folder`),
                click: () => {
                  shell.openPath(resolvedFolderPath);
                },
              });
            }
            menu.push({
              label: i18n._(t`Copy folder path`),
              click: () => {
                copyTextToClipboard(resolvedFolderPath);
                setInfoBarContent({
                  message: <Trans>Folder path copied to clipboard</Trans>,
                });
              },
            });
          }

          if (deleteCount > 0) {
            menu.push({ type: 'separator' });
            menu.push({
              label:
                deleteCount === 1
                  ? i18n._(t`Delete`)
                  : i18n._(t`Delete ${deleteCount} resources`),
              click: () => {
                onDeleteResources(resourcesToDelete);
              },
            });
          }

          return menu;
        },
        [
          isFiltering,
          isResourceSelected,
          onDeleteResources,
          project,
          selectedResources,
        ]
      );

      const clearFilters = React.useCallback(() => {
        setSearchText('');
        setSelectedResourceKinds([]);
      }, []);

      const buildFilterMenuTemplate = React.useCallback(
        (i18n: I18nType): Array<MenuItemTemplate> => {
          const visibleKindsAndMetadata = allResourceKindsAndMetadata.filter(
            ({ kind }) =>
              (resourceCountsByKind.get(kind) || 0) > 0 ||
              // $FlowFixMe[incompatible-type]
              selectedResourceKinds.includes(kind)
          );

          const menuItems: Array<MenuItemTemplate> = [
            {
              type: 'checkbox',
              label: `${i18n._(t`All resource types`)} (${
                allResourcesList.length
              })`,
              checked: !hasActiveKindFilter,
              click: () => setSelectedResourceKinds([]),
            },
          ];

          if (visibleKindsAndMetadata.length > 0) {
            menuItems.push({ type: 'separator' });
            visibleKindsAndMetadata.forEach(({ kind, displayName }) => {
              // $FlowFixMe[incompatible-type]
              const typedKind: ResourceKind = kind;
              const count = resourceCountsByKind.get(typedKind) || 0;
              menuItems.push({
                type: 'checkbox',
                label: `${i18n._(displayName)} (${count})`,
                checked: selectedResourceKinds.includes(typedKind),
                click: () => {
                  setSelectedResourceKinds(prev =>
                    toggleResourceKindFilter(prev, typedKind)
                  );
                },
              });
            });
          }

          return menuItems;
        },
        [
          allResourcesList.length,
          hasActiveKindFilter,
          resourceCountsByKind,
          selectedResourceKinds,
        ]
      );

      const renderTreeItemMenuTemplate = React.useCallback(
        (i18n: I18nType) => (
          item: ResourceTreeViewItem,
          index: number
        ): Array<MenuItemTemplate> => {
          if (item.kind === 'folder') {
            return renderFolderMenuTemplate(i18n)(item);
          }
          return renderResourceMenuTemplate(i18n)(item.resource, index);
        },
        [renderFolderMenuTemplate, renderResourceMenuTemplate]
      );

      // KeyboardShortcuts callbacks are set dynamically in useEffect below
      // instead of here, because they depend on the selection which can change.
      // This ensures the callbacks always use the current selection.
      const keyboardShortcutsRef = React.useRef<KeyboardShortcuts>(
        new KeyboardShortcuts({
          shortcutCallbacks: {},
        })
      );

      React.useEffect(
        () => {
          const keyboardShortcuts = keyboardShortcutsRef.current;
          keyboardShortcuts.setShortcutCallback('onDelete', deleteSelection);
          keyboardShortcuts.setShortcutCallback('onRename', () => {
            if (
              selectedResources.length === 1 &&
              (viewMode !== 'folder-tree' ||
                activeSelectedFolderPaths.length === 0)
            ) {
              editName(selectedResources[0]);
            }
          });
          keyboardShortcuts.setShortcutCallback('onSelectAll', selectAll);
          keyboardShortcuts.setShortcutCallback('onDeselectAll', deselectAll);
        },
        [
          selectedResources,
          activeSelectedFolderPaths,
          viewMode,
          deleteSelection,
          editName,
          selectAll,
          deselectAll,
        ]
      );

      // Scroll to the focused item when selection or view mode changes.
      React.useEffect(
        () => {
          if (viewMode === 'folder-tree') {
            const treeView = treeViewRef.current;
            if (!treeView || selectedResources.length === 0) return;
            // A selected folder selects all its resources: revealing one of them
            // would expand the folder the user just clicked or right-clicked.
            const selectedFolderItem =
              activeSelectedFolderPaths.length > 0
                ? folderTree.folderByPath.get(activeSelectedFolderPaths[0])
                : null;
            if (selectedFolderItem) {
              treeView.scrollToItemFromId(selectedFolderItem.id);
              return;
            }
            const focusedName = focusedResourceNameRef.current;
            const targetResourceName =
              focusedName && selectedResourceNameSet.has(focusedName)
                ? focusedName
                : selectedResources[0].getName();
            const leafItem = folderTree.leafByResourceName.get(
              targetResourceName
            );
            if (!leafItem) return;
            const ancestorIds = getAncestorFolderIdsForLeaf(leafItem);
            if (ancestorIds.length > 0) {
              treeView.openItems(ancestorIds);
            }
            treeView.scrollToItemFromId(leafItem.id);
            return;
          }

          const sortableList = sortableListRef.current;
          if (!sortableList) return;
          const focusedResource =
            filteredList[getFilteredListIndex(focusedResourceNameRef.current)];
          if (focusedResource) sortableList.scrollToItem(focusedResource);
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [selectedResources, viewMode]
      );

      // Refocus list when rename ends (confirmed or canceled)
      const previousRenamedResource = React.useRef(renamedResource);
      React.useEffect(
        () => {
          if (previousRenamedResource.current && !renamedResource) {
            // Rename was ended (either confirmed or canceled)
            focusList();
          }
          previousRenamedResource.current = renamedResource;
        },
        [renamedResource, focusList]
      );

      React.useImperativeHandle(ref, () => ({
        forceUpdateList,
        checkMissingPaths,
        focusList,
      }));

      // Check missing paths on mount and when project changes.
      React.useEffect(
        () => {
          checkMissingPaths();
        },
        [checkMissingPaths]
      );

      // Force List component to be mounted again if project
      // has been changed. Avoid accessing to invalid objects that could
      // crash the app.
      const listKey = project.ptr;

      // Reset resource type filter when switching to another project.
      React.useEffect(
        () => {
          setSelectedResourceKinds(prev => (prev.length === 0 ? prev : []));
        },
        [listKey]
      );

      return (
        <Background maxWidth>
          <Column>
            <LineStackLayout alignItems="center">
              <Column expand noMargin noOverflowParent>
                <CompactSearchBar
                  value={searchText}
                  onChange={text => setSearchText(text)}
                  placeholder={t`Search resources`}
                />
              </Column>
              <I18n>
                {({ i18n }) => {
                  const activeKindLabels = hasActiveKindFilter
                    ? allResourceKindsAndMetadata
                        .filter(({ kind }) =>
                          // $FlowFixMe[incompatible-type]
                          selectedResourceKinds.includes(kind)
                        )
                        .map(({ displayName }) => i18n._(displayName))
                        .join(', ')
                    : '';

                  return (
                    <ElementWithMenu
                      element={
                        <IconButton
                          id="resources-filter-by-type-button"
                          size="small"
                          selected={hasActiveKindFilter}
                          disabled={
                            allResourcesList.length === 0 &&
                            !hasActiveKindFilter
                          }
                          tooltip={
                            hasActiveKindFilter
                              ? t`Filter by resource type (${activeKindLabels})`
                              : t`Filter by resource type`
                          }
                        >
                          <DotBadge
                            overlap="circle"
                            invisible={!hasActiveKindFilter}
                          >
                            <Filter />
                          </DotBadge>
                        </IconButton>
                      }
                      buildMenuTemplate={buildFilterMenuTemplate}
                    />
                  );
                }}
              </I18n>
              <CompactToggleButtons
                id="resources-list-view-mode"
                noSeparator
                buttons={[
                  {
                    id: 'resources-flat-list-view',
                    renderIcon: className => (
                      <InstancesList className={className} />
                    ),
                    tooltip: <Trans>List view</Trans>,
                    onClick: () => setViewMode('flat-list'),
                    isActive: viewMode === 'flat-list',
                  },
                  {
                    id: 'resources-folder-tree-view',
                    renderIcon: className => <Folder className={className} />,
                    tooltip: <Trans>Folder view</Trans>,
                    onClick: () => setViewMode('folder-tree'),
                    isActive: viewMode === 'folder-tree',
                  },
                ]}
              />
            </LineStackLayout>
          </Column>
          <div
            ref={listContainerRef}
            style={styles.listContainer}
            tabIndex={viewMode === 'flat-list' ? 0 : -1}
            onKeyDown={handleKeyDown}
            onKeyUp={keyboardShortcutsRef.current.onKeyUp}
            onPointerOver={preloadHoveredModel}
            onPointerLeave={
              sharedModel3DRenderer
                ? sharedModel3DRenderer.cancelPreloading
                : undefined
            }
          >
            {/* Without a width, AutoSizer's wrapper is 0px wide, which hides the TreeView sticky ancestors. */}
            <AutoSizer style={{ width: '100%' }}>
              {({ height, width }) => (
                <I18n>
                  {({ i18n }) =>
                    viewMode === 'folder-tree' ? (
                      // $FlowFixMe[incompatible-type]
                      // $FlowFixMe[incompatible-exact]
                      <TreeView
                        key={`folder-tree-${listKey}`}
                        ref={treeViewRef}
                        items={
                          // TreeView typing has issues, so we use any for now.
                          // Search for "treeview typing issues" in the codebase.
                          (folderTree.items: any)
                        }
                        width={width}
                        height={height}
                        forceAllOpened={isFiltering}
                        initiallyOpenedNodeIds={initiallyOpenedFolderIds}
                        getItemId={getTreeItemId}
                        getItemName={getTreeItemName}
                        getItemChildren={getTreeItemChildren}
                        getItemThumbnail={getTreeItemThumbnail}
                        getItemDataset={getTreeItemData}
                        getItemErrorStatus={getTreeItemErrorStatus}
                        selectedItems={selectedTreeItems}
                        onSelectItems={onSelectTreeItems}
                        multiSelect
                        onRenameItem={onRenameTreeItem}
                        canDragItem={canDragTreeItem}
                        canMoveSelectionToItem={canMoveSelectionToTreeItem}
                        onMoveSelectionToItem={noopMoveSelectionToTreeItem}
                        buildMenuTemplate={renderTreeItemMenuTemplate(i18n)}
                        arrowKeyNavigationProps={arrowKeyNavigationProps}
                        shouldSelectUponContextMenuOpening
                        enableStickyAncestors
                        reactDndType="GD_RESOURCE"
                      />
                    ) : (
                      <SortableVirtualizedItemList
                        key={`flat-list-${listKey}`}
                        // $FlowFixMe[incompatible-type]
                        ref={sortableListRef}
                        fullList={filteredList}
                        width={width}
                        height={height}
                        getItemName={getResourceName}
                        getItemThumbnail={getResourceThumbnail}
                        getItemData={getResourceData}
                        selectedItems={selectedResources}
                        onItemSelected={onItemSelected}
                        renamedItem={renamedResource}
                        onRename={renameResource}
                        onMoveSelectionToItem={moveSelectionTo}
                        buildMenuTemplate={renderResourceMenuTemplate(i18n)}
                        erroredItems={resourcesWithErrors}
                        reactDndType="GD_RESOURCE"
                      />
                    )
                  }
                </I18n>
              )}
            </AutoSizer>
            {isFiltering &&
              filteredList.length === 0 &&
              allResourcesList.length > 0 && (
                <div style={styles.emptyFilteredStateContainer}>
                  <ColumnStackLayout alignItems="center" noMargin>
                    <EmptyMessage style={styles.emptyFilteredMessage}>
                      {hasActiveKindFilter && searchText ? (
                        <Trans>
                          No resources match your search and type filter.
                        </Trans>
                      ) : hasActiveKindFilter ? (
                        <Trans>
                          No resources match the selected resource type.
                        </Trans>
                      ) : (
                        <Trans>No resources match your search.</Trans>
                      )}
                    </EmptyMessage>
                    <FlatButton
                      label={
                        hasActiveKindFilter && searchText ? (
                          <Trans>Clear search and filter</Trans>
                        ) : hasActiveKindFilter ? (
                          <Trans>Clear type filter</Trans>
                        ) : (
                          <Trans>Clear search</Trans>
                        )
                      }
                      onClick={clearFilters}
                    />
                  </ColumnStackLayout>
                </div>
              )}
          </div>
          {!!infoBarContent && (
            <InfoBar
              duration={7000}
              visible
              hide={() => setInfoBarContent(null)}
              {...infoBarContent}
            />
          )}
        </Background>
      );
    }
  ),
  // Prevent any update if project or selectedResources
  // are not changed. This is important to avoid
  // too many re-renders of the list.
  (prevProps, nextProps) =>
    prevProps.project === nextProps.project &&
    prevProps.selectedResources === nextProps.selectedResources &&
    prevProps.resourceManagementProps === nextProps.resourceManagementProps
);

export default ResourcesList;
