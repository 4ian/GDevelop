// @flow
import { isURL } from './ResourceUtils';

export type ResourceFolderTreeViewItem = {
  kind: 'folder',
  id: string,
  name: string,
  path: string,
  parent: ?ResourceFolderTreeViewItem,
  // eslint-disable-next-line no-use-before-define
  children: Array<ResourceTreeViewItem>,
  isRoot?: boolean,
  isPlaceholder?: boolean,
};

export type ResourceLeafTreeViewItem = {
  kind: 'resource',
  id: string,
  name: string,
  folderPath: string,
  resource: gdResource,
  parent: ?ResourceFolderTreeViewItem,
  isRoot?: boolean,
  isPlaceholder?: boolean,
};

export type ResourceTreeViewItem =
  | ResourceFolderTreeViewItem
  | ResourceLeafTreeViewItem;

export type BuiltResourceFolderTree = {|
  items: Array<ResourceTreeViewItem>,
  folderByPath: Map<string, ResourceFolderTreeViewItem>,
  leafByResourceName: Map<string, ResourceLeafTreeViewItem>,
  topLevelFolderIds: Array<string>,
|};

const WINDOWS_DRIVE_PREFIX_REGEX = /^[a-zA-Z]:(\/|$)/;

export const getFolderTreeItemId = (folderPath: string): string =>
  `folder:${folderPath}`;

export const getResourceTreeItemId = (resourceName: string): string =>
  `resource:${resourceName}`;

const normalizeRelativePathCandidate = (rawPath: string): string => {
  let normalized = rawPath.replace(/\\/g, '/').replace(/\/+/g, '/');
  while (normalized.startsWith('./')) {
    normalized = normalized.slice(2);
  }
  return normalized;
};

/**
 * Extracts relative project-internal folder segments from a path string.
 * Returns `[]` for URLs, absolute paths, Windows drive paths, parent traversal
 * (`..`), or root-level filenames so that external/URL resources stay at root.
 */
export const extractRelativeFolderSegments = (
  rawPath: string
): Array<string> => {
  if (!rawPath || isURL(rawPath)) return [];

  const normalized = rawPath.replace(/\\/g, '/').replace(/\/+/g, '/');
  if (
    normalized.startsWith('/') ||
    WINDOWS_DRIVE_PREFIX_REGEX.test(normalized)
  ) {
    return [];
  }

  const segments = normalized
    .split('/')
    .filter(segment => segment !== '' && segment !== '.');

  if (segments.includes('..')) {
    return [];
  }

  if (segments.length <= 1) {
    return [];
  }

  return segments.slice(0, -1);
};

/**
 * Determines the folder hierarchy for a resource.
 * Local projects derive folders from `resource.getFile()`. For Cloud/URL-backed
 * resources (or resources with an empty file), falls back to `resource.getName()`
 * when it encodes a relative path (e.g. `"assets/sprites/hero.png"`).
 */
export const getResourceFolderSegments = (
  resource: gdResource
): Array<string> => {
  const file = resource.getFile();
  if (file && !isURL(file)) {
    return extractRelativeFolderSegments(file);
  }

  const name = resource.getName();
  if (name && !isURL(name)) {
    return extractRelativeFolderSegments(name);
  }

  return [];
};

/**
 * Computes the label shown for a resource inside a folder row.
 * Strips the matching folder prefix when the logical resource name starts with
 * `folderPath + '/'` (including deduplicated names like `"assets/hero.png2"`),
 * while preserving custom logical names that do not include the folder prefix.
 */
export const getResourceDisplayNameInFolder = (
  resource: gdResource,
  folderPath: string
): string => {
  const rawName = resource.getName();
  if (!folderPath) return rawName;

  const normalizedName = normalizeRelativePathCandidate(rawName);
  const folderPrefix = `${folderPath}/`;
  if (normalizedName.startsWith(folderPrefix)) {
    const suffix = normalizedName.slice(folderPrefix.length);
    if (suffix.length > 0 && !suffix.includes('/')) {
      return suffix;
    }
  }

  return rawName;
};

