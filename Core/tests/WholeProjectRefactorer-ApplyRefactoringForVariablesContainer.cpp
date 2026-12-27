/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
/**
 * @file Tests covering project refactoring
 */
#include <algorithm>
#include <stdexcept>

#include "DummyPlatform.h"
#include "GDCore/Events/Builtin/ForEachChildVariableEvent.h"
#include "GDCore/Events/Builtin/LinkEvent.h"
#include "GDCore/Events/Builtin/RepeatEvent.h"
#include "GDCore/Events/Builtin/StandardEvent.h"
#include "GDCore/Events/Event.h"
#include "GDCore/Extensions/Metadata/MetadataProvider.h"
#include "GDCore/Extensions/Metadata/ParameterMetadataTools.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/Extensions/PlatformExtension.h"
#include "GDCore/IDE/ObjectRefactorer.h"
#include "GDCore/IDE/WholeProjectRefactorer.h"
#include "GDCore/Project/Behavior.h"
#include "GDCore/Project/EventsFunctionsExtension.h"
#include "GDCore/Project/ExternalEvents.h"
#include "GDCore/Project/ExternalLayout.h"
#include "GDCore/Project/Layout.h"
#include "GDCore/Project/Object.h"
#include "GDCore/Project/Project.h"
#include "GDCore/Project/Variable.h"
#include "GDCore/Serialization/Serializer.h"
#include "catch.hpp"
#include "GDCore/Project/ProjectScopedContainers.h"
#include "GDCore/Tools/Log.h"


namespace {
gd::String GetVariableNames(const gd::VariablesContainer &variablesContainer) {
  gd::String names;
  for (std::size_t index = 0; index < variablesContainer.Count(); ++index) {
    if (index > 0) names += ",";
    names += variablesContainer.GetNameAt(index);
  }
  return names;
}
} // namespace

