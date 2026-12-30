// @flow
import optionalRequire from '../Utils/OptionalRequire';
import newNameGenerator from '../Utils/NewNameGenerator';
import { toNewGdMapStringString } from '../Utils/MapStringString';
import {
  type ResourceKind,
  type ResourceManagementProps,
  type ResourceSource,
} from './ResourceSource';
const fs = optionalRequire('fs');
const path = optionalRequire('path');
const gd: libGDevelop = global.gd;

const WINDOWS_DRIVE_PREFIX_REGEX = /^[a-zA-Z]:(\/|$)/;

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

export const resolveProjectDestinationFolderPath = (
  projectPath: string,
  destinationFolderRelativePath?: ?string
): string => {
  if (!path || !destinationFolderRelativePath) return projectPath;
  const folderSegments = extractRelativeFolderSegments(
    `${destinationFolderRelativePath}/placeholder`
  );
  if (folderSegments.length === 0) return projectPath;
  return path.join(projectPath, ...folderSegments);
};

export const getReplacementDestinationFolderRelativePath = (
  resource: gdResource
): string => {
  const file = resource.getFile();
  if (file && !isURL(file)) {
    const fileFolderSegments = extractRelativeFolderSegments(file);
    if (fileFolderSegments.length > 0) {
      return fileFolderSegments.join('/');
    }
  }

  const name = resource.getName();
  if (name && !isURL(name)) {
    const nameFolderSegments = extractRelativeFolderSegments(name);
    if (nameFolderSegments.length > 0) {
      return nameFolderSegments.join('/');
    }
  }

  return 'assets';
};

export const createOrUpdateResource = (
  project: gdProject,
  newlyCreatedResource: gdResource,
  resourceName: string
) => {
  const resourcesManager = project.getResourcesManager();
  if (resourcesManager.hasResource(resourceName)) {
    resourcesManager.removeResource(resourceName);
  }
  newlyCreatedResource.setFile(resourceName);
  newlyCreatedResource.setName(resourceName);
  applyResourceDefaults(project, newlyCreatedResource);

  // Important, we are responsible for deleting the resources that was given to us.
  // Otherwise we have a memory leak.
  resourcesManager.addResource(newlyCreatedResource);

  newlyCreatedResource.delete();
};

/**
 * Get the local path of a resource. This works by asking the ResourcesLoader
 * for the resource URL, then stripping anything that is specific to a URL.
 */
/**
 * Get the absolute path on disk of a local resource. This is computed from
 * the resource file (not from the URL given by `ResourcesLoader`, which is
 * percent-encoded to be usable by the browser).
 */
export const getLocalResourceFullPath = (
  project: gdProject,
  resourceName: string
): string => {
  const resourcesManager = project.getResourcesManager();
  if (!resourcesManager.hasResource(resourceName)) return '';

  const resourceFile = resourcesManager.getResource(resourceName).getFile();
  if (!path || isURL(resourceFile)) return resourceFile;

  return path
    .resolve(path.dirname(project.getProjectFile()), resourceFile)
    .replace(/\\/g, '/');
};

export const isPathInProjectFolder = (
  project: gdProject,
  resourcePath: string
): boolean => {
  const projectPath = path.dirname(project.getProjectFile());
  return resourcePath.includes(projectPath);
};

export const copyAllToProjectFolder = (
  project: gdProject,
  resourcePaths: Array<string>,
  newToOldFilePaths: Map<string, string>,
  destinationFolderRelativePath?: ?string
): Promise<Array<string>> => {
  if (!fs || !path) {
    return Promise.resolve(resourcePaths);
  }

  const projectPath = path.dirname(project.getProjectFile());
  const destinationFolderPath = resolveProjectDestinationFolderPath(
    projectPath,
    destinationFolderRelativePath
  );
  const hasExternalPaths = resourcePaths.some(
    resourcePath => !isPathInProjectFolder(project, resourcePath)
  );
  if (hasExternalPaths && destinationFolderPath !== projectPath) {
    try {
      fs.mkdirSync(destinationFolderPath, { recursive: true });
    } catch (error) {
      // If directory creation fails, copyFile below will fall back gracefully.
    }
  }

  // $FlowFixMe[incompatible-type]
  return Promise.all(
    resourcePaths.map(resourcePath => {
      if (isPathInProjectFolder(project, resourcePath)) {
        newToOldFilePaths.set(resourcePath, resourcePath);

        return resourcePath;
      }

      const resourceBasename = path.basename(resourcePath),
        fileExtension = path.extname(resourceBasename),
        fileNameWithoutExtension = path.basename(
          resourceBasename,
          fileExtension
        );

      const newFileNameWithoutExtension = newNameGenerator(
        fileNameWithoutExtension,
        tentativeFileName => {
          const tentativePath =
            path.join(destinationFolderPath, tentativeFileName) + fileExtension;
          return fs.existsSync(tentativePath);
        }
      );

      const resourceNewPath = path.join(
        destinationFolderPath,
        newFileNameWithoutExtension + fileExtension
      );

      return new Promise(resolve => {
        fs.copyFile(resourcePath, resourceNewPath, err => {
          if (err) {
            newToOldFilePaths.set(resourcePath, resourcePath);

            return resolve(resourcePath);
          }

          newToOldFilePaths.set(resourceNewPath, resourcePath);

          return resolve(resourceNewPath);
        });
      });
    })
  );
};