/**
 * Maps an inline-edited label inside a folder back to the full logical resource name.
 * If the resource's original name started with `folderPath + '/'` and the user typed
 * a plain name without path separators, keeps the folder prefix so the displayed
 * name matches what was typed without colliding across folders.
 */
export const getRenamedResourceNameInFolder = (
  resource: gdResource,
  folderPath: string,
  newDisplayName: string
): string => {
  if (!folderPath || !newDisplayName) return newDisplayName;

  const normalizedOriginalName = normalizeRelativePathCandidate(
    resource.getName()
  );
  const folderPrefix = `${folderPath}/`;
  const hadFolderPrefix =
    normalizedOriginalName.startsWith(folderPrefix) &&
    !normalizedOriginalName.slice(folderPrefix.length).includes('/');

  if (
    hadFolderPrefix &&
    !newDisplayName.includes('/') &&
    !newDisplayName.includes('\\')
  ) {
    return `${folderPath}/${newDisplayName}`;
  }

  return newDisplayName;
};

const compareNames = (a: string, b: string): number => {
  const insensitiveComparison = a.localeCompare(b, undefined, {
    sensitivity: 'base',
    numeric: true,
  });
  if (insensitiveComparison !== 0) return insensitiveComparison;
  return a.localeCompare(b);
};

type MutableFolderBuilder = {|
  item: ResourceFolderTreeViewItem,
  subfoldersBySegment: Map<string, MutableFolderBuilder>,
  leaves: Array<ResourceLeafTreeViewItem>,
|};

const finalizeFolderBuilder = (builder: MutableFolderBuilder): void => {
  const sortedSubfolderBuilders = Array.from(
    builder.subfoldersBySegment.values()
  ).sort((a, b) => compareNames(a.item.name, b.item.name));

  sortedSubfolderBuilders.forEach(finalizeFolderBuilder);

  const sortedLeaves = builder.leaves.slice().sort((a, b) => {
    const displayComparison = compareNames(a.name, b.name);
    if (displayComparison !== 0) return displayComparison;
    return compareNames(a.resource.getName(), b.resource.getName());
  });

  builder.item.children = [
    ...sortedSubfolderBuilders.map(subBuilder => subBuilder.item),
    ...sortedLeaves,
  ];
};

/**
 * Builds a virtual folder tree from a flat array of project resources.
 * At each level, folders are ordered alphabetically before resource leaves.
 */
