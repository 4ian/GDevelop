// @flow
import { getObjectParameterIndex } from './EnumerateInstructions';
import { ProjectScopedContainersAccessor } from '../InstructionOrExpression/EventsScope';
import { mapTypeToOperators } from '../EventsSheet/ParameterFields/OperatorField';
import { mapTypeToRelationalOperators } from '../EventsSheet/ParameterFields/RelationalOperatorField';

const gd: libGDevelop = global.gd;

// The values considered as true by the code generation (the second one is a
// legacy value).
const booleanParameterValues = {
  trueorfalse: { trueValues: ['True', 'Vrai'], falseValue: 'False' },
  yesorno: { trueValues: ['yes', 'oui'], falseValue: 'no' },
};

/**
 * After selecting an instruction, this function allows to set up the proper
 * number of parameters, set up the object name (if an object instruction was chosen)
 * and set up the behavior name (if a behavior instruction was chosen).
 */
export const setupInstructionParameters = (
  project: gdProject,
  projectScopedContainersAccessor: ProjectScopedContainersAccessor,
  instruction: gdInstruction,
  instructionMetadata: gdInstructionMetadata,
  objectName: ?string
): boolean => {
  let hasChangeAnyParameterValue = false;

  instruction.setParametersCount(instructionMetadata.getParametersCount());

  if (objectName) {
    // Set the object name.
    const objectParameterIndex = getObjectParameterIndex(instructionMetadata);
    if (objectParameterIndex === -1) {
      console.error(
        `Instruction "${instructionMetadata.getFullName()}" is used for an object, but does not have an object as first parameter`
      );
      return false;
    }
    instruction.setParameter(objectParameterIndex, objectName);
    hasChangeAnyParameterValue = true;
  }
  const hasFilledAnyBehaviorParameter = gd.BehaviorParameterFiller.fillBehaviorParameters(
    project.getCurrentPlatform(),
    projectScopedContainersAccessor.get(),
    instructionMetadata,
    instruction
  );
  hasChangeAnyParameterValue =
    hasChangeAnyParameterValue || hasFilledAnyBehaviorParameter;

  // Parameters are kept by position when the instruction type is changed, so a
  // parameter can hold a value of the previous type (like a "=" operator where
  // a true/false value is now expected).
  for (let i = 0; i < instructionMetadata.getParametersCount(); i++) {
    const parameterMetadata = instructionMetadata.getParameter(i);
    const value = instruction.getParameter(i).getPlainString();
    const type = parameterMetadata.getType();
    const extraInfo = parameterMetadata.getExtraInfo();
    if (type === 'operator' || type === 'relationalOperator') {
      const operators =
        type === 'operator'
          ? mapTypeToOperators[extraInfo] || mapTypeToOperators.unknown
          : mapTypeToRelationalOperators[extraInfo] ||
            mapTypeToRelationalOperators.unknown;
      // The code generation also supports relational operators that are not
      // offered for a type (like "=" for a time), so only values that are not
      // a relational operator at all are replaced.
      const validOperators =
        type === 'operator' ? operators : mapTypeToRelationalOperators.unknown;
      if (!validOperators.includes(value)) {
        instruction.setParameter(i, operators[0]);
        hasChangeAnyParameterValue = true;
      }
    } else if (type === 'trueorfalse' || type === 'yesorno') {
      const { trueValues, falseValue } = booleanParameterValues[type];
      if (value && !trueValues.includes(value) && value !== falseValue) {
        // The code generation considers this value as false.
        instruction.setParameter(i, falseValue);
        hasChangeAnyParameterValue = true;
      }
    }
  }

  return hasChangeAnyParameterValue;
};
