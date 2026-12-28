// @flow
import { mapFor } from '../Utils/MapFor';
import {
  normalizeLegacyArguments,
  resolveScope,
  type ResolvedScope,
} from './Scope';
import {
  findClosestNames,
  findTolerantName,
  listNames,
  simplifyName,
} from './NameMatching';

const getObjectAndGroupNames = (
  objectsContainer: gdObjectsContainer
): Array<string> => [
  ...mapFor(0, objectsContainer.getObjectsCount(), i =>
    objectsContainer.getObjectAt(i).getName()
  ),
  ...mapFor(0, objectsContainer.getObjectGroups().count(), i =>
    objectsContainer
      .getObjectGroups()
      .getAt(i)
      .getName()
  ),
];

/** The objects and groups a call on this scope can name. */
export const getScopeObjectAndGroupNames = (
  resolvedScope: ResolvedScope
): Array<string> => {
  const { objectsContainer, globalObjectsContainer } = resolvedScope;
  return [
    ...(objectsContainer ? getObjectAndGroupNames(objectsContainer) : []),
    ...(globalObjectsContainer
      ? getObjectAndGroupNames(globalObjectsContainer)
      : []),
  ];
};

/** What to add to an "object not found" failure for the next call to be right. */
export const getExistingObjectsText = (resolvedScope: ResolvedScope): string =>
  ` Existing objects and groups: ${listNames(
    getScopeObjectAndGroupNames(resolvedScope)
  )}.`;

/** What to add to a "behavior not on object" failure: the behaviors there are. */
export const getExistingBehaviorsText = (
  objects: $ReadOnlyArray<gdObject>
): string =>
  objects
    .slice(0, 3)
    .map(object => {
      const behaviors = object
        .getAllBehaviorNames()
        .toJSArray()
        // Every object has its default capabilities: not what is looked for.
        .filter(
          behaviorName => !object.getBehavior(behaviorName).isDefaultBehavior()
        )
        .map(
          behaviorName =>
            `"${behaviorName}" (type "${object
              .getBehavior(behaviorName)
              .getTypeName()}")`
        );
      return ` Behaviors of "${object.getName()}": ${
        behaviors.length > 0 ? behaviors.join(', ') : 'none'
      }.`;
    })
    .join('');

const findObject = (
  resolvedScope: ResolvedScope,
  objectName: string
): gdObject | null => {
  const { objectsContainer, globalObjectsContainer } = resolvedScope;
  if (objectsContainer && objectsContainer.hasObjectNamed(objectName))
    return objectsContainer.getObject(objectName);
  if (
    globalObjectsContainer &&
    globalObjectsContainer.hasObjectNamed(objectName)
  )
    return globalObjectsContainer.getObject(objectName);
  return null;
};

/** The objects an object or group name stands for in a scope. */
const getConcernedObjects = (
  resolvedScope: ResolvedScope,
  objectOrGroupName: string
): Array<gdObject> => {
  const object = findObject(resolvedScope, objectOrGroupName);
  if (object) return [object];
  const { objectsContainer, globalObjectsContainer } = resolvedScope;
  const group = [objectsContainer, globalObjectsContainer]
    .map(container =>
      container && container.getObjectGroups().has(objectOrGroupName)
        ? container.getObjectGroups().get(objectOrGroupName)
        : null
    )
    .find(Boolean);
  if (!group) return [];
  return group
    .getAllObjectsNames()
    .toJSArray()
    .map(objectName => findObject(resolvedScope, objectName))
    .filter(Boolean);
};

// A behavior type is `Extension::Behavior`: a model also gives one of the two
// parts alone ("Physics3D", "PlatformerObjectBehavior").
const isNamingBehaviorType = (name: string, behaviorType: string): boolean => {
  const simplifiedName = simplifyName(name);
  return [behaviorType, ...behaviorType.split('::')].some(
    typePart => simplifyName(typePart) === simplifiedName
  );
};

/**
 * The name of the behavior of these objects that `name` designates: an exact
 * name, else the only behavior whose name (but for the case) or whose type is
 * `name`. Null when none or several match.
 */
export const findBehaviorName = (
  objects: $ReadOnlyArray<gdObject>,
  name: string
): string | null => {
  if (objects.some(object => object.hasBehaviorNamed(name))) return name;
  const matchingNames = new Set<string>();
  objects.forEach(object => {
    const behaviorNames = object.getAllBehaviorNames().toJSArray();
    const tolerantName = findTolerantName(behaviorNames, name);
    if (tolerantName) {
      matchingNames.add(tolerantName);
      return;
    }
    behaviorNames
      .filter(behaviorName =>
        isNamingBehaviorType(
          name,
          object.getBehavior(behaviorName).getTypeName()
        )
      )
      .forEach(behaviorName => matchingNames.add(behaviorName));
  });
  return matchingNames.size === 1 ? [...matchingNames][0] : null;
};

const getAllBehaviorTypes = (
  project: gdProject
): Array<{| type: string, defaultName: string |}> => {
  const extensions = project.getCurrentPlatform().getAllPlatformExtensions();
  const behaviorTypes = [];
  mapFor(0, extensions.size(), i => {
    const extension = extensions.at(i);
    extension
      .getBehaviorsTypes()
      .toJSArray()
      .forEach(type =>
        behaviorTypes.push({
          type,
          defaultName: extension.getBehaviorMetadata(type).getDefaultName(),
        })
      );
  });
  return behaviorTypes;
};

/**
 * The behavior type that `type` designates, for a type that does not exist:
 * the only existing type written the same way but for the case, or the only
 * one whose default behavior name or part of the type is `type` (a behavior
 * NAME given where its type is expected). Else, the closest types to list.
 */