export const buildResourceFolderTree = (
  resources: Array<gdResource>
): BuiltResourceFolderTree => {
  const rootSubfoldersBySegment: Map<string, MutableFolderBuilder> = new Map();
  const rootLeaves: Array<ResourceLeafTreeViewItem> = [];
  const folderByPath: Map<string, ResourceFolderTreeViewItem> = new Map();
  const leafByResourceName: Map<string, ResourceLeafTreeViewItem> = new Map();

  resources.forEach(resource => {
    const segments = getResourceFolderSegments(resource);

    if (segments.length === 0) {
      const leafItem: ResourceLeafTreeViewItem = {
        kind: 'resource',
        id: getResourceTreeItemId(resource.getName()),
        name: resource.getName(),
        folderPath: '',
        resource,
        parent: null,
      };
      rootLeaves.push(leafItem);
      leafByResourceName.set(resource.getName(), leafItem);
      return;
    }

    let currentMap = rootSubfoldersBySegment;
    let currentParentFolder: ?ResourceFolderTreeViewItem = null;
    let currentPath = '';
    let deepestBuilder: ?MutableFolderBuilder = null;

    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      let nextBuilder = currentMap.get(segment);
      if (!nextBuilder) {
        const folderItem: ResourceFolderTreeViewItem = {
          kind: 'folder',
          id: getFolderTreeItemId(currentPath),
          name: segment,
          path: currentPath,
          parent: currentParentFolder,
          children: [],
        };
        nextBuilder = {
          item: folderItem,
          subfoldersBySegment: new Map(),
          leaves: [],
        };
        currentMap.set(segment, nextBuilder);
        folderByPath.set(currentPath, folderItem);
      }
      currentParentFolder = nextBuilder.item;
      currentMap = nextBuilder.subfoldersBySegment;
      deepestBuilder = nextBuilder;
    }

    if (deepestBuilder) {
      const folderPath = deepestBuilder.item.path;
      const leafItem: ResourceLeafTreeViewItem = {
        kind: 'resource',
        id: getResourceTreeItemId(resource.getName()),
        name: getResourceDisplayNameInFolder(resource, folderPath),
        folderPath,
        resource,
        parent: deepestBuilder.item,
      };
      deepestBuilder.leaves.push(leafItem);
      leafByResourceName.set(resource.getName(), leafItem);
    }
  });

  const sortedTopLevelBuilders = Array.from(
    rootSubfoldersBySegment.values()
  ).sort((a, b) => compareNames(a.item.name, b.item.name));
  sortedTopLevelBuilders.forEach(finalizeFolderBuilder);

  const sortedRootLeaves = rootLeaves.sort((a, b) => {
    const displayComparison = compareNames(a.name, b.name);
    if (displayComparison !== 0) return displayComparison;
    return compareNames(a.resource.getName(), b.resource.getName());
  });

  const topLevelFolders = sortedTopLevelBuilders.map(builder => builder.item);

  return {
    items: [...topLevelFolders, ...sortedRootLeaves],
    folderByPath,
    leafByResourceName,
    topLevelFolderIds: topLevelFolders.map(folder => folder.id),
  };
};

/**
 * Collects all `gdResource` leaves contained directly or transitively in `folderItem`.
 */
export const collectFolderResources = (
  folderItem: ResourceFolderTreeViewItem
): Array<gdResource> => {
  const collected: Array<gdResource> = [];
  const seenNames: Set<string> = new Set();

  const visit = (item: ResourceTreeViewItem) => {
    if (item.kind === 'resource') {
      const resourceName = item.resource.getName();
      if (!seenNames.has(resourceName)) {
        seenNames.add(resourceName);
        collected.push(item.resource);
      }
      return;
    }
    item.children.forEach(visit);
  };

  visit(folderItem);
  return collected;
};

/**
 * Collects the folder item's ID and the IDs of all nested subfolders.
 */
export const collectFolderAndSubfolderIds = (
  folderItem: ResourceFolderTreeViewItem
): Array<string> => {
  const ids: Array<string> = [folderItem.id];
  folderItem.children.forEach(child => {
    if (child.kind === 'folder') {
      ids.push(...collectFolderAndSubfolderIds(child));
    }
  });
  return ids;
};

/**
 * Returns the ancestor folder IDs (outermost first) for a resource leaf item.
 */
export const getAncestorFolderIdsForLeaf = (
  leafItem: ResourceLeafTreeViewItem
): Array<string> => {
  const ids: Array<string> = [];
  let currentFolder = leafItem.parent;
  while (currentFolder) {
    ids.unshift(currentFolder.id);
    currentFolder = currentFolder.parent;
  }
  return ids;
};

const isItemInsideFolderPath = (
  item: ResourceTreeViewItem,
  folderPath: string
): boolean => {
  const prefix = `${folderPath}/`;
  if (item.kind === 'folder') {
    return item.path === folderPath || item.path.startsWith(prefix);
  }
  return item.folderPath === folderPath || item.folderPath.startsWith(prefix);
};

/**
 * Reconciles `nextSelectedItems` after `Ctrl/Cmd`-click deselection in `TreeView`:
 * - Deselecting a folder also drops any selected subfolders or resource leaves
 *   nested inside that folder.
 * - Deselecting a subfolder or resource leaf also drops any ancestor folders
 *   that were previously marked as fully selected.
 */
