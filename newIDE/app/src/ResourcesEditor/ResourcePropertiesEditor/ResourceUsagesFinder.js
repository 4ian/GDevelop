// @flow
import { mapFor } from '../../Utils/MapFor';
import { buildEventPtrToPathMap, type EventPath } from '../../Utils/EventPath';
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

/** The events of a scene, external events or extension function using a resource. */
export type ResourceEventsUsage = {|
  locationType: LocationType,
  /** The scene, external events or extension name. */
  name: string,
  extensionName?: string,
  functionName?: string,
  behaviorName?: string,
  objectName?: string,
  eventPaths: Array<EventPath>,
|};

const getObjectNamesUsingResourceInContainer = (
  resourcesManager: gdResourcesContainer,
  objectsContainer: gdObjectsContainer,
  resourceName: string
): Array<string> => {
  const objectsCollector = new gd.ObjectsUsingResourceCollector(
    resourcesManager,
    resourceName
  );
  try {
    objectsCollector.launch(objectsContainer);
    return objectsCollector.getObjectNames().toJSArray();
  } finally {
    objectsCollector.delete();
  }
};

export const findResourceObjectUsages = (
  project: gdProject,
  resourceName: string
): Array<ResourceObjectUsage> => {
  if (!resourceName) return [];

  const resourcesManager = project.getResourcesManager();
  const usages: Array<ResourceObjectUsage> = [];
  const addUsagesInContainer = (
    objectsContainer: gdObjectsContainer,
    makeUsage: (objectName: string, object: gdObject) => ResourceObjectUsage
  ) => {
    getObjectNamesUsingResourceInContainer(
      resourcesManager,
      objectsContainer,
      resourceName
    ).forEach(objectName => {
      usages.push(
        makeUsage(objectName, objectsContainer.getObject(objectName))
      );
    });
  };

  addUsagesInContainer(project.getObjects(), (objectName, object) => ({
    kind: 'global',
    objectName,
    object,
  }));

  mapFor(0, project.getLayoutsCount(), i => {
    const layout = project.getLayoutAt(i);
    const sceneName = layout.getName();
    addUsagesInContainer(layout.getObjects(), (objectName, object) => ({
      kind: 'scene',
      sceneName,
      objectName,
      object,
    }));
  });

  mapFor(0, project.getEventsFunctionsExtensionsCount(), i => {
    const extension = project.getEventsFunctionsExtensionAt(i);
    const extensionName = extension.getName();
    const extensionFullName = extension.getFullName() || extensionName;
    const eventsBasedObjects = extension.getEventsBasedObjects();

    mapFor(0, eventsBasedObjects.getCount(), j => {
      const eventsBasedObject = eventsBasedObjects.getAt(j);
      const eventsBasedObjectName = eventsBasedObject.getName();
      const eventsBasedObjectFullName =
        eventsBasedObject.getFullName() || eventsBasedObjectName;
      const addVariantUsages = (
        objectsContainer: gdObjectsContainer,
        variantName: string
      ) =>
        addUsagesInContainer(objectsContainer, (objectName, object) => ({
          kind: 'custom-object',
          extensionName,
          extensionFullName,
          eventsBasedObjectName,
          eventsBasedObjectFullName,
          variantName,
          objectName,
          object,
        }));

      // The default variant objects are stored in the events-based object.
      addVariantUsages(eventsBasedObject.getObjects(), '');
      const variants = eventsBasedObject.getVariants();
      mapFor(0, variants.getVariantsCount(), k => {
        const variant = variants.getVariantAt(k);
        addVariantUsages(variant.getObjects(), variant.getName());
      });
    });
  });

  return usages;
};

