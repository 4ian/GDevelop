/*
 * GDevelop Core
 * Copyright 2008-2025 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "InstructionValidator.h"

#include "GDCore/Events/Parsers/ExpressionParser2Node.h"
#include "GDCore/Extensions/Metadata/AbstractFunctionMetadata.h"
#include "GDCore/Extensions/Metadata/BehaviorMetadata.h"
#include "GDCore/Extensions/Metadata/InstructionMetadata.h"
#include "GDCore/Extensions/Metadata/MetadataProvider.h"
#include "GDCore/Extensions/Metadata/ParameterMetadataTools.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/IDE/Events/ExpressionValidator.h"
#include "GDCore/IDE/VariableInstructionSwitcher.h"
#include "GDCore/Project/InitialInstancesContainer.h"
#include "GDCore/Project/Object.h"
#include "GDCore/Project/ObjectGroup.h"
#include "GDCore/Project/ObjectsContainer.h"
#include "GDCore/Project/ObjectsContainersList.h"
#include "GDCore/Project/ProjectScopedContainers.h"
#include "GDCore/Project/Variable.h"
#include "GDCore/Project/VariablesContainer.h"
#include "GDCore/String.h"

namespace gd {

ParameterValidationResult InstructionValidator::ValidateParameter(
    const gd::Platform &platform,
    const gd::ProjectScopedContainers projectScopedContainers,
    const gd::Instruction &instruction, const InstructionMetadata &metadata,
    std::size_t parameterIndex) {
  ParameterValidationResult result;

  if (parameterIndex >= metadata.GetParametersCount()) {
    result.isValid = false;
    return result;
  }

  const auto &parameterMetadata = metadata.GetParameter(parameterIndex);
  // TODO Remove the ternary when all parameter declarations use
  // "number" instead of "expression".
  const auto &parameterType = parameterMetadata.GetType() == "expression"
                                  ? "number"
                                  : parameterMetadata.GetType();

  // The parameter value as stored in the project: empty for an unset optional
  // parameter or for the base layer. This is what must be validated, as opposed
  // to the value formatted for display which may show a default value.
  // An empty parameter at the end of an instruction can be missing.
  const gd::String &value =
      instruction.GetParameter(parameterIndex).GetPlainString();

  bool shouldNotBeValidated = parameterType == "layer" && value.empty();
  if (shouldNotBeValidated) {
    return result;  // Valid by default, no deprecation warning
  }

  // An optional parameter left empty is valid: the default value is used when
  // generating the code.
  if (parameterMetadata.IsOptional() && value.empty()) {
    return result;  // Valid by default, no deprecation warning
  }

  if (gd::ParameterMetadata::IsExpression("number", parameterType) ||
      gd::ParameterMetadata::IsExpression("string", parameterType) ||
      gd::ParameterMetadata::IsExpression("variable", parameterType)) {

    gd::String rootObjectName = InstructionValidator::GetObjectNameForParameter(
        projectScopedContainers, instruction, parameterType);
    auto &expressionNode =
        *instruction.GetParameter(parameterIndex).GetRootNode();
    ExpressionValidator expressionValidator(platform, projectScopedContainers,
                                            parameterType,
                                            rootObjectName,
                                            parameterMetadata.GetExtraInfo());
    expressionNode.Visit(expressionValidator);

    const auto &allErrors = expressionValidator.GetAllErrors();
    if (!allErrors.empty()) {
      const auto &fatalErrors = expressionValidator.GetFatalErrors();
      result.isValid = false;
      result.hasFatalError = !fatalErrors.empty();
      result.errorMessage =
          (fatalErrors.empty() ? allErrors : fatalErrors)[0]->GetMessage();
    }
    if (!expressionValidator.GetDeprecationWarnings().empty()) {
      result.hasDeprecationWarning = true;
    }
  } else if (gd::ParameterMetadata::IsObject(parameterType)) {
    const auto &objectOrGroupName =
        instruction.GetParameter(parameterIndex).GetPlainString();
    const auto &objectsContainersList =
        projectScopedContainers.GetObjectsContainersList();
    result.isValid =
        objectsContainersList.HasObjectOrGroupNamed(objectOrGroupName) &&
        (parameterMetadata.GetExtraInfo().empty() ||
         objectsContainersList.GetTypeOfObject(objectOrGroupName) ==
             parameterMetadata.GetExtraInfo()) &&
        InstructionValidator::HasRequiredBehaviors(
            instruction, metadata, parameterIndex, objectsContainersList);
  } else if (gd::ParameterMetadata::IsBehavior(parameterType)) {
    const auto objectParameterIndex =
        gd::ParameterMetadataTools::GetObjectParameterIndexFor(
            metadata.GetParameters(), parameterIndex);
    if (objectParameterIndex == gd::String::npos) {
      return result;  // No object to check against: consider it valid.
    }
    const auto &objectOrGroupName =
        instruction.GetParameter(objectParameterIndex).GetPlainString();
    const auto &objectsContainersList =
        projectScopedContainers.GetObjectsContainersList();
    const auto &behaviorType = parameterMetadata.GetExtraInfo();
    // The object must have a behavior with this name and, when the parameter
    // declares a behavior type (most behavior instructions), of this type.
    // Untyped behavior parameters (like "De/activate a behavior") accept any
    // behavior of the object.
    result.isValid =
        behaviorType.empty()
            ? objectsContainersList.HasBehaviorInObjectOrGroup(
                  objectOrGroupName, value)
            : objectsContainersList.GetTypeOfBehaviorInObjectOrGroup(
                  objectOrGroupName, value,
                  /** searchInGroups = */ true) == behaviorType;
  } else if (gd::ParameterMetadata::IsExpression("resource", parameterType)) {
    const auto &resourceName =
        instruction.GetParameter(parameterIndex).GetPlainString();
    result.isValid = projectScopedContainers.GetResourcesContainersList()
                         .HasResourceNamed(resourceName);
  }

  return result;
}