export const getResourceFilePathStatus = (
  project: gdProject,
  resourceName: string
): string => {
  if (!project.getResourcesManager().hasResource(resourceName)) return '';
  if (!fs) return '';

  const resourcePath = project
    .getResourcesManager()
    .getResource(resourceName)
    .getFile();
  if (isURL(resourcePath)) {
    // This is a URL resource: don't do any check.
    return '';
  } else {
    // This is a local resource. Check the file exists.
    const normalizedResourcePath = path.resolve(
      path.dirname(project.getProjectFile()),
      resourcePath
    );

    // The resource path doesn't exist
    if (!fs.existsSync(normalizedResourcePath)) return 'error';

    // The resource path is outside of the project folder
    if (!isPathInProjectFolder(project, normalizedResourcePath))
      return 'warning';

    // The resource path seems ok
    return '';
  }
};

export const applyResourceDefaults = (
  project: gdProject,
  newResource: gdResource
) => {
  if (newResource instanceof gd.ImageResource) {
    newResource.setSmooth(project.getScaleMode() !== 'nearest');
  }
};

/**
 * Refactor an entire project to rename a resource
 * @param project The project
 * @param resourceNewNames The map from old resource name to new resource name.
 */
export const renameResourcesInProject = (
  project: gdProject,
  resourceNewNames: { [string]: string }
) => {
  const renamedResourcesMap = toNewGdMapStringString(resourceNewNames);
  const resourcesRenamer = new gd.ResourcesRenamer(
    project.getResourcesManager(),
    renamedResourcesMap
  );
  renamedResourcesMap.delete();
  gd.ResourceExposer.exposeWholeProjectResources(project, resourcesRenamer);
  resourcesRenamer.delete();
};

/**
 * Give the filename for a resource to be written, adding the extension
 * unless the resource name already ends with it.
 */
export const getFilenameFromResourceNameAndExtension = (
  resourceName: string,
  extension: ?string
): string => {
  if (!extension) return resourceName;
  if (resourceName.toLowerCase().endsWith(extension.toLowerCase()))
    return resourceName;
  return resourceName + extension;
};

export const parseLocalFilePathOrExtensionFromMetadata = (
  resource: gdResource
): {|
  localFilePath: ?string,
  extension: ?string,
|} => {
  const metadataAsString = resource.getMetadata();
  if (metadataAsString) {
    try {
      const metadata = JSON.parse(metadataAsString);
      if (metadata && typeof metadata === 'object') {
        return {
          localFilePath:
            metadata.localFilePath && typeof metadata.localFilePath === 'string'
              ? metadata.localFilePath
              : null,
          extension:
            metadata.extension && typeof metadata.extension === 'string'
              ? metadata.extension
              : null,
        };
      }
    } catch (error) {
      console.warn(
        'Malformed metadata for resource with name ' +
          resource.getName() +
          ' - ignoring it.'
      );
    }
  }

  return {
    localFilePath: null,
    extension: null,
  };
};

export const updateResourceJsonMetadata = (
  resource: gdResource,
  newMetadata: { [string]: any }
) => {
  const metadataAsString = resource.getMetadata();
  try {
    const existingMetadata = metadataAsString
      ? JSON.parse(metadataAsString)
      : {};
    resource.setMetadata(
      JSON.stringify({
        ...existingMetadata,
        ...newMetadata,
      })
    );
    return;
  } catch (error) {
    // Ignore the error, the metadata is not valid JSON
    // so we'll just overwrite it entirely instead of merging it.
  }

  resource.setMetadata(JSON.stringify(newMetadata));
};

// Key under which the project-configurable custom resource properties
// (defined in gdevelop-settings.yaml) are stored inside the resource metadata
// JSON. Kept separate from other metadata keys (e.g. localFilePath) to avoid
// collisions.
export const RESOURCE_CUSTOM_PROPERTIES_METADATA_KEY =
  'resourceCustomProperties';

export type ResourceCustomPropertyValue = string | number | boolean;

/**
 * Returns the map of custom property values stored on a resource, or an empty
 * object if none are set or the metadata is malformed.
 */
export const getResourceCustomProperties = (
  resource: gdResource
): { [string]: ResourceCustomPropertyValue } => {
  const metadataAsString = resource.getMetadata();
  if (!metadataAsString) return {};
  try {
    const metadata = JSON.parse(metadataAsString);
    if (
      metadata &&
      typeof metadata === 'object' &&
      metadata[RESOURCE_CUSTOM_PROPERTIES_METADATA_KEY] &&
      typeof metadata[RESOURCE_CUSTOM_PROPERTIES_METADATA_KEY] === 'object'
    ) {
      return metadata[RESOURCE_CUSTOM_PROPERTIES_METADATA_KEY];
    }
  } catch (error) {
    // Malformed metadata: treat as if no custom properties were set.
  }
  return {};
};

