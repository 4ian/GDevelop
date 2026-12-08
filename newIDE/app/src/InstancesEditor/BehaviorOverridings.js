// @flow

export const getPropertyValue = (
  behavior: gdBehavior,
  propertyName: string,
  initialInstance: gdInitialInstance
): string => {
  const behaviorName = behavior.getName();
  if (
    initialInstance.hasBehaviorOverridingNamed(behaviorName) &&
    initialInstance
      .getBehaviorOverriding(behaviorName)
      .hasPropertyValue(propertyName)
  ) {
    const behaviorOverriding = initialInstance.getBehaviorOverriding(
      behaviorName
    );
    return behaviorOverriding
      .getProperties()
      .get(propertyName)
      .getValue();
  }
  return behavior
    .getProperties()
    .get(propertyName)
    .getValue();
};

export const updateProperty = (
  project: gdProject,
  behavior: gdBehavior,
  propertyName: string,
  value: string,
  initialInstance: gdInitialInstance
): void => {
  const behaviorName = behavior.getName();
  const behaviorOverriding = initialInstance.hasBehaviorOverridingNamed(
    behaviorName
  )
    ? initialInstance.getBehaviorOverriding(behaviorName)
    : initialInstance.addNewBehaviorOverriding(
        project,
        behavior.getTypeName(),
        behaviorName
      );
  // The bindings return the map of `getProperties` in a static variable,
  // shared by all behaviors, so the `getProperties` call of the overriding
  // overwrites `behaviorProperties`. Read the inherited values before it.
  const behaviorProperties = behavior.getProperties();
  const inheritedProperty = behaviorProperties.has(propertyName)
    ? behaviorProperties.get(propertyName)
    : null;
  const inheritedValue = inheritedProperty
    ? inheritedProperty.getValue()
    : null;
  // Users might hide some properties at some point.
  // These properties should be removed to avoid the overriding to be taken
  // as not empty when it actually is.
  if (inheritedProperty && inheritedProperty.isHidden()) {
    behaviorOverriding.removeProperty(propertyName);
    return;
  }
  behaviorOverriding.updateProperty(propertyName, value);

  // Compare the values once stored, as booleans are given as "1" or "0"
  // but stored as "true" or "false".
  const overriddenValue = behaviorOverriding
    .getProperties()
    .get(propertyName)
    .getValue();
  if (inheritedValue === overriddenValue) {
    behaviorOverriding.removeProperty(propertyName);
  }
};

/** The properties of a behavior of an instance, as sent by the in-game editor. */
export type InGameEditorBehaviorOverriding = {
  name: string,
  type: string,
  [propertyName: string]: string | number | boolean,
};

export const updateBehaviorOverridingsFromInGameEditor = (
  project: gdProject,
  object: gdObject,
  instance: gdInitialInstance,
  behaviorOverridings: Array<InGameEditorBehaviorOverriding>
): void => {
  for (const behaviorOverriding of behaviorOverridings) {
    if (!object.hasBehaviorNamed(behaviorOverriding.name)) {
      continue;
    }
    const behavior = object.getBehavior(behaviorOverriding.name);
    for (const propertyName in behaviorOverriding) {
      if (propertyName === 'name' || propertyName === 'type') {
        continue;
      }
      const value = behaviorOverriding[propertyName];
      updateProperty(
        project,
        behavior,
        propertyName,
        typeof value === 'boolean' ? (value ? '1' : '0') : '' + value,
        instance
      );
    }
    if (
      instance.hasBehaviorOverridingNamed(behaviorOverriding.name) &&
      !instance.hasAnyOverriddenPropertyForBehavior(behavior)
    ) {
      instance.removeBehaviorOverriding(behaviorOverriding.name);
    }
  }
};
