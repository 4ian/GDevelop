// @flow
import { mapFor } from '../../Utils/MapFor';
import type { EventPath } from '../../Utils/EventPath';
import type { LocationType } from '../../Utils/Search';
const gd: libGDevelop = global.gd;

export type ResourceObjectUsage =
  | {|
      kind: 'global',
      objectName: string,
      object: gdObject,
    |}
  | {|
      kind: 'scene',
      sceneName: string,
      objectName: string,
      object: gdObject,
    |}
  | {|
      kind: 'custom-object',
      extensionName: string,
      extensionFullName: string,
      eventsBasedObjectName: string,
      eventsBasedObjectFullName: string,
      variantName: string,
      objectName: string,
      object: gdObject,
    |};

type ResourceEventsLocation = {|
  locationType: LocationType,
  /** The scene, external events or extension name. */
  name: string,
  extensionName?: string,
  functionName?: string,
  behaviorName?: string,
  objectName?: string,
|};

/** The events of a scene, external events or extension function using a resource. */
export type ResourceEventsUsage = {|
  ...ResourceEventsLocation,
  eventPaths: Array<EventPath>,
|};

export type ResourceOtherUsage =
  | {|
      kind: 'layer-effect',
      sceneName: string,
      layerName: string,
      effectName: string,
    |}
  | {|
      kind: 'custom-object-layer-effect',
      extensionName: string,
      extensionFullName: string,
      eventsBasedObjectName: string,
      eventsBasedObjectFullName: string,
      variantName: string,
      layerName: string,
      effectName: string,
    |}
  | {| kind: 'platform-specific-assets' |}
  | {| kind: 'loading-screen' |}
  | {|
      kind: 'extension-source-file',
      extensionName: string,
      extensionFullName: string,
    |};

export type ResourceUsages = {|
  objectUsages: Array<ResourceObjectUsage>,
  eventsUsages: Array<ResourceEventsUsage>,
  otherUsages: Array<ResourceOtherUsage>,
|};

const getCustomObject = (
  project: gdProject,
  usage: gdResourceUsage
): ?{|
  extensionName: string,
  extensionFullName: string,
  eventsBasedObjectName: string,
  eventsBasedObjectFullName: string,
  eventsBasedObject: gdEventsBasedObject,
  variantName: string,
|} => {
  const extensionName = usage.getExtensionName();
  if (!project.hasEventsFunctionsExtensionNamed(extensionName)) return null;
  const extension = project.getEventsFunctionsExtension(extensionName);
  const eventsBasedObjectName = usage.getEventsBasedObjectName();
  const eventsBasedObjects = extension.getEventsBasedObjects();
  if (!eventsBasedObjects.has(eventsBasedObjectName)) return null;
  const eventsBasedObject = eventsBasedObjects.get(eventsBasedObjectName);
  return {
    extensionName,
    extensionFullName: extension.getFullName() || extensionName,
    eventsBasedObjectName,
    eventsBasedObjectFullName:
      eventsBasedObject.getFullName() || eventsBasedObjectName,
    eventsBasedObject,
    variantName: usage.getVariantName(),
  };
};

const getObjectUsage = (
  project: gdProject,
  usage: gdResourceUsage
): ?ResourceObjectUsage => {
  const objectName = usage.getObjectName();
  const sceneName = usage.getSceneName();
  if (usage.getExtensionName()) {
    const customObject = getCustomObject(project, usage);
    if (!customObject) return null;
    const {
      eventsBasedObject,
      variantName,
      ...customObjectNames
    } = customObject;
    const variants = eventsBasedObject.getVariants();
    // The default variant objects are stored in the events-based object.
    const objects = variantName
      ? variants.hasVariantNamed(variantName)
        ? variants.getVariant(variantName).getObjects()
        : null
      : eventsBasedObject.getObjects();
    if (!objects || !objects.hasObjectNamed(objectName)) return null;
    return {
      kind: 'custom-object',
      ...customObjectNames,
      variantName,
      objectName,
      object: objects.getObject(objectName),
    };
  }
  if (sceneName) {
    if (!project.hasLayoutNamed(sceneName)) return null;
    const objects = project.getLayout(sceneName).getObjects();
    if (!objects.hasObjectNamed(objectName)) return null;
    return {
      kind: 'scene',
      sceneName,
      objectName,
      object: objects.getObject(objectName),
    };
  }
  const objects = project.getObjects();
  if (!objects.hasObjectNamed(objectName)) return null;
  return { kind: 'global', objectName, object: objects.getObject(objectName) };
};

