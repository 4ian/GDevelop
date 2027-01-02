/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/IDE/Events/EventsRefactorer.h"

#include "GDCore/Events/Builtin/StandardEvent.h"
#include "GDCore/Events/Event.h"
#include "GDCore/Events/EventsList.h"
#include "GDCore/Events/Instruction.h"
#include "GDCore/Project/Layout.h"
#include "GDCore/Project/Project.h"
#include "catch.hpp"

namespace {

gd::Instruction CreateInstruction(const gd::String &type,
                                  const gd::String &parameter) {
  gd::Instruction instruction(type);
  instruction.SetParametersCount(1);
  instruction.SetParameter(0, gd::Expression(parameter));
  return instruction;
}

// Create an instruction with a sub-instruction, itself containing a
// sub-instruction using the given parameter.
gd::Instruction CreateNestedInstruction(const gd::String &parameter) {
  gd::Instruction childInstruction("BuiltinCommonInstructions::And");
  childInstruction.GetSubInstructions().Insert(
      CreateInstruction("MyExtension::DoSomething", parameter));
  gd::Instruction parentInstruction("BuiltinCommonInstructions::Or");
  parentInstruction.GetSubInstructions().Insert(childInstruction);
  return parentInstruction;
}

const gd::String &GetNestedParameter(gd::InstructionsList &instructions) {
  return instructions[0]
      .GetSubInstructions()[0]
      .GetSubInstructions()[0]
      .GetParameter(0)
      .GetPlainString();
}

}  // namespace

TEST_CASE("EventsRefactorer", "[common][events]") {
  gd::Project project;
  auto &layout = project.InsertNewLayout("Layout1", 0);
  auto &events = layout.GetEvents();

  auto replaceInEvents = [&](const gd::String &toReplace, bool matchCase) {
    return gd::EventsRefactorer::ReplaceStringInEvents(project.GetObjects(),
                                                       layout.GetObjects(),
                                                       events,
                                                       toReplace,
                                                       "mango",
                                                       matchCase,
                                                       /*inConditions=*/true,
                                                       /*inActions=*/true,
                                                       /*inEventStrings=*/true);
  };

  SECTION("Returns events modified only in the sub-conditions") {
    gd::StandardEvent event;
    event.GetConditions().Insert(CreateNestedInstruction("\"apple\""));
    // This condition is not modified: it must not hide the previous change.
    event.GetConditions().Insert(
        CreateInstruction("MyExtension::DoSomething", "\"pear\""));
    events.InsertEvent(event);

    auto modifiedEvents = replaceInEvents("apple", /*matchCase=*/true);

    auto &newEvent = dynamic_cast<gd::StandardEvent &>(events.GetEvent(0));
    REQUIRE(GetNestedParameter(newEvent.GetConditions()) == "\"mango\"");
    REQUIRE(modifiedEvents.size() == 1);
    REQUIRE(modifiedEvents[0].event.lock().get() == &newEvent);
  }

  SECTION("Returns events modified only in the sub-actions") {
    gd::StandardEvent event;
    event.GetActions().Insert(CreateNestedInstruction("\"Apple\""));
    event.GetActions().Insert(
        CreateInstruction("MyExtension::DoSomething", "\"pear\""));
    events.InsertEvent(event);

    auto modifiedEvents = replaceInEvents("apple", /*matchCase=*/false);

    auto &newEvent = dynamic_cast<gd::StandardEvent &>(events.GetEvent(0));
    REQUIRE(GetNestedParameter(newEvent.GetActions()) == "\"mango\"");
    REQUIRE(modifiedEvents.size() == 1);
    REQUIRE(modifiedEvents[0].event.lock().get() == &newEvent);
  }

  SECTION("Does not return events without any modification") {
    gd::StandardEvent event;
    event.GetConditions().Insert(CreateNestedInstruction("\"pear\""));
    event.GetActions().Insert(CreateNestedInstruction("\"pear\""));
    events.InsertEvent(event);

    REQUIRE(replaceInEvents("apple", /*matchCase=*/true).empty());
  }
}