const isInstructionUsingResource = (
  instruction: gdInstruction,
  isCondition: boolean,
  resourceName: string
): boolean => {
  // Compare the values first to only fetch the metadata of the few
  // instructions having a parameter equal to the resource name.
  const matchingParameterIndices = mapFor(
    0,
    instruction.getParametersCount(),
    index => index
  ).filter(
    index => instruction.getParameter(index).getPlainString() === resourceName
  );
  if (matchingParameterIndices.length === 0) return false;

  const platform = gd.JsPlatform.get();
  const metadata = isCondition
    ? gd.MetadataProvider.getConditionMetadata(platform, instruction.getType())
    : gd.MetadataProvider.getActionMetadata(platform, instruction.getType());
  return matchingParameterIndices.some(
    index =>
      index < metadata.getParametersCount() &&
      metadata
        .getParameter(index)
        .getValueTypeMetadata()
        .isResource()
  );
};

const getEventsLocation = (
  projectScopedContainers: gdProjectScopedContainers
): {|
  locationType: LocationType,
  name: string,
  extensionName?: string,
  functionName?: string,
  behaviorName?: string,
  objectName?: string,
|} => {
  const extensionName = projectScopedContainers.getScopeExtensionName();
  if (extensionName) {
    return {
      locationType: 'extension',
      name: extensionName,
      extensionName,
      functionName: projectScopedContainers.getScopeFunctionName(),
      behaviorName: projectScopedContainers.getScopeBehaviorName() || undefined,
      objectName: projectScopedContainers.getScopeObjectName() || undefined,
    };
  }
  const externalEventsName = projectScopedContainers.getScopeExternalEventsName();
  if (externalEventsName) {
    return { locationType: 'external-events', name: externalEventsName };
  }
  return {
    locationType: 'layout',
    name: projectScopedContainers.getScopeSceneName(),
  };
};

export const findResourceEventsUsages = (
  project: gdProject,
  resourceName: string
): Array<ResourceEventsUsage> => {
  if (!resourceName) return [];

  const usagesByLocation = new Map<string, ResourceEventsUsage>();
  let eventPtrToPathMap = new Map<number, EventPath>();
  let currentEventPath: ?EventPath = null;

  const worker = new gd.ReadOnlyArbitraryEventsWorkerWithContextJS();
  // $FlowFixMe[incompatible-type] - overriding C++ method:
  // $FlowFixMe[cannot-write]
  worker.doOnLaunch = (events: gdEventsList) => {
    eventPtrToPathMap = buildEventPtrToPathMap(events);
  };
  // $FlowFixMe[incompatible-type] - overriding C++ method:
  // $FlowFixMe[cannot-write]
  worker.doVisitEvent = (event: gdBaseEvent) => {
    // $FlowFixMe[incompatible-type] - ptr is a number identifying the C++ object
    currentEventPath = eventPtrToPathMap.get(event.ptr);
  };
  // $FlowFixMe[incompatible-type] - overriding C++ method:
  // $FlowFixMe[cannot-write]
  worker.doVisitInstruction = (
    instruction: gdInstruction,
    isCondition: boolean,
    projectScopedContainers: gdProjectScopedContainers
  ) => {
    const eventPath = currentEventPath;
    if (
      !eventPath ||
      !isInstructionUsingResource(instruction, isCondition, resourceName)
    ) {
      return;
    }

    const location = getEventsLocation(projectScopedContainers);
    const locationKey = [
      location.locationType,
      location.name,
      location.functionName,
      location.behaviorName,
      location.objectName,
    ].join('/');
    const usage = usagesByLocation.get(locationKey);
    if (!usage) {
      usagesByLocation.set(locationKey, {
        ...location,
        eventPaths: [eventPath],
      });
    } else if (!usage.eventPaths.includes(eventPath)) {
      // Several instructions of the same event can use the resource.
      usage.eventPaths.push(eventPath);
    }
  };

  try {
    gd.ProjectBrowserHelper.exposeProjectEventsWithoutExtensions(
      project,
      worker
    );
    mapFor(0, project.getEventsFunctionsExtensionsCount(), i => {
      gd.ProjectBrowserHelper.exposeEventsFunctionsExtensionEvents(
        project,
        project.getEventsFunctionsExtensionAt(i),
        worker
      );
    });
  } finally {
    worker.delete();
  }

  return Array.from(usagesByLocation.values());
};