gd::String InstructionValidator::GetObjectNameForParameter(
    const gd::ProjectScopedContainers projectScopedContainers,
    const gd::Instruction &instruction, const gd::String &parameterType) {
  // TODO Always check object variables but raise non-fatal errors for legacy
  // instructions that are still used.
  // - For no longer used legacy instructions, `extraInfo` should declared to
  // "AllowUndeclaredVariable".
  // - Legacy variable setters `extraInfo` should be overriden with
  // "AllowUndeclaredVariable" outside of custom objects instead of passing an
  // empty object name.
  // - Behaviors still use undeclared object variables, checks should be
  // disabled completely for non-switchable instructions.
  // - Undeclared variable errors in switchable instructions must stay fatal
  // error, so a boolean should be passed to ExpressionValidator.
  // See gd::ExpressionValidator::rootObjectName

  // New object variable instructions require the variable to be
  // declared while legacy ones don't.
  // For legacy variable instruction, we pass an empty object name.
  gd::String rootObjectName = "";
  if (parameterType != "objectvar") {
      return "";
  }
  if (instruction.GetParametersCount() == 0) {
    return "";
  }
  rootObjectName = instruction.GetParameter(0).GetPlainString();

  if (!gd::VariableInstructionSwitcher::IsSwitchableVariableInstruction(
          instruction.GetType())) {
    // Extensions still rely on legacy object variables instructions.
    auto objectSourceType =
        projectScopedContainers.GetObjectsContainersList()
            .GetObjectsContainerSourceType(rootObjectName);
    // Only child-object variable declarations are checked.
    if (objectSourceType != gd::ObjectsContainer::SourceType::Object) {
      return "";
    }
  }
  return rootObjectName;
}

bool InstructionValidator::IsParameterValid(
    const gd::Platform &platform,
    const gd::ProjectScopedContainers projectScopedContainers,
    const gd::Instruction &instruction, const InstructionMetadata &metadata,
    std::size_t parameterIndex) {
  return ValidateParameter(platform, projectScopedContainers, instruction,
                           metadata, parameterIndex)
      .isValid;
}

gd::String InstructionValidator::GetRootVariableName(const gd::String &name) {
  const auto dotPosition = name.find('.');
  const auto squareBracketPosition = name.find('[');
  if (dotPosition == gd::String::npos &&
      squareBracketPosition == gd::String::npos) {
    return name;
  }
  return name.substr(0, dotPosition < squareBracketPosition
                            ? dotPosition
                            : squareBracketPosition);
};

bool InstructionValidator::HasRequiredBehaviors(
    const gd::Instruction &instruction,
    const gd::InstructionMetadata &instructionMetadata,
    std::size_t objectParameterIndex,
    const gd::ObjectsContainersList &objectsContainersList) {
  if (objectParameterIndex >= instruction.GetParametersCount()) {
    return false;
  }
  const auto &objectOrGroupName =
      instruction.GetParameter(objectParameterIndex).GetPlainString();
  for (size_t index = objectParameterIndex + 1;
       index < instructionMetadata.GetParametersCount(); index++) {
    const auto &behaviorParameter = instructionMetadata.GetParameter(index);

    const auto &parameterType = behaviorParameter.GetValueTypeMetadata();
    if (parameterType.IsObject()) {
      return true;
    }
    if (!parameterType.IsBehavior()) {
      continue;
    }
    const auto &behaviorType = behaviorParameter.GetExtraInfo();
    if (behaviorType.empty()) {
      // The behavior name is checked by the behavior parameter itself.
      continue;
    }
    if (index >= instruction.GetParametersCount()) {
      return false;
    }
    const auto &behaviorName = instruction.GetParameter(index).GetPlainString();
    if (objectsContainersList.GetTypeOfBehaviorInObjectOrGroup(
            objectOrGroupName, behaviorName,
            /** searchInGroups = */ true) != behaviorType) {
      return false;
    }
  }
  return true;
};

} // namespace gd