const getEventsLocation = (usage: gdResourceUsage): ResourceEventsLocation => {
  const extensionName = usage.getExtensionName();
  if (extensionName) {
    return {
      locationType: 'extension',
      name: extensionName,
      extensionName,
      functionName: usage.getFunctionName(),
      behaviorName: usage.getEventsBasedBehaviorName() || undefined,
      objectName: usage.getEventsBasedObjectName() || undefined,
    };
  }
  const externalEventsName = usage.getExternalEventsName();
  if (externalEventsName) {
    return { locationType: 'external-events', name: externalEventsName };
  }
  return { locationType: 'layout', name: usage.getSceneName() };
};

const getOtherUsage = (
  project: gdProject,
  usage: gdResourceUsage
): ?ResourceOtherUsage => {
  const kind = usage.getKind();
  if (kind === 'layer-effect') {
    const layerName = usage.getLayerName();
    const effectName = usage.getEffectName();
    if (!usage.getExtensionName()) {
      return { kind, sceneName: usage.getSceneName(), layerName, effectName };
    }
    const customObject = getCustomObject(project, usage);
    if (!customObject) return null;
    const { eventsBasedObject, ...customObjectNames } = customObject;
    return {
      kind: 'custom-object-layer-effect',
      ...customObjectNames,
      layerName,
      effectName,
    };
  }
  if (kind === 'platform-specific-assets') return { kind };
  if (kind === 'loading-screen') return { kind };
  if (kind === 'extension-source-file') {
    const extensionName = usage.getExtensionName();
    if (!project.hasEventsFunctionsExtensionNamed(extensionName)) return null;
    const extension = project.getEventsFunctionsExtension(extensionName);
    return {
      kind,
      extensionName,
      extensionFullName: extension.getFullName() || extensionName,
    };
  }
  return null;
};

/**
 * Find where a resource is used, in the same places as the ones checked to
 * remove unused resources.
 */
export const findResourceUsages = (
  project: gdProject,
  resourceName: string
): ResourceUsages => {
  const objectUsages: Array<ResourceObjectUsage> = [];
  const eventsUsagesByLocation = new Map<string, ResourceEventsUsage>();
  const otherUsages: Array<ResourceOtherUsage> = [];

  // The returned vector is owned by GDevelop.js: it must not be deleted.
  const usages = gd.ResourceUsagesFinder.findResourceUsages(
    project,
    resourceName
  );
  mapFor(0, usages.size(), index => {
    const usage = usages.at(index);
    const kind = usage.getKind();
    if (kind === 'object') {
      const objectUsage = getObjectUsage(project, usage);
      if (objectUsage) objectUsages.push(objectUsage);
    } else if (kind === 'events') {
      const location = getEventsLocation(usage);
      const cppEventPath = usage.getEventPath();
      const eventPath = mapFor(0, cppEventPath.size(), i => cppEventPath.at(i));
      const locationKey = [
        location.locationType,
        location.name,
        location.functionName,
        location.behaviorName,
        location.objectName,
      ].join('/');
      const eventsUsage = eventsUsagesByLocation.get(locationKey);
      if (eventsUsage) {
        eventsUsage.eventPaths.push(eventPath);
      } else {
        eventsUsagesByLocation.set(locationKey, {
          ...location,
          eventPaths: [eventPath],
        });
      }
    } else {
      const otherUsage = getOtherUsage(project, usage);
      if (otherUsage) otherUsages.push(otherUsage);
    }
  });

  return {
    objectUsages,
    eventsUsages: Array.from(eventsUsagesByLocation.values()),
    otherUsages,
  };
};