export const dropDescendantsOfRemovedFolders = (
  nextSelectedItems: Array<ResourceTreeViewItem>,
  removedItems: ?Array<ResourceTreeViewItem>
): Array<ResourceTreeViewItem> => {
  if (!removedItems || removedItems.length === 0) return nextSelectedItems;

  const removedFolderPaths: Array<string> = [];
  const ancestorPathsToDrop: Set<string> = new Set();

  removedItems.forEach(item => {
    if (item.kind === 'folder') {
      removedFolderPaths.push(item.path);
    }
    let currentParent = item.parent;
    while (currentParent) {
      ancestorPathsToDrop.add(currentParent.path);
      currentParent = currentParent.parent;
    }
  });

  if (removedFolderPaths.length === 0 && ancestorPathsToDrop.size === 0) {
    return nextSelectedItems;
  }

  return nextSelectedItems.filter(item => {
    if (item.kind === 'folder' && ancestorPathsToDrop.has(item.path)) {
      return false;
    }
    return !removedFolderPaths.some(folderPath =>
      isItemInsideFolderPath(item, folderPath)
    );
  });
};

const SMALL_PROJECT_AUTO_EXPAND_THRESHOLD = 15;

/**
 * Computes the folder IDs to open initially:
 * - Always opens ancestor folders of currently selected resources.
 * - Opens a single wrapper top-level folder (e.g. `assets/`) so its subfolders
 *   are immediately visible.
 * - For small projects, opens top-level folders by default.
 */
export const getInitiallyOpenedFolderIds = ({
  tree,
  totalResourceCount,
  selectedResources,
}: {|
  tree: BuiltResourceFolderTree,
  totalResourceCount: number,
  selectedResources: Array<gdResource>,
|}): Array<string> => {
  const openedIds: Set<string> = new Set();

  if (
    tree.topLevelFolderIds.length === 1 ||
    totalResourceCount <= SMALL_PROJECT_AUTO_EXPAND_THRESHOLD
  ) {
    tree.topLevelFolderIds.forEach(id => openedIds.add(id));
  }

  selectedResources.forEach(resource => {
    const leaf = tree.leafByResourceName.get(resource.getName());
    if (leaf) {
      getAncestorFolderIdsForLeaf(leaf).forEach(id => openedIds.add(id));
    }
  });

  return Array.from(openedIds);
};

export const createEmptyResourceFolderTree = (): BuiltResourceFolderTree => ({
  items: [],
  folderByPath: new Map(),
  leafByResourceName: new Map(),
  topLevelFolderIds: [],
});

/**
 * Computes folder error/warning statuses in a single bottom-up O(N) pass.
 * `'error'` takes precedence over `'warning'`.
 */
export const computeFolderErrorStatusByPath = (
  items: Array<ResourceTreeViewItem>,
  resourcesWithErrors: { [string]: '' | 'error' | 'warning' }
): Map<string, '' | 'error' | 'warning'> => {
  const statusByPath: Map<string, '' | 'error' | 'warning'> = new Map();

  const evaluateItem = (
    item: ResourceTreeViewItem
  ): '' | 'error' | 'warning' => {
    if (item.kind === 'resource') {
      const status = resourcesWithErrors[item.resource.getName()];
      return status === 'error' || status === 'warning' ? status : '';
    }

    let folderStatus: '' | 'error' | 'warning' = '';
    for (let i = 0; i < item.children.length; i++) {
      const childStatus = evaluateItem(item.children[i]);
      if (childStatus === 'error') {
        folderStatus = 'error';
      } else if (childStatus === 'warning' && folderStatus !== 'error') {
        folderStatus = 'warning';
      }
    }

    if (folderStatus) {
      statusByPath.set(item.path, folderStatus);
    }
    return folderStatus;
  };

  for (let i = 0; i < items.length; i++) {
    evaluateItem(items[i]);
  }

  return statusByPath;
};