/**
 * Returns the stored value for a single custom property, falling back to the
 * provided default value (typically from the YAML schema) if it is not set.
 */
export const getResourceCustomPropertyValue = (
  resource: gdResource,
  name: string,
  defaultValue: ?ResourceCustomPropertyValue
): ?ResourceCustomPropertyValue => {
  const resourceCustomProperties = getResourceCustomProperties(resource);
  if (resourceCustomProperties[name] !== undefined) {
    return resourceCustomProperties[name];
  }
  return defaultValue == null ? null : defaultValue;
};

/**
 * Sets (or merges) a single custom property value on a resource, storing it in
 * the resource metadata JSON under RESOURCE_CUSTOM_PROPERTIES_METADATA_KEY.
 */
export const setResourceCustomPropertyValue = (
  resource: gdResource,
  name: string,
  value: ResourceCustomPropertyValue
) => {
  const resourceCustomProperties = {
    ...getResourceCustomProperties(resource),
    [name]: value,
  };
  updateResourceJsonMetadata(resource, {
    [RESOURCE_CUSTOM_PROPERTIES_METADATA_KEY]: resourceCustomProperties,
  });
};

export const isFetchableUrl = (url: string): boolean => {
  return (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('ftp://')
  );
};

export const isURL = (filename: string): boolean => {
  return (
    filename.startsWith('http://') ||
    filename.startsWith('https://') ||
    filename.startsWith('ftp://') ||
    filename.startsWith('blob:') ||
    filename.startsWith('data:')
  );
};

export const isBlobURL = (filename: string): boolean => {
  return filename.startsWith('blob:');
};

export const getAvailableResourceSourcesForResource = (
  resourceManagementProps: ?ResourceManagementProps,
  resourceKind: ResourceKind
): Array<ResourceSource> => {
  if (!resourceManagementProps) return [];
  const storageProvider = resourceManagementProps.getStorageProvider();
  return resourceManagementProps.resourceSources
    .filter(source => source.kind === resourceKind)
    .filter(
      ({ onlyForStorageProvider }) =>
        !onlyForStorageProvider ||
        onlyForStorageProvider === storageProvider.internalName
    )
    .filter(source => !source.hideInResourceEditor);
};

export const chooseAndReplaceResourceFile = async ({
  project,
  resource,
  initialResourceSource,
  resourceManagementProps,
  onResourceExternallyChanged,
  onResourcePathUpdated,
}: {|
  project: gdProject,
  resource: gdResource,
  initialResourceSource: ResourceSource,
  resourceManagementProps: ResourceManagementProps,
  onResourceExternallyChanged: ({| identifier: string |}) => void,
  onResourcePathUpdated?: () => void,
|}): Promise<boolean> => {
  const resourceName = resource.getName();
  // $FlowFixMe[incompatible-type]
  const resourceKind: ResourceKind = resource.getKind();
  const destinationFolderRelativePath = getReplacementDestinationFolderRelativePath(
    resource
  );
  const availableSources = getAvailableResourceSourcesForResource(
    resourceManagementProps,
    resourceKind
  );

  const {
    selectedResources,
    selectedSourceName,
  } = await resourceManagementProps.onChooseResource({
    initialSourceName: initialResourceSource.name,
    multiSelection: false,
    resourceKind,
    destinationFolderRelativePath,
  });
  if (!selectedResources.length) return false;

  let newResourceFile: ?string = null;
  try {
    const selectedResourceSource = availableSources.find(
      source => source.name === selectedSourceName
    );
    if (!selectedResourceSource) return false;

    const resourcesManager = project.getResourcesManager();
    if (!resourcesManager.hasResource(resourceName)) return false;

    const targetResource = resourcesManager.getResource(resourceName);
    const chosenResource = selectedResources[0];
    newResourceFile = chosenResource.getFile();
    targetResource.setFile(newResourceFile);
    targetResource.setOrigin(
      chosenResource.getOriginName(),
      chosenResource.getOriginIdentifier()
    );

    const chosenMetadataAsString = chosenResource.getMetadata();
    if (chosenMetadataAsString) {
      try {
        const chosenMetadata = JSON.parse(chosenMetadataAsString);
        if (chosenMetadata && typeof chosenMetadata === 'object') {
          updateResourceJsonMetadata(targetResource, chosenMetadata);
        }
      } catch (error) {
        // Ignore malformed metadata on temporary chosen resource.
      }
    }
  } finally {
    // Important, we are responsible for deleting the resources that were given to us.
    // Otherwise we have a memory leak.
    selectedResources.forEach(selectedResource => selectedResource.delete());
  }

  if (newResourceFile == null) return false;

  await resourceManagementProps.onFetchNewlyAddedResources();
  resourceManagementProps.onNewResourcesAdded();

  const resourcesManager = project.getResourcesManager();
  const finalResourceFile = resourcesManager.hasResource(resourceName)
    ? resourcesManager.getResource(resourceName).getFile()
    : newResourceFile;

  onResourceExternallyChanged({
    identifier: finalResourceFile,
  });
  if (onResourcePathUpdated) {
    onResourcePathUpdated();
  }

  return true;
};