TEST_CASE("WholeProjectRefactorer::ApplyRefactoringForVariablesContainer",
          "[common]") {
  SECTION("Variable renamed (project, layout, object)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &layout1 = project.InsertNewLayout("Layout1", 0);
    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(layout1.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    gd::ForEachChildVariableEvent &forEachChildVariableEvent =
        dynamic_cast<gd::ForEachChildVariableEvent &>(
            layout1.GetEvents().InsertNewEvent(
                project, "BuiltinCommonInstructions::ForEachChildVariable"));
    gd::RepeatEvent &repeatEvent =
        dynamic_cast<gd::RepeatEvent &>(layout1.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Repeat"));

    // Declare global variables.
    project.GetVariables().InsertNew("MyGlobalVariable", 0).SetValue(123);
    project.GetVariables().InsertNew("MyGlobalVariable2", 0).SetValue(123);
    project.GetVariables().InsertNew("SharedVariableName", 0).SetValue(123);
    project.GetVariables()
        .InsertNew("MyGlobalStructureVariable", 0)
        .GetChild("MyChild")
        .SetValue(123);
    project.GetVariables()
        .InsertNew("MyGlobalStructureVariable2", 0)
        .GetChild("MyChild")
        .SetValue(123);

    // Declare variables in the scene.
    layout1.GetVariables().InsertNew("MySceneVariable", 0).SetValue(123);
    layout1.GetVariables().InsertNew("MySceneVariable2", 0).SetValue(123);
    layout1.GetVariables().InsertNew("SharedVariableName", 0).SetValue(123);
    layout1.GetVariables()
        .InsertNew("MySceneStructureVariable", 0)
        .GetChild("MyChild")
        .SetValue(123);
    layout1.GetVariables()
        .InsertNew("MySceneStructureVariable2", 0)
        .GetChild("MyChild")
        .SetValue(123);

    // Declare variables in objects.
    auto &object1 = layout1.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object1", 0);
    object1.GetVariables().InsertNew("MyObjectVariable");
    object1.GetVariables()
        .InsertNew("MyObjectStructureVariable")
        .GetChild("MyChild")
        .SetValue(123);
    auto &object2 = layout1.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object2", 0);
    object2.GetVariables().InsertNew("MyObjectVariable");
    object2.GetVariables()
        .InsertNew("MyObjectStructureVariable")
        .GetChild("MyChild")
        .SetValue(123);

    // Create an event using the variables.
    // clang-format off
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomething");
      action.SetParametersCount(1);
      action.SetParameter(
          0,
          gd::Expression(
              "1 + "
              "MySceneVariable + "
              "MySceneVariable2 + "
              "Object1.MyObjectVariable + "
              "Object2.MyObjectVariable + "
              "Object1.MyObjectStructureVariable.MyChild + "
              "Object2.MyObjectStructureVariable.MyChild + "
              "MySceneStructureVariable.MyChild + "
              "MySceneStructureVariable2.MyChild + "
              "MyGlobalVariable + "
              "MyGlobalVariable2 + "
              "MyGlobalStructureVariable.MyChild + "
              "MyGlobalStructureVariable2.MyChild"));
      event.GetActions().Insert(action);
    }
    // Expressions with "old" "scenevar", "globalvar", "objectvar":
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomething");
      action.SetParametersCount(1);
      action.SetParameter(
          0,
          gd::Expression(
              // "objectvar" (in a free expression):
              "1 + "
              "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyObjectVariable, Object2, MyObjectVariable) + "
              "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyObjectStructureVariable.MyChild, Object2, MyObjectStructureVariable.MyChild) + "
              // "objectvar" (using the name of the object being called):
              "Object1.GetObjectVariableAsNumber(MyObjectVariable) + "
              "Object2.GetObjectVariableAsNumber(MyObjectVariable) + "
              "Object1.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild) + "
              "Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild) + "
              "Object1.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild) + "
              "Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild) + "
              // "globalvar" and "scenevar":
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalVariable) + "
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalVariable2) + "
              "MyExtension::GetGlobalVariableAsNumber(SharedVariableName) + "
              "MyExtension::GetVariableAsNumber(MySceneVariable) + "
              "MyExtension::GetVariableAsNumber(MySceneVariable2) + "
              "MyExtension::GetVariableAsNumber(SharedVariableName) + "
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable.MyChild) + "
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable2.MyChild) + "
              "MyExtension::GetVariableAsNumber(MySceneStructureVariable.MyChild) + "
              "MyExtension::GetVariableAsNumber(MySceneStructureVariable2.MyChild) + "
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable.MyChild.GrandChild) + "
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable2.MyChild.GrandChild) + "
              "MyExtension::GetVariableAsNumber(MySceneStructureVariable.MyChild.GrandChild) + "
              "MyExtension::GetVariableAsNumber(MySceneStructureVariable2.MyChild.GrandChild)"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MySceneVariable"));
      action.SetParameter(1, gd::Expression("MyGlobalVariable"));
      action.SetParameter(2, gd::Expression("Object1"));
      action.SetParameter(3, gd::Expression("MyObjectVariable"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("SharedVariableName"));
      action.SetParameter(1, gd::Expression("SharedVariableName"));
      action.SetParameter(2, gd::Expression("Object2"));
      action.SetParameter(3, gd::Expression("MyObjectVariable"));
      event.GetActions().Insert(action);
    }

    forEachChildVariableEvent.SetIterableVariableName("MySceneStructureVariable");
    repeatEvent.SetRepeatExpressionPlainString("1 + MySceneVariable + Object1.MyObjectVariable + Object2.MyObjectVariable");
    // clang-format on

    // Do a copy of layout1 to ensure other scene is unchanged after the
    // refactoring.
    gd::Layout layout2 = layout1;
    layout2.SetName("Layout2");
    project.InsertLayout(layout2, 1);
    gd::SerializerElement originalSerializedLayout2;
    layout2.SerializeTo(originalSerializedLayout2);

    // Do the changes and launch the refactoring.
    project.GetVariables().ResetPersistentUuid();
    layout1.GetVariables().ResetPersistentUuid();
    object1.ResetPersistentUuid();
    gd::SerializerElement originalSerializedProjectVariables;
    project.GetVariables().SerializeTo(originalSerializedProjectVariables);
    gd::SerializerElement originalSerializedLayoutVariables;
    layout1.GetVariables().SerializeTo(originalSerializedLayoutVariables);
    gd::SerializerElement originalSerializedObject1Variables;
    object1.GetVariables().SerializeTo(originalSerializedObject1Variables);

    project.GetVariables().Rename("MyGlobalVariable",
                                  "MyRenamedGlobalVariable");
    project.GetVariables().Rename("MyGlobalStructureVariable",
                                  "MyRenamedGlobalStructureVariable");
    project.GetVariables().Rename("SharedVariableName",
                                  "RenamedGlobalVariableFromASharedName");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedProjectVariables,
            project.GetVariables());
    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, project.GetVariables(), changeset, originalSerializedProjectVariables);

    layout1.GetVariables().Rename("MySceneVariable", "MyRenamedSceneVariable");
    layout1.GetVariables().Rename("MySceneStructureVariable",
                                  "MyRenamedSceneStructureVariable");
    changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedLayoutVariables, layout1.GetVariables());
    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, layout1.GetVariables(), changeset, originalSerializedLayoutVariables);

    object1.GetVariables().Rename("MyObjectVariable",
                                  "MyRenamedObjectVariable");
    object1.GetVariables().Rename("MyObjectStructureVariable",
                                  "MyRenamedObjectStructureVariable");
    changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedObject1Variables,
            object1.GetVariables());
    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, object1.GetVariables(), changeset, originalSerializedObject1Variables);

    // Check the first layout is updated.
    // clang-format off
    {
      // Updated direct access to variables:
      REQUIRE(event.GetActions()[0].GetParameter(0).GetPlainString() ==
              "1 + "
              "MyRenamedSceneVariable + "
              "MySceneVariable2 + "
              "Object1.MyRenamedObjectVariable + "
              "Object2.MyObjectVariable + "
              "Object1.MyRenamedObjectStructureVariable.MyChild + "
              "Object2.MyObjectStructureVariable.MyChild + "
              "MyRenamedSceneStructureVariable.MyChild + "
              "MySceneStructureVariable2.MyChild + "
              "MyRenamedGlobalVariable + "
              "MyGlobalVariable2 + "
              "MyRenamedGlobalStructureVariable.MyChild + "
              "MyGlobalStructureVariable2.MyChild"
      );

      // Updated access to variables using the legacy "pre-scoped" "scenevar",
      // "globalvar" and "objectvar" parameters in expressions:
      REQUIRE(event.GetActions()[1].GetParameter(0).GetPlainString() ==
              "1 + "
              // Multiple "objectvar" parameters in a free function:
              "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyRenamedObjectVariable, Object2, MyObjectVariable) + "
              // Multiple "objectvar" parameters in a free function, with child
              // variable:
              "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyRenamedObjectStructureVariable.MyChild, Object2, MyObjectStructureVariable.MyChild) + "
              // Single "objectvar" from the object being accessed:
              "Object1.GetObjectVariableAsNumber(MyRenamedObjectVariable) + "
              "Object2.GetObjectVariableAsNumber(MyObjectVariable) + "
              // Single "objectvar" from the object being accessed, with child
              // variales:
              "Object1.GetObjectVariableAsNumber(MyRenamedObjectStructureVariable.MyChild) + "
              "Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild) + "
              "Object1.GetObjectVariableAsNumber(MyRenamedObjectStructureVariable.MyChild.GrandChild) + "
              "Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild) + "
              // "globalvar" and "scenevar" in a free function:
              "MyExtension::GetGlobalVariableAsNumber(MyRenamedGlobalVariable) + "
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalVariable2) + "
              "MyExtension::GetGlobalVariableAsNumber(RenamedGlobalVariableFromASharedName) + "
              "MyExtension::GetVariableAsNumber(MyRenamedSceneVariable) + "
              "MyExtension::GetVariableAsNumber(MySceneVariable2) + "
              "MyExtension::GetVariableAsNumber(SharedVariableName) + "
              // "globalvar" and "scenevar" in a free function, with child
              // variables:
              "MyExtension::GetGlobalVariableAsNumber(MyRenamedGlobalStructureVariable.MyChild) + "
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable2.MyChild) + "
              "MyExtension::GetVariableAsNumber(MyRenamedSceneStructureVariable.MyChild) + "
              "MyExtension::GetVariableAsNumber(MySceneStructureVariable2.MyChild) + "
              // "globalvar" and "scenevar" in a free function, with grand child
              // variables:
              "MyExtension::GetGlobalVariableAsNumber(MyRenamedGlobalStructureVariable.MyChild.GrandChild) + "
              "MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable2.MyChild.GrandChild) + "
              "MyExtension::GetVariableAsNumber(MyRenamedSceneStructureVariable.MyChild.GrandChild) + "
              "MyExtension::GetVariableAsNumber(MySceneStructureVariable2.MyChild.GrandChild)");

      // Updated "scenevar", "globalvar" and "object" parameters of an
      // instruction:
      REQUIRE(event.GetActions()[2].GetParameter(0).GetPlainString() ==
              "MyRenamedSceneVariable");
      REQUIRE(event.GetActions()[2].GetParameter(1).GetPlainString() ==
              "MyRenamedGlobalVariable");
      REQUIRE(event.GetActions()[2].GetParameter(2).GetPlainString() ==
              "Object1");
      REQUIRE(event.GetActions()[2].GetParameter(3).GetPlainString() ==
              "MyRenamedObjectVariable");

      // Updated "scenevar" and "globalvar" parameters of an instruction:
      REQUIRE(event.GetActions()[3].GetParameter(0).GetPlainString() ==
              "SharedVariableName");
      REQUIRE(event.GetActions()[3].GetParameter(1).GetPlainString() ==
              "RenamedGlobalVariableFromASharedName");

      // Unchanged "object" and "objectvar" parameters:
      REQUIRE(event.GetActions()[3].GetParameter(2).GetPlainString() ==
              "Object2");
      REQUIRE(event.GetActions()[3].GetParameter(3).GetPlainString() ==
              "MyObjectVariable");
    }

    REQUIRE(forEachChildVariableEvent.GetIterableVariableName() == "MyRenamedSceneStructureVariable");
    REQUIRE(repeatEvent.GetRepeatExpression().GetPlainString() == "1 + MyRenamedSceneVariable + Object1.MyRenamedObjectVariable + Object2.MyObjectVariable");
    // clang-format on

    // Check the other layout is untouched.
    {
      gd::SerializerElement serializedLayout2;
      layout2.SerializeTo(serializedLayout2);
      REQUIRE(gd::Serializer::ToJSON(serializedLayout2) ==
              gd::Serializer::ToJSON(originalSerializedLayout2));
    }
  }

  SECTION("Can rename a global variable without renaming scene variables of the same name (legacy)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &layout1 = project.InsertNewLayout("Layout1", 0);
    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(layout1.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    // Declare 2 variables with the same name.
    project.GetVariables().InsertNew("SharedVariableName", 0).SetValue(123);
    layout1.GetVariables().InsertNew("SharedVariableName", 0).SetValue(123);

    // Expressions with "old" parameter types: "scenevar", "globalvar":
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomething");
      action.SetParametersCount(1);
      action.SetParameter(
          0,
          gd::Expression(
              "1 + "
              "MyExtension::GetGlobalVariableAsNumber(SharedVariableName) + "
              "MyExtension::GetVariableAsNumber(SharedVariableName)"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      // a scenevar parameter
      action.SetParameter(0, gd::Expression("SharedVariableName"));
      // a globalvar parameter
      action.SetParameter(1, gd::Expression("SharedVariableName"));
      action.SetParameter(2, gd::Expression("Object2"));
      action.SetParameter(3, gd::Expression("MyObjectVariable"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    project.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedProjectVariables;
    project.GetVariables().SerializeTo(originalSerializedProjectVariables);

    project.GetVariables().Rename("SharedVariableName",
                                  "RenamedGlobalVariableFromASharedName");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedProjectVariables,
            project.GetVariables());
    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, project.GetVariables(), changeset, originalSerializedProjectVariables);

    // Updated access to variables using the legacy "pre-scoped" "scenevar",
    // "globalvar" and "objectvar" parameters in expressions:
    REQUIRE(event.GetActions()[0].GetParameter(0).GetPlainString() ==
            "1 + "
            // "globalvar" and "scenevar" in a free function:
            "MyExtension::GetGlobalVariableAsNumber(RenamedGlobalVariableFromASharedName) + "
            "MyExtension::GetVariableAsNumber(SharedVariableName)");

      // Updated "scenevar" and "globalvar" parameters of an instruction:
      REQUIRE(event.GetActions()[1].GetParameter(0).GetPlainString() ==
              "SharedVariableName");
  }

  SECTION("Variable renamed (object group)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &layout1 = project.InsertNewLayout("Layout1", 0);
    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(layout1.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    gd::RepeatEvent &repeatEvent =
        dynamic_cast<gd::RepeatEvent &>(layout1.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Repeat"));

    // Declare variables in objects.
    auto &object1 = layout1.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object1", 0);
    object1.GetVariables().InsertNew("MyObjectVariable");
    object1.GetVariables()
        .InsertNew("MyObjectStructureVariable")
        .GetChild("MyChild")
        .SetValue(123);
    auto &object2 = layout1.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object2", 0);
    object2.GetVariables().InsertNew("MyObjectVariable");
    object2.GetVariables()
        .InsertNew("MyObjectStructureVariable")
        .GetChild("MyChild")
        .SetValue(123);

    auto &group = layout1.GetObjects().GetObjectGroups().InsertNew(
        "MyObjectGroup");
    group.AddObject("Object1");
    group.AddObject("Object2");

    // Create an event using the variables.
    // clang-format off
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomething");
      action.SetParametersCount(1);
      action.SetParameter(
          0,
          gd::Expression(
              "1 + "
              "Object1.MyObjectVariable + "
              "Object2.MyObjectVariable + "
              "MyObjectGroup.MyObjectVariable + "
              "Object1.MyObjectStructureVariable.MyChild + "
              "Object2.MyObjectStructureVariable.MyChild + "
              "MyObjectGroup.MyObjectStructureVariable.MyChild"));
      event.GetActions().Insert(action);
    }
    // Expressions with "old" "scenevar", "globalvar", "objectvar":
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomething");
      action.SetParametersCount(1);
      action.SetParameter(
          0,
          gd::Expression(
              // "objectvar" (in a free expression):
              "1 + "
              "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyObjectVariable, Object2, MyObjectVariable) + "
              "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(MyObjectGroup, MyObjectVariable, MyObjectGroup, MyObjectVariable) + "
              "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyObjectStructureVariable.MyChild, Object2, MyObjectStructureVariable.MyChild) + "
              "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(MyObjectGroup, MyObjectStructureVariable.MyChild, MyObjectGroup, MyObjectStructureVariable.MyChild) + "
              // "objectvar" (using the name of the object being called):
              "Object1.GetObjectVariableAsNumber(MyObjectVariable) + "
              "Object2.GetObjectVariableAsNumber(MyObjectVariable) + "
              "MyObjectGroup.GetObjectVariableAsNumber(MyObjectVariable) + "
              "Object1.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild) + "
              "Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild) + "
              "MyObjectGroup.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild) + "
              "Object1.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild) + "
              "Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild) + "
              "MyObjectGroup.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild)"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MySceneVariable"));
      action.SetParameter(1, gd::Expression("MyGlobalVariable"));
      action.SetParameter(2, gd::Expression("MyObjectGroup"));
      action.SetParameter(3, gd::Expression("MyObjectVariable"));
      event.GetActions().Insert(action);
    }

    repeatEvent.SetRepeatExpressionPlainString("1 + Object1.MyObjectVariable + Object2.MyObjectVariable + MyObjectGroup.MyObjectVariable");
    // clang-format on

    // Do a copy of layout1 to ensure other scene is unchanged after the
    // refactoring.
    gd::Layout layout2 = layout1;
    layout2.SetName("Layout2");
    project.InsertLayout(layout2, 1);
    gd::SerializerElement originalSerializedLayout2;
    layout2.SerializeTo(originalSerializedLayout2);

    // Do the changes and launch the refactoring.
    project.GetVariables().ResetPersistentUuid();
    layout1.GetVariables().ResetPersistentUuid();
    object1.ResetPersistentUuid();
    gd::SerializerElement originalSerializedObject1Variables;
    object1.GetVariables().SerializeTo(originalSerializedObject1Variables);

    object1.GetVariables().Rename("MyObjectVariable",
                                  "MyRenamedObjectVariable");
    object1.GetVariables().Rename("MyObjectStructureVariable",
                                  "MyRenamedObjectStructureVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedObject1Variables,
            object1.GetVariables());
    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, object1.GetVariables(), changeset, originalSerializedObject1Variables);

    // Check the first layout is updated.
    // clang-format off
    {
      // Updated direct access to variables:
      REQUIRE(event.GetActions()[0].GetParameter(0).GetPlainString() ==
            "1 + "
            "Object1.MyRenamedObjectVariable + "
            "Object2.MyObjectVariable + "
            "MyObjectGroup.MyRenamedObjectVariable + "
            "Object1.MyRenamedObjectStructureVariable.MyChild + "
            "Object2.MyObjectStructureVariable.MyChild + "
            "MyObjectGroup.MyRenamedObjectStructureVariable.MyChild"
      );

      // Updated access to variables using the legacy "pre-scoped" "scenevar",
      // "globalvar" and "objectvar" parameters in expressions:
      REQUIRE(event.GetActions()[1].GetParameter(0).GetPlainString() ==
            "1 + "
            // Multiple "objectvar" parameters in a free function:
            "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyRenamedObjectVariable, Object2, MyObjectVariable) + "
            "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(MyObjectGroup, MyRenamedObjectVariable, MyObjectGroup, MyRenamedObjectVariable) + "
            // Multiple "objectvar" parameters in a free function, with child
            // variable:
            "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyRenamedObjectStructureVariable.MyChild, Object2, MyObjectStructureVariable.MyChild) + "
            "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(MyObjectGroup, MyRenamedObjectStructureVariable.MyChild, MyObjectGroup, MyRenamedObjectStructureVariable.MyChild) + "
            // Single "objectvar" from the object being accessed:
            "Object1.GetObjectVariableAsNumber(MyRenamedObjectVariable) + "
            "Object2.GetObjectVariableAsNumber(MyObjectVariable) + "
            "MyObjectGroup.GetObjectVariableAsNumber(MyRenamedObjectVariable) + "
            // Single "objectvar" from the object being accessed, with child
            // variales:
            "Object1.GetObjectVariableAsNumber(MyRenamedObjectStructureVariable.MyChild) + "
            "Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild) + "
            "MyObjectGroup.GetObjectVariableAsNumber(MyRenamedObjectStructureVariable.MyChild) + "
            "Object1.GetObjectVariableAsNumber(MyRenamedObjectStructureVariable.MyChild.GrandChild) + "
            "Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild) + "
            "MyObjectGroup.GetObjectVariableAsNumber(MyRenamedObjectStructureVariable.MyChild.GrandChild)");

      // Updated "objectvar" parameters of an
      // instruction:
      REQUIRE(event.GetActions()[2].GetParameter(2).GetPlainString() ==
              "MyObjectGroup");
      REQUIRE(event.GetActions()[2].GetParameter(3).GetPlainString() ==
              "MyRenamedObjectVariable");
    }

    REQUIRE(repeatEvent.GetRepeatExpression().GetPlainString() == "1 + Object1.MyRenamedObjectVariable + Object2.MyObjectVariable + MyObjectGroup.MyRenamedObjectVariable");
    // clang-format on

    // Check the other layout is untouched.
    {
      gd::SerializerElement serializedLayout2;
      layout2.SerializeTo(serializedLayout2);
      REQUIRE(gd::Serializer::ToJSON(serializedLayout2) ==
              gd::Serializer::ToJSON(originalSerializedLayout2));
    }
  }

  SECTION("Variable removed (project, layout, object)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &layout1 = project.InsertNewLayout("Layout1", 0);
    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(layout1.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    // Declare global variables.
    project.GetVariables().InsertNew("MyGlobalVariable", 0).SetValue(123);
    project.GetVariables().InsertNew("MyGlobalVariable2", 0).SetValue(123);
    project.GetVariables().InsertNew("SharedVariableName", 0).SetValue(123);
    project.GetVariables()
        .InsertNew("MyGlobalStructureVariable", 0)
        .GetChild("MyChild")
        .SetValue(123);
    project.GetVariables()
        .InsertNew("MyGlobalStructureVariable2", 0)
        .GetChild("MyChild")
        .SetValue(123);

    // Declare variables in the scene.
    layout1.GetVariables().InsertNew("MySceneVariable", 0).SetValue(123);
    layout1.GetVariables().InsertNew("MySceneVariable2", 0).SetValue(123);
    layout1.GetVariables().InsertNew("SharedVariableName", 0).SetValue(123);
    layout1.GetVariables()
        .InsertNew("MySceneStructureVariable", 0)
        .GetChild("MyChild")
        .SetValue(123);
    layout1.GetVariables()
        .InsertNew("MySceneStructureVariable2", 0)
        .GetChild("MyChild")
        .SetValue(123);

    // Declare variables in objects.
    auto &object1 = layout1.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object1", 0);
    object1.GetVariables().InsertNew("MyObjectVariable");
    object1.GetVariables()
        .InsertNew("MyObjectStructureVariable")
        .GetChild("MyChild")
        .SetValue(123);
    auto &object2 = layout1.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object2", 0);
    object2.GetVariables().InsertNew("MyObjectVariable");
    object2.GetVariables()
        .InsertNew("MyObjectStructureVariable")
        .GetChild("MyChild")
        .SetValue(123);

    auto makeTestAction = [](const gd::String &expression) {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomething");
      action.SetParametersCount(1);
      action.SetParameter(0, expression);
      return action;
    };

    // Create an event using the variables.
    // clang-format off
    event.GetActions().Insert(makeTestAction("1 + MySceneVariable"));
    event.GetActions().Insert(makeTestAction("1 + MySceneVariable2"));
    event.GetActions().Insert(makeTestAction("1 + Object1.MyObjectVariable"));
    event.GetActions().Insert(makeTestAction("1 + Object2.MyObjectVariable"));
    event.GetActions().Insert(makeTestAction("1 + Object1.MyObjectStructureVariable.MyChild"));
    event.GetActions().Insert(makeTestAction("1 + Object2.MyObjectStructureVariable.MyChild"));
    event.GetActions().Insert(makeTestAction("1 + MySceneStructureVariable.MyChild"));
    event.GetActions().Insert(makeTestAction("1 + MySceneStructureVariable2.MyChild"));
    event.GetActions().Insert(makeTestAction("1 + MyGlobalVariable"));
    event.GetActions().Insert(makeTestAction("1 + MyGlobalVariable2"));
    event.GetActions().Insert(makeTestAction("1 + MyGlobalStructureVariable.MyChild"));
    event.GetActions().Insert(makeTestAction("1 + MyGlobalStructureVariable2.MyChild"));

    // Expressions with "old" "scenevar", "globalvar", "objectvar":
    // "objectvar" (in a free expression):
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyObjectVariable, Object2, MyObjectVariable)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object2, MyObjectVariable, Object2, MyObjectVariable)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object1, MyObjectStructureVariable.MyChild, Object2, MyObjectStructureVariable.MyChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object2, MyObjectStructureVariable.MyChild, Object2, MyObjectStructureVariable.MyChild)"));
    // "objectvar" (using the name of the object being called):
    event.GetActions().Insert(makeTestAction("1 + Object1.GetObjectVariableAsNumber(MyObjectVariable)"));
    event.GetActions().Insert(makeTestAction("1 + Object2.GetObjectVariableAsNumber(MyObjectVariable)"));
    event.GetActions().Insert(makeTestAction("1 + Object1.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild)"));
    event.GetActions().Insert(makeTestAction("1 + Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild)"));
    event.GetActions().Insert(makeTestAction("1 + Object1.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild)"));
    event.GetActions().Insert(makeTestAction("1 + Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalVariable)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalVariable2)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetGlobalVariableAsNumber(SharedVariableName)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetVariableAsNumber(MySceneVariable)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetVariableAsNumber(MySceneVariable2)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetVariableAsNumber(SharedVariableName)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable.MyChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable2.MyChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetVariableAsNumber(MySceneStructureVariable.MyChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetVariableAsNumber(MySceneStructureVariable2.MyChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable.MyChild.GrandChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable2.MyChild.GrandChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetVariableAsNumber(MySceneStructureVariable.MyChild.GrandChild)"));
    event.GetActions().Insert(makeTestAction("1 + MyExtension::GetVariableAsNumber(MySceneStructureVariable2.MyChild.GrandChild)"));

    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MySceneVariable")); // To remove
      action.SetParameter(1, gd::Expression("MyGlobalVariable2"));
      action.SetParameter(2, gd::Expression("Object2"));
      action.SetParameter(3, gd::Expression("MyObjectVariable"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MySceneVariable2"));
      action.SetParameter(1, gd::Expression("MyGlobalVariable")); // To remove
      action.SetParameter(2, gd::Expression("Object2"));
      action.SetParameter(3, gd::Expression("MyObjectVariable"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MySceneVariable2"));
      action.SetParameter(1, gd::Expression("MyGlobalVariable2"));
      action.SetParameter(2, gd::Expression("Object1"));
      action.SetParameter(3, gd::Expression("MyObjectVariable")); // To remove
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MySceneVariable2"));
      action.SetParameter(1, gd::Expression("MyGlobalVariable2"));
      action.SetParameter(2, gd::Expression("Object2"));
      action.SetParameter(3, gd::Expression("MyObjectVariable"));
      event.GetActions().Insert(action);
    }
    // clang-format on

    // Do a copy of layout1 to ensure other scene is unchanged after the
    // refactoring.
    gd::Layout layout2 = layout1;
    layout2.SetName("Layout2");
    project.InsertLayout(layout2, 1);
    gd::SerializerElement originalSerializedLayout2;
    layout2.SerializeTo(originalSerializedLayout2);

    // Do the changes and launch the refactoring.
    project.GetVariables().ResetPersistentUuid();
    layout1.GetVariables().ResetPersistentUuid();
    object1.ResetPersistentUuid();
    gd::SerializerElement originalSerializedProjectVariables;
    project.GetVariables().SerializeTo(originalSerializedProjectVariables);
    gd::SerializerElement originalSerializedLayoutVariables;
    layout1.GetVariables().SerializeTo(originalSerializedLayoutVariables);
    gd::SerializerElement originalSerializedObject1Variables;
    object1.GetVariables().SerializeTo(originalSerializedObject1Variables);

    project.GetVariables().Remove("MyGlobalVariable");
    project.GetVariables().Remove("MyGlobalStructureVariable");
    project.GetVariables().Remove("SharedVariableName");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedProjectVariables,
            project.GetVariables());
    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, project.GetVariables(), changeset, originalSerializedProjectVariables);

    layout1.GetVariables().Remove("MySceneVariable");
    layout1.GetVariables().Remove("MySceneStructureVariable");
    changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedLayoutVariables, layout1.GetVariables());
    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, layout1.GetVariables(), changeset, originalSerializedLayoutVariables);

    object1.GetVariables().Remove("MyObjectVariable");
    object1.GetVariables().Remove("MyObjectStructureVariable");
    changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedObject1Variables,
            object1.GetVariables());
    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, object1.GetVariables(), changeset, originalSerializedObject1Variables);

    // Check the first layout is updated.
    {
      REQUIRE(event.GetActions().GetCount() == 40);

      // clang-format off
      // All the actions using the removed variables are kept.
      REQUIRE(event.GetActions()[1].GetParameter(0).GetPlainString() == "1 + MySceneVariable2");
      REQUIRE(event.GetActions()[3].GetParameter(0).GetPlainString() == "1 + Object2.MyObjectVariable");
      REQUIRE(event.GetActions()[5].GetParameter(0).GetPlainString() == "1 + Object2.MyObjectStructureVariable.MyChild");
      REQUIRE(event.GetActions()[7].GetParameter(0).GetPlainString() == "1 + MySceneStructureVariable2.MyChild");
      REQUIRE(event.GetActions()[9].GetParameter(0).GetPlainString() == "1 + MyGlobalVariable2");
      REQUIRE(event.GetActions()[11].GetParameter(0).GetPlainString() == "1 + MyGlobalStructureVariable2.MyChild");
      REQUIRE(event.GetActions()[13].GetParameter(0).GetPlainString() == "1 + MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object2, MyObjectVariable, Object2, MyObjectVariable)");
      REQUIRE(event.GetActions()[15].GetParameter(0).GetPlainString() == "1 + MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(Object2, MyObjectStructureVariable.MyChild, Object2, MyObjectStructureVariable.MyChild)");
      REQUIRE(event.GetActions()[17].GetParameter(0).GetPlainString() == "1 + Object2.GetObjectVariableAsNumber(MyObjectVariable)");
      REQUIRE(event.GetActions()[19].GetParameter(0).GetPlainString() == "1 + Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild)");
      REQUIRE(event.GetActions()[21].GetParameter(0).GetPlainString() == "1 + Object2.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChild.GrandChild)");
      REQUIRE(event.GetActions()[23].GetParameter(0).GetPlainString() == "1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalVariable2)");
      REQUIRE(event.GetActions()[26].GetParameter(0).GetPlainString() == "1 + MyExtension::GetVariableAsNumber(MySceneVariable2)");
      REQUIRE(event.GetActions()[27].GetParameter(0).GetPlainString() == "1 + MyExtension::GetVariableAsNumber(SharedVariableName)");
      REQUIRE(event.GetActions()[29].GetParameter(0).GetPlainString() == "1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable2.MyChild)");
      REQUIRE(event.GetActions()[31].GetParameter(0).GetPlainString() == "1 + MyExtension::GetVariableAsNumber(MySceneStructureVariable2.MyChild)");
      REQUIRE(event.GetActions()[33].GetParameter(0).GetPlainString() == "1 + MyExtension::GetGlobalVariableAsNumber(MyGlobalStructureVariable2.MyChild.GrandChild)");
      REQUIRE(event.GetActions()[35].GetParameter(0).GetPlainString() == "1 + MyExtension::GetVariableAsNumber(MySceneStructureVariable2.MyChild.GrandChild)");

      REQUIRE(event.GetActions()[39].GetParameter(0).GetPlainString() == "MySceneVariable2");
      REQUIRE(event.GetActions()[39].GetParameter(1).GetPlainString() == "MyGlobalVariable2");
      REQUIRE(event.GetActions()[39].GetParameter(2).GetPlainString() == "Object2");
      REQUIRE(event.GetActions()[39].GetParameter(3).GetPlainString() == "MyObjectVariable");
      // clang-format on
    }

    // Check the other layout is untouched.
    {
      gd::SerializerElement serializedLayout2;
      layout2.SerializeTo(serializedLayout2);
      REQUIRE(gd::Serializer::ToJSON(serializedLayout2) ==
              gd::Serializer::ToJSON(originalSerializedLayout2));
    }
  }

  SECTION("Can rename a global variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    // Add a global variable.
    project.GetVariables().InsertNew("MyVariable").SetValue(123);

    // Add a scene that uses the global variable.
    auto &scene = project.InsertNewLayout("Scene", 0);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    project.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    project.GetVariables().SerializeTo(originalSerializedVariables);

    project.GetVariables().Rename("MyVariable", "MyRenamedVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, project.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable") !=
            changeset.oldToNewVariableNames.end());
    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable")->second ==
            "MyRenamedVariable");

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, project.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() == "MyRenamedVariable");
  }

  SECTION("Can rename a scene variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables().InsertNew("MyVariable").SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables().Rename("MyVariable", "MyRenamedVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable") !=
            changeset.oldToNewVariableNames.end());
    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable")->second ==
            "MyRenamedVariable");

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() == "MyRenamedVariable");
  }

  SECTION("Can rename a scene variable within brackets") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables().InsertNew("MyVariable").SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable[MyVariable]"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables().Rename("MyVariable", "MyRenamedVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable") !=
            changeset.oldToNewVariableNames.end());
    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable")->second ==
            "MyRenamedVariable");

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() ==
            "MyRenamedVariable[MyRenamedVariable]");
  }

  SECTION("Can rename a scene child variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable.MyChild"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables()
        .Get("MyVariable")
        .RenameChild("MyChild", "MyRenamedChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    REQUIRE(changeset.modifiedVariables.find("MyVariable") !=
            changeset.modifiedVariables.end());
    auto oldToNewChildVariableNames =
        changeset.modifiedVariables.find("MyVariable")
            ->second->oldToNewVariableNames;
    REQUIRE(oldToNewChildVariableNames.find("MyChild") !=
            oldToNewChildVariableNames.end());
    REQUIRE(oldToNewChildVariableNames.find("MyChild")->second ==
            "MyRenamedChild");

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() ==
            "MyVariable.MyRenamedChild");
  }

  SECTION("Can rename a scene child variable (legacy)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MyVariable.MyChild"));
      action.SetParameter(1, gd::Expression(""));
      action.SetParameter(2, gd::Expression(""));
      action.SetParameter(3, gd::Expression(""));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables()
        .Get("MyVariable")
        .RenameChild("MyChild", "MyRenamedChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() ==
            "MyVariable.MyRenamedChild");
  }

  SECTION("Can rename an object variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyVariable").SetValue(123);
    auto &instance = scene.GetInitialInstances().InsertNewInitialInstance();
    instance.SetObjectName("Object");
    instance.GetVariables().InsertNew("MyVariable").SetValue(456);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Object"));
      action.SetParameter(1, gd::Expression("MyVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Object.MyVariable"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables().Rename("MyVariable", "MyRenamedVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForObjectVariablesContainer(
        project, object.GetVariables(), scene.GetInitialInstances(),
        object.GetName(), changeset, originalSerializedVariables);

    REQUIRE(event.GetActions()[0].GetParameter(1).GetPlainString() ==
            "MyRenamedVariable");
    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "Object.MyRenamedVariable");
    REQUIRE(instance.GetVariables().Get("MyRenamedVariable").GetValue() == 456);
  }

  SECTION("Can rename an object variable (in events-based object)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &eventsExtension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    auto &eventsBasedObject = eventsExtension.GetEventsBasedObjects().InsertNew(
        "MyEventsBasedObject", 0);
    auto &object = eventsBasedObject.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "MyChildObject", 0);
    object.GetVariables().InsertNew("MyVariable").SetValue(123);
    auto &instance =
        eventsBasedObject.GetInitialInstances().InsertNewInitialInstance();
    instance.SetObjectName("MyChildObject");
    instance.GetVariables().InsertNew("MyVariable").SetValue(456);

    auto &variant = eventsBasedObject.GetVariants().InsertVariant(
        eventsBasedObject.GetDefaultVariant(), 0);
    gd::InitialInstance *variantInstance = nullptr;
    variant.GetInitialInstances().IterateOverInstances(
        [&variantInstance](gd::InitialInstance &instance) {
          variantInstance = &instance;
          return true;
        });
    REQUIRE(variantInstance != nullptr);
    variant.GetObjects()
        .GetObject("MyChildObject")
        .GetVariables()
        .Get("MyVariable")
        .SetValue(111);
    variantInstance->GetVariables().Get("MyVariable").SetValue(222);

    auto &objectFunction =
        eventsBasedObject.GetEventsFunctions().InsertNewEventsFunction(
            "MyObjectEventsFunction", 0);
    gd::StandardEvent &event = dynamic_cast<gd::StandardEvent &>(
        objectFunction.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MyChildObject"));
      action.SetParameter(1, gd::Expression("MyVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("MyChildObject.MyVariable"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables().Rename("MyVariable", "MyRenamedVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForObjectVariablesContainer(
        project, object.GetVariables(), eventsBasedObject.GetInitialInstances(),
        object.GetName(), changeset, originalSerializedVariables);
    gd::ObjectRefactorer::ApplyChangesToVariants(
        eventsBasedObject, "MyChildObject", changeset);

    REQUIRE(event.GetActions()[0].GetParameter(1).GetPlainString() ==
            "MyRenamedVariable");
    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "MyChildObject.MyRenamedVariable");

    REQUIRE(eventsBasedObject.GetObjects().HasObjectNamed("MyChildObject"));
    REQUIRE(eventsBasedObject.GetObjects()
                .GetObject("MyChildObject")
                .GetVariables()
                .Get("MyRenamedVariable")
                .GetValue() == 123);
    REQUIRE(instance.GetVariables().Get("MyRenamedVariable").GetValue() == 456);

    REQUIRE(variant.GetObjects().HasObjectNamed("MyChildObject"));
    REQUIRE(variant.GetObjects()
                .GetObject("MyChildObject")
                .GetVariables()
                .Get("MyRenamedVariable")
                .GetValue() == 111);
    REQUIRE(
        variantInstance->GetVariables().Get("MyRenamedVariable").GetValue() ==
        222);
  }

  SECTION("Can add object variables in order (in events-based object)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &eventsExtension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    auto &eventsBasedObject = eventsExtension.GetEventsBasedObjects().InsertNew(
        "MyEventsBasedObject", 0);
    auto &object = eventsBasedObject.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "MyChildObject", 0);
    auto &variant = eventsBasedObject.GetVariants().InsertVariant(
        eventsBasedObject.GetDefaultVariant(), 0);

    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    for (const gd::String name : {"V1", "V2", "V3", "V4", "V5"}) {
      object.GetVariables().InsertNew(name, object.GetVariables().Count());
    }
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());
    gd::ObjectRefactorer::ApplyChangesToVariants(
        eventsBasedObject, "MyChildObject", changeset);

    REQUIRE(GetVariableNames(variant.GetObjects()
                                 .GetObject("MyChildObject")
                                 .GetVariables()) == "V1,V2,V3,V4,V5");
  }

  SECTION("Can delete an object variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyVariable").SetValue(123);
    auto &instance = scene.GetInitialInstances().InsertNewInitialInstance();
    instance.SetObjectName("Object");
    instance.GetVariables().InsertNew("MyVariable").SetValue(456);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Object"));
      action.SetParameter(1, gd::Expression("MyVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Object.MyVariable"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables().Remove("MyVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());
    REQUIRE(changeset.removedVariableNames.size() == 1);
    gd::WholeProjectRefactorer::ApplyRefactoringForObjectVariablesContainer(
        project, object.GetVariables(), scene.GetInitialInstances(),
        object.GetName(), changeset, originalSerializedVariables);

    // Events are untouched
    REQUIRE(scene.GetEvents().size() == 1);
    REQUIRE(event.GetActions().size() == 1);
    REQUIRE(event.GetActions()[0].GetParameter(1).GetPlainString() ==
            "MyVariable");
    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "Object.MyVariable");
    // Instance variables are removed
    REQUIRE(!instance.GetVariables().Has("MyVariable"));
  }

  SECTION("Can add an object variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    auto &instance = scene.GetInitialInstances().InsertNewInitialInstance();
    instance.SetObjectName("Object");

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables().InsertNew("MyVariable").SetValue(123);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());

    REQUIRE(changeset.addedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, object.GetVariables(), changeset, originalSerializedVariables);

    // Instance variables are NOT added
    REQUIRE(!instance.GetVariables().Has("MyVariable"));
  }

  SECTION("Can rename an object child variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .SetValue(123);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Object"));
      action.SetParameter(1, gd::Expression("MyVariable.MyChild"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Object.MyVariable.MyChild"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables().Get("MyVariable")
        .RenameChild("MyChild", "MyRenamedChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());

    REQUIRE(changeset.modifiedVariables.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForObjectVariablesContainer(
        project, object.GetVariables(), scene.GetInitialInstances(),
        object.GetName(), changeset, originalSerializedVariables);

    REQUIRE(event.GetActions()[0].GetParameter(1).GetPlainString() ==
            "MyVariable.MyRenamedChild");
    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "Object.MyVariable.MyRenamedChild");
  }

  SECTION("Can rename an object child variable (legacy)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .SetValue(123);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression(""));
      action.SetParameter(1, gd::Expression(""));
      action.SetParameter(2, gd::Expression("Object"));
      action.SetParameter(3, gd::Expression("MyVariable.MyChild"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables().Get("MyVariable")
        .RenameChild("MyChild", "MyRenamedChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());

    REQUIRE(changeset.modifiedVariables.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForObjectVariablesContainer(
        project, object.GetVariables(), scene.GetInitialInstances(),
        object.GetName(), changeset, originalSerializedVariables);

    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "MyVariable.MyRenamedChild");
  }

  SECTION("Can rename an object grandchild variable (legacy)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .GetChild("MyGrandChild")
        .SetValue(123);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression(""));
      action.SetParameter(1, gd::Expression(""));
      action.SetParameter(2, gd::Expression("Object"));
      action.SetParameter(3, gd::Expression("MyVariable.MyChild.MyGrandChild"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables().Get("MyVariable").GetChild("MyChild")
        .RenameChild("MyGrandChild", "MyRenamedGrandChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());

    REQUIRE(changeset.modifiedVariables.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForObjectVariablesContainer(
        project, object.GetVariables(), scene.GetInitialInstances(),
        object.GetName(), changeset, originalSerializedVariables);

    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "MyVariable.MyChild.MyRenamedGrandChild");
  }

  SECTION("Can rename a scene grandchild variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .GetChild("MyGrandChild")
        .SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable.MyChild.MyGrandChild"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables()
        .Get("MyVariable")
        .GetChild("MyChild")
        .RenameChild("MyGrandChild", "MyRenamedGrandChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() ==
            "MyVariable.MyChild.MyRenamedGrandChild");
  }

  SECTION("Can rename a scene grandchild variable (legacy)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .GetChild("MyGrandChild")
        .SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("MyExtension::DoSomethingWithLegacyPreScopedVariables");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("MyVariable.MyChild.MyGrandChild"));
      action.SetParameter(1, gd::Expression(""));
      action.SetParameter(2, gd::Expression(""));
      action.SetParameter(3, gd::Expression(""));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables()
        .Get("MyVariable")
        .GetChild("MyChild")
        .RenameChild("MyGrandChild", "MyRenamedGrandChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() ==
            "MyVariable.MyChild.MyRenamedGrandChild");
  }

  SECTION("Can rename a scene grandchild variable within brackets") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .GetChild("MyGrandChild")
        .SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(
          0,
          gd::Expression("MyVariable.MyChild[MyVariable.MyChild.MyGrandChild]"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables()
        .Get("MyVariable")
        .GetChild("MyChild")
        .RenameChild("MyGrandChild", "MyRenamedGrandChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() ==
            "MyVariable.MyChild[MyVariable.MyChild.MyRenamedGrandChild]");
  }

  SECTION("Can detect a change of variable path in expressions") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables()
        .InsertNew("MyVariable")
        .GetChild("MyChild")
        .GetChild("MyGrandChild")
        .SetValue(123);
    scene.GetVariables()
        .InsertNew("MyGrandChild").SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      // This expression looks similar to `MyVariable.MyChild.MyGrandChild`
      // The visitor could take `MyGrandChild` as the child if it doesn't reset
      // its context correctly.
      action.SetParameter(0, gd::Expression("MyVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("MyVariable.MyChild + MyGrandChild"));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables()
        .Get("MyVariable")
        .GetChild("MyChild")
        .RenameChild("MyGrandChild", "MyRenamedChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    // No change
    REQUIRE(sceneEvent.GetActions()[0].GetParameter(2).GetPlainString() ==
            "MyVariable.MyChild + MyGrandChild");
  }

  SECTION("Can rename all the children of a structure variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto& variable = scene.GetVariables().InsertNew("MyVariable");
    variable.GetChild("MyChildA").GetChild("MyGrandChildA1").SetValue(123);
    variable.GetChild("MyChildA").GetChild("MyGrandChildA2").SetValue(123);
    variable.GetChild("MyChildB").GetChild("MyGrandChildB1").SetValue(123);
    variable.GetChild("MyChildB").GetChild("MyGrandChildB2").SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0,
                          gd::Expression("MyVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("MyVariable.MyChildA.MyGrandChildA1 + "
                                         "MyVariable.MyChildA.MyGrandChildA2 + "
                                         "MyVariable.MyChildB.MyGrandChildB1 + "
                                         "MyVariable.MyChildB.MyGrandChildB2"));
      sceneEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    variable.GetChild("MyChildA").RenameChild("MyGrandChildA1", "MyRenamedGrandChildA1");
    variable.GetChild("MyChildA").RenameChild("MyGrandChildA2", "MyRenamedGrandChildA2");
    variable.GetChild("MyChildB").RenameChild("MyGrandChildB1", "MyRenamedGrandChildB1");
    variable.GetChild("MyChildB").RenameChild("MyGrandChildB2", "MyRenamedGrandChildB2");
    variable.RenameChild("MyChildA", "MyRenamedChildA");
    variable.RenameChild("MyChildB", "MyRenamedChildB");
    scene.GetVariables().Rename("MyVariable", "MyRenamedVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    REQUIRE(changeset.modifiedVariables.find("MyVariable") !=
            changeset.modifiedVariables.end());
    REQUIRE(changeset.modifiedVariables.find("MyVariable")
            ->second->oldToNewVariableNames.size() == 2);
    REQUIRE(changeset.modifiedVariables.find("MyVariable")
            ->second->modifiedVariables.size() == 2);

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(2).GetPlainString() ==
            "MyRenamedVariable.MyRenamedChildA.MyRenamedGrandChildA1 + "
            "MyRenamedVariable.MyRenamedChildA.MyRenamedGrandChildA2 + "
            "MyRenamedVariable.MyRenamedChildB.MyRenamedGrandChildB1 + "
            "MyRenamedVariable.MyRenamedChildB.MyRenamedGrandChildB2");
  }

  SECTION("Can rename a global variable without replacing occurrences of scene variables") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    // Add a global variable.
    project.GetVariables().InsertNew("MyVariable").SetValue(123);

    // Add a scene that uses the global variable.
    auto &scene = project.InsertNewLayout("Scene", 0);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      sceneEvent.GetActions().Insert(action);
    }

    // Add another scene with a variable of the name.
    auto &scene2 = project.InsertNewLayout("Scene2", 1);
    scene2.GetVariables().InsertNew("MyVariable").SetValue(456);
    gd::StandardEvent &scene2Event =
        dynamic_cast<gd::StandardEvent &>(scene2.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      scene2Event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    project.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    project.GetVariables().SerializeTo(originalSerializedVariables);

    project.GetVariables().Rename("MyVariable", "MyRenamedVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, project.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable") !=
            changeset.oldToNewVariableNames.end());
    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable")->second ==
            "MyRenamedVariable");

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, project.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() == "MyRenamedVariable");
    REQUIRE(scene2Event.GetActions()[0].GetParameter(0).GetPlainString() == "MyVariable");
  }

  SECTION("Can change the instruction type of variable occurrences (scene)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables().InsertNew("MySceneVariable").SetValue(123);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MySceneVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables().Get("MySceneVariable").SetString("Hello");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    REQUIRE(changeset.typeChangedVariableNames.find("MySceneVariable") !=
            changeset.typeChangedVariableNames.end());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    // Check the the action has changed to follow the variable type.
    REQUIRE(event.GetActions()[0].GetType() == "SetStringVariable");
  }

  SECTION("Can rename and change the type of a scene variable at the same time") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables().InsertNew("MyVariable").SetValue(123);
    gd::StandardEvent &sceneEvent =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      sceneEvent.GetActions().Insert(action);
    }

  auto projectScopedContainers =
    gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    REQUIRE(&projectScopedContainers.GetVariablesContainersList()
                   .GetVariablesContainerFromVariableOrPropertyOrParameterName("MyVariable") == &scene.GetVariables());

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables().Get("MyVariable").SetString("Hello");
    scene.GetVariables().Rename("MyVariable", "MyRenamedVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable") !=
            changeset.oldToNewVariableNames.end());
    REQUIRE(changeset.oldToNewVariableNames.find("MyVariable")->second ==
            "MyRenamedVariable");
    REQUIRE(changeset.typeChangedVariableNames.find("MyRenamedVariable") !=
            changeset.typeChangedVariableNames.end());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(sceneEvent.GetActions()[0].GetParameter(0).GetPlainString() == "MyRenamedVariable");
    // Check the the action has changed to follow the variable type.
    REQUIRE(sceneEvent.GetActions()[0].GetType() == "SetStringVariable");
  }

  SECTION("Can rename a local variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    event.GetVariables().InsertNew("MyLocalVariable").SetValue(123);

    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyLocalVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    event.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    event.GetVariables().SerializeTo(originalSerializedVariables);

    event.GetVariables().Rename("MyLocalVariable", "MyRenamedLocalVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, event.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.find("MyLocalVariable") !=
            changeset.oldToNewVariableNames.end());
    REQUIRE(changeset.oldToNewVariableNames.find("MyLocalVariable")->second ==
            "MyRenamedLocalVariable");

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, event.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(event.GetActions()[0].GetParameter(0).GetPlainString() == "MyRenamedLocalVariable");
  }

  SECTION("Can rename a local variable in sub-events") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    event.GetVariables().InsertNew("MyLocalVariable").SetValue(123);

    gd::StandardEvent &subEvent =
        dynamic_cast<gd::StandardEvent &>(event.GetSubEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyLocalVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      subEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    event.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    event.GetVariables().SerializeTo(originalSerializedVariables);

    event.GetVariables().Rename("MyLocalVariable", "MyRenamedLocalVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, event.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.find("MyLocalVariable")->second ==
            "MyRenamedLocalVariable");

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, event.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(subEvent.GetActions()[0].GetParameter(0).GetPlainString() == "MyRenamedLocalVariable");
  }

  SECTION("Can rename a local variable without replacing occurrences of smaller scopes") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    event.GetVariables().InsertNew("MyLocalVariable").SetValue(123);
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyLocalVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      event.GetActions().Insert(action);
    }

    // Add a sub-event with a variable of the name.
    gd::StandardEvent &subEvent =
        dynamic_cast<gd::StandardEvent &>(event.GetSubEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    subEvent.GetVariables().InsertNew("MyLocalVariable").SetValue(456);
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyLocalVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      subEvent.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    event.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    event.GetVariables().SerializeTo(originalSerializedVariables);

    event.GetVariables().Rename("MyLocalVariable", "MyRenamedLocalVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, event.GetVariables());

    REQUIRE(changeset.oldToNewVariableNames.find("MyLocalVariable") !=
            changeset.oldToNewVariableNames.end());
    REQUIRE(changeset.oldToNewVariableNames.find("MyLocalVariable")->second ==
            "MyRenamedLocalVariable");

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, event.GetVariables(), changeset, originalSerializedVariables);

    REQUIRE(event.GetActions()[0].GetParameter(0).GetPlainString() == "MyRenamedLocalVariable");
    REQUIRE(subEvent.GetActions()[0].GetParameter(0).GetPlainString() == "MyLocalVariable");
  }

  SECTION("Can rename local variables in nested events of extension functions") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    auto &extension = project.InsertNewEventsFunctionsExtension("Extension", 0);

    const auto insertStandardEvent =
        [&](gd::EventsList &events) -> gd::StandardEvent & {
      return dynamic_cast<gd::StandardEvent &>(events.InsertNewEvent(
          project, "BuiltinCommonInstructions::Standard",
          events.GetEventsCount()));
    };
    const auto insertActionUsingVariable = [](gd::StandardEvent &event) {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MyVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("MyVariable + 1"));
      event.GetActions().Insert(action);
    };
    const auto getUsedVariable = [](gd::StandardEvent &event) {
      const auto &action = event.GetActions()[0];
      const gd::String &name = action.GetParameter(0).GetPlainString();
      REQUIRE(action.GetParameter(2).GetPlainString() == name + " + 1");
      return name;
    };
    const auto renameVariable = [&](gd::StandardEvent &event,
                                    const gd::String &newName) {
      event.GetVariables().ResetPersistentUuid();
      gd::SerializerElement originalSerializedVariables;
      event.GetVariables().SerializeTo(originalSerializedVariables);
      event.GetVariables().Rename("MyVariable", newName);
      auto changeset =
          gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
              originalSerializedVariables, event.GetVariables());
      gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
          project, event.GetVariables(), changeset,
          originalSerializedVariables);
    };

    const auto checkRenamingIn = [&](gd::EventsFunction &function) {
      // The parent event does not use its variable: its scope is only needed by
      // its sub-events.
      auto &parent = insertStandardEvent(function.GetEvents());
      parent.GetVariables().InsertNew("MyVariable").SetValue(1);

      // This event hides the variable of the parent...
      auto &hiding = insertStandardEvent(parent.GetSubEvents());
      hiding.GetVariables().InsertNew("MyVariable").SetValue(2);
      insertActionUsingVariable(hiding);
      auto &insideHiding = insertStandardEvent(hiding.GetSubEvents());
      insideHiding.GetVariables().InsertNew("OtherVariable").SetValue(3);
      insertActionUsingVariable(insideHiding);

      // ...but not for the next events.
      auto &notHiding = insertStandardEvent(parent.GetSubEvents());
      notHiding.GetVariables().InsertNew("OtherVariable").SetValue(4);
      insertActionUsingVariable(notHiding);
      auto &withoutVariables = insertStandardEvent(parent.GetSubEvents());
      insertActionUsingVariable(withoutVariables);

      // This event is out of the scope of all the variables.
      auto &outside = insertStandardEvent(function.GetEvents());
      insertActionUsingVariable(outside);

      renameVariable(parent, "ParentVariable");
      REQUIRE(getUsedVariable(hiding) == "MyVariable");
      REQUIRE(getUsedVariable(insideHiding) == "MyVariable");
      REQUIRE(getUsedVariable(notHiding) == "ParentVariable");
      REQUIRE(getUsedVariable(withoutVariables) == "ParentVariable");
      REQUIRE(getUsedVariable(outside) == "MyVariable");

      renameVariable(hiding, "HidingVariable");
      REQUIRE(getUsedVariable(hiding) == "HidingVariable");
      REQUIRE(getUsedVariable(insideHiding) == "HidingVariable");
      REQUIRE(getUsedVariable(notHiding) == "ParentVariable");
      REQUIRE(getUsedVariable(withoutVariables) == "ParentVariable");
      REQUIRE(getUsedVariable(outside) == "MyVariable");
    };

    checkRenamingIn(extension.GetEventsFunctions().InsertNewEventsFunction(
        "MyFunction", 0));
    checkRenamingIn(extension.GetEventsBasedBehaviors()
                        .InsertNew("MyBehavior", 0)
                        .GetEventsFunctions()
                        .InsertNewEventsFunction("MyFunction", 0));
    checkRenamingIn(extension.GetEventsBasedObjects()
                        .InsertNew("MyObject", 0)
                        .GetEventsFunctions()
                        .InsertNewEventsFunction("MyFunction", 0));
  }

  SECTION("Can change the instruction type of variable occurrences (function)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &extension = project.InsertNewEventsFunctionsExtension("Extension", 0);
    extension.GetSceneVariables().InsertNew("MySceneVariable").SetValue(123);

    auto &function =
        extension.GetEventsFunctions().InsertNewEventsFunction("MyFunction", 0);
    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(function.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MySceneVariable"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    extension.GetSceneVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    extension.GetSceneVariables().SerializeTo(originalSerializedVariables);

    extension.GetSceneVariables().Get("MySceneVariable").SetString("Hello");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, extension.GetSceneVariables());

    REQUIRE(changeset.typeChangedVariableNames.find("MySceneVariable") !=
            changeset.typeChangedVariableNames.end());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, extension.GetSceneVariables(), changeset, originalSerializedVariables);

    // Check the the action has changed to follow the variable type.
    REQUIRE(event.GetActions()[0].GetType() == "SetStringVariable");
  }

  SECTION("Can change the instruction type of child-variable occurrences (scene)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    scene.GetVariables()
        .InsertNew("MySceneVariable")
        .GetChild("MyChild")
        .SetValue(123);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MySceneVariable.MyChild"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables().Get("MySceneVariable").GetChild("MyChild").SetString("Hello");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    REQUIRE(changeset.typeChangedVariableNames.find("MySceneVariable") !=
            changeset.typeChangedVariableNames.end());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    // Check the the action has changed to follow the variable type.
    REQUIRE(event.GetActions()[0].GetType() == "SetStringVariable");
  }

  SECTION("Can change the instruction type of child-variable occurrences with a literal brackets accessor (scene)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &variable = scene.GetVariables().InsertNew("MySceneVariable");
    auto &childVariable = variable.GetChild("MyChild");
    childVariable.GetChild("Key A").SetValue(123);
    childVariable.GetChild("Key B").SetValue(123);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MySceneVariable.MyChild[\"Key A\"]"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("SetNumberVariable");
      action.SetParametersCount(3);
      action.SetParameter(0, gd::Expression("MySceneVariable.MyChild[\"Key B\"]"));
      action.SetParameter(1, gd::Expression("="));
      action.SetParameter(2, gd::Expression("123"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    scene.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    scene.GetVariables().SerializeTo(originalSerializedVariables);

    scene.GetVariables().Get("MySceneVariable").GetChild("MyChild").GetChild("Key A").SetString("Hello");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, scene.GetVariables());

    REQUIRE(changeset.typeChangedVariableNames.find("MySceneVariable") !=
            changeset.typeChangedVariableNames.end());

    gd::WholeProjectRefactorer::ApplyRefactoringForVariablesContainer(
        project, scene.GetVariables(), changeset, originalSerializedVariables);

    // Check the the action has changed to follow the variable type.
    REQUIRE(event.GetActions()[0].GetType() == "SetStringVariable");
    REQUIRE(event.GetActions()[1].GetType() == "SetNumberVariable");
  }

  SECTION("Can change the instruction type of variable occurrences (object)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyObjectVariable").SetValue(123);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Object"));
      action.SetParameter(1, gd::Expression("MyObjectVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("123"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables().Get("MyObjectVariable").SetString("Hello");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());

    REQUIRE(changeset.typeChangedVariableNames.find("MyObjectVariable") !=
            changeset.typeChangedVariableNames.end());

    gd::WholeProjectRefactorer::ApplyRefactoringForObjectVariablesContainer(
        project, object.GetVariables(), scene.GetInitialInstances(),
        object.GetName(), changeset, originalSerializedVariables);

    // Check the the action has changed to follow the variable type.
    REQUIRE(event.GetActions()[0].GetType() == "SetStringObjectVariable");
  }

  SECTION("Can change the instruction type of child-variable occurrences (object)") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyObjectVariable")
        .GetChild("MyChild")
        .SetValue(123);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));

    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Object"));
      action.SetParameter(1, gd::Expression("MyObjectVariable.MyChild"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("123"));
      event.GetActions().Insert(action);
    }

    // Do the changes and launch the refactoring.
    object.GetVariables().ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    object.GetVariables().SerializeTo(originalSerializedVariables);

    object.GetVariables()
        .Get("MyObjectVariable")
        .GetChild("MyChild")
        .SetString("Hello");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, object.GetVariables());

    REQUIRE(changeset.typeChangedVariableNames.find("MyObjectVariable") !=
            changeset.typeChangedVariableNames.end());

    gd::WholeProjectRefactorer::ApplyRefactoringForObjectVariablesContainer(
        project, object.GetVariables(), scene.GetInitialInstances(),
        object.GetName(), changeset, originalSerializedVariables);

    // Check the the action has changed to follow the variable type.
    REQUIRE(event.GetActions()[0].GetType() == "SetStringObjectVariable");
  }

  SECTION("Can find shared variables of a group") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    object.GetVariables().InsertNew("MyObjectVariable").SetValue(456);

    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    object.GetVariables().InsertNew("MyOtherObjectVariable").SetValue(456);

    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Count() == 1);
    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetValue() == 123);
  }

  SECTION("Can find shared variables of a group with one of the objects which doesn't exist") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    object.GetVariables().InsertNew("MyObjectVariable").SetValue(456);

    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    object.GetVariables().InsertNew("MyOtherObjectVariable").SetValue(456);

    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("WrongObject");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Count() == 1);
    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetValue() == 123);
  }

  SECTION("Can find shared variables of an empty group") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);

    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Count() == 0);
  }

  SECTION("Can find shared variables of a group with only non-existing objects") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);

    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    // These objects don't exists.
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Count() == 0);
  }

  SECTION("Can fill an object added to a group with the missing group variables") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MySharedVariable").SetValue(123);
    object.GetVariables().InsertNew("MyMixedValuesVariable").SetValue(111);
    object.GetVariables().InsertNew("MyMixedTypesVariable").SetValue(1);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MySharedVariable").SetValue(123);
    otherObject.GetVariables().InsertNew("MyMixedValuesVariable").SetValue(222);
    otherObject.GetVariables()
        .InsertNew("MyMixedTypesVariable")
        .SetString("Hello");
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Get("MyMixedValuesVariable").HasMixedValues());
    REQUIRE(groupVariables.Get("MyMixedTypesVariable").GetType() ==
            gd::Variable::Type::MixedTypes);

    // An object without any variable is added to the group.
    auto &newObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "NewObject", 0);
    group.AddObject("NewObject");
    gd::ObjectRefactorer::FillMissingGroupVariablesToObject(newObject,
                                                            groupVariables);

    REQUIRE(newObject.GetVariables().Has("MySharedVariable"));
    REQUIRE(newObject.GetVariables().Get("MySharedVariable").GetValue() == 123);

    // The variable with mixed values is filled with the value of the first
    // object of the group, but the editor-only "mixed values" marker is not
    // kept - otherwise it would be persisted in the project and the variable
    // of this single object would wrongly show "Mixed values" in the editor.
    REQUIRE(newObject.GetVariables().Has("MyMixedValuesVariable"));
    REQUIRE(newObject.GetVariables()
                .Get("MyMixedValuesVariable")
                .HasMixedValues() == false);
    REQUIRE(newObject.GetVariables().Get("MyMixedValuesVariable").GetValue() ==
            111);

    // A variable with entirely mixed types has no meaningful type or value to
    // give to the object: it's not copied.
    REQUIRE(!newObject.GetVariables().Has("MyMixedTypesVariable"));
  }

  SECTION("Can apply group variable changes after an object was added to the group") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyMixedValuesVariable").SetValue(111);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyMixedValuesVariable").SetValue(222);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Get("MyMixedValuesVariable").HasMixedValues());

    // Take a snapshot of the group variables, like the editor does when the
    // group is selected.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    // An object without any variable is added to the group while its
    // variables are edited.
    auto &newObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "NewObject", 0);
    group.AddObject("NewObject");

    // A new variable is also added to the group.
    groupVariables.InsertNew("MyNewVariable").SetValue(42);

    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);
    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    // The variable with mixed values is filled on the added object with the
    // value of the first object of the group, without the editor-only "mixed
    // values" marker.
    REQUIRE(newObject.GetVariables().Has("MyMixedValuesVariable"));
    REQUIRE(newObject.GetVariables()
                .Get("MyMixedValuesVariable")
                .HasMixedValues() == false);
    REQUIRE(newObject.GetVariables().Get("MyMixedValuesVariable").GetValue() ==
            111);
    REQUIRE(newObject.GetVariables().Get("MyNewVariable").GetValue() == 42);

    // The other objects keep their own values for the variable with mixed
    // values, and get the new variable.
    REQUIRE(object.GetVariables().Get("MyMixedValuesVariable").GetValue() ==
            111);
    REQUIRE(object.GetVariables()
                .Get("MyMixedValuesVariable")
                .HasMixedValues() == false);
    REQUIRE(object.GetVariables().Get("MyNewVariable").GetValue() == 42);
    REQUIRE(
        otherObject.GetVariables().Get("MyMixedValuesVariable").GetValue() ==
        222);
    REQUIRE(otherObject.GetVariables()
                .Get("MyMixedValuesVariable")
                .HasMixedValues() == false);
    REQUIRE(otherObject.GetVariables().Get("MyNewVariable").GetValue() == 42);

    // No "mixed values" marker is persisted when the project is saved.
    gd::SerializerElement projectElement;
    project.SerializeTo(projectElement);
    const gd::String projectJson =
        gd::Serializer::ToJSON(projectElement);
    REQUIRE(projectJson.find("hasMixedValues") == gd::String::npos);
  }

  SECTION("Can change a group variable value") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetValue() == 123);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Get("MyGroupVariable").SetValue(456);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables().Get("MyGroupVariable").GetValue() == 456);
    REQUIRE(otherObject.GetVariables().Get("MyGroupVariable").GetValue() ==
            456);
  }

  SECTION("Can change the value of a group variable with mixed values") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(111);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(222);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").HasMixedValues());

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Get("MyGroupVariable").SetValue(456);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables().Get("MyGroupVariable").GetValue() == 456);
    REQUIRE(otherObject.GetVariables().Get("MyGroupVariable").GetValue() ==
            456);
  }

  SECTION("Can change a group variable mixed value to the value of the 1st object variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(111);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(222);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").HasMixedValues());

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    // The value 111 might be set for the group as it's the 1st one that is found.
    // Ensure that the mixed value flag is used.
    groupVariables.Get("MyGroupVariable").SetValue(111);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables().Get("MyGroupVariable").GetValue() == 111);
    REQUIRE(otherObject.GetVariables().Get("MyGroupVariable").GetValue() ==
            111);
  }

  SECTION("Can change a group variable mixed value to 0") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(111);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(222);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").HasMixedValues());

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    // The value 0 might be set for the group as a default value when there is mixed value.
    // Ensure that the mixed value flag is used.
    groupVariables.Get("MyGroupVariable").SetValue(0);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables().Get("MyGroupVariable").GetValue() == 0);
    REQUIRE(otherObject.GetVariables().Get("MyGroupVariable").GetValue() ==
            0);
  }

  SECTION("Can keep mixed values of a group variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(111);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(222);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").HasMixedValues());

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    // Don't change anything
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 0);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables().Get("MyGroupVariable").GetValue() == 111);
    REQUIRE(otherObject.GetVariables().Get("MyGroupVariable").GetValue() ==
            222);
  }

  SECTION("Can fill group variables in a new object") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    object.GetVariables().InsertNew("MyObjectVariable").SetValue(456);

    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    object.GetVariables().InsertNew("MyOtherObjectVariable").SetValue(456);

    // The object is not in the group initially.
    auto &newObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "NewObject", 0);
    newObject.GetVariables().InsertNew("MyNewObjectVariable").SetValue(456);

    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Count() == 1);
    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetValue() == 123);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    group.AddObject("NewObject");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(newObject.GetVariables().Count() == 2);
    REQUIRE(newObject.GetVariables().Get("MyGroupVariable").GetValue() == 123);
    REQUIRE(newObject.GetVariables().Get("MyNewObjectVariable").GetValue() == 456);
  }

  SECTION("Can change a group child-variable value") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(123);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(123);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(!groupVariables.Get("MyGroupVariable").HasMixedValues());
    REQUIRE(groupVariables.Get("MyGroupVariable").HasChild("MyChild"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetChild("MyChild") == 123);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Get("MyGroupVariable").GetChild("MyChild").SetValue(456);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables()
                .Get("MyGroupVariable")
                .GetChild("MyChild")
                .GetValue() == 456);
    REQUIRE(otherObject.GetVariables()
                .Get("MyGroupVariable")
                .GetChild("MyChild")
                .GetValue() == 456);
  }

  SECTION("Can change the value of a group child-variable with mixed value") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(111);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(222);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").HasMixedValues());
    REQUIRE(groupVariables.Get("MyGroupVariable").GetChildrenCount() == 0);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Get("MyGroupVariable").GetChild("MyChild").SetValue(456);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables()
                .Get("MyGroupVariable")
                .GetChild("MyChild")
                .GetValue() == 456);
    REQUIRE(otherObject.GetVariables()
                .Get("MyGroupVariable")
                .GetChild("MyChild")
                .GetValue() == 456);
  }

  SECTION("Can change the value of a group child-variable with mixed children") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(111);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyOtherChild")
        .SetValue(111);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").HasMixedValues());
    REQUIRE(groupVariables.Get("MyGroupVariable").GetChildrenCount() == 0);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Get("MyGroupVariable").GetChild("MyGroupChild").SetValue(456);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables()
                .Get("MyGroupVariable")
                .GetChildrenCount() == 1);
    REQUIRE(object.GetVariables()
                .Get("MyGroupVariable")
                .GetChild("MyGroupChild")
                .GetValue() == 456);
    REQUIRE(otherObject.GetVariables()
                .Get("MyGroupVariable")
                .GetChildrenCount() == 1);
    REQUIRE(otherObject.GetVariables()
                .Get("MyGroupVariable")
                .GetChild("MyGroupChild")
                .GetValue() == 456);
  }

  SECTION("Can remove a group child-variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(111);
    object.GetVariables()
        .Get("MyGroupVariable")
        .GetChild("MyOtherChild")
        .SetValue(222);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(111);
    otherObject.GetVariables()
        .Get("MyGroupVariable")
        .GetChild("MyOtherChild")
        .SetValue(222);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(!groupVariables.Get("MyGroupVariable").HasMixedValues());
    REQUIRE(groupVariables.Get("MyGroupVariable").HasChild("MyChild"));
    REQUIRE(groupVariables.Get("MyGroupVariable").HasChild("MyOtherChild"));

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Get("MyGroupVariable").RemoveChild("MyChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.valueChangedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables()
                .Get("MyGroupVariable")
                .GetChildrenCount() == 1);
    REQUIRE(object.GetVariables()
                .Get("MyGroupVariable")
                .GetChild("MyOtherChild")
                .GetValue() == 222);
    REQUIRE(otherObject.GetVariables()
                .Get("MyGroupVariable")
                .GetChildrenCount() == 1);
    REQUIRE(otherObject.GetVariables()
                .Get("MyGroupVariable")
                .GetChild("MyOtherChild")
                .GetValue() == 222);
  }

  SECTION("Can remove a group variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");
    auto &instance = scene.GetInitialInstances().InsertNewInitialInstance();
    instance.SetObjectName("Object");
    instance.GetVariables().InsertNew("MyGroupVariable").SetValue(456);

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Remove("MyGroupVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.removedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(!object.GetVariables().Has("MyGroupVariable"));
    REQUIRE(!otherObject.GetVariables().Has("MyGroupVariable"));
    REQUIRE(!instance.GetVariables().Has("MyGroupVariable"));
  }

  SECTION("Can add a group variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Count() == 0);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.InsertNew("MyGroupVariable", 0).SetValue(456);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.addedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables().Get("MyGroupVariable").GetValue() == 456);
    REQUIRE(otherObject.GetVariables().Get("MyGroupVariable").GetValue() ==
            456);
  }

  SECTION("Can add a group variable when one of the object already has it") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    // This variable is only in one object.
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Count() == 0);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.InsertNew("MyGroupVariable", 0).SetValue(456);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.addedVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    // The variable kept its original value.
    REQUIRE(object.GetVariables().Count() == 1);
    REQUIRE(object.GetVariables().Get("MyGroupVariable").GetValue() == 123);

    REQUIRE(otherObject.GetVariables().Count() == 1);
    REQUIRE(otherObject.GetVariables().Get("MyGroupVariable").GetValue() ==
            456);
  }

  SECTION("Can add several group variables in order") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("ObjectVariable", 0);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    for (const gd::String name : {"V1", "V2", "V3", "V4", "V5"}) {
      groupVariables.InsertNew(name, groupVariables.Count());
    }
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(GetVariableNames(object.GetVariables()) ==
            "ObjectVariable,V1,V2,V3,V4,V5");
    REQUIRE(GetVariableNames(otherObject.GetVariables()) == "V1,V2,V3,V4,V5");
  }

  SECTION("Can add a group variable in the middle of the list") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("A", 0);
    object.GetVariables().InsertNew("B", 1);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("A", 0);
    otherObject.GetVariables().InsertNew("B", 1);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.InsertNew("C", 1);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(GetVariableNames(object.GetVariables()) == "A,C,B");
    REQUIRE(GetVariableNames(otherObject.GetVariables()) == "A,C,B");
  }

  SECTION("Can move group variables") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("A", 0);
    object.GetVariables().InsertNew("ObjectVariable", 1);
    object.GetVariables().InsertNew("B", 2);
    object.GetVariables().InsertNew("C", 3);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("C", 0);
    otherObject.GetVariables().InsertNew("B", 1);
    otherObject.GetVariables().InsertNew("OtherObjectVariable", 2);
    otherObject.GetVariables().InsertNew("A", 3);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);
    REQUIRE(GetVariableNames(groupVariables) == "A,B,C");

    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Move(0, 2);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    // Group variables follow the group order, object specific variables stay
    // in place.
    REQUIRE(GetVariableNames(object.GetVariables()) ==
            "B,ObjectVariable,C,A");
    REQUIRE(GetVariableNames(otherObject.GetVariables()) ==
            "B,C,OtherObjectVariable,A");

    // The group shows the new order when opened again.
    REQUIRE(GetVariableNames(gd::ObjectRefactorer::MergeVariableContainers(
                projectScopedContainers.GetObjectsContainersList(), group)) ==
            "B,C,A");
  }

  SECTION("Can change a group variable value without reordering objects") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("A", 0);
    object.GetVariables().InsertNew("B", 1);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("B", 0);
    otherObject.GetVariables().InsertNew("A", 1);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Get("A").SetValue(123);
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(GetVariableNames(object.GetVariables()) == "A,B");
    REQUIRE(GetVariableNames(otherObject.GetVariables()) == "B,A");
    REQUIRE(otherObject.GetVariables().Get("A").GetValue() == 123);
  }

  SECTION("Can rename a group variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");
    auto &instance = scene.GetInitialInstances().InsertNewInitialInstance();
    instance.SetObjectName("Object");
    instance.GetVariables().InsertNew("MyGroupVariable").SetValue(456);

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Group"));
      action.SetParameter(1, gd::Expression("MyGroupVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Group.MyGroupVariable"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Object"));
      action.SetParameter(1, gd::Expression("MyGroupVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Object.MyGroupVariable"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("OtherObject"));
      action.SetParameter(1, gd::Expression("MyGroupVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("OtherObject.MyGroupVariable"));
      event.GetActions().Insert(action);
    }

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetValue() == 123);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Rename("MyGroupVariable", "MyRenamedGroupVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.oldToNewVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(object.GetVariables().Count() == 1);
    REQUIRE(object.GetVariables().Get("MyRenamedGroupVariable").GetValue() == 123);

    REQUIRE(otherObject.GetVariables().Count() == 1);
    REQUIRE(otherObject.GetVariables().Get("MyRenamedGroupVariable").GetValue() ==
            123);

    REQUIRE(event.GetActions()[0].GetParameter(1).GetPlainString() ==
            "MyRenamedGroupVariable");
    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "Group.MyRenamedGroupVariable");

    REQUIRE(event.GetActions()[1].GetParameter(1).GetPlainString() ==
            "MyRenamedGroupVariable");
    REQUIRE(event.GetActions()[1].GetParameter(3).GetPlainString() ==
            "Object.MyRenamedGroupVariable");

    REQUIRE(event.GetActions()[2].GetParameter(1).GetPlainString() ==
            "MyRenamedGroupVariable");
    REQUIRE(event.GetActions()[2].GetParameter(3).GetPlainString() ==
            "OtherObject.MyRenamedGroupVariable");
    REQUIRE(instance.GetVariables().Get("MyRenamedGroupVariable").GetValue() == 456);
  }

  SECTION("Can rename a group variable when one of the object already has it") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    // This variable is only in one object.
    object.GetVariables().InsertNew("MyRenamedGroupVariable").SetValue(111);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Group"));
      action.SetParameter(1, gd::Expression("MyGroupVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Group.MyGroupVariable"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Object"));
      action.SetParameter(1, gd::Expression("MyGroupVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Object.MyGroupVariable"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("OtherObject"));
      action.SetParameter(1, gd::Expression("MyGroupVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("OtherObject.MyGroupVariable"));
      event.GetActions().Insert(action);
    }

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetValue() == 123);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Rename("MyGroupVariable", "MyRenamedGroupVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.oldToNewVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    // The variable kept its original value.
    REQUIRE(object.GetVariables().Count() == 1);
    REQUIRE(object.GetVariables().Get("MyRenamedGroupVariable").GetValue() == 111);

    REQUIRE(otherObject.GetVariables().Count() == 1);
    REQUIRE(otherObject.GetVariables().Get("MyRenamedGroupVariable").GetValue() ==
            123);

    REQUIRE(event.GetActions()[0].GetParameter(1).GetPlainString() ==
            "MyRenamedGroupVariable");
    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "Group.MyRenamedGroupVariable");

    REQUIRE(event.GetActions()[1].GetParameter(1).GetPlainString() ==
            "MyRenamedGroupVariable");
    REQUIRE(event.GetActions()[1].GetParameter(3).GetPlainString() ==
            "Object.MyRenamedGroupVariable");

    REQUIRE(event.GetActions()[2].GetParameter(1).GetPlainString() ==
            "MyRenamedGroupVariable");
    REQUIRE(event.GetActions()[2].GetParameter(3).GetPlainString() ==
            "OtherObject.MyRenamedGroupVariable");
  }

  SECTION("Can rename a group child-variable") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(123);
    auto &otherObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OtherObject", 0);
    otherObject.GetVariables()
        .InsertNew("MyGroupVariable")
        .GetChild("MyChild")
        .SetValue(123);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");
    group.AddObject("OtherObject");

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Group"));
      action.SetParameter(1, gd::Expression("MyGroupVariable.MyChild"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Group.MyGroupVariable.MyChild"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("Object"));
      action.SetParameter(1, gd::Expression("MyGroupVariable.MyChild"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("Object.MyGroupVariable.MyChild"));
      event.GetActions().Insert(action);
    }
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("OtherObject"));
      action.SetParameter(1, gd::Expression("MyGroupVariable.MyChild"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("OtherObject.MyGroupVariable.MyChild"));
      event.GetActions().Insert(action);
    }

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(!groupVariables.Get("MyGroupVariable").HasMixedValues());
    REQUIRE(groupVariables.Get("MyGroupVariable").HasChild("MyChild"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetChild("MyChild") == 123);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Get("MyGroupVariable").RenameChild("MyChild", "MyRenamedChild");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    // This trigger refactor in objects.
    REQUIRE(changeset.valueChangedVariableNames.size() == 1);
    // This trigger refactor in events.
    REQUIRE(changeset.modifiedVariables.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(event.GetActions()[0].GetParameter(1).GetPlainString() ==
            "MyGroupVariable.MyRenamedChild");
    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "Group.MyGroupVariable.MyRenamedChild");

    REQUIRE(event.GetActions()[1].GetParameter(1).GetPlainString() ==
            "MyGroupVariable.MyRenamedChild");
    REQUIRE(event.GetActions()[1].GetParameter(3).GetPlainString() ==
            "Object.MyGroupVariable.MyRenamedChild");

    REQUIRE(event.GetActions()[2].GetParameter(1).GetPlainString() ==
            "MyGroupVariable.MyRenamedChild");
    REQUIRE(event.GetActions()[2].GetParameter(3).GetPlainString() ==
            "OtherObject.MyGroupVariable.MyRenamedChild");
  }

  SECTION("Can rename a group variable without effect on object outside of the group") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    auto &scene = project.InsertNewLayout("Scene", 0);
    auto &object = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "Object", 0);
    object.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &outsideObject = scene.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "OutsideObject", 0);
    outsideObject.GetVariables().InsertNew("MyGroupVariable").SetValue(123);
    auto &group = scene.GetObjects().GetObjectGroups().InsertNew("Group");
    group.AddObject("Object");

    gd::StandardEvent &event =
        dynamic_cast<gd::StandardEvent &>(scene.GetEvents().InsertNewEvent(
            project, "BuiltinCommonInstructions::Standard"));
    {
      gd::Instruction action;
      action.SetType("SetNumberObjectVariable");
      action.SetParametersCount(4);
      action.SetParameter(0, gd::Expression("OutsideObject"));
      action.SetParameter(1, gd::Expression("MyGroupVariable"));
      action.SetParameter(2, gd::Expression("="));
      action.SetParameter(3, gd::Expression("OutsideObject.MyGroupVariable"));
      event.GetActions().Insert(action);
    }

    auto projectScopedContainers = gd::ProjectScopedContainers::
        MakeNewProjectScopedContainersForProjectAndLayout(project, scene);
    gd::VariablesContainer groupVariables =
        gd::ObjectRefactorer::MergeVariableContainers(
            projectScopedContainers.GetObjectsContainersList(), group);

    REQUIRE(groupVariables.Has("MyGroupVariable"));
    REQUIRE(groupVariables.Get("MyGroupVariable").GetValue() == 123);

    // Do the changes and launch the refactoring.
    groupVariables.ResetPersistentUuid();
    gd::SerializerElement originalSerializedVariables;
    groupVariables.SerializeTo(originalSerializedVariables);

    groupVariables.Rename("MyGroupVariable", "MyRenamedGroupVariable");
    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, groupVariables);

    REQUIRE(changeset.oldToNewVariableNames.size() == 1);

    gd::WholeProjectRefactorer::ApplyRefactoringForGroupVariablesContainer(
        project, project.GetObjects(), scene.GetObjects(),
        scene.GetInitialInstances(), groupVariables, group, changeset,
        originalSerializedVariables);

    REQUIRE(event.GetActions()[0].GetParameter(1).GetPlainString() ==
            "MyGroupVariable");
    REQUIRE(event.GetActions()[0].GetParameter(3).GetPlainString() ==
            "OutsideObject.MyGroupVariable");
  }

  SECTION("No change with missing variable UUIDs") {
    gd::VariablesContainer variables;
    variables.InsertNew("SlotID", 0).SetValue(1);
    variables.InsertNew("Cooldown", 1).SetValue(2);

    // Simulate old projects where variables can be missing UUIDs,
    // or a bug in the editor that would wipe out UUIDs.
    variables.ClearPersistentUuid();

    gd::SerializerElement originalSerializedVariables;
    variables.SerializeTo(originalSerializedVariables);

    gd::VariablesContainer editedVariables;
    editedVariables.UnserializeFrom(originalSerializedVariables);

    auto changeset =
        gd::WholeProjectRefactorer::ComputeChangesetForVariablesContainer(
            originalSerializedVariables, editedVariables);

    // Debug output if needed:
    // for (const auto &addedVariableName : changeset.addedVariableNames) {
    //     std::cout << "Added variable: " << addedVariableName << std::endl;
    // }

    REQUIRE(changeset.addedVariableNames.count("Cooldown") == 1);
    REQUIRE(changeset.addedVariableNames.count("SlotID") == 1);
    REQUIRE(changeset.removedVariableNames.empty());
    REQUIRE(changeset.oldToNewVariableNames.empty());
    REQUIRE(changeset.typeChangedVariableNames.empty());
    REQUIRE(changeset.valueChangedVariableNames.empty());
    REQUIRE(changeset.modifiedVariables.empty());
  }
}
