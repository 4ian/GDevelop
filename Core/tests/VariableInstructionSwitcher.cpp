/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/IDE/VariableInstructionSwitcher.h"

#include <vector>

#include "DummyPlatform.h"
#include "GDCore/Events/Instruction.h"
#include "GDCore/Events/InstructionsList.h"
#include "GDCore/Events/Serialization.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/Project/Project.h"
#include "GDCore/Project/Variable.h"
#include "GDCore/Serialization/SerializerElement.h"
#include "catch.hpp"

namespace {
std::vector<gd::String> GetParameterStrings(
    const std::vector<gd::Expression> &parameters) {
  std::vector<gd::String> parameterStrings;
  for (const auto &parameter : parameters) {
    parameterStrings.push_back(parameter.GetPlainString());
  }
  return parameterStrings;
}

std::vector<gd::String> GetParameterStrings(
    const gd::Instruction &instruction) {
  return GetParameterStrings(instruction.GetParameters());
}

std::vector<gd::String> GetSwitchedOutParameterStrings(
    const gd::Instruction &instruction) {
  return GetParameterStrings(instruction.GetSwitchedOutParameters());
}
}  // namespace

TEST_CASE("VariableInstructionSwitcher", "[common][events]") {
  SECTION("Text condition switched to boolean and back keeps the operand") {
    gd::Instruction instruction("StringVariable",
                                {gd::Expression("MyVariable"),
                                 gd::Expression("!="),
                                 gd::Expression("\"haha\"")});

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::Boolean);

    REQUIRE(instruction.GetType() == "BooleanVariable");
    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyVariable", "True"}));
    REQUIRE((GetSwitchedOutParameterStrings(instruction) ==
             std::vector<gd::String>{"!=", "\"haha\""}));

    instruction.SetParameter(1, gd::Expression("False"));
    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::String);

    REQUIRE(instruction.GetType() == "StringVariable");
    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyVariable", "!=", "\"haha\""}));
    REQUIRE((GetSwitchedOutParameterStrings(instruction) ==
             std::vector<gd::String>{"False"}));

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::Boolean);

    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyVariable", "False"}));
  }

  SECTION("Boolean action switched to number without previous switch") {
    gd::Instruction instruction(
        "SetBooleanVariable",
        {gd::Expression("MyVariable"), gd::Expression("Toggle")});

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::Number);

    REQUIRE(instruction.GetType() == "SetNumberVariable");
    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyVariable", "=", ""}));
    REQUIRE((GetSwitchedOutParameterStrings(instruction) ==
             std::vector<gd::String>{"Toggle"}));
  }

  SECTION("Number and text instructions keep their parameters") {
    gd::Instruction instruction("SetNumberVariable",
                                {gd::Expression("MyVariable"),
                                 gd::Expression("="),
                                 gd::Expression("123")});

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::String);

    REQUIRE(instruction.GetType() == "SetStringVariable");
    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyVariable", "=", "123"}));
    REQUIRE(instruction.GetSwitchedOutParameters().empty());
  }

  SECTION("Switching to the same type changes nothing") {
    gd::Instruction instruction(
        "BooleanVariable",
        {gd::Expression("MyVariable"), gd::Expression("False")});
    instruction.SetSwitchedOutParameters(
        {gd::Expression("="), gd::Expression("\"haha\"")});

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::Boolean);

    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyVariable", "False"}));
    REQUIRE((GetSwitchedOutParameterStrings(instruction) ==
             std::vector<gd::String>{"=", "\"haha\""}));
  }

  SECTION("Object variable condition keeps the object and the variable") {
    gd::Instruction instruction("NumberObjectVariable",
                                {gd::Expression("MyObject"),
                                 gd::Expression("MyVariable"),
                                 gd::Expression(">"),
                                 gd::Expression("5")});

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::Boolean);

    REQUIRE(instruction.GetType() == "BooleanObjectVariable");
    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyObject", "MyVariable", "True"}));
    REQUIRE((GetSwitchedOutParameterStrings(instruction) ==
             std::vector<gd::String>{">", "5"}));

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::Number);

    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyObject", "MyVariable", ">", "5"}));
  }

  SECTION("Push of a text switched to a boolean and back keeps the text") {
    gd::Instruction instruction(
        "PushString", {gd::Expression("MyArray"), gd::Expression("\"haha\"")});

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::Boolean);

    REQUIRE(instruction.GetType() == "PushBoolean");
    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyArray", "True"}));

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::String);

    REQUIRE(instruction.GetType() == "PushString");
    REQUIRE((GetParameterStrings(instruction) ==
             std::vector<gd::String>{"MyArray", "\"haha\""}));
  }

  SECTION("Switched out parameters are not serialized") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);

    gd::InstructionsList instructions;
    gd::Instruction instruction("StringVariable",
                                {gd::Expression("MyVariable"),
                                 gd::Expression("="),
                                 gd::Expression("\"haha\"")});
    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        instruction, gd::Variable::Boolean);
    instructions.Insert(instruction);

    gd::SerializerElement element;
    gd::EventsListSerialization::SerializeInstructionsTo(instructions, element);
    gd::InstructionsList unserializedInstructions;
    gd::EventsListSerialization::UnserializeInstructionsFrom(
        project, unserializedInstructions, element);

    REQUIRE(unserializedInstructions.size() == 1);
    REQUIRE((GetParameterStrings(unserializedInstructions[0]) ==
             std::vector<gd::String>{"MyVariable", "True"}));
    REQUIRE(unserializedInstructions[0].GetSwitchedOutParameters().empty());
  }

  SECTION("Operand saved by former versions is moved out of the parameters") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);

    gd::InstructionsList instructions;
    instructions.Insert(gd::Instruction("BooleanVariable",
                                        {gd::Expression("MyVariable"),
                                         gd::Expression("True"),
                                         gd::Expression("\"haha\"")}));
    instructions.Insert(gd::Instruction("SetBooleanObjectVariable",
                                        {gd::Expression("MyObject"),
                                         gd::Expression("MyVariable"),
                                         gd::Expression("False"),
                                         gd::Expression("")}));
    gd::SerializerElement element;
    gd::EventsListSerialization::SerializeInstructionsTo(instructions, element);

    gd::InstructionsList unserializedInstructions;
    gd::EventsListSerialization::UnserializeInstructionsFrom(
        project, unserializedInstructions, element);

    REQUIRE(unserializedInstructions.size() == 2);
    auto &condition = unserializedInstructions[0];
    REQUIRE((GetParameterStrings(condition) ==
             std::vector<gd::String>{"MyVariable", "True"}));
    REQUIRE((GetSwitchedOutParameterStrings(condition) ==
             std::vector<gd::String>{"=", "\"haha\""}));
    auto &action = unserializedInstructions[1];
    REQUIRE((GetParameterStrings(action) ==
             std::vector<gd::String>{"MyObject", "MyVariable", "False"}));
    REQUIRE(action.GetSwitchedOutParameters().empty());

    gd::VariableInstructionSwitcher::SwitchVariableInstructionType(
        condition, gd::Variable::String);

    REQUIRE((GetParameterStrings(condition) ==
             std::vector<gd::String>{"MyVariable", "=", "\"haha\""}));
  }
}
