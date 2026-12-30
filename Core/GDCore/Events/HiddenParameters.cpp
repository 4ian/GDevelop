/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/Events/HiddenParameters.h"

#include <vector>

#include "GDCore/Extensions/Metadata/InstructionMetadata.h"
#include "GDCore/Extensions/Metadata/MetadataProvider.h"
#include "GDCore/Project/Project.h"
#include "GDCore/Serialization/SerializerElement.h"

namespace gd {

namespace {

const gd::String allParametersName = "allParameters";

template <typename Callback>
void ForEachInstruction(const SerializerElement& instructions, bool isCondition,
                        Callback callback) {
  for (const auto& child : instructions.GetAllChildren()) {
    SerializerElement& instruction = *child.second;
    if (instruction.HasChild("subInstructions"))
      ForEachInstruction(instruction.GetChild("subInstructions"), isCondition,
                         callback);
    if (instruction.HasChild("type") && instruction.HasChild("parameters"))
      callback(instruction, isCondition);
  }
}

template <typename Callback>
void ForEachInstructionOfEvents(const SerializerElement& events,
                                Callback callback) {
  for (const auto& event : events.GetAllChildren()) {
    for (const auto& child : event.second->GetAllChildren()) {
      const gd::String& name = child.first;
      if (name == "events")
        ForEachInstructionOfEvents(*child.second, callback);
      else if (name == "actions")
        ForEachInstruction(*child.second, false, callback);
      else if (name == "conditions" || name == "whileConditions")
        ForEachInstruction(*child.second, true, callback);
    }
  }
}

/**
 * \return a null pointer if the instruction is unknown, or is a function of an
 * extension of the project: their metadata are not loaded yet when a project is
 * read, or can be the ones of a former version.
 */
const ParameterMetadataContainer* FindParametersMetadata(
    const gd::Project& project, const gd::String& type, bool isCondition) {
  if (project.HasEventsFunctionsExtensionNamed(type.substr(0, type.find("::"))))
    return nullptr;
  const gd::Platform& platform = project.GetCurrentPlatform();
  const InstructionMetadata& metadata =
      isCondition ? MetadataProvider::GetConditionMetadata(platform, type)
                  : MetadataProvider::GetActionMetadata(platform, type);
  return MetadataProvider::IsBadInstructionMetadata(metadata)
             ? nullptr
             : &metadata.GetParameters();
}

/** \return true for `Extension::Function`, but not for functions of behaviors.
 */
bool IsFirstParameterHiddenByConvention(const gd::String& type) {
  const std::size_t separator = type.find("::");
  return separator != gd::String::npos &&
         type.find("::", separator + 2) == gd::String::npos;
}

std::vector<gd::String> GetParameters(const SerializerElement& instruction) {
  std::vector<gd::String> parameters;
  for (const auto& child : instruction.GetChild("parameters").GetAllChildren())
    parameters.push_back(child.second->GetStringValue());
  return parameters;
}

void SetParameters(SerializerElement& instruction,
                   const std::vector<gd::String>& parameters) {
  SerializerElement& element = instruction.GetChild("parameters");
  element.Clear();
  element.ConsiderAsArrayOf("parameter");
  for (const gd::String& parameter : parameters)
    element.AddChild("parameter").SetStringValue(parameter);
}

}  // namespace

void HiddenParameters::Remove(const gd::Project& project,
                              SerializerElement& events) {
  ForEachInstructionOfEvents(
      events, [&](SerializerElement& instruction, bool isCondition) {
        const gd::String type =
            instruction.GetChild("type").GetStringAttribute("value");
        std::vector<gd::String> parameters = GetParameters(instruction);

        if (const auto* metadata =
                FindParametersMetadata(project, type, isCondition)) {
          std::vector<gd::String> visibleParameters;
          for (std::size_t i = 0;
               i < parameters.size() && i < metadata->GetParametersCount(); ++i)
            if (!metadata->GetParameter(i).IsCodeOnly())
              visibleParameters.push_back(parameters[i]);
          parameters = visibleParameters;
        } else if (IsFirstParameterHiddenByConvention(type) &&
                   !parameters.empty()) {
          if (!parameters[0].empty()) {
            instruction.AddChild(allParametersName).SetBoolValue(true);
            return;
          }
          parameters.erase(parameters.begin());
        }

        while (!parameters.empty() && parameters.back().empty())
          parameters.pop_back();
        SetParameters(instruction, parameters);
      });
}

gd::String HiddenParameters::Restore(const gd::Project& project,
                                     SerializerElement& events) {
  gd::String error;
  ForEachInstructionOfEvents(events, [&](SerializerElement& instruction,
                                         bool isCondition) {
    if (instruction.HasChild(allParametersName)) {
      instruction.RemoveChild(allParametersName);
      return;
    }

    const gd::String type =
        instruction.GetChild("type").GetStringAttribute("value");
    std::vector<gd::String> parameters = GetParameters(instruction);

    const auto* metadata = FindParametersMetadata(project, type, isCondition);
    if (!metadata) {
      if (IsFirstParameterHiddenByConvention(type) && !parameters.empty())
        parameters.insert(parameters.begin(), "");
      SetParameters(instruction, parameters);
      return;
    }

    std::vector<gd::String> allParameters;
    std::size_t readCount = 0;
    for (std::size_t i = 0; i < metadata->GetParametersCount(); ++i) {
      const bool isRead = !metadata->GetParameter(i).IsCodeOnly() &&
                          readCount < parameters.size();
      allParameters.push_back(isRead ? parameters[readCount++] : "");
    }
    if (readCount < parameters.size() && error.empty())
      error = "Too many parameters (" + gd::String::From(parameters.size()) +
              " instead of " + gd::String::From(readCount) + ") for " + type +
              ": hidden parameters must not be written";
    SetParameters(instruction, allParameters);
  });
  return error;
}

}  // namespace gd