export const findBehaviorType = (
  project: gdProject,
  type: string
): {| behaviorType: string | null, closestTypes: Array<string> |} => {
  const behaviorTypes = getAllBehaviorTypes(project);
  const types = behaviorTypes.map(behaviorType => behaviorType.type);
  const tolerantType = findTolerantName(types, type);
  if (tolerantType) return { behaviorType: tolerantType, closestTypes: [] };

  const simplifiedType = simplifyName(type);
  const matchingTypes = behaviorTypes
    .filter(
      behaviorType =>
        simplifyName(behaviorType.defaultName) === simplifiedType ||
        isNamingBehaviorType(type, behaviorType.type)
    )
    .map(behaviorType => behaviorType.type);
  return matchingTypes.length === 1
    ? { behaviorType: matchingTypes[0], closestTypes: [] }
    : {
        behaviorType: null,
        closestTypes:
          matchingTypes.length > 0
            ? matchingTypes.slice(0, 5)
            : findClosestNames(types, type.replace(/^.*::/, ''), 5),
      };
};

export type TolerantNameArguments = {|
  /** The argument naming an existing object or group of the scope. */
  object?: string,
  /** The argument naming a behavior of that object. */
  behavior?: string,
  /** The argument naming an existing layer of the scope. */
  layer?: string,
|};

const getLayerNames = (layersContainer: gdLayersContainer): Array<string> =>
  mapFor(0, layersContainer.getLayersCount(), i =>
    layersContainer.getLayerAt(i).getName()
  );

const getSceneNames = (project: gdProject): Array<string> =>
  mapFor(0, project.getLayoutsCount(), i => project.getLayoutAt(i).getName());

/**
 * The arguments of a call with the names of existing things (scene, object or
 * group, behavior, layer) corrected when they designate exactly one of them
 * written differently, and a note for each correction. A name that cannot be
 * resolved is left as is: the function reports it with the existing names.
 */
export const resolveNamesInArguments = (
  project: gdProject,
  givenArgs: any,
  nameArguments: TolerantNameArguments
): {| args: any, notes: Array<string> |} => {
  if (!givenArgs || typeof givenArgs !== 'object' || Array.isArray(givenArgs))
    return { args: givenArgs, notes: [] };
  // `scene_name` is the scope of the calls written the old way.
  let args = givenArgs;
  try {
    args = normalizeLegacyArguments(givenArgs);
  } catch (error) {
    return { args: givenArgs, notes: [] };
  }
  const notes: Array<string> = [];
  let resolvedArgs = args;
  const replaceName = (argumentName: string, kind: string, name: string) => {
    notes.push(
      `${kind} "${resolvedArgs[argumentName]}" does not exist: used "${name}".`
    );
    resolvedArgs = { ...resolvedArgs, [argumentName]: name };
  };

  const scope = args.scope;
  if (!scope || typeof scope !== 'object' || typeof scope.type !== 'string')
    return { args, notes };

  if (scope.type === 'scene' && typeof scope.scene_name === 'string') {
    const sceneName = findTolerantName(
      getSceneNames(project),
      scope.scene_name
    );
    if (sceneName && sceneName !== scope.scene_name) {
      notes.push(
        `Scene "${scope.scene_name}" does not exist: used "${sceneName}".`
      );
      resolvedArgs = {
        ...resolvedArgs,
        scope: { ...scope, scene_name: sceneName },
        // The legacy argument, when given, has to agree with the scope.
        ...(typeof args.scene_name === 'string'
          ? { scene_name: sceneName }
          : {}),
      };
    }
  }

  const resolvedScope = resolveScope(project, resolvedArgs.scope);
  if (resolvedScope.success === false) return { args: resolvedArgs, notes };

  const {
    object: objectArgument,
    behavior: behaviorArgument,
    layer: layerArgument,
  } = nameArguments;

  const givenObjectName = objectArgument ? resolvedArgs[objectArgument] : null;
  if (objectArgument && typeof givenObjectName === 'string') {
    const objectName = findTolerantName(
      getScopeObjectAndGroupNames(resolvedScope),
      givenObjectName
    );
    if (objectName && objectName !== givenObjectName)
      replaceName(objectArgument, 'Object', objectName);
  }

  const objectName = objectArgument ? resolvedArgs[objectArgument] : null;
  const givenBehaviorName = behaviorArgument
    ? resolvedArgs[behaviorArgument]
    : null;
  if (
    behaviorArgument &&
    typeof givenBehaviorName === 'string' &&
    typeof objectName === 'string'
  ) {
    const behaviorName = findBehaviorName(
      getConcernedObjects(resolvedScope, objectName),
      givenBehaviorName
    );
    if (behaviorName && behaviorName !== givenBehaviorName)
      replaceName(behaviorArgument, 'Behavior name', behaviorName);
  }

  const givenLayerName = layerArgument ? resolvedArgs[layerArgument] : null;
  const { layersContainer } = resolvedScope;
  if (
    layerArgument &&
    typeof givenLayerName === 'string' &&
    givenLayerName !== '' &&
    layersContainer
  ) {
    const layerName = findTolerantName(
      getLayerNames(layersContainer),
      givenLayerName
    );
    if (layerName && layerName !== givenLayerName)
      replaceName(layerArgument, 'Layer', layerName);
  }

  return { args: resolvedArgs, notes };
};

/** Says what was corrected in the arguments, where the model reads it. */
export const addNotesToOutput = <Output: { message?: string, ... }>(
  output: Output,
  notes: Array<string>
): Output =>
  notes.length === 0
    ? output
    : {
        ...output,
        message: [output.message, `Note: ${notes.join(' ')}`]
          .filter(Boolean)
          .join(' '),
      };
