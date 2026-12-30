/*
 * GDevelop Core
 * Copyright 2008-2026 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
/**
 * @file Tests covering common features of GDevelop Core.
 */
#include "GDCore/IDE/Project/ResourcesRenamer.h"

#include "DummyPlatform.h"
#include "GDCore/CommonTools.h"
#include "GDCore/Events/Builtin/StandardEvent.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/IDE/Events/UsedExtensionsFinder.h"
#include "GDCore/Project/EventsFunctionsExtension.h"
#include "GDCore/Project/Layout.h"
#include "GDCore/Project/Object.h"
#include "GDCore/Project/Project.h"
#include "catch.hpp"

TEST_CASE("UsedExtensionsFinder", "[common]") {
  SECTION("It only finds the base extension in an empty project") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &results = gd::UsedExtensionsFinder::ScanProject(project);
    auto &usedExtensionsSet = results.GetUsedExtensions();

    std::vector<gd::String> usedExtensions;
    usedExtensions.assign(usedExtensionsSet.begin(), usedExtensionsSet.end());

    REQUIRE(usedExtensions.size() == 1);
    REQUIRE(usedExtensions[0] == "BuiltinObject");
  }

  SECTION("It can find an extension usage from an action") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &scene = project.InsertNewLayout("MyScene", 0);

    gd::StandardEvent event;
    gd::Instruction instruction;
    instruction.SetType("MyExtension::DoSomething");
    instruction.SetParametersCount(1);
    instruction.SetParameter(0, gd::Expression("0"));
    event.GetActions().Insert(instruction);
    scene.GetEvents().InsertEvent(event);

    auto &results = gd::UsedExtensionsFinder::ScanProject(project);
    auto &usedExtensionsSet = results.GetUsedExtensions();

    std::vector<gd::String> usedExtensions;
    usedExtensions.assign(usedExtensionsSet.begin(), usedExtensionsSet.end());

    REQUIRE(usedExtensions.size() == 2);
    REQUIRE(usedExtensions[0] == "BuiltinObject");
    REQUIRE(usedExtensions[1] == "MyExtension");
  }

  SECTION("It can find an extension usage from an object") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &scene = project.InsertNewLayout("MyScene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "MySprite", 0);

    auto &results = gd::UsedExtensionsFinder::ScanProject(project);
    auto &usedExtensionsSet = results.GetUsedExtensions();

    std::vector<gd::String> usedExtensions;
    usedExtensions.assign(usedExtensionsSet.begin(), usedExtensionsSet.end());

    REQUIRE(usedExtensions.size() == 2);
    REQUIRE(usedExtensions[0] == "BuiltinObject");
    REQUIRE(usedExtensions[1] == "MyExtension");
  }

  // clang-format off
  SECTION("It doesn't return empty extension name when an object variable is used in an expression") {
    // clang-format on
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &scene = project.InsertNewLayout("MyScene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "MySprite", 0);
    object.GetVariables().InsertNew("MyVariable", 0);

    gd::StandardEvent event;
    gd::Instruction instruction;
    instruction.SetType("MyExtension::DoSomething");
    instruction.SetParametersCount(1);
    instruction.SetParameter(0, gd::Expression("MySprite.MyVariable"));
    event.GetActions().Insert(instruction);
    scene.GetEvents().InsertEvent(event);

    auto &results = gd::UsedExtensionsFinder::ScanProject(project);
    auto &usedExtensionsSet = results.GetUsedExtensions();

    std::vector<gd::String> usedExtensions;
    usedExtensions.assign(usedExtensionsSet.begin(), usedExtensionsSet.end());

    REQUIRE(usedExtensions.size() == 2);
    REQUIRE(usedExtensions[0] == "BuiltinObject");
    REQUIRE(usedExtensions[1] == "MyExtension");
  }

  SECTION("It deduplicates source files when an extension is used multiple times") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    platform.GetExtension("MyExtension")
        ->AddSourceFile()
        .SetResourceName("myLib.js")
        .SetIncludePosition("first");

    auto &scene = project.InsertNewLayout("MyScene", 0);
    scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "MySprite1", 0);
    scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "MySprite2", 1);

    gd::StandardEvent event;
    gd::Instruction instruction;
    instruction.SetType("MyExtension::DoSomething");
    instruction.SetParametersCount(1);
    instruction.SetParameter(0, gd::Expression("0"));
    event.GetActions().Insert(instruction);
    scene.GetEvents().InsertEvent(event);

    auto results = gd::UsedExtensionsFinder::ScanProject(project);
    REQUIRE(results.GetUsedSourceFiles().size() == 1);
    REQUIRE(results.GetUsedSourceFiles()[0].GetResourceName() == "myLib.js");
    REQUIRE(results.GetUsedSourceFiles()[0].GetIncludePosition() == "first");
  }

  SECTION("It ignores unknown instructions, objects and behaviors") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &scene = project.InsertNewLayout("MyScene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MissingExtension::MissingObject", "MyObject", 0);
    object.AddNewBehavior(project, "MissingExtension::MissingBehavior",
                          "MyBehavior");

    const auto insertBrokenEvent = [&](gd::EventsList &events,
                                       const gd::String &actionType) {
      auto &event = dynamic_cast<gd::StandardEvent &>(events.InsertNewEvent(
          project, "BuiltinCommonInstructions::Standard"));
      event.GetVariables().InsertNew("MyVariable").SetValue(1);
      gd::Instruction instruction;
      instruction.SetType(actionType);
      instruction.SetParametersCount(1);
      instruction.SetParameter(
          0, gd::Expression("MyVariable + MissingVariable + "
                            "MyVariable[\"Child\"] + MissingVariable[\"Child\"] + "
                            "MissingObject.MissingVariable + "
                            "MissingExtension::MissingExpression() + "));
      event.GetActions().Insert(instruction);
      event.GetConditions().Insert(instruction);
    };
    const auto getUsedExtensions = [&]() {
      return gd::UsedExtensionsFinder::ScanProject(project).GetUsedExtensions();
    };

    auto &extension = project.InsertNewEventsFunctionsExtension("Extension", 0);
    auto &functionEvents = extension.GetEventsFunctions()
                               .InsertNewEventsFunction("MyFunction", 0)
                               .GetEvents();

    insertBrokenEvent(scene.GetEvents(), "MissingExtension::MissingAction");
    insertBrokenEvent(functionEvents, "MissingExtension::MissingAction");
    REQUIRE(getUsedExtensions() == (std::set<gd::String>{"BuiltinObject"}));

    // The parameters are only read when the instruction is known.
    insertBrokenEvent(functionEvents, "MyExtension::DoSomething");
    REQUIRE(getUsedExtensions() ==
            (std::set<gd::String>{"BuiltinObject", "BuiltinVariables",
                                  "MyExtension"}));
  }
}
