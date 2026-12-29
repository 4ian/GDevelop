// @flow
import { mapFor } from '../Utils/MapFor';
import { type Schema } from '../PropertiesEditor/PropertiesEditorSchema';
import flatten from 'lodash/flatten';
import { effectPropertiesMapToSchema } from '../PropertiesEditor/PropertiesMapToSchema';

export type EnumeratedEffectMetadata = {|
  extension: gdPlatformExtension,
  effectMetadata: gdEffectMetadata,
  type: string,
  fullName: string,
  description: string,
  parametersSchema: Schema,
  isMarkedAsNotWorkingForObjects: boolean,
  isMarkedAsOnlyWorkingFor2D: boolean,
  isMarkedAsOnlyWorkingFor3D: boolean,
|};

/**
 * Fetch all the effects available for a project, and convert them
 * to a format easier to use.
 */
export const enumerateEffectsMetadata = (
  project: gdProject
): Array<EnumeratedEffectMetadata> => {
  const platform = project.getCurrentPlatform();
  const extensionsList = platform.getAllPlatformExtensions();

  return flatten(
    mapFor(0, extensionsList.size(), i => {
      const extension = extensionsList.at(i);

      return extension
        .getExtensionEffectTypes()
        .toJSArray()
        .map(type => extension.getEffectMetadata(type))
        .map((effectMetadata: gdEffectMetadata) => {
          const effectType = effectMetadata.getType();

          // Convert the effect type properties to a PropertiesEditor Schema.
          const parametersSchema: Schema = effectPropertiesMapToSchema({
            defaultValueProperties: effectMetadata.getProperties(),
          });
          return {
            extension,
            type: effectType,
            effectMetadata,
            fullName: effectMetadata.getFullName(),
            description: effectMetadata.getDescription(),
            isMarkedAsNotWorkingForObjects: effectMetadata.isMarkedAsNotWorkingForObjects(),
            isMarkedAsOnlyWorkingFor2D: effectMetadata.isMarkedAsOnlyWorkingFor2D(),
            isMarkedAsOnlyWorkingFor3D: effectMetadata.isMarkedAsOnlyWorkingFor3D(),
            parametersSchema,
          };
        });
    })
  ).sort(
    (
      enumeratedEffectMetadata1: EnumeratedEffectMetadata,
      enumeratedEffectMetadata2: EnumeratedEffectMetadata
    ) => {
      return enumeratedEffectMetadata1.fullName.localeCompare(
        enumeratedEffectMetadata2.fullName
      );
    }
  );
};

export const enumerateEffectNames = (
  effectsContainer: gdEffectsContainer
): Array<string> => {
  return mapFor(0, effectsContainer.getEffectsCount(), (i: number) => {
    const effect: gdEffect = effectsContainer.getEffectAt(i);
    return effect.getName();
  });
};

/**
 * Values given to new effects instead of the default values of their
 * properties.
 *
 * The default values are also the ones displayed for effects saved without
 * these parameters, so they must stay the values that the game engine uses for
 * them.
 */
const parameterValuesForNewEffects: {
  [effectType: string]: {|
    stringParameters?: { [string]: string },
    doubleParameters?: { [string]: number },
  |},
} = {
  'Scene3D::DirectionalLight': {
    stringParameters: {
      shadowRenderingMode: 'fittedToCameraView',
      shadowQuality: 'auto',
    },
    doubleParameters: { shadowNormalBias: 1, distantShadowDistance: 10000 },
  },
  'Scene3D::Bloom': {
    // Only what is brighter than white glows: emissive colors, strong lights
    // and their reflections. A lower threshold also makes a light background
    // glow, which is brighter than the lit objects, and washes out the whole
    // layer.
    doubleParameters: { threshold: 1 },
  },
};

export const setEffectDefaultParameters = (
  effect: gdEffect,
  effectMetadata: gdEffectMetadata
) => {
  effect.clearParameters();

  const properties = effectMetadata.getProperties();
  const parameterNames = properties.keys().toJSArray();
  parameterNames.forEach((parameterName: string) => {
    const property = properties.get(parameterName);
    const valueType = property.getType().toLowerCase();

    if (valueType === 'number') {
      effect.setDoubleParameter(
        parameterName,
        parseFloat(property.getValue()) || 0
      );
    } else if (valueType === 'boolean') {
      effect.setBooleanParameter(parameterName, property.getValue() === 'true');
    } else {
      effect.setStringParameter(parameterName, property.getValue());
    }
  });

  const parameterValues = parameterValuesForNewEffects[effect.getEffectType()];
  if (parameterValues) {
    const { stringParameters, doubleParameters } = parameterValues;
    if (stringParameters) {
      Object.keys(stringParameters).forEach(parameterName => {
        effect.setStringParameter(
          parameterName,
          stringParameters[parameterName]
        );
      });
    }
    if (doubleParameters) {
      Object.keys(doubleParameters).forEach(parameterName => {
        effect.setDoubleParameter(
          parameterName,
          doubleParameters[parameterName]
        );
      });
    }
  }
};
