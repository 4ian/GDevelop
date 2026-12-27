/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/Events/Parsers/ExpressionParser2.h"

#include "DummyPlatform.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/Extensions/PlatformExtension.h"
#include "GDCore/IDE/Events/ExpressionValidator.h"
#include "GDCore/IDE/Events/ExpressionTypeFinder.h"
#include "GDCore/IDE/Events/ExpressionVariableOwnerFinder.h"
#include "GDCore/IDE/Events/ExpressionVariablePathFinder.h"
#include "GDCore/Project/Layout.h"
#include "GDCore/Project/Project.h"
#include "GDCore/Project/ProjectScopedContainers.h"
#include "GDCore/Project/PropertiesContainer.h"
#include "catch.hpp"

void RequireNoError(gd::ExpressionValidator &validator) {
  if (validator.GetFatalErrors().size() > 0) {
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "");
  }
  if (validator.GetAllErrors().size() > 0) {
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() == "");
  }
  REQUIRE(validator.GetAllErrors().size() == 0);
  REQUIRE(validator.GetFatalErrors().size() == 0);
}

void RequireNoFatalError(gd::ExpressionValidator &validator) {
  if (validator.GetFatalErrors().size() > 0) {
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "");
  }
  REQUIRE(validator.GetFatalErrors().size() == 0);
}

void RequireFatalErrorsCount(gd::ExpressionValidator &validator,
                             size_t errorCount) {
  if (validator.GetFatalErrors().size() > errorCount) {
    REQUIRE(validator.GetFatalErrors()[errorCount]->GetMessage() ==
            "No more than " + gd::String::From(errorCount) + " errors");
  }
  REQUIRE(validator.GetFatalErrors().size() == errorCount);
}

void RequireAllErrorsCount(gd::ExpressionValidator &validator,
                           size_t errorCount) {
  if (validator.GetAllErrors().size() > errorCount) {
    REQUIRE(validator.GetAllErrors()[errorCount]->GetMessage() ==
            "No more than " + gd::String::From(errorCount) + " errors");
  }
  REQUIRE(validator.GetAllErrors().size() == errorCount);
}

TEST_CASE("ExpressionParser2", "[common][events]") {
  gd::Project project;
  gd::Platform platform;
  SetupProjectWithDummyPlatform(project, platform);
  project.GetVariables().InsertNew("MyProjectVariable");

  auto &layout1 = project.InsertNewLayout("Layout1", 0);
  layout1.GetVariables().InsertNew("MySceneVariable");
  layout1.GetVariables().InsertNew("MySceneVariable2");
  layout1.GetVariables().InsertNew("MySceneStructureVariable").GetChild("MyChild");
  layout1.GetVariables().Get("MySceneStructureVariable").GetChild("MyChildStructure").GetChild("MyChild");
  layout1.GetVariables().Get("MySceneStructureVariable").GetChild("MyChildStructure").GetChild("MyChildStructure2").GetChild("MyChild");
  layout1.GetVariables().InsertNew("MySceneStructureVariable2").GetChild("MyChild");
  layout1.GetVariables().InsertNew("MySceneNumberVariable").SetValue(123);
  layout1.GetVariables().InsertNew("MySceneStringVariable").SetString("Test");
  layout1.GetVariables().InsertNew("MySceneBooleanVariable").SetBool(true);

  // Create an instance of BuiltinObject.
  // This is not possible in practice.
  auto &myObject =
      layout1.GetObjects().InsertNewObject(project, "", "MyObject", 0);
  myObject.AddNewBehavior(project, "MyExtension::MyBehavior", "MyBehavior");
  myObject.GetVariables().InsertNew("MyObjectVariable");
  myObject.GetVariables().InsertNew("MyObjectStructureVariable").GetChild("MyChild");
  myObject.GetVariables().Get("MyObjectStructureVariable").GetChild("MyChildStructure").GetChild("MyChild");
  myObject.GetVariables().Get("MyObjectStructureVariable").GetChild("MyChildStructure").GetChild("MyChildStructure2").GetChild("MyChild");

  auto &myGroup =
      layout1.GetObjects().GetObjectGroups().InsertNew("MyGroup");
  myGroup.AddObject(myObject.GetName());

  layout1.GetObjects().GetObjectGroups().InsertNew("EmptyGroup");

  auto &mySpriteObject = layout1.GetObjects().InsertNewObject(
      project, "MyExtension::Sprite", "MySpriteObject", 1);
  mySpriteObject.GetVariables().InsertNew("MyObjectVariable");
  mySpriteObject.GetVariables().InsertNew("MyObjectStructureVariable").GetChild("MyChild");
  mySpriteObject.GetVariables().Get("MyObjectStructureVariable").GetChild("MyChildStructure").GetChild("MyChild");
  mySpriteObject.GetVariables().Get("MyObjectStructureVariable").GetChild("MyChildStructure").GetChild("MyChildStructure2").GetChild("MyChild");
  mySpriteObject.GetVariables().InsertNew("MyVariable");
  mySpriteObject.GetVariables().InsertNew("MyVariable2");
  mySpriteObject.GetVariables().InsertNew("MyVariable3");
  mySpriteObject.GetVariables().InsertNew("MyNumberVariable").SetValue(123);
  mySpriteObject.GetVariables().InsertNew("MyStringVariable").SetString("Test");
  // A variable with the same name as the object.
  mySpriteObject.GetVariables().InsertNew("MySpriteObject");
  auto &mySpriteObject2 = layout1.GetObjects().InsertNewObject(
      project, "MyExtension::Sprite", "MySpriteObject2", 1);
  mySpriteObject2.GetVariables().InsertNew("MyVariable", 0);
  mySpriteObject2.GetVariables().InsertNew("MyVariable2", 1);
  layout1.GetObjects().InsertNewObject(
      project, "MyExtension::FakeObjectWithDefaultBehavior",
      "FakeObjectWithDefaultBehavior", 2);

  auto &mySpriteGroup =
      layout1.GetObjects().GetObjectGroups().InsertNew(
          "MySpriteObjects", 0);
  mySpriteGroup.AddObject("MySpriteObject");
  mySpriteGroup.AddObject("MySpriteObject2");

  gd::ExpressionParser2 parser;

  auto projectScopedContainers = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
  auto & objectsContainersList = projectScopedContainers.GetObjectsContainersList();

  SECTION("Empty expression") {
    SECTION("of type string") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);
      auto &emptyNode = dynamic_cast<gd::EmptyNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "string", emptyNode);
      REQUIRE(type == "string");
      REQUIRE(emptyNode.text == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a text (between quotes) or a valid expression call.");
    }
    SECTION("of type number") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);
      auto &emptyNode = dynamic_cast<gd::EmptyNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", emptyNode);
      REQUIRE(type == "number");
      REQUIRE(emptyNode.text == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number or a valid expression call.");
    }
    SECTION("of type object") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);
      auto &emptyNode = dynamic_cast<gd::EmptyNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "object", emptyNode);
      REQUIRE(type == "object");
      REQUIRE(emptyNode.text == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a valid object name.");
    }
  }
  SECTION("Expression with only a space") {
    SECTION("of type string") {
      auto node = parser.ParseExpression(" ");
      REQUIRE(node != nullptr);
      auto &emptyNode = dynamic_cast<gd::EmptyNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "string", emptyNode);
      REQUIRE(type == "string");
      REQUIRE(emptyNode.text == "");
    }
    SECTION("of type number") {
      auto node = parser.ParseExpression(" ");
      REQUIRE(node != nullptr);
      auto &emptyNode = dynamic_cast<gd::EmptyNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", emptyNode);
      REQUIRE(type == "number");
      REQUIRE(emptyNode.text == "");
    }
    SECTION("of type object") {
      auto node = parser.ParseExpression(" ");
      REQUIRE(node != nullptr);
      auto &emptyNode = dynamic_cast<gd::EmptyNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "object", emptyNode);
      REQUIRE(type == "object");
      REQUIRE(emptyNode.text == "");
    }
  }

  SECTION("Valid texts") {
    {
      auto node = parser.ParseExpression("\"hello world\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "hello world");
    }
    {
      auto node = parser.ParseExpression("\"\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "");
    }
    {
      auto node = parser.ParseExpression("\"hello \\\"world\\\"\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "hello \"world\"");
    }

    {
      auto node = parser.ParseExpression("\"\\\\\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "\\");
    }
    {
      auto node =
          parser.ParseExpression("\"hello \\\\\\\"world\\\"\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "hello \\\"world\"");
    }
  }

  SECTION("Unicode / multi-byte character edge cases") {
    // gd::String is UTF-8 but indexes by codepoint, and the parser works on a
    // UTF-32 copy of the expression. These tests make sure parsing and (most
    // importantly) node locations are computed in codepoints, not bytes, even
    // for 2, 3 and 4-byte UTF-8 characters.
    SECTION("Text content is preserved for multi-byte characters") {
      auto node = parser.ParseExpression("\"héllo wörld\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "héllo wörld");
    }
    SECTION("Text node location is counted in codepoints (2-byte chars)") {
      // "héllo" is 5 codepoints (é is 2 bytes in UTF-8). With the surrounding
      // quotes the whole literal is 7 codepoints (but 8 bytes).
      auto node = parser.ParseExpression("\"héllo\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "héllo");
      REQUIRE(textNode.location.GetStartPosition() == 0);
      REQUIRE(textNode.location.GetEndPosition() == 7);
    }
    SECTION("Text node location is counted in codepoints (4-byte emoji)") {
      // "a😀b" is 3 codepoints (😀 is 4 bytes in UTF-8). With the quotes the
      // whole literal is 5 codepoints (but 8 bytes).
      auto node = parser.ParseExpression("\"a😀b\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "a😀b");
      REQUIRE(textNode.location.GetStartPosition() == 0);
      REQUIRE(textNode.location.GetEndPosition() == 5);
    }
    SECTION("Locations stay correct across an operator after multi-byte text") {
      // Indices (codepoints): 0:" 1:c 2:a 3:f 4:é 5:" 6:space 7:+ 8:space 9:"
      // 10:t 11:h 12:é 13:"
      auto node = parser.ParseExpression("\"café\" + \"thé\"");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      auto &leftTextNode =
          dynamic_cast<gd::TextNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftTextNode.text == "café");
      REQUIRE(leftTextNode.location.GetStartPosition() == 0);
      REQUIRE(leftTextNode.location.GetEndPosition() == 6);
      auto &rightTextNode =
          dynamic_cast<gd::TextNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightTextNode.text == "thé");
      REQUIRE(rightTextNode.location.GetStartPosition() == 9);
      REQUIRE(rightTextNode.location.GetEndPosition() == 14);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("Identifiers can contain multi-byte characters") {
      // "Ünïçá" is 5 codepoints (each accented letter is 2 bytes in UTF-8).
      auto node = parser.ParseExpression("Ünïçá");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "Ünïçá");
      REQUIRE(identifierNode.identifierNameLocation.GetStartPosition() == 0);
      REQUIRE(identifierNode.identifierNameLocation.GetEndPosition() == 5);
    }
    SECTION("Namespace separator and parameters resolve after multi-byte text") {
      // A multi-byte parameter must not shift the codepoint positions of the
      // tokens that come after it (closing quote at 42, closing parenthesis at
      // 43 - which would be 43 and 44 if positions were counted in bytes).
      auto node = parser.ParseExpression(
          "MyExtension::GetNumberWith2Params(5, \"café\")");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "MyExtension::GetNumberWith2Params");
      REQUIRE(functionNode.parameters.size() == 2);
      auto &secondArg =
          dynamic_cast<gd::TextNode &>(*functionNode.parameters[1]);
      REQUIRE(secondArg.text == "café");
      REQUIRE(secondArg.location.GetStartPosition() == 37);
      REQUIRE(secondArg.location.GetEndPosition() == 43);
      REQUIRE(functionNode.closingParenthesisLocation.GetStartPosition() == 43);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("Escaped quotes around multi-byte text") {
      auto node = parser.ParseExpression("\"süper \\\"café\\\" ☕\"");
      REQUIRE(node != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*node);
      REQUIRE(textNode.text == "süper \"café\" ☕");
    }
    SECTION("Parser can be reused after a multi-byte expression (no stale state)") {
      // Parse a long multi-byte expression first...
      auto longNode =
          parser.ParseExpression("\"héllo 😀 wörld ☕ café\"");
      REQUIRE(longNode != nullptr);
      REQUIRE(dynamic_cast<gd::TextNode &>(*longNode).text ==
              "héllo 😀 wörld ☕ café");

      // ...then a short one with the same parser: the result must reflect only
      // the new (shorter) input, with no leftover state from the previous one.
      auto shortNode = parser.ParseExpression("1");
      REQUIRE(shortNode != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*shortNode);
      REQUIRE(numberNode.number == "1");
      REQUIRE(numberNode.location.GetStartPosition() == 0);
      REQUIRE(numberNode.location.GetEndPosition() == 1);

      auto emptyNode = parser.ParseExpression("");
      REQUIRE(emptyNode != nullptr);
      REQUIRE(dynamic_cast<gd::EmptyNode &>(*emptyNode).text == "");
    }
  }

  SECTION("Invalid texts") {
    {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(
          validator.GetFatalErrors()[0]->GetMessage() ==
          "You must enter a text (between quotes) or a valid expression call.");
    }
    {
      auto node = parser.ParseExpression("abcd");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must wrap your text inside double quotes (example: \"Hello "
              "world\").");
    }
    {
      auto node = parser.ParseExpression("abcd[0]");
      REQUIRE(node != nullptr);

      // Also check that if we try to find the last parent of node, it is not defined.
      auto lastParentOfNode = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, *node);
      REQUIRE(lastParentOfNode.parentVariable == nullptr);
      REQUIRE(lastParentOfNode.parentVariablesContainer == nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "No object, variable or property with this name found.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("abcd[0].efg");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "No object, variable or property with this name found.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("abcd.efg.hij");
      REQUIRE(node != nullptr);

      // Also check that if we try to find the last parent of node, it is not defined.
      auto lastParentOfNode = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, *node);
      REQUIRE(lastParentOfNode.parentVariable == nullptr);
      REQUIRE(lastParentOfNode.parentVariablesContainer == nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "No object, variable or property with this name found.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      // It could be an object function call, so the error is more generic.
      auto node = parser.ParseExpression("abcd.efg");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must wrap your text inside double quotes (example: \"Hello "
              "world\").");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
    }
    {
      auto node = parser.ParseExpression("abcd efgh");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must wrap your text inside double quotes (example: \"Hello "
              "world\").");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 9);
    }
    {
      auto node = parser.ParseExpression("abcd + efgh");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must wrap your text inside double quotes (example: \"Hello "
              "world\").");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "You must wrap your text inside double quotes (example: \"Hello "
              "world\").");
    }

    {
      auto node = parser.ParseExpression("\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "A text must end with a double quote (\"). Add a double quote to "
              "terminate the text.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 1);
    }
    {
      auto node = parser.ParseExpression("\"hello world");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "A text must end with a double quote (\"). Add a double quote to "
              "terminate the text.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 12);
    }
    {
      auto node = parser.ParseExpression("\"\"\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      REQUIRE(validator.GetFatalErrors().size() == 3);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "More than one term was found. Verify that your expression is "
              "properly written.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "You must add the operator + between texts or expressions. For "
              "example: \"Your name: \" + VariableString(PlayerName).");
      REQUIRE(validator.GetFatalErrors()[1]->GetStartPosition() == 2);
      REQUIRE(validator.GetFatalErrors()[2]->GetMessage() ==
              "A text must end with a double quote (\"). Add a double quote to "
              "terminate the text.");
    }
  }

  SECTION("Unterminated expressions/extra characters") {
    {
      auto node = parser.ParseExpression("\"hello\",");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      REQUIRE(validator.GetFatalErrors().size() == 3);

      // TODO Find a way to remove these 2 extra errors.
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must add the operator + between texts or expressions. For "
              "example: \"Your name: \" + VariableString(PlayerName).");
      REQUIRE(validator.GetFatalErrors()[2]->GetMessage() ==
              "You must enter a text (between quotes) or a valid expression call.");

      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "The expression has extra character at the end that should be "
              "removed (or completed if your expression is not finished).");
    }
    {
      auto node = parser.ParseExpression("\"hello\"]");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      REQUIRE(validator.GetFatalErrors().size() == 3);

      // TODO Find a way to remove these 2 extra errors.
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must add the operator + between texts or expressions. For "
              "example: \"Your name: \" + VariableString(PlayerName).");
      REQUIRE(validator.GetFatalErrors()[2]->GetMessage() ==
              "You must enter a text (between quotes) or a valid expression call.");

      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "The expression has extra character at the end that should be "
              "removed (or completed if your expression is not finished).");
    }
    {
      auto node = parser.ParseExpression("Idontexist(\"hello\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The list of parameters is not terminated. Add a closing "
              "parenthesis to end the parameters.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "Cannot find an expression with this name: Idontexist\n"
              "Double check that you've not made any typo in the name.");
    }
    {
      auto node = parser.ParseExpression("🅸🅳🅾🅽🆃🅴🆇🅸🆂🆃😄(\"hello\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The list of parameters is not terminated. Add a closing "
              "parenthesis to end the parameters.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "Cannot find an expression with this name: 🅸🅳🅾🅽🆃🅴🆇🅸🆂🆃😄\n"
              "Double check that you've not made any typo in the name.");
    }
    {
      auto node = parser.ParseExpression("=\"test\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(
          validator.GetFatalErrors()[0]->GetMessage() ==
          "You must enter a text (between quotes) or a valid expression call.");
    }
  }

  SECTION("Invalid parenthesis") {
    {
      auto node = parser.ParseExpression("((\"hello\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Missing a closing parenthesis. Add a closing parenthesis for "
              "each opening parenthesis.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "Missing a closing parenthesis. Add a closing parenthesis for "
              "each opening parenthesis.");
    }
    {
      auto node = parser.ParseExpression("MyObject.MyFunction)");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      REQUIRE(validator.GetFatalErrors().size() == 4);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "This variable does not exist on this object or group.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "You must add the operator + between texts or expressions. "
              "For example: \"Your name: \" + VariableString(PlayerName).");
      REQUIRE(validator.GetFatalErrors()[2]->GetMessage() ==
              "The expression has extra character at the end that should be "
              "removed (or completed if your expression is not finished).");
      REQUIRE(validator.GetFatalErrors()[3]->GetMessage() ==
              "You must enter a text (between quotes) or a valid expression call.");
    }
  }

  SECTION("Invalid text operators") {
    {
      auto node = parser.ParseExpression("\"Hello \" - \"World\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You've used an operator that is not supported. Only + can be "
              "used to concatenate texts.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 9);
    }
  }

  SECTION("Valid numbers") {
    {
      auto node = parser.ParseExpression("123");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "123");
    }
    {
      auto node = parser.ParseExpression("0");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "0");
    }
    {
      auto node = parser.ParseExpression("3.14159");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "3.14159");
    }
    {
      auto node = parser.ParseExpression(".14159");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "0.14159");
    }
    {
      auto node = parser.ParseExpression("3.");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "3.");
    }
    {
      auto node = parser.ParseExpression("0.");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "0.");
    }
  }

  SECTION("valid operators") {
    {
      auto node = parser.ParseExpression("123 + 456");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", operatorNode);
      REQUIRE(operatorNode.op == '+');
      REQUIRE(type == "number");
      auto &leftNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftNumberNode.number == "123");
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightNumberNode.number == "456");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("\"abc\" + \"def\"");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "string", operatorNode);
      REQUIRE(operatorNode.op == '+');
      REQUIRE(type == "string");
      auto &leftTextNode =
          dynamic_cast<gd::TextNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftTextNode.text == "abc");
      auto &rightTextNode =
          dynamic_cast<gd::TextNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightTextNode.text == "def");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("valid operators ('number|string' type)") {
    {
      auto node = parser.ParseExpression("123 + 456");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", operatorNode);
      REQUIRE(operatorNode.op == '+');
      REQUIRE(type == "number");
      auto &leftNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftNumberNode.number == "123");
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightNumberNode.number == "456");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("-123-456");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", operatorNode);
      REQUIRE(operatorNode.op == '-');
      REQUIRE(type == "number");
      auto &leftNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftNumberNode.number == "-123");
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightNumberNode.number == "456");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("\"abc\" + \"def\"");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", operatorNode);
      REQUIRE(operatorNode.op == '+');
      REQUIRE(type == "string");
      auto &leftTextNode =
          dynamic_cast<gd::TextNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftTextNode.text == "abc");
      auto &rightTextNode =
          dynamic_cast<gd::TextNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightTextNode.text == "def");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("valid unary operators") {
    {
      auto node = parser.ParseExpression("-123");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", numberNode);
      REQUIRE(type == "number");
      REQUIRE(numberNode.number == "-123");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("- 123");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", unaryOperatorNode);
      REQUIRE(unaryOperatorNode.op == '-');
      REQUIRE(type == "number");
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*unaryOperatorNode.factor);
      REQUIRE(numberNode.number == "123");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("+123");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", unaryOperatorNode);
      REQUIRE(unaryOperatorNode.op == '+');
      REQUIRE(type == "number");
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*unaryOperatorNode.factor);
      REQUIRE(numberNode.number == "123");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("-123.2");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", numberNode);
      REQUIRE(type == "number");
      REQUIRE(numberNode.number == "-123.2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("- 123.2");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", unaryOperatorNode);
      REQUIRE(unaryOperatorNode.op == '-');
      REQUIRE(type == "number");
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*unaryOperatorNode.factor);
      REQUIRE(numberNode.number == "123.2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }
  SECTION("valid unary operators ('number|string' type)") {
    {
      auto node = parser.ParseExpression("-123");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", numberNode);
      REQUIRE(type == "number");
      REQUIRE(numberNode.number == "-123");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("+123");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", unaryOperatorNode);
      REQUIRE(unaryOperatorNode.op == '+');
      REQUIRE(type == "number");
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*unaryOperatorNode.factor);
      REQUIRE(numberNode.number == "123");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("-123.2");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", numberNode);
      REQUIRE(type == "number");
      REQUIRE(numberNode.number == "-123.2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Negative numbers (edge cases)") {
    // A negative number with a leading dot is normalized like a positive one.
    {
      auto node = parser.ParseExpression("-.5");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "-0.5");
      REQUIRE(numberNode.location.GetStartPosition() == 0);
      REQUIRE(numberNode.location.GetEndPosition() == 3);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // A negative number with a trailing dot is allowed.
    {
      auto node = parser.ParseExpression("-3.");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "-3.");
      REQUIRE(numberNode.location.GetStartPosition() == 0);
      REQUIRE(numberNode.location.GetEndPosition() == 3);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // Leading zeros are stripped but the minus sign is kept.
    {
      auto node = parser.ParseExpression("-007");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "-7");
      REQUIRE(numberNode.location.GetStartPosition() == 0);
      REQUIRE(numberNode.location.GetEndPosition() == 4);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // Negative zero is preserved.
    {
      auto node = parser.ParseExpression("-0");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "-0");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // Leading whitespace before a negative number does not break it.
    {
      auto node = parser.ParseExpression("   -123");
      REQUIRE(node != nullptr);
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
      REQUIRE(numberNode.number == "-123");
      // The minus sign position becomes the location start.
      REQUIRE(numberNode.location.GetStartPosition() == 3);
      REQUIRE(numberNode.location.GetEndPosition() == 7);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // A `+` is never treated as a number sign: `+123` stays a unary operator
    // applied to NumberNode("123").
    {
      auto node = parser.ParseExpression("+123");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      REQUIRE(unaryOperatorNode.op == '+');
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*unaryOperatorNode.factor);
      REQUIRE(numberNode.number == "123");
    }
  }

  SECTION("Negative numbers in binary operations") {
    // `2*-3` becomes 2 * NumberNode("-3"): the unary minus is folded into the
    // number, but the `*` remains a real binary operator.
    {
      auto node = parser.ParseExpression("2*-3");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      REQUIRE(operatorNode.op == '*');
      auto &leftNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftNumberNode.number == "2");
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightNumberNode.number == "-3");
      // Location of the negative number should cover the minus.
      REQUIRE(rightNumberNode.location.GetStartPosition() == 2);
      REQUIRE(rightNumberNode.location.GetEndPosition() == 4);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `2/-3`
    {
      auto node = parser.ParseExpression("2/-3");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      REQUIRE(operatorNode.op == '/');
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightNumberNode.number == "-3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `1+-2` parses cleanly into NumberNode("1") + NumberNode("-2").
    {
      auto node = parser.ParseExpression("1+-2");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      REQUIRE(operatorNode.op == '+');
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightNumberNode.number == "-2");
      REQUIRE(rightNumberNode.location.GetStartPosition() == 2);
      REQUIRE(rightNumberNode.location.GetEndPosition() == 4);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `1--2` (subtract a negative literal) parses to a binary `-` whose right
    // hand side is the literal -2 (not a unary minus on 2).
    {
      auto node = parser.ParseExpression("1--2");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      REQUIRE(operatorNode.op == '-');
      auto &leftNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftNumberNode.number == "1");
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightNumberNode.number == "-2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `-1 + 2`: the negative literal is the left hand side of `+`.
    {
      auto node = parser.ParseExpression("-1 + 2");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      REQUIRE(operatorNode.op == '+');
      auto &leftNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftNumberNode.number == "-1");
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      REQUIRE(rightNumberNode.number == "2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // Multiplicative precedence: `-2*3 + 1` → ((-2) * 3) + 1.
    {
      auto node = parser.ParseExpression("-2*3 + 1");
      REQUIRE(node != nullptr);
      auto &plusNode = dynamic_cast<gd::OperatorNode &>(*node);
      REQUIRE(plusNode.op == '+');
      auto &mulNode = dynamic_cast<gd::OperatorNode &>(*plusNode.leftHandSide);
      REQUIRE(mulNode.op == '*');
      auto &mulLeft = dynamic_cast<gd::NumberNode &>(*mulNode.leftHandSide);
      REQUIRE(mulLeft.number == "-2");
      auto &mulRight = dynamic_cast<gd::NumberNode &>(*mulNode.rightHandSide);
      REQUIRE(mulRight.number == "3");
      auto &plusRight = dynamic_cast<gd::NumberNode &>(*plusNode.rightHandSide);
      REQUIRE(plusRight.number == "1");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // Whitespace around `-` keeps it a binary subtract. Ensure `2 - 3` is
    // not collapsed into `2` followed by NumberNode("-3").
    {
      auto node = parser.ParseExpression("2 - 3");
      REQUIRE(node != nullptr);
      auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
      REQUIRE(operatorNode.op == '-');
      auto &leftNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.leftHandSide);
      REQUIRE(leftNumberNode.number == "2");
      auto &rightNumberNode =
          dynamic_cast<gd::NumberNode &>(*operatorNode.rightHandSide);
      // The right operand is the positive literal 3.
      REQUIRE(rightNumberNode.number == "3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Negative numbers with parenthesis") {
    // `(-3)` → SubExpression(NumberNode("-3")).
    {
      auto node = parser.ParseExpression("(-3)");
      REQUIRE(node != nullptr);
      auto &subExpression = dynamic_cast<gd::SubExpressionNode &>(*node);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*subExpression.expression);
      REQUIRE(numberNode.number == "-3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `-(3)` is *not* a negative literal: the `(` is not a digit so the parser
    // takes the unary-operator path and wraps a SubExpression.
    {
      auto node = parser.ParseExpression("-(3)");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      REQUIRE(unaryOperatorNode.op == '-');
      auto &subExpression =
          dynamic_cast<gd::SubExpressionNode &>(*unaryOperatorNode.factor);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*subExpression.expression);
      REQUIRE(numberNode.number == "3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `-(-3)` is a unary minus around a sub-expression containing a negative
    // literal.
    {
      auto node = parser.ParseExpression("-(-3)");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      REQUIRE(unaryOperatorNode.op == '-');
      auto &subExpression =
          dynamic_cast<gd::SubExpressionNode &>(*unaryOperatorNode.factor);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*subExpression.expression);
      REQUIRE(numberNode.number == "-3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Stacked unary operators with negative numbers") {
    // `--3` is a unary minus on a NumberNode("-3").
    {
      auto node = parser.ParseExpression("--3");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      REQUIRE(unaryOperatorNode.op == '-');
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*unaryOperatorNode.factor);
      REQUIRE(numberNode.number == "-3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `+-3` is unary `+` around NumberNode("-3").
    {
      auto node = parser.ParseExpression("+-3");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      REQUIRE(unaryOperatorNode.op == '+');
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*unaryOperatorNode.factor);
      REQUIRE(numberNode.number == "-3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `-+3` is unary `-` around a unary `+` around NumberNode("3") (the `+` is
    // never folded into the literal).
    {
      auto node = parser.ParseExpression("-+3");
      REQUIRE(node != nullptr);
      auto &outerUnary = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      REQUIRE(outerUnary.op == '-');
      auto &innerUnary =
          dynamic_cast<gd::UnaryOperatorNode &>(*outerUnary.factor);
      REQUIRE(innerUnary.op == '+');
      auto &numberNode = dynamic_cast<gd::NumberNode &>(*innerUnary.factor);
      REQUIRE(numberNode.number == "3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Unary minus on non-numbers stays a unary operator") {
    // `-MyExtension::GetNumber()`: the `-` is not followed by a digit, so it
    // must stay a unary operator.
    {
      auto node = parser.ParseExpression("-MyExtension::GetNumber()");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      REQUIRE(unaryOperatorNode.op == '-');
      auto &functionNode =
          dynamic_cast<gd::FunctionCallNode &>(*unaryOperatorNode.factor);
      REQUIRE(functionNode.functionName == "MyExtension::GetNumber");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    // `-(123)`: `-` followed by an opening parenthesis is also a unary
    // operator (the `(` is not a number first char).
    {
      auto node = parser.ParseExpression("-(123)");
      REQUIRE(node != nullptr);
      auto &unaryOperatorNode = dynamic_cast<gd::UnaryOperatorNode &>(*node);
      REQUIRE(unaryOperatorNode.op == '-');
      auto &subExpression =
          dynamic_cast<gd::SubExpressionNode &>(*unaryOperatorNode.factor);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*subExpression.expression);
      REQUIRE(numberNode.number == "123");
    }
  }

  SECTION("Negative numbers as function arguments") {
    auto node = parser.ParseExpression(
        "MyExtension::GetNumberWith3Params(-1, \"hello\", -2.5)");
    REQUIRE(node != nullptr);
    auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
    REQUIRE(functionNode.parameters.size() == 3);
    auto &firstArg =
        dynamic_cast<gd::NumberNode &>(*functionNode.parameters[0]);
    REQUIRE(firstArg.number == "-1");
    auto &thirdArg =
        dynamic_cast<gd::NumberNode &>(*functionNode.parameters[2]);
    REQUIRE(thirdArg.number == "-2.5");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Negative number in a string-only context is rejected") {
    auto node = parser.ParseExpression("-123");
    REQUIRE(node != nullptr);

    gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You entered a number, but a text was expected (in quotes).");
    // The error should report the position of the literal, including the
    // minus sign.
    REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 4);
  }

  SECTION("Invalid unary operators") {
    {
      auto node = parser.ParseExpression("*123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number or a valid expression call.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("-\"hello\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You've used an operator that is not supported. Only + can be "
              "used to concatenate texts, and must be placed between two texts "
              "(or expressions).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("+-\"hello\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You've used an operator that is not supported. Only + can be "
              "used to concatenate texts, and must be placed between two texts "
              "(or expressions).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 1);
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "You've used an operator that is not supported. Only + can be "
              "used to concatenate texts, and must be placed between two texts "
              "(or expressions).");
      REQUIRE(validator.GetFatalErrors()[1]->GetStartPosition() == 0);
    }
  }

  SECTION("Invalid numbers") {
    {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number or a valid expression call.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("abcd");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("ab😊d");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("abcd[0]");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "No object, variable or property with this name found.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("abcd.efg.hij");
      REQUIRE(node != nullptr);

      // Also check that if we try to find the last parent of node, it is not defined.
      auto lastParentOfNode = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, *node);
      REQUIRE(lastParentOfNode.parentVariable == nullptr);
      REQUIRE(lastParentOfNode.parentVariablesContainer == nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "No object, variable or property with this name found.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      // It could be an object function call, so the error is more generic.
      auto node = parser.ParseExpression("abcd.efg");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
    }
    {
      auto node = parser.ParseExpression("\"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 13);
    }
    {
      auto node = parser.ParseExpression("123 456");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "More than one term was found. Verify that your expression is "
          "properly written.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "No operator found. Did you forget to enter an operator (like +, "
              "-, * or /) between numbers or expressions?");
      REQUIRE(validator.GetFatalErrors()[1]->GetStartPosition() == 4);
    }
    {
      auto node = parser.ParseExpression("3..14");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "More than one term was found. Verify that your expression is "
          "properly written.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "No operator found. Did you forget to enter an operator (like +, "
              "-, * or /) between numbers or expressions?");
      REQUIRE(validator.GetFatalErrors()[1]->GetStartPosition() == 2);
    }
    {
      auto node = parser.ParseExpression(".");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "A number was expected. You must enter a number here.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 1);
    }
  }

  SECTION("Invalid number operators") {
    {
      auto node = parser.ParseExpression("123 % 456");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      REQUIRE(validator.GetFatalErrors().size() != 0);
    }
    {
      auto node = parser.ParseExpression("123 ? 456");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      REQUIRE(validator.GetFatalErrors().size() != 0);
    }
    {
      auto node = parser.ParseExpression("1//2");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number or a valid expression call.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 2);
    }
  }

  SECTION("Numbers and texts mismatches") {
    {
      auto node = parser.ParseExpression("123 + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 6);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 19);
    }
    {
      auto node = parser.ParseExpression("\"hello world\" + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 16);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 19);
    }
  }
  SECTION("Numbers and texts mismatches ('number|string' type)") {
    {
      auto node =
          parser.ParseExpression("123 + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 6);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 19);
    }
    {
      auto node =
          parser.ParseExpression("\"hello world\" + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 16);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 19);
    }
  }
  SECTION("Numbers and texts mismatches ('number|string' type, with a known variable type first)") {
    {
      auto node =
          parser.ParseExpression("MySceneNumberVariable + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 24);
    }
    {
      auto node =
          parser.ParseExpression("MySceneStringVariable + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 24);
    }
    {
      auto node =
          parser.ParseExpression("MySceneNumberVariable + MySceneBooleanVariable + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 49);
    }
    {
      auto node =
          parser.ParseExpression("MySceneStringVariable + MySceneBooleanVariable + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 49);
    }
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyNumberVariable + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
    }
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyStringVariable + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
    }
  }
  SECTION("Numbers and texts mismatches ('number|string' type, with a parameter first)") {
    gd::ParameterMetadataContainer parameters;
    parameters.InsertNewParameter("MyNumberParameter", 0).SetType("number");
    parameters.InsertNewParameter("MyStringParameter", 1).SetType("string");
    parameters.InsertNewParameter("MyBooleanParameter", 2).SetType("yesorno");

    auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
    projectScopedContainersWithParameters.AddParameters(parameters);
    {
      auto node =
          parser.ParseExpression("MyNumberParameter + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
    }
    {
      auto node =
          parser.ParseExpression("MyStringParameter + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
    }
    {
      auto node =
          parser.ParseExpression("MyNumberParameter + MyBooleanParameter + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
    }
    {
      auto node =
          parser.ParseExpression("MyStringParameter + MyBooleanParameter + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
    }
  }
  SECTION("Numbers and texts mismatches ('number|string' type, with a property first)") {
    gd::PropertiesContainer propertiesContainer(gd::EventsFunctionsContainer::Extension);

    auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
    projectScopedContainersWithProperties.AddPropertiesContainer(propertiesContainer);

    propertiesContainer.InsertNew("MyNumberProperty").SetType("Number");
    propertiesContainer.InsertNew("MyStringProperty").SetType("String");
    propertiesContainer.InsertNew("MyBooleanProperty").SetType("Boolean");
    {
      auto node =
          parser.ParseExpression("MyNumberProperty + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
    }
    {
      auto node =
          parser.ParseExpression("MyStringProperty + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
    }
    {
      auto node =
          parser.ParseExpression("MyNumberProperty + MyBooleanProperty + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
    }
    {
      auto node =
          parser.ParseExpression("MyStringProperty + MyBooleanProperty + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
    }
  }
  SECTION("Numbers and texts mismatches ('number|string' type, with an unknown variable type first)") {
    {
      auto node = parser.ParseExpression("MySceneBooleanVariable + 123 + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
    }
    {
      auto node = parser.ParseExpression("MySceneBooleanVariable + \"hello world\" + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
    }
    {
      auto node = parser.ParseExpression("MySceneStructureVariable.MyChildStructure.UnknownSubChild + 123 + \"hello world\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
    }
    {
      auto node = parser.ParseExpression("MySceneStructureVariable.MyChildStructure.UnknownSubChild + \"hello world\" + 123");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
    }
  }
  SECTION("Numbers and texts mismatches with parenthesis") {
    {
      auto node =
          parser.ParseExpression("((123)) + (\"hello world\")");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a text, but a number was expected.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 11);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 24);
    }
    {
      auto node =
          parser.ParseExpression("((\"hello world\") + (123))");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 20);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 23);
    }
  }

  SECTION("Valid identifiers") {
    {
      auto node = parser.ParseExpression("HelloWorld1");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "HelloWorld1");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("😅");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "😅");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("中文");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "中文");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireNoError(validator);
    }

    {
      auto node = parser.ParseExpression("Hello World 1");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "Hello World 1");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("Hello World 1 ");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "Hello World 1");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("Hello World 1  ");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "Hello World 1");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Invalid identifiers") {
    SECTION("empty identifiers") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a valid object name.");
    }
    SECTION("with operator") {
      auto node = parser.ParseExpression("Hello + World1");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "object");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used with an object name. "
              "Remove the operator.");
    }
  }

  SECTION("Valid function calls") {
    SECTION("without parameter") {
      auto node = parser.ParseExpression("MyExtension::GetNumber()");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "MyExtension::GetNumber");
      REQUIRE(functionNode.objectName == "");
      REQUIRE(functionNode.behaviorName == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("number and string parameters") {
      auto node = parser.ParseExpression(
          "MyExtension::GetNumberWith2Params(12, \"hello world\")");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "MyExtension::GetNumberWith2Params");
      REQUIRE(functionNode.objectName == "");
      REQUIRE(functionNode.behaviorName == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("3rd optional parameter not set") {
      auto node = parser.ParseExpression(
          "MyExtension::GetNumberWith3Params(12, \"hello world\")");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("3rd optional parameter set") {
      auto node = parser.ParseExpression(
          "MyExtension::GetNumberWith3Params(12, \"hello world\", 34)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("object function call") {
      auto node =
          parser.ParseExpression("MySpriteObject.GetObjectNumber()");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "GetObjectNumber");
      REQUIRE(functionNode.objectName == "MySpriteObject");
      REQUIRE(functionNode.behaviorName == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("object function call on group") {
      auto node =
          parser.ParseExpression("MyGroup.GetFromBaseExpression()");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "GetFromBaseExpression");
      REQUIRE(functionNode.objectName == "MyGroup");
      REQUIRE(functionNode.behaviorName == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("behavior function call") {
      auto node = parser.ParseExpression(
          "MyObject.MyBehavior::GetBehaviorNumberWith1Param(0)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "GetBehaviorNumberWith1Param");
      REQUIRE(functionNode.objectName == "MyObject");
      REQUIRE(functionNode.behaviorName == "MyBehavior");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("behavior function call on group") {
      auto node = parser.ParseExpression(
          "MyGroup.MyBehavior::GetBehaviorNumberWith1Param(0)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "GetBehaviorNumberWith1Param");
      REQUIRE(functionNode.objectName == "MyGroup");
      REQUIRE(functionNode.behaviorName == "MyBehavior");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("identifier parameter") {
      auto node = parser.ParseExpression(
          "WhateverObject.WhateverBehavior::WhateverFunction(1, \"2\", three)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "WhateverFunction");
      REQUIRE(functionNode.objectName == "WhateverObject");
      REQUIRE(functionNode.behaviorName == "WhateverBehavior");
      REQUIRE(functionNode.parameters.size() == 3);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*functionNode.parameters[0]);
      auto &textNode =
          dynamic_cast<gd::TextNode &>(*functionNode.parameters[1]);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);

      REQUIRE(numberNode.number == "1");
      REQUIRE(textNode.text == "2");
      REQUIRE(identifierNode.identifierName == "three");
    }
    SECTION("identifier parameter (unicode)") {
      auto node = parser.ParseExpression(
          "WhateverObject.WhateverBehavior::WhateverFunction(1, \"2\", 😄)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "WhateverFunction");
      REQUIRE(functionNode.objectName == "WhateverObject");
      REQUIRE(functionNode.behaviorName == "WhateverBehavior");
      REQUIRE(functionNode.parameters.size() == 3);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*functionNode.parameters[0]);
      auto &textNode =
          dynamic_cast<gd::TextNode &>(*functionNode.parameters[1]);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);

      REQUIRE(numberNode.number == "1");
      REQUIRE(textNode.text == "2");
      REQUIRE(identifierNode.identifierName == "😄");
    }
    SECTION("unicode for object, behavior and function") {
      auto node = parser.ParseExpression(
          "🧸.🗣️::🔔(1, \"2\", 😄)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "🔔");
      REQUIRE(functionNode.objectName == "🧸");
      REQUIRE(functionNode.behaviorName == "🗣️");
      REQUIRE(functionNode.parameters.size() == 3);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*functionNode.parameters[0]);
      auto &textNode =
          dynamic_cast<gd::TextNode &>(*functionNode.parameters[1]);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);

      REQUIRE(numberNode.number == "1");
      REQUIRE(textNode.text == "2");
      REQUIRE(identifierNode.identifierName == "😄");
    }
  }

  SECTION("Valid scene variables (1 level)") {
    SECTION("in expression") {
      {
        auto node =
            parser.ParseExpression("MySceneVariable");

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
        node->Visit(validator);
        RequireNoError(validator);
      }
      {
        auto node =
            parser.ParseExpression("MySceneVariable + MySceneVariable2");

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
        node->Visit(validator);
        RequireNoError(validator);
      }
    }
    SECTION("in variable parameter") {
      auto node =
          parser.ParseExpression("MySceneVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("in legacy scene variable parameter") {
      auto node =
          parser.ParseExpression("MySceneVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("in object variable parameter") {
      auto node =
          parser.ParseExpression("MyObjectVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "MyObject");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid scene variables (2 levels)") {
    SECTION("in expression") {
      {
        auto node =
            parser.ParseExpression("MySceneStructureVariable.MyChild");

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
        node->Visit(validator);
        RequireNoError(validator);
      }
      {
        auto node =
            parser.ParseExpression("MySceneStructureVariable.MyChild + MySceneStructureVariable2.MyChild");

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
        node->Visit(validator);
        RequireNoError(validator);
      }
    }
    SECTION("in variable parameter") {
      auto node =
          parser.ParseExpression("MySceneStructureVariable.MyChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("in legacy variable parameter") {
      auto node =
          parser.ParseExpression("MySceneStructureVariable.MyChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("in object variable parameter") {
      auto node =
          parser.ParseExpression("MyObjectStructureVariable.MyChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "MyObject");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid scene variables (3 levels)") {
    SECTION("in expression") {
      auto node =
          parser.ParseExpression("MySceneStructureVariable.MyChildStructure.MyChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("in variable parameter") {
      auto node =
          parser.ParseExpression("MySceneStructureVariable.MyChildStructure.MyChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireNoError(validator);
    }
    SECTION("in legacy variable parameter") {
      auto node =
          parser.ParseExpression("MySceneStructureVariable.MyChildStructure.MyChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid scene variables (2 levels with bracket accessor)") {
    {
      auto node =
          parser.ParseExpression("MySceneStructureVariable[\"MyChild\"]");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node =
          parser.ParseExpression("MySceneStructureVariable[\"MyChild\"] + MySceneStructureVariable2[\"MyChild\"]");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Variable with bracket accessor and operators") {
    {
      auto node =
          parser.ParseExpression("MySceneStructureVariable[\"MyUndeclaredChild\"] * 2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node =
          parser.ParseExpression("MySceneStructureVariable[\"MyUndeclaredChild\"] / 2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node =
          parser.ParseExpression("MySceneStructureVariable[\"MyUndeclaredChild\"] - 2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression(
          "MySceneStructureVariable["
          "MySceneStructureVariable2[\"MyUndeclaredChild\"]] * 2");

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      // TODO `ToString` should not be required here.
      auto node = parser.ParseExpression(
          "MySceneStructureVariable[\"Child\" + "
          "ToString(MySceneStructureVariable2[\"MyUndeclaredChild\"] * 2)] * 2");

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Invalid scene variables (1 level, variable does not exist)") {
    auto node =
        parser.ParseExpression("MyNonExistingSceneVariable");

    // Also check that if we try to find the last parent of node, it is not defined.
    auto lastParentOfNode = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
        platform, projectScopedContainers, *node);
    REQUIRE(lastParentOfNode.parentVariable == nullptr);
    REQUIRE(lastParentOfNode.parentVariablesContainer == nullptr);

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You must enter a number or a text, wrapped inside double quotes (example: \"Hello world\"), or a variable name.");
  }

  SECTION("Invalid scene variables in expression (2 levels, child does not exist)") {
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "No child variable with this name found.");
  }

  SECTION("Invalid scene variables in expression (3 levels, child does not exist)") {
    // Declaration is not enforced on variables with more than 1 level of children.
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyNonExistingChild.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
	          "No child variable with this name found.");
  }

  SECTION("Invalid scene variables (2 levels, child does not exist)") {
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
	          "No child variable with this name found.");
  }

  SECTION("Invalid scene variables (3 levels, child does not exist)") {
    // Declaration is not enforced on variables with more than 1 level of children.
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyNonExistingChild.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
    node->Visit(validator);
    RequireNoFatalError(validator);
    RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "No child variable with this name found.");
  }

  SECTION("Undeclared legacy scene variables (2 levels, child does not exist)") {
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Undeclared legacy scene variables (3 levels, child does not exist)") {
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyNonExistingChild.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Undeclared legacy object variables (2 levels, child does not exist)") {
    auto node = parser.ParseExpression(
        "MyObjectStructureVariable.MyNonExistingChild");
      // This is a legacy object variable, we don't pass the object name.
    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Undeclared legacy object variables (2 levels, child does not exist) in expression") {
    auto node = parser.ParseExpression(
        "MyExtension::GetVariableString(MyObject, MyObjectStructureVariable.MyNonExistingChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Empty group with legacy object variables in expression") {
    auto node = parser.ParseExpression(
        "MyExtension::GetVariableString(EmptyGroup, MyObjectVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Empty group with legacy object variables (2 levels, child does not exist) in expression") {
    auto node = parser.ParseExpression(
        "MyExtension::GetVariableString(EmptyGroup, MyObjectStructureVariable.MyNonExistingChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Undeclared legacy object variables (3 levels, child does not exist)") {
    auto node = parser.ParseExpression(
        "MyObjectStructureVariable.MyNonExistingChild.MyNonExistingChild");
      // This is a legacy object variable, we don't pass the object name.
    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Undeclared object variables (2 levels, child does not exist)") {
    auto node = parser.ParseExpression(
        "MyObjectStructureVariable.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject");
    node->Visit(validator);
    RequireNoFatalError(validator);
    RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "No child variable with this name found.");
  }

  SECTION("Undeclared object variables (3 levels, child does not exist)") {
    auto node = parser.ParseExpression(
        "MyObjectStructureVariable.MyNonExistingChild.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject");
    node->Visit(validator);
    RequireNoFatalError(validator);
    RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "No child variable with this name found.");
  }

  SECTION("Undeclared object variables in expressions (2 levels, child does not exist)") {
    auto node = parser.ParseExpression(
        "MyObject.MyObjectStructureVariable.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoFatalError(validator);
    RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "No child variable with this name found.");
  }

  SECTION("Undeclared object variables in expressions (3 levels, child does not exist)") {
    auto node =
        parser.ParseExpression("MyObject.MyObjectStructureVariable."
                                "MyNonExistingChild.MyNonExistingChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoFatalError(validator);
    RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "No child variable with this name found.");
  }

  SECTION("Invalid scene variables (2 levels, variable and child do not exist)") {
    auto node =
        parser.ParseExpression("MyNonExistingSceneVariable.MyNonExistingChild");

    // Also check that if we try to find the last parent of node, it is not defined.
    auto lastParentOfNode = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
        platform, projectScopedContainers, *node);
    REQUIRE(lastParentOfNode.parentVariable == nullptr);
    REQUIRE(lastParentOfNode.parentVariablesContainer == nullptr);

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You must enter a number or a text, wrapped inside double quotes (example: \"Hello world\"), or a variable name.");
  }

  SECTION("Invalid scene variables structure in expression (1 level)") {
    auto node = parser.ParseExpression("MySceneStructureVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid scene variable structure in variable parameter (1 level)") {
    auto node = parser.ParseExpression("MySceneStructureVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid scene variable structure in a collection variable parameter (1 level)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "collection");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number scene variable in a collection variable parameter (1 level)") {
    auto node = parser.ParseExpression(
        "MySceneVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "collection");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid number scene variable in a collection variableOrProperty parameter (1 level)") {
    auto node = parser.ParseExpression(
        "MySceneVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variableOrProperty", "", "collection");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid number scene variable in a collection variableOrPropertyOrParameter parameter (1 level)") {
    auto node = parser.ParseExpression(
        "MySceneVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variableOrPropertyOrParameter", "", "collection");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid scene variable structure in a primitive variable parameter (1 level)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "primitive");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number scene variable in a primitive variable parameter (1 level)") {
    auto node = parser.ParseExpression(
        "MySceneVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "primitive");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid scene variable structure in a variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetAnyVariableAsNumber(MySceneStructureVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid scene variable structure in a collection variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetCollectionVariableAsNumber(MySceneStructureVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number scene variable in a collection variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetCollectionVariableAsNumber(MySceneVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid scene variable structure in a primitive variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetPrimitiveVariableAsNumber(MySceneStructureVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number scene variable in a primitive variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetPrimitiveVariableAsNumber(MySceneVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid scene variables structure in expression (2 levels)") {
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyChildStructure");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid scene variables structure in variable parameter (2 levels)") {
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyChildStructure");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable");
    node->Visit(validator);
    RequireNoError(validator);
  }
  SECTION("Valid scene variable structure in a collection variable parameter (2 levels)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable.MyChildStructure");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "collection");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number scene variable in a collection variable parameter (2 levels)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "collection");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid scene variable structure in a primitive variable parameter (2 levels)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable.MyChildStructure");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "primitive");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number scene variable in a primitive variable parameter (2 levels)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "primitive");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid scene variable structure in a variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetAnyVariableAsNumber(MySceneStructureVariable.MyChildStructure)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid scene variable structure in a collection variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetCollectionVariableAsNumber(MySceneStructureVariable.MyChildStructure)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number scene variable in a collection variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetCollectionVariableAsNumber(MySceneStructureVariable.MyChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid scene variable structure in a primitive variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetPrimitiveVariableAsNumber(MySceneStructureVariable.MyChildStructure)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number scene variable in a primitive variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetPrimitiveVariableAsNumber(MySceneStructureVariable.MyChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid scene variables structure in expression (3 levels)") {
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyChildStructure.MyChildStructure2");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid scene variables structure in variable parameter (3 levels)") {
    auto node =
        parser.ParseExpression("MySceneStructureVariable.MyChildStructure.MyChildStructure2");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable");
    node->Visit(validator);
    RequireNoError(validator);
  }
  SECTION("Valid scene variable structure in a collection variable parameter (3 levels)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable.MyChildStructure.MyChildStructure2");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "collection");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number scene variable in a collection variable parameter (3 levels)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable.MyChildStructure.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "collection");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid scene variable structure in a primitive variable parameter (3 levels)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable.MyChildStructure.MyChildStructure2");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "primitive");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number scene variable in a primitive variable parameter (3 level)") {
    auto node = parser.ParseExpression(
        "MySceneStructureVariable.MyChildStructure.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "variable", "", "primitive");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid scene variable structure in a variable parameter of a function (3 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetAnyVariableAsNumber(MySceneStructureVariable.MyChildStructure.MyChildStructure2)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid scene variable structure in a collection variable parameter of a function (3 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetCollectionVariableAsNumber(MySceneStructureVariable.MyChildStructure.MyChildStructure2)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number scene variable in a collection variable parameter of a function (3 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetCollectionVariableAsNumber(MySceneStructureVariable.MyChildStructure.MyChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid scene variable structure in a primitive variable parameter of a function (3 levels)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetPrimitiveVariableAsNumber(MySceneStructureVariable.MyChildStructure.MyChildStructure2)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number scene variable in a primitive variable parameter of a function (3 level)") {
    auto node = parser.ParseExpression(
        "MyExtension::GetPrimitiveVariableAsNumber(MySceneStructureVariable.MyChildStructure.MyChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid object variables structure in expression (1 level)") {
    auto node =
        parser.ParseExpression("MyObject.MyObjectStructureVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid object variables structure in variable parameter (1 level)") {
    auto node = parser.ParseExpression("MyObjectStructureVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar");
    node->Visit(validator);
    RequireNoError(validator);
  }
  SECTION("Valid object variables structure in a collection variable parameter (1 level)") {
    auto node =
        parser.ParseExpression("MyObjectStructureVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "collection");
    node->Visit(validator);
	  RequireNoError(validator);
  }

  SECTION("Invalid number object variables in a collection variable parameter (1 level)") {
    auto node =
        parser.ParseExpression("MyObjectVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "collection");
    node->Visit(validator);
    RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid object variables structure in a primitive variable parameter (1 level)") {
    auto node =
        parser.ParseExpression("MyObjectStructureVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "primitive");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number object variables in a primitive variable parameter (1 level)") {
    auto node =
        parser.ParseExpression("MyObjectVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "primitive");
    node->Visit(validator);
	  RequireNoError(validator);
  }

  SECTION("Valid object variable structure in a variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetObjectVariableAsNumber(MyObjectStructureVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid object variable structure in a collection variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetCollectionObjectVariableAsNumber(MyObjectStructureVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number object variable in a collection variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetCollectionObjectVariableAsNumber(MyObjectVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoError(validator);
    // TODO Handle object variables
    // See gd::InstructionValidator::GetObjectNameForParameter
	  // RequireNoFatalError(validator);
	  // RequireAllErrorsCount(validator, 1);
	  // REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
    //         "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid object variable structure in a primitive variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetPrimitiveObjectVariableAsNumber(MyObjectStructureVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoError(validator);
    // TODO Handle object variables
    // See gd::InstructionValidator::GetObjectNameForParameter
	  // RequireNoFatalError(validator);
	  // RequireAllErrorsCount(validator, 1);
	  // REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
    //         "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid object number variable in a primitive variable parameter of a function (1 level)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetPrimitiveObjectVariableAsNumber(MyObjectVariable)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid object variables structure in expression (2 levels)") {
    auto node =
        parser.ParseExpression("MyObject.MyObjectStructureVariable.MyChildStructure");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid object variables structure in variable parameter (2 levels)") {
    auto node =
        parser.ParseExpression("MyObjectStructureVariable.MyChildStructure");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid object variable structure in a collection variable parameter (2 levels)") {
    auto node = parser.ParseExpression("MyObjectStructureVariable.MyChildStructure");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "collection");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number object variable in a collection variable parameter (2 levels)") {
    auto node = parser.ParseExpression("MyObjectStructureVariable.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "collection");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid object variable structure in a primitive variable parameter (2 levels)") {
    auto node = parser.ParseExpression("MyObjectStructureVariable.MyChildStructure");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "primitive");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number object variable in a primitive variable parameter (2 levels)") {
    auto node = parser.ParseExpression("MyObjectStructureVariable.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "primitive");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid object variable structure in a variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChildStructure)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid object variable structure in a collection variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetCollectionObjectVariableAsNumber(MyObjectStructureVariable.MyChildStructure)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number object variable in a collection variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetCollectionObjectVariableAsNumber(MyObjectStructureVariable.MyChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoError(validator);
    // TODO Handle object variables
    // See gd::InstructionValidator::GetObjectNameForParameter
	  // RequireNoFatalError(validator);
	  // RequireAllErrorsCount(validator, 1);
	  // REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
    //         "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid object variable structure in a primitive variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetPrimitiveObjectVariableAsNumber(MyObjectStructureVariable.MyChildStructure)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoError(validator);
    // TODO Handle object variables
    // See gd::InstructionValidator::GetObjectNameForParameter
	  // RequireNoFatalError(validator);
	  // RequireAllErrorsCount(validator, 1);
	  // REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
    //         "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number object variable in a primitive variable parameter of a function (2 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetPrimitiveObjectVariableAsNumber(MyObjectStructureVariable.MyChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid object variables structure in expression (3 levels)") {
    auto node =
        parser.ParseExpression("MyObject.MyObjectStructureVariable.MyChildStructure.MyChildStructure2");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid object variables structure in variable parameter (3 levels)") {
    auto node =
        parser.ParseExpression("MyObjectStructureVariable.MyChildStructure.MyChildStructure2");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid object variable structure in a collection variable parameter (3 levels)") {
    auto node = parser.ParseExpression(
        "MyObjectStructureVariable.MyChildStructure.MyChildStructure2");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "collection");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number object variable in a collection variable parameter (3 levels)") {
    auto node = parser.ParseExpression("MyObjectStructureVariable.MyChildStructure.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "collection");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid object variable structure in a primitive variable parameter (3 levels)") {
    auto node = parser.ParseExpression("MyObjectStructureVariable.MyChildStructure.MyChildStructure2");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "primitive");
    node->Visit(validator);
	  RequireNoFatalError(validator);
	  RequireAllErrorsCount(validator, 1);
	  REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number object variable in a primitive variable parameter (3 level)") {
    auto node = parser.ParseExpression("MyObjectStructureVariable.MyChildStructure.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "MyObject", "primitive");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid object variable structure in a variable parameter of a function (3 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetObjectVariableAsNumber(MyObjectStructureVariable.MyChildStructure.MyChildStructure2)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid object variable structure in a collection variable parameter of a function (3 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetCollectionObjectVariableAsNumber(MyObjectStructureVariable.MyChildStructure.MyChildStructure2)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Invalid number object variable in a collection variable parameter of a function (3 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetCollectionObjectVariableAsNumber(MyObjectStructureVariable.MyChildStructure.MyChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoError(validator);
    // TODO Handle object variables
    // See gd::InstructionValidator::GetObjectNameForParameter
	  // RequireNoFatalError(validator);
	  // RequireAllErrorsCount(validator, 1);
	  // REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
    //         "A structure or an array is expected but this variable is a value.");
  }

  SECTION("Invalid object variable structure in a primitive variable parameter of a function (3 levels)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetPrimitiveObjectVariableAsNumber(MyObjectStructureVariable.MyChildStructure.MyChildStructure2)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
	  RequireNoError(validator);
    // TODO Handle object variables
    // See gd::InstructionValidator::GetObjectNameForParameter
	  // RequireNoFatalError(validator);
	  // RequireAllErrorsCount(validator, 1);
	  // REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
    //         "You need to specify the name of the child variable to access. For example: `MyVariable.child`.");
  }

  SECTION("Valid number object variable in a primitive variable parameter of a function (3 level)") {
    auto node = parser.ParseExpression(
        "MySpriteObject.GetPrimitiveObjectVariableAsNumber(MyObjectStructureVariable.MyChildStructure.MyChild)");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Valid object variables (1 level)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyVariable + MySpriteObject.MyVariable2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid object variables (object group, 1 level)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObjects.MyVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node =
          parser.ParseExpression("MySpriteObjects.MyVariable + MySpriteObjects.MyVariable2");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid object variables (2 levels)") {
    {
      auto node =
          parser.ParseExpression("MyObject.MyObjectStructureVariable.MyChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node =
          parser.ParseExpression("MyObject.MyObjectStructureVariable.MyChild + MySpriteObject.MyVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node =
          parser.ParseExpression("MyObject.MyObjectStructureVariable[\"MyChild\"] + MySpriteObject.MyVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Variable with the same name as an object") {
    auto node = parser.ParseExpression("MySpriteObject.MySpriteObject");
    REQUIRE(node != nullptr);

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION("Variable with the same name as an object (with child-variables)") {
    auto node = parser.ParseExpression("MySpriteObject.MySpriteObject.MyChild.MyChild");
    REQUIRE(node != nullptr);

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
    node->Visit(validator);
    RequireNoFatalError(validator);
    RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "No child variable with this name found.");
  }

  SECTION("Invalid object variables (1 level, non existing object)") {
    {
      auto node =
          parser.ParseExpression("MyNonExistingSpriteObject.MyVariable");

      // Also check that if we try to find the last parent of node, it is not defined.
      auto lastParentOfNode = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, *node);
      REQUIRE(lastParentOfNode.parentVariable == nullptr);
      REQUIRE(lastParentOfNode.parentVariablesContainer == nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number or a text, wrapped inside double quotes (example: \"Hello world\"), or a variable name.");
    }
  }

  SECTION("Invalid object variables (object group, non existing variable)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObjects.MyNonExistingVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "This variable does not exist on this object or group.");
    }
  }

  SECTION("Invalid object variables (empty variable name, extra dot)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObjects..");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      REQUIRE(validator.GetFatalErrors().size() == 3);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "A name should be entered after the dot.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "An object variable or expression should be entered.");
      REQUIRE(validator.GetFatalErrors()[2]->GetMessage() ==
              "A name should be entered after the dot.");
    }
  }

  SECTION("Invalid object variables (object group, partially existing variable)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObjects.MyVariable3");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "This variable only exists on some objects of the group. It must be declared for all objects.");
    }
  }

  SECTION("Invalid object variables (empty object group, in expression)") {
    auto node = parser.ParseExpression("EmptyGroup.MyVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "This group is empty. Add an object to this group first.");
  }

  SECTION("Invalid object variables with children (empty object group, in expression)") {
    auto node =
        parser.ParseExpression("EmptyGroup.MyObjectStructureVariable.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "number|string");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "This group is empty. Add an object to this group first.");
  }

  SECTION("Invalid object variables (empty object group)") {
    auto node = parser.ParseExpression("MyVariable");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "EmptyGroup");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "This group is empty. Add an object to this group first.");
  }

  SECTION("Invalid object variables with children (empty object group)") {
    auto node =
        parser.ParseExpression("MyObjectStructureVariable.MyChild");

    gd::ExpressionValidator validator(platform, projectScopedContainers,
                                      "objectvar", "EmptyGroup");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "This group is empty. Add an object to this group first.");
  }

  SECTION("Invalid object variables (2 levels, bracket accessor)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObject[\"BracketNotationCantBeUsedHere\"]");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You can't use the brackets to access an object variable. Use a dot followed by the variable name, like this: `MyObject.MyVariable`.");
    }
    {
      auto node =
          parser.ParseExpression("MySpriteObject[\"BracketNotationCantBeUsedHere\"].Child");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You can't use the brackets to access an object variable. Use a dot followed by the variable name, like this: `MyObject.MyVariable`.");
    }
    {
      auto node =
          parser.ParseExpression("MySpriteObject[\"BracketNotationCantBeUsedHere\"][\"Child\"]");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You can't use the brackets to access an object variable. Use a dot followed by the variable name, like this: `MyObject.MyVariable`.");
    }
  }

  SECTION("Invalid object variables (non existing variable)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyNonExistingVariable");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "This variable does not exist on this object or group.");
    }
  }

  SECTION("Invalid object variables (non existing variable with child)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyNonExistingVariable.MyNonExistingChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "This variable does not exist on this object or group.");
    }
  }

  SECTION("Invalid object (object entered without any variable)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObject");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "An object variable or expression should be entered.");
    }
  }
  SECTION("Invalid variable with the same name as an object in an expression") {
    layout1.GetVariables().InsertNew("MySpriteObject").SetValue(123);
    for (const gd::String type : {"number", "string", "number|string"}) {
      auto node = parser.ParseExpression("MySpriteObject");

      gd::ExpressionValidator validator(platform, projectScopedContainers, type);
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetType() ==
              gd::ExpressionParserError::ErrorType::VariableNameCollision);
      REQUIRE(validator.GetFatalErrors()[0]->GetActualValue() ==
              "MySpriteObject");
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "This variable has the same name as an object. Consider renaming "
              "one or the other.");
    }
  }
  SECTION("Invalid object variables (extra dot)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyVariable.");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "A name should be entered after the dot.");
    }
  }
  SECTION("Invalid object variables (extra dot after brackets)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyVariable[\"MyChild\"].");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "A name should be entered after the dot.");
    }
  }
  SECTION("Invalid object variables (extra dot before brackets)") {
    {
      auto node =
          parser.ParseExpression("MySpriteObject.MyVariable.[\"MyChild\"]");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "A name should be entered after the dot.");
    }
  }

  SECTION("Valid property") {
    gd::PropertiesContainer propertiesContainer(gd::EventsFunctionsContainer::Extension);

    auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
    projectScopedContainersWithProperties.AddPropertiesContainer(propertiesContainer);

    propertiesContainer.InsertNew("MyProperty").SetType("Number");
    propertiesContainer.InsertNew("MyProperty2").SetType("String");
    propertiesContainer.InsertNew("MyProperty3").SetType("Boolean");

    {
      auto node =
          parser.ParseExpression("MyProperty");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithProperties, "number|string", *node.get());
      REQUIRE(type == "number");
    }

    {
      auto node =
          parser.ParseExpression("MyProperty2");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithProperties, "number|string", *node.get());
      REQUIRE(type == "string");
    }

    {
      auto node =
          parser.ParseExpression("MyProperty3");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithProperties, "number|string", *node.get());
      REQUIRE(type == "number|string");
    }

    {
      auto node =
          parser.ParseExpression("MyProperty + MyProperty2");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithProperties, "number|string", *node.get());
      REQUIRE(type == "number");
    }

    {
      auto node =
          parser.ParseExpression("MyProperty + MyProperty2 + MyProperty3");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithProperties, "number|string", *node.get());
      REQUIRE(type == "number");
    }
  }

  SECTION("Invalid property (non existing name)") {
    {
      gd::PropertiesContainer propertiesContainer(gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(propertiesContainer);

      propertiesContainer.InsertNew("MyProperty");
      propertiesContainer.InsertNew("MyProperty2");

      auto node =
          parser.ParseExpression("MyProperty + MyProperty3");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "You must wrap your text inside double quotes (example: \"Hello world\").");
    }
  }

  SECTION("Invalid property (required behavior)") {
    {
      gd::PropertiesContainer propertiesContainer(gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(propertiesContainer);

      propertiesContainer.InsertNew("MyRequiredBehavior").SetType("Behavior");

      auto node =
          parser.ParseExpression("\"abc\" + MyRequiredBehavior");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "Behaviors can't be used as a value in expressions.");
    }
  }

  SECTION("Invalid property (unsupported child syntax, 1 level)") {
    {
      gd::PropertiesContainer propertiesContainer(gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(propertiesContainer);

      propertiesContainer.InsertNew("MyProperty");
      propertiesContainer.InsertNew("MyProperty2");

      auto node =
          parser.ParseExpression("MyProperty + MyProperty2.child");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "Accessing a child variable of a property is not possible - just write the property name.");
    }
  }
  SECTION("Invalid property (unsupported child syntax, 2 levels)") {
    {
      gd::PropertiesContainer propertiesContainer(gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(propertiesContainer);

      propertiesContainer.InsertNew("MyProperty");
      propertiesContainer.InsertNew("MyProperty2");

      auto node =
          parser.ParseExpression("MyProperty + MyProperty2.child.grandChild");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithProperties, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "Accessing a child variable of a property is not possible - just write the property name.");
    }
  }

  SECTION("Valid property (in variableOrPropertyOrParameter parameter)") {
    {
      gd::PropertiesContainer propertiesContainer(
          gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(
          propertiesContainer);

      propertiesContainer.InsertNew("MyProperty");

      auto node = parser.ParseExpression("MyProperty");

      gd::ExpressionValidator validator(platform,
                                        projectScopedContainersWithProperties,
                                        "variableOrPropertyOrParameter");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid property (in variableOrProperty parameter)") {
    {
      gd::PropertiesContainer propertiesContainer(
          gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(
          propertiesContainer);

      propertiesContainer.InsertNew("MyProperty");

      auto node = parser.ParseExpression("MyProperty");

      gd::ExpressionValidator validator(platform,
                                        projectScopedContainersWithProperties,
                                        "variableOrProperty");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Invalid property (in variable parameter)") {
    {
      gd::PropertiesContainer propertiesContainer(
          gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(
          propertiesContainer);

      propertiesContainer.InsertNew("MyProperty");

      auto node = parser.ParseExpression("MyProperty");

      gd::ExpressionValidator validator(
          platform, projectScopedContainersWithProperties, "variable");
      node->Visit(validator);
      RequireAllErrorsCount(validator, 1);
      REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
              "This variable has the same name as a property. Consider "
              "renaming one or the other.");
    }
  }

  SECTION("Invalid property (property with child in variableOrProperty parameter)") {
    {
      gd::PropertiesContainer propertiesContainer(
          gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(
          propertiesContainer);

      propertiesContainer.InsertNew("MyProperty");

      {
        auto node = parser.ParseExpression("MyProperty.MyChild");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithProperties,
                                          "variableOrProperty");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyProperty.MyChild.MyGrandChild");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithProperties,
                                          "variableOrProperty");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyProperty[\"MyChild\"]");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithProperties,
                                          "variableOrProperty");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyProperty[0]");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithProperties,
                                          "variableOrProperty");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }
    }
  }

  SECTION("Invalid property (property with child in variableOrPropertyOrParameter parameter)") {
    {
      gd::PropertiesContainer propertiesContainer(
          gd::EventsFunctionsContainer::Extension);

      auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithProperties.AddPropertiesContainer(
          propertiesContainer);

      propertiesContainer.InsertNew("MyProperty");

      {
        auto node = parser.ParseExpression("MyProperty.MyChild");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithProperties,
                                          "variableOrPropertyOrParameter");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyProperty.MyChild.MyGrandChild");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithProperties,
                                          "variableOrPropertyOrParameter");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyProperty[\"MyChild\"]");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithProperties,
                                          "variableOrPropertyOrParameter");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyProperty[0]");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithProperties,
                                          "variableOrPropertyOrParameter");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }
    }
  }

  SECTION("Valid parameter (in variableOrPropertyOrParameter parameter)") {
    {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter", 0).SetType("number");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

      auto node = parser.ParseExpression("MyParameter");

      gd::ExpressionValidator validator(platform,
                                        projectScopedContainersWithParameters,
                                        "variableOrPropertyOrParameter");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Invalid parameter (in variableOrProperty parameter)") {
    {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter", 0).SetType("number");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

      auto node = parser.ParseExpression("MyParameter");

      gd::ExpressionValidator validator(platform,
                                        projectScopedContainersWithParameters,
                                        "variableOrProperty");
      node->Visit(validator);
      RequireAllErrorsCount(validator, 1);
      REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
              "This variable has the same name as a parameter. Consider "
              "renaming one or the other.");
    }
  }

  SECTION("Invalid parameter (in variable parameter)") {
    {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter", 0).SetType("number");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

      auto node = parser.ParseExpression("MyParameter");

      gd::ExpressionValidator validator(
          platform, projectScopedContainersWithParameters, "variable");
      node->Visit(validator);
      RequireAllErrorsCount(validator, 1);
      REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
              "This variable has the same name as a parameter. Consider "
              "renaming one or the other.");
    }
  }

  SECTION("Invalid parameter (parameter with child in variableOrPropertyOrParameter parameter)") {
    {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter", 0).SetType("number");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::
          MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

      {
        auto node = parser.ParseExpression("MyParameter.MyChild");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithParameters,
                                          "variableOrPropertyOrParameter");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyParameter.MyChild.MyGrandChild");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithParameters,
                                          "variableOrPropertyOrParameter");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyParameter[\"MyChild\"]");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithParameters,
                                          "variableOrPropertyOrParameter");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }

      {
        auto node = parser.ParseExpression("MyParameter[0]");

        gd::ExpressionValidator validator(platform,
                                          projectScopedContainersWithParameters,
                                          "variableOrPropertyOrParameter");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Properties can't have children.");
      }
    }
  }

  SECTION("Valid parameter") {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter1", 0).SetType("number");
      parameters.InsertNewParameter("MyParameter2", 1).SetType("string");
      parameters.InsertNewParameter("MyParameter3", 2).SetType("yesorno");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

    {
      auto node =
          parser.ParseExpression("MyParameter1");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node =
          parser.ParseExpression("MyParameter2");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "string");
    }
    {
      auto node =
          parser.ParseExpression("MyParameter3");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "number|string");
    }
    {
      auto node =
          parser.ParseExpression("MyParameter1 + MyParameter2");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node =
          parser.ParseExpression("MyParameter1 + MyParameter2 + MyParameter3");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireNoError(validator);

      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "number");
    }
  }

  SECTION("Invalid parameter (wrong type)") {
    {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter1", 0).SetType("number");
      parameters.InsertNewParameter("MyParameter2", 1).SetType("audioResource");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

      auto node =
          parser.ParseExpression("MyParameter1 + MyParameter2");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "This parameter is not a string, number or boolean - it can't be used in an expression.");
    }
  }

  SECTION("Invalid parameter (non existing name)") {
    {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter1", 0).SetType("number");
      parameters.InsertNewParameter("MyParameter2", 1).SetType("string");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

      auto node =
          parser.ParseExpression("MyParameter1 + MyParameter3");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "You must enter a number.");
    }
  }

  SECTION("Invalid parameter (unsupported child syntax, 1 level)") {
    {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter1", 0).SetType("number");
      parameters.InsertNewParameter("MyParameter2", 1).SetType("string");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

      auto node =
          parser.ParseExpression("MyParameter1 + MyParameter2.child");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "Accessing a child variable of a parameter is not possible - just write the parameter name.");
    }
  }
  SECTION("Invalid parameter (unsupported child syntax, 2 levels)") {
    {
      gd::ParameterMetadataContainer parameters;
      parameters.InsertNewParameter("MyParameter1", 0).SetType("number");
      parameters.InsertNewParameter("MyParameter2", 1).SetType("string");

      auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
      projectScopedContainersWithParameters.AddParameters(parameters);

      auto node =
          parser.ParseExpression("MyParameter1 + MyParameter2.child.grandChild");

      gd::ExpressionValidator validator(platform, projectScopedContainersWithParameters, "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "Accessing a child variable of a parameter is not possible - just write the parameter name.");
    }
  }

  SECTION("Valid function calls ('number|string' type)") {
    {
      auto node =
          parser.ParseExpression("MyExtension::GetNumber()");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", functionNode);
      REQUIRE(functionNode.functionName == "MyExtension::GetNumber");
      REQUIRE(type == "number");
      REQUIRE(functionNode.objectName == "");
      REQUIRE(functionNode.behaviorName == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node =
          parser.ParseExpression("MyExtension::ToString(23)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", functionNode);
      REQUIRE(functionNode.functionName == "MyExtension::ToString");
      REQUIRE(type == "string");
      REQUIRE(functionNode.objectName == "");
      REQUIRE(functionNode.behaviorName == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid function calls (whitespaces)") {
    {
      auto node =
          parser.ParseExpression("MyExtension::GetNumber  ()");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "MyExtension::GetNumber");
      REQUIRE(functionNode.objectName == "");
      REQUIRE(functionNode.behaviorName == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression(
          "MySpriteObject  .  GetObjectNumber  ()");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "GetObjectNumber");
      REQUIRE(functionNode.objectName == "MySpriteObject");
      REQUIRE(functionNode.behaviorName == "");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("WhateverObject  .  WhateverBehavior  "
                                         "::  WhateverFunction  (  1  ,  \"2\" "
                                         " ,  three  )");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "WhateverFunction");
      REQUIRE(functionNode.objectName == "WhateverObject");
      REQUIRE(functionNode.behaviorName == "WhateverBehavior");
      REQUIRE(functionNode.parameters.size() == 3);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*functionNode.parameters[0]);
      auto &textNode =
          dynamic_cast<gd::TextNode &>(*functionNode.parameters[1]);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);

      REQUIRE(numberNode.number == "1");
      REQUIRE(textNode.text == "2");
      REQUIRE(identifierNode.identifierName == "three");
    }
  }

  SECTION("Valid function calls (trailing commas)") {
    {
      auto node = parser.ParseExpression(
          "MyExtension::GetNumberWith3Params(12, \"hello world\",)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid function calls (deprecated missing optional arguments)") {
    {
      auto node = parser.ParseExpression("MyExtension::MouseX(,)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
    {
      auto node = parser.ParseExpression("MyExtension::MouseX(,0)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid object function name") {
    auto node = parser.ParseExpression("MyObject.MyFunc");
    REQUIRE(node != nullptr);
    auto &identifierNode =
        dynamic_cast<gd::IdentifierNode &>(*node);
    REQUIRE(identifierNode.identifierName == "MyObject");
    REQUIRE(identifierNode.childIdentifierName == "MyFunc");
  }

  SECTION("Valid object behavior name") {
    auto node = parser.ParseExpression("MyObject.MyBehavior::MyFunc");
    REQUIRE(node != nullptr);
    auto &objectFunctionName =
        dynamic_cast<gd::ObjectFunctionNameNode &>(*node);
    REQUIRE(objectFunctionName.objectName == "MyObject");
    REQUIRE(objectFunctionName.objectFunctionOrBehaviorName == "MyBehavior");
    REQUIRE(objectFunctionName.behaviorFunctionName == "MyFunc");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "An opening parenthesis was expected here to call a function.");
  }

  SECTION("Unfinished object function name") {
    auto node = parser.ParseExpression("MyObject.");
    REQUIRE(node != nullptr);
    auto &identifierNode =
        dynamic_cast<gd::IdentifierNode &>(*node);
    REQUIRE(identifierNode.identifierName == "MyObject");
    REQUIRE(identifierNode.childIdentifierName == "");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 2);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
          "A name should be entered after the dot.");
    REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
          "An object variable or expression should be entered.");
  }

  SECTION("Unfinished object function name of type string with parentheses") {
    auto node = parser.ParseExpression("MyObject.()");
    REQUIRE(node != nullptr);
    auto &objectFunctionCall = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "string", objectFunctionCall);
    REQUIRE(objectFunctionCall.objectName == "MyObject");
    REQUIRE(objectFunctionCall.functionName == "");
    REQUIRE(type == "string");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 2);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
          "A name should be entered after the dot.");
    REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
          "Enter the name of the function to call.");
  }

  SECTION("Unfinished object function name of type number with parentheses") {
    auto node = parser.ParseExpression("MyObject.()");
    REQUIRE(node != nullptr);
    auto &objectFunctionCall = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", objectFunctionCall);
    REQUIRE(objectFunctionCall.objectName == "MyObject");
    REQUIRE(objectFunctionCall.functionName == "");
    REQUIRE(type == "number");
  }

  SECTION(
      "Unfinished object function name of type number|string with "
      "parentheses") {
    auto node = parser.ParseExpression("MyObject.()");
    REQUIRE(node != nullptr);
    auto &objectFunctionCall = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", objectFunctionCall);
    REQUIRE(objectFunctionCall.objectName == "MyObject");
    REQUIRE(objectFunctionCall.functionName == "");
    REQUIRE(type == "number|string");
  }

  SECTION("Unfinished object function/variable name with multiple dots") {
    auto node = parser.ParseExpression("MyObject..");
    REQUIRE(node != nullptr);

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
    node->Visit(validator);
    REQUIRE(validator.GetFatalErrors().size() == 3);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
          "A name should be entered after the dot.");
    REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
          "An object variable or expression should be entered.");
    REQUIRE(validator.GetFatalErrors()[2]->GetMessage() ==
          "A name should be entered after the dot.");
  }

  SECTION("Unfinished object behavior name") {
    auto node = parser.ParseExpression("MyObject.MyBehavior::");
    REQUIRE(node != nullptr);
    auto &objectFunctionName =
        dynamic_cast<gd::ObjectFunctionNameNode &>(*node);
    REQUIRE(objectFunctionName.objectName == "MyObject");
    REQUIRE(objectFunctionName.objectFunctionOrBehaviorName == "MyBehavior");
    REQUIRE(objectFunctionName.behaviorFunctionName == "");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
          "An opening parenthesis was expected here to call a function.");
  }

  SECTION("Unfinished object behavior name of type string with parentheses") {
    auto node = parser.ParseExpression("MyObject.MyBehavior::()");
    REQUIRE(node != nullptr);
    auto &objectFunctionName = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "string", objectFunctionName);
    REQUIRE(objectFunctionName.objectName == "MyObject");
    REQUIRE(objectFunctionName.behaviorName == "MyBehavior");
    REQUIRE(objectFunctionName.functionName == "");
    REQUIRE(type == "string");

    gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
    node->Visit(validator);
    RequireFatalErrorsCount(validator, 1);
    REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
          "Enter the name of the function to call.");
  }

  SECTION("Unfinished object behavior name of type number with parentheses") {
    auto node = parser.ParseExpression("MyObject.MyBehavior::()");
    REQUIRE(node != nullptr);
    auto &objectFunctionName = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", objectFunctionName);
    REQUIRE(objectFunctionName.objectName == "MyObject");
    REQUIRE(objectFunctionName.behaviorName == "MyBehavior");
    REQUIRE(objectFunctionName.functionName == "");
    REQUIRE(type == "number");
  }

  SECTION(
      "Unfinished object behavior name of type number|string with "
      "parentheses") {
    auto node =
        parser.ParseExpression("MyObject.MyBehavior::()");
    REQUIRE(node != nullptr);
    auto &objectFunctionName = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", objectFunctionName);
    REQUIRE(objectFunctionName.objectName == "MyObject");
    REQUIRE(objectFunctionName.behaviorName == "MyBehavior");
    REQUIRE(objectFunctionName.functionName == "");
    REQUIRE(type == "number|string");
  }

  SECTION("Unfinished free function name of type string with parentheses") {
    auto node = parser.ParseExpression("fun()");
    REQUIRE(node != nullptr);
    auto &freeFunctionCall = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "string", freeFunctionCall);
    REQUIRE(freeFunctionCall.objectName == "");
    REQUIRE(freeFunctionCall.functionName == "fun");
    REQUIRE(type == "string");
  }

  SECTION("Unfinished free function name of type number with parentheses") {
    auto node = parser.ParseExpression("fun()");
    REQUIRE(node != nullptr);
    auto &freeFunctionCall = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number", freeFunctionCall);
    REQUIRE(freeFunctionCall.objectName == "");
    REQUIRE(freeFunctionCall.functionName == "fun");
    REQUIRE(type == "number");
  }

  SECTION(
      "Unfinished free function name of type number|string with parentheses") {
    auto node = parser.ParseExpression("fun()");
    REQUIRE(node != nullptr);
    auto &freeFunctionCall = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", freeFunctionCall);
    REQUIRE(freeFunctionCall.objectName == "");
    REQUIRE(freeFunctionCall.functionName == "fun");
    REQUIRE(type == "number|string");
  }

  SECTION("Invalid function calls") {
    SECTION("wrong name") {
      auto node = parser.ParseExpression("Idontexist(12)");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Cannot find an expression with this name: Idontexist\nDouble "
              "check that you've not made any typo in the name.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 14);
    }
    SECTION("the object doesn't exist") {
      SECTION("but the function does") {
        auto node = parser.ParseExpression(
            "MyInexistentObject.GetFromBaseExpression()");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireNoFatalError(validator);
        RequireAllErrorsCount(validator, 1);
        REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
                "This object doesn't exist.");
        REQUIRE(validator.GetAllErrors()[0]->GetStartPosition() == 0);
        REQUIRE(validator.GetAllErrors()[0]->GetEndPosition() == 18);
      }
      SECTION("and the neither does the function") {
        auto node = parser.ParseExpression("MyInexistentObject.Idontexist()");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireNoFatalError(validator);
        RequireAllErrorsCount(validator, 1);
        REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
                "This object doesn't exist.");
        REQUIRE(validator.GetAllErrors()[0]->GetStartPosition() == 0);
        REQUIRE(validator.GetAllErrors()[0]->GetEndPosition() == 18);
      }
      SECTION("and the expression is invalid") {
        auto node = parser.ParseExpression("MyInexistentObject.Idontexist(");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        RequireAllErrorsCount(validator, 2);
        REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
                "The list of parameters is not terminated. Add a closing "
                "parenthesis to end the parameters.");
        REQUIRE(validator.GetAllErrors()[0]->GetStartPosition() == 30);
        REQUIRE(validator.GetAllErrors()[0]->GetEndPosition() == 30);
        REQUIRE(validator.GetAllErrors()[1]->GetMessage() ==
                "This object doesn't exist.");
        REQUIRE(validator.GetAllErrors()[1]->GetStartPosition() == 0);
        REQUIRE(validator.GetAllErrors()[1]->GetEndPosition() == 18);
      }
    }
    SECTION("the behavior doesn't exist") {
      SECTION("and the object neither") {
        auto node = parser.ParseExpression(
            "MyInexistentObject.MyMaybeInexistentBehavior::MyMaybeExistingFunction()");
        REQUIRE(node != nullptr);

        // There should be no error on the behavior because it's not possible
        // to know if it exist or not.
        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireNoFatalError(validator);
        RequireAllErrorsCount(validator, 1);
        REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
                "This object doesn't exist.");
        REQUIRE(validator.GetAllErrors()[0]->GetStartPosition() == 0);
        REQUIRE(validator.GetAllErrors()[0]->GetEndPosition() == 18);
      }
      SECTION("and the expression is valid") {
        auto node = parser.ParseExpression(
            "MyObject.MyInexistentBehavior::MyMaybeExistingFunction()");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireNoFatalError(validator);
        RequireAllErrorsCount(validator, 1);
        REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
                "This behavior is not attached to this object.");
        REQUIRE(validator.GetAllErrors()[0]->GetStartPosition() == 9);
        REQUIRE(validator.GetAllErrors()[0]->GetEndPosition() == 29);
      }
      SECTION("and the expression is invalid") {
        auto node = parser.ParseExpression(
            "MyObject.MyInexistentBehavior::Idontexist(");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        RequireAllErrorsCount(validator, 2);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "The list of parameters is not terminated. Add a closing "
                "parenthesis to end the parameters.");
        REQUIRE(validator.GetAllErrors()[0]->GetStartPosition() == 42);
        REQUIRE(validator.GetAllErrors()[0]->GetEndPosition() == 42);
        REQUIRE(validator.GetAllErrors()[1]->GetMessage() ==
                "This behavior is not attached to this object.");
        REQUIRE(validator.GetAllErrors()[1]->GetStartPosition() == 9);
        REQUIRE(validator.GetAllErrors()[1]->GetEndPosition() == 29);
      }
    }
    SECTION("too much parameters") {
      SECTION("on a free function") {
        auto node =
            parser.ParseExpression("MyExtension::GetNumber(12)");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "This parameter was not expected by this expression. Remove it "
                "or verify that you've entered the proper expression name. "
                "The number of parameters must be exactly 0");
        REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 23);
        REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 25);
      }
      SECTION("on an object function") {
        auto node = parser.ParseExpression("MySpriteObject.GetObjectNumber(12)");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "This parameter was not expected by this expression. Remove it "
                "or verify that you've entered the proper expression name. "
                "The number of parameters must be exactly 0");
        REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 31);
        REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 33);
      }
    }
    SECTION("not enough parameters") {
      auto node = parser.ParseExpression(
          "MyExtension::GetNumberWith2Params(12)");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You have not entered enough parameters for the expression. The "
              "number of parameters must be exactly 2");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 37);
    }
    SECTION("wrong parameter type") {
      auto node = parser.ParseExpression(
          "MyExtension::GetNumberWith2Params(1, 1)");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You entered a number, but a text was expected (in quotes).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 37);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 38);
    }
    SECTION("wrong return type") {
      {
        auto node = parser.ParseExpression("MyExtension::GetNumber()");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "You tried to use an expression that returns a number, but a "
                "string is expected. Use `ToString` if you need to convert a "
                "number to a string.");
        REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
        REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 24);
      }
      {
        auto node = parser.ParseExpression("MyExtension::ToString()");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "You tried to use an expression that returns a string, but a "
                "number is expected. Use `ToNumber` if you need to convert a "
                "string to a number.");
        REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
        REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 23);
      }
    }
    SECTION("finishing with namespace separator") {
      SECTION("free function") {
        auto node = parser.ParseExpression("MyExtension::(12)");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);
        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Cannot find an expression with this name: MyExtension::\nDouble "
                "check that you've not made any typo in the name.");
        REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
        REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 17);
      }
      SECTION("behavior function") {
        auto node = parser.ParseExpression("MyObject.MyBehavior::(12)");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireFatalErrorsCount(validator, 1);

        REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
                "Enter the name of the function to call.");
        REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 0);
        REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 25);
      }
    }
  }

  SECTION("Invalid variables") {
    SECTION("empty legacy scene variable parameter") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a variable name.");
    }

    SECTION("empty variable parameter") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a variable name.");
    }

    SECTION("empty variable parameter") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a variable name.");
    }

    SECTION("empty variableOrProperty parameter") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variableOrProperty");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a variable name.");
    }

    SECTION("empty variableOrPropertyOrParameter parameter") {
      auto node = parser.ParseExpression("");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variableOrPropertyOrParameter");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a variable name.");
    }

    SECTION("identifier in brackets") {
      auto node = parser.ParseExpression("myVariable[myChild]");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You must enter a number or a text, wrapped inside double quotes (example: \"Hello world\"), or a variable name.");
    }

    SECTION("no closing bracket") {
      auto node = parser.ParseExpression("myVariable[\"myChild\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "Missing a closing bracket. Add a closing bracket for each opening bracket.");
    }

    SECTION("empty brackets") {
      auto node = parser.ParseExpression("myVariable[]");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "You must enter a valid expression inside the brackets.");
    }

    SECTION("empty expression after a nested bracket accessor") {
      auto node = parser.ParseExpression(
          "myVariable[MySceneStructureVariable[\"MyChild\"] + ]");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      // TODO Fix empty nodes eating closing brackets.
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
            "Missing a closing bracket. Add a closing bracket for each opening bracket.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
            "You must enter a valid expression.");
    }

    SECTION("number in legacy scene variable parameter") {
      auto node = parser.ParseExpression("1234");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[3].");
    }

    SECTION("number in variable parameter") {
      auto node = parser.ParseExpression("1234");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[3].");
    }

    SECTION("number in variableOrProperty parameter") {
      auto node = parser.ParseExpression("1234");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variableOrProperty");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[3].");
    }

    SECTION("number in variableOrPropertyOrParameter parameter") {
      auto node = parser.ParseExpression("1234");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variableOrPropertyOrParameter");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[3].");
    }

    SECTION("number in object variable parameter") {
      auto node = parser.ParseExpression("1234");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "objectvar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[3].");
    }

    SECTION("string in legacy scene variable parameter") {
      auto node = parser.ParseExpression("\"text\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[\"Player1\"].");
    }

    SECTION("string in variable parameter") {
      auto node = parser.ParseExpression("\"text\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[\"Player1\"].");
    }

    SECTION("string in variableOrProperty parameter") {
      auto node = parser.ParseExpression("\"text\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variableOrProperty");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[\"Player1\"].");
    }

    SECTION("string in variableOrPropertyOrParameter parameter") {
      auto node = parser.ParseExpression("\"text\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variableOrPropertyOrParameter");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[\"Player1\"].");
    }

    SECTION("string in object variable parameter") {
      auto node = parser.ParseExpression("\"text\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "objectvar");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "The variable name looks like you're building an expression or a "
              "formula. You can only use this for structure or arrays, for "
              "example: Score[\"Player1\"].");
    }

    SECTION("Object variable with unary operator") {
      auto node = parser.ParseExpression("-MyObjectVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "MyObject");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -) can't be used in variable names. Remove "
            "the operator from the variable name.");
    }

    SECTION("Object variable with operator") {
      auto node = parser.ParseExpression("MyObjectVariable+MyObjectVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "MyObject");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
    }

    SECTION("Object children variable with operator") {
      auto node = parser.ParseExpression(
          "MyObjectStructureVariable.MyChild+MyObjectVariable");
      REQUIRE(node != nullptr);
      // This is a legacy object variable, we don't pass the object name.
      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "MyObject");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
    }

    SECTION("Object variable with unary operator (legacy and extensions)") {
      auto node = parser.ParseExpression("-MyObjectVariable");
      REQUIRE(node != nullptr);
      // This is a legacy object variable, we don't pass the object name.
      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -) can't be used in variable names. Remove "
            "the operator from the variable name.");
    }

    SECTION("Object variable with operator (legacy and extensions)") {
      auto node = parser.ParseExpression("MyObjectVariable+MyObjectVariable");
      REQUIRE(node != nullptr);
      // This is a legacy object variable, we don't pass the object name.
      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
    }

    SECTION("Object children variable with operator (legacy and extensions)") {
      auto node = parser.ParseExpression(
          "MyObjectStructureVariable.MyChild+MyObjectVariable");
      REQUIRE(node != nullptr);
      // This is a legacy object variable, we don't pass the object name.
      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
    }

    SECTION("Variable with unary operator") {
      auto node = parser.ParseExpression("-MySceneVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -) can't be used in variable names. Remove "
            "the operator from the variable name.");
    }

    SECTION("Variable with unary operator (in variableOrProperty parameter)") {
      auto node = parser.ParseExpression("-MySceneVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "variableOrProperty");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -) can't be used in variable names. Remove "
            "the operator from the variable name.");
    }

    SECTION("Variable with unary operator (in variableOrPropertyOrParameter parameter)") {
      auto node = parser.ParseExpression("-MySceneVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "variableOrPropertyOrParameter");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -) can't be used in variable names. Remove "
            "the operator from the variable name.");
    }

    SECTION("Variable with operator") {
      auto node = parser.ParseExpression("MySceneVariable+MySceneVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
    }

    SECTION("Variable with operator (in variableOrProperty parameter)") {
      auto node = parser.ParseExpression("MySceneVariable+MySceneVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "variableOrProperty");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
    }

    SECTION("Variable with operator (in variableOrPropertyOrParameter parameter)") {
      auto node = parser.ParseExpression("MySceneVariable+MySceneVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "variableOrPropertyOrParameter");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
    }

    SECTION("Children variable with operator") {
      auto node = parser.ParseExpression(
          "MySceneStructureVariable.MyChild+MySceneVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
    }
  }
  
  SECTION("Variable declaration") {
    SECTION("Undeclared variable") {
      auto node = parser.ParseExpression("MyUndeclaredVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "No variable with this name found.");
    }

    SECTION("Undeclared variable in expression") {
      auto node = parser.ParseExpression("MyUndeclaredVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "You must enter a number or a text, wrapped inside double quotes "
              "(example: \"Hello world\"), or a variable name.");
    }

    SECTION("Undeclared object variable") {
      auto node = parser.ParseExpression("MyUndeclaredVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "MyObject");
      node->Visit(validator);
      RequireNoFatalError(validator);
      RequireAllErrorsCount(validator, 1);
      REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
              "This variable does not exist on this object or group.");
    }

    SECTION("Undeclared object variable with children") {
      auto node =
          parser.ParseExpression("MyUndeclaredVariable.MyChild.MyChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "MyObject");
      node->Visit(validator);
      RequireNoFatalError(validator);
      RequireAllErrorsCount(validator, 1);
      REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
              "This variable does not exist on this object or group.");
    }

    SECTION("Undeclared object variable (legacy and extensions)") {
      auto node = parser.ParseExpression("MyUndeclaredVariable");
      REQUIRE(node != nullptr);
      // This is a legacy object variable, we don't pass the object name.
      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "");
      node->Visit(validator);
      RequireNoError(validator);
    }

    SECTION("Undeclared object variable with children (legacy and extensions)") {
      auto node =
          parser.ParseExpression("MyUndeclaredVariable.MyChild.MyChild");
      REQUIRE(node != nullptr);
      // This is a legacy object variable, we don't pass the object name.
      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "objectvar", "");
      node->Visit(validator);
      RequireNoError(validator);
    }

    SECTION("Undeclared object variable in expression") {
      auto node = parser.ParseExpression("MyObject.MyUndeclaredVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "number|string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "This variable does not exist on this object or group.");
    }

    SECTION("Undeclared variable with children") {
      auto node = parser.ParseExpression("MyUndeclaredVariable.MyChild.MyChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "No variable with this name found.");
    }

    SECTION("Variable name collision with an object") {
      auto node = parser.ParseExpression("MySpriteObject");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers,
                                        "variable");
      node->Visit(validator);
      RequireNoFatalError(validator);
      RequireAllErrorsCount(validator, 1);
      REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
              "This variable has the same name as an object. Consider renaming "
              "one or the other.");
    }

    SECTION("Variable name collision with an object (with child-variables)") {
      auto node = parser.ParseExpression("MySpriteObject.MyChild.MyChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireNoFatalError(validator);
      RequireAllErrorsCount(validator, 1);
      REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
              "This variable has the same name as an object. Consider renaming "
              "one or the other.");
    }

    SECTION("Declared scene variable with missing gran-children in expression") {
      // Children of child-variables don't need to be declared.
      auto node = parser.ParseExpression("MySceneStructureVariable.MyChildStructure.MyNonExistingChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }

    SECTION("Declared scene variable with missing gran-children in variable parameter") {
      // Children of child-variables don't need to be declared.
      auto node = parser.ParseExpression("MySceneStructureVariable.MyChildStructure.MyNonExistingChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }

    SECTION("Declared legacy scene variable with missing gran-children in variable parameter") {
      // Children of child-variables don't need to be declared.
      auto node = parser.ParseExpression("MySceneStructureVariable.MyChildStructure.MyNonExistingChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }

    SECTION("Declared project variable") {
      auto node = parser.ParseExpression("MyProjectVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireNoError(validator);
    }

    SECTION("Declared project variable with children") {
      auto node = parser.ParseExpression("MyProjectVariable.MyChild.MyChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "variable");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }

    SECTION("Undeclared legacy pre-scope scene variable") {
      auto node = parser.ParseExpression("MyUndeclaredVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }

    SECTION("Undeclared legacy pre-scope scene variable with children") {
      auto node = parser.ParseExpression("MyUndeclaredVariable.MyChild.MyChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }

    SECTION("Undeclared legacy pre-scope project variable") {
      auto node = parser.ParseExpression("MyUndeclaredVariable");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "globalvar");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }

    SECTION("Undeclared legacy pre-scope project variable with children") {
      auto node = parser.ParseExpression("MyUndeclaredVariable.MyChild.MyChild");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "globalvar");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }
  }

  SECTION("Valid variables") {
    SECTION("simple variable") {
      auto node = parser.ParseExpression("myVariable");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "myVariable");
      REQUIRE(identifierNode.identifierNameLocation.GetStartPosition() == 0);
      REQUIRE(identifierNode.identifierNameLocation.GetEndPosition() == 10);
      REQUIRE(identifierNode.childIdentifierName == "");
      REQUIRE(identifierNode.identifierNameDotLocation.IsValid() == false);
      REQUIRE(identifierNode.childIdentifierNameLocation.IsValid() == false);
    }
    SECTION("child with dot accessor") {
      auto node = parser.ParseExpression("myVariable.myChild");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "myVariable");
      REQUIRE(identifierNode.childIdentifierName == "myChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }
    SECTION("child with brackets accessor") {
      auto node = parser.ParseExpression(
          "myVariable[ \"My named children\"  ]");
      REQUIRE(node != nullptr);
      auto &variableNode = dynamic_cast<gd::VariableNode &>(*node);
      REQUIRE(variableNode.name == "myVariable");
      REQUIRE(variableNode.child != nullptr);
      auto &childNode =
          dynamic_cast<gd::VariableBracketAccessorNode &>(*variableNode.child);
      REQUIRE(childNode.expression != nullptr);
      auto &textNode = dynamic_cast<gd::TextNode &>(*childNode.expression);
      REQUIRE(textNode.text == "My named children");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }
    SECTION("child with brackets then dot") {
      auto node = parser.ParseExpression(
          "myVariable[ \"My named children\"  ] . grandChild");
      REQUIRE(node != nullptr);
      auto &variableNode = dynamic_cast<gd::VariableNode &>(*node);
      REQUIRE(variableNode.name == "myVariable");
      REQUIRE(variableNode.child != nullptr);
      auto &childNode =
          dynamic_cast<gd::VariableBracketAccessorNode &>(*variableNode.child);
      REQUIRE(childNode.child != nullptr);
      auto &grandChildNode =
          dynamic_cast<gd::VariableAccessorNode &>(*childNode.child);
      REQUIRE(grandChildNode.name == "grandChild");

      gd::ExpressionValidator validator(platform, projectScopedContainers, "scenevar");
      node->Visit(validator);
      RequireNoFatalError(validator);
    }
  }

  SECTION("Valid type inferred from expressions with type 'number|string'") {
    {
      auto node = parser.ParseExpression("123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("123 + MyExtension::GetNumber()");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("\"Hello\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "string");
    }
    {
      auto node = parser.ParseExpression(
          "\"Hello\" + MyExtension::ToString(3)");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "string");
    }
  }
  SECTION("Valid type inferred from expressions with type 'number|string', with an known variable first") {
    {
      auto node = parser.ParseExpression("MySceneNumberVariable + 123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("MySceneStringVariable + \"hello world\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "string");
    }
    {
      auto node = parser.ParseExpression("MySceneNumberVariable + MySceneBooleanVariable + 123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("MySceneStringVariable + MySceneBooleanVariable + \"hello world\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "string");
    }
  }
  SECTION("Valid type inferred from expressions with type 'number|string', with an unknown variable first") {
    {
      auto node = parser.ParseExpression("MySceneBooleanVariable + 123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("MySceneBooleanVariable + \"hello world\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "string");
    }
    {
      auto node = parser.ParseExpression("MySceneStructureVariable.MyChildStructure.UnknownSubChild + 123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("MySceneStructureVariable.MyChildStructure.UnknownSubChild + \"hello world\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "string");
    }
  }
  SECTION("Valid type inferred from expressions with type 'number|string', with a property first") {
    gd::PropertiesContainer propertiesContainer(gd::EventsFunctionsContainer::Extension);

    auto projectScopedContainersWithProperties = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
    projectScopedContainersWithProperties.AddPropertiesContainer(propertiesContainer);

    propertiesContainer.InsertNew("MyNumberProperty").SetType("Number");
    propertiesContainer.InsertNew("MyStringProperty").SetType("String");
    propertiesContainer.InsertNew("MyBooleanProperty").SetType("Boolean");
    {
      auto node = parser.ParseExpression("MyNumberProperty + 123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("MyStringProperty + \"hello world\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "string");
    }
    {
      auto node = parser.ParseExpression("MyBooleanProperty + 123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("MyBooleanProperty + \"hello world\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainers, "number|string", *node.get());
      REQUIRE(type == "string");
    }
  }
  SECTION("Valid type inferred from expressions with type 'number|string', with a parameter first") {
    gd::ParameterMetadataContainer parameters;
    parameters.InsertNewParameter("MyNumberParameter", 0).SetType("number");
    parameters.InsertNewParameter("MyStringParameter", 1).SetType("string");
    parameters.InsertNewParameter("MyBooleanParameter", 2).SetType("yesorno");

    auto projectScopedContainersWithParameters = gd::ProjectScopedContainers::MakeNewProjectScopedContainersForProjectAndLayout(project, layout1);
    projectScopedContainersWithParameters.AddParameters(parameters);
    {
      auto node = parser.ParseExpression("MyNumberParameter + 123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "number");
    }
    {
      auto node = parser.ParseExpression("MyStringParameter + \"hello world\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "string");
    }
    {
      auto node = parser.ParseExpression("MyBooleanParameter + \"hello world\"");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "string");
    }
    {
      auto node = parser.ParseExpression("MyBooleanParameter + 123");
      REQUIRE(node != nullptr);
      auto type = gd::ExpressionTypeFinder::GetType(
          platform, projectScopedContainersWithParameters, "number|string", *node.get());
      REQUIRE(type == "number");
    }
  }

  SECTION("Valid operators with variables having different types than the expression") {
    SECTION("Expression/parent type is 'string'") {
      // A trivial test (everything is a string).
      {
        auto node = parser.ParseExpression("\"You have \" + MySceneStringVariable + \" points\"");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
        node->Visit(validator);
        RequireNoError(validator);
      }
      // A string concatenated with a number variable (will have to be casted to a string in code generation)
      {
        auto node = parser.ParseExpression("\"You have \" + MySceneNumberVariable");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
        node->Visit(validator);
        RequireNoError(validator);
      }
      // A string concatenated with a number variable (will have to be casted to a string in code generation)
      // and then with a string again.
      {
        auto node = parser.ParseExpression("\"You have \" + MySceneNumberVariable + \" points\"");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
        node->Visit(validator);
        RequireNoError(validator);
      }
      // A string concatenated with an unknown variable (will have to be casted to a string in code generation)
      // and then with a string again.
      {
        auto node = parser.ParseExpression("\"You have \" + MySceneStructureVariable.MyChildStructure.CantKnownTheTypeSoStayGeneric + \" points\"");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
        node->Visit(validator);
        RequireNoFatalError(validator);
      }
    }
    SECTION("Expression/parent type is 'number'") {
      // A trivial test (everything is a string).
      {
        auto node = parser.ParseExpression("123 + MySceneNumberVariable + 456");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireNoError(validator);
      }
      // A number concatenated with a string variable (will have to be casted to a number in code generation)
      {
        auto node = parser.ParseExpression("123 + MySceneStringVariable");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireNoError(validator);
      }
      // A number concatenated with a string variable (will have to be casted to a number in code generation)
      // and then with a number again.
      {
        auto node = parser.ParseExpression("123 + MySceneStringVariable + 456");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireNoError(validator);
      }
      // A number concatenated with an unknown variable (will have to be casted to a number in code generation)
      // and then with a number again.
      {
        auto node = parser.ParseExpression("123 + MySceneStructureVariable.MyChildStructure.CantKnownTheTypeSoStayGeneric + 456");
        REQUIRE(node != nullptr);

        gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
        node->Visit(validator);
        RequireNoFatalError(validator);
      }
    }
    SECTION("Expression/parent type is 'number|string'") {
      SECTION("Expression/parent inferred type is 'string'") {
        // A trivial test (everything is a string).
        {
          auto node = parser.ParseExpression("\"You have \" + MySceneStringVariable + \" points\"");
          REQUIRE(node != nullptr);

          gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
          node->Visit(validator);
          RequireNoError(validator);
        }
        // A string concatenated with a number variable (will have to be casted to a string in code generation)
        {
          auto node = parser.ParseExpression("\"You have \" + MySceneNumberVariable");
          REQUIRE(node != nullptr);

          gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
          node->Visit(validator);
          RequireNoError(validator);
        }
        // A string concatenated with a number variable (will have to be casted to a string in code generation)
        // and then with a string again.
        {
          auto node = parser.ParseExpression("\"You have \" + MySceneNumberVariable + \" points\"");
          REQUIRE(node != nullptr);

          gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
          node->Visit(validator);
          RequireNoError(validator);
        }
        // A string concatenated with an unknown variable (will have to be casted to a string in code generation)
        // and then with a string again.
        {
          auto node = parser.ParseExpression("\"You have \" + MySceneStructureVariable.MyChildStucture.CantKnownTheTypeSoStayGeneric + \" points\"");
          REQUIRE(node != nullptr);

          gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
          node->Visit(validator);
          RequireNoFatalError(validator);
        }
      }
      SECTION("Expression/parent inferred type is 'number'") {
        // A trivial test (everything is a string).
        {
          auto node = parser.ParseExpression("123 + MySceneNumberVariable + 456");
          REQUIRE(node != nullptr);

          gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
          node->Visit(validator);
          RequireNoError(validator);
        }
        // A number concatenated with a string variable (will have to be casted to a number in code generation)
        {
          auto node = parser.ParseExpression("123 + MySceneStringVariable");
          REQUIRE(node != nullptr);

          gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
          node->Visit(validator);
          RequireNoError(validator);
        }
        // A number concatenated with a string variable (will have to be casted to a number in code generation)
        // and then with a number again.
        {
          auto node = parser.ParseExpression("123 + MySceneStringVariable + 456");
          REQUIRE(node != nullptr);

          gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
          node->Visit(validator);
          RequireNoError(validator);
        }
        // A number concatenated with an unknown variable (will have to be casted to a number in code generation)
        // and then with a number again.
        {
          auto node = parser.ParseExpression("123 + MySceneStructureVariable.MyChildStructure.CantKnownTheTypeSoStayGeneric + 456");
          REQUIRE(node != nullptr);

          gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
          node->Visit(validator);
          RequireNoFatalError(validator);
        }
      }
    }
  }

  SECTION("Invalid operators with variables having different types than the expression") {
    // Try to do a sum between numbers in a string expression
    {
      auto node = parser.ParseExpression("\"You have \" + MySceneNumberVariable + 2 + \" points\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);

      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "You entered a number, but a text was expected (in quotes).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 38);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 39);
    }
    // Try to do a sum between numbers in a number|string expression (that is inferred as a string with the first operand)
    {
      auto node = parser.ParseExpression("\"You have \" + MySceneNumberVariable + 2 + \" points\"");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);

      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "You entered a number, but a text was expected (in quotes).");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 38);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 39);
    }
    // Try to do a string concatenation in a number expression
    {
      auto node = parser.ParseExpression("123 + MySceneStringVariable + \"hello\" + 456");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);

      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "You entered a text, but a number was expected.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 30);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 37);
    }
    // Try to do a string concatenation in a number|string expression (that is inferred as a number with the first operand)
    {
      auto node = parser.ParseExpression("123 + MySceneStringVariable + \"hello\" + 456");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number|string");
      node->Visit(validator);

      RequireFatalErrorsCount(validator, 1);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() == "You entered a text, but a number was expected.");
      REQUIRE(validator.GetFatalErrors()[0]->GetStartPosition() == 30);
      REQUIRE(validator.GetFatalErrors()[0]->GetEndPosition() == 37);
    }
  }

  SECTION("Valid function call with object variable") {
    {
      // Note that in this test we need to use an expression with "objectvar",
      // as ExpressionVariableOwnerFinder depends on this parameter type
      // information.
      auto node = parser.ParseExpression(
          "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(MySpriteObject, "
          "MyVariable, MySpriteObject2, MyVariable2)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto &identifierObject1Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[0]);
      auto &variable1Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[1]);
      auto &identifierObject2Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);
      auto &variable2Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[3]);

      REQUIRE(identifierObject1Node.identifierName == "MySpriteObject");
      REQUIRE(identifierObject2Node.identifierName == "MySpriteObject2");
      REQUIRE(variable1Node.identifierName == "MyVariable");
      REQUIRE(variable2Node.identifierName == "MyVariable2");

      auto variable1ObjectName = gd::ExpressionVariableOwnerFinder::GetObjectName(
          platform, objectsContainersList, "", variable1Node);
      REQUIRE(variable1ObjectName == "MySpriteObject");
      auto variable2ObjectName = gd::ExpressionVariableOwnerFinder::GetObjectName(
          platform, objectsContainersList, "", variable2Node);
      REQUIRE(variable2ObjectName == "MySpriteObject2");

      // Also check the ability to find the last parent of the variables:
      auto lastParentOfVariable1Node = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, variable1Node);
      REQUIRE(lastParentOfVariable1Node.parentVariablesContainer == &mySpriteObject.GetVariables());
      auto lastParentOfVariable2Node = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, variable2Node);
      REQUIRE(lastParentOfVariable2Node.parentVariablesContainer == &mySpriteObject2.GetVariables());

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid function call with 2 object variable from the same object") {
    {
      auto node = parser.ParseExpression(
          "MyExtension::GetStringWith1ObjectParamAnd2ObjectVarParam(MySpriteObject, "
          "MyVariable, MyVariable2)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto &identifierObject1Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[0]);
      auto &variable1Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[1]);
      auto &variable2Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);

      REQUIRE(identifierObject1Node.identifierName == "MySpriteObject");
      REQUIRE(variable1Node.identifierName == "MyVariable");
      REQUIRE(variable2Node.identifierName == "MyVariable2");

      auto variable1ObjectName = gd::ExpressionVariableOwnerFinder::GetObjectName(
          platform, objectsContainersList, "", variable1Node);
      REQUIRE(variable1ObjectName == "MySpriteObject");
      auto variable2ObjectName = gd::ExpressionVariableOwnerFinder::GetObjectName(
          platform, objectsContainersList, "", variable2Node);
      REQUIRE(variable2ObjectName == "MySpriteObject");

      // Also check the ability to find the last parent of the variables:
      auto lastParentOfVariable1Node = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, variable1Node);
      REQUIRE(lastParentOfVariable1Node.parentVariablesContainer == &mySpriteObject.GetVariables());
      auto lastParentOfVariable2Node = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, variable2Node);
      REQUIRE(lastParentOfVariable2Node.parentVariablesContainer == &mySpriteObject.GetVariables());

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid object function call with 1 object variable from the object of the function") {
    {
      auto node = parser.ParseExpression(
          "MySpriteObject.GetObjectVariableAsNumber(MyVariable)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto &variable1Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[0]);

      REQUIRE(variable1Node.identifierName == "MyVariable");

      auto variable1ObjectName = gd::ExpressionVariableOwnerFinder::GetObjectName(
          platform, objectsContainersList, "MySpriteObject", variable1Node);
      REQUIRE(variable1ObjectName == "MySpriteObject");

      // Also check the ability to find the last parent of the variable:
      auto lastParentOfVariable1Node = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, variable1Node);
      REQUIRE(lastParentOfVariable1Node.parentVariablesContainer == &mySpriteObject.GetVariables());

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Valid object function call with 1 object variable from the object of the function with a child") {
    {
      auto node = parser.ParseExpression(
          "MySpriteObject.GetObjectVariableAsNumber(MyVariable.MyChild)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      auto &variable1Node =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[0]);

      REQUIRE(variable1Node.identifierName == "MyVariable");
      REQUIRE(variable1Node.childIdentifierName == "MyChild");

      auto variable1ObjectName = gd::ExpressionVariableOwnerFinder::GetObjectName(
          platform, objectsContainersList, "MySpriteObject", variable1Node);
      REQUIRE(variable1ObjectName == "MySpriteObject");

      // Also check the ability to find the last parent of the variable:
      auto lastParentOfVariable1Node = gd::ExpressionVariablePathFinder::GetLastParentOfNode(
          platform, projectScopedContainers, variable1Node);
      REQUIRE(lastParentOfVariable1Node.parentVariable == &mySpriteObject.GetVariables().Get("MyVariable"));

      gd::ExpressionValidator validator(platform, projectScopedContainers, "number");
      node->Visit(validator);
      RequireNoError(validator);
    }
  }

  SECTION("Function call with an invalid object parameter") {
    {
      // Note that in this test we need to use an expression with "objectvar",
      // as the grammar of the parser depends on this parameter type
      // information.
      auto node = parser.ParseExpression(
          "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(My "
          "badly/written object1, MyVar1, MyObject2, MyVar2)");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used with an object name. Remove "
              "the operator.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "An object name was expected but something else was written. "
              "Enter just the name of the object for this parameter.");
    }
  }

  SECTION("Function call with an invalid variable parameter") {
    {
      // Note that in this test we need to use an expression with "objectvar",
      // as the grammar of the parser depends on this parameter type
      // information.
      auto node = parser.ParseExpression(
          "MyExtension::GetStringWith2ObjectParamAnd2ObjectVarParam(MyObject1, "
          "My badly/written var1, MyObject2, MyVar2)");
      REQUIRE(node != nullptr);

      gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
      node->Visit(validator);
      RequireFatalErrorsCount(validator, 2);
      REQUIRE(validator.GetFatalErrors()[0]->GetMessage() ==
              "Operators (+, -, /, *) can't be used in variable names. Remove "
              "the operator from the variable name.");
      REQUIRE(validator.GetFatalErrors()[1]->GetMessage() ==
              "A variable name was expected but something else was written. "
              "Enter just the name of the variable for this parameter.");
    }
  }

  SECTION(
      "Valid function call with a default behavior") {
    auto node = parser.ParseExpression(
        "FakeObjectWithDefaultBehavior.Effect::GetSomethingRequiringEffectCapability(123)");
    REQUIRE(node != nullptr);

    gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
    node->Visit(validator);
    RequireNoError(validator);
  }

  SECTION(
      "Invalid function call with an object that doesn't have a default behavior") {
    auto node =
        parser.ParseExpression("MySpriteObject.Effect::"
                               "GetSomethingRequiringEffectCapability(123)");
    REQUIRE(node != nullptr);

    gd::ExpressionValidator validator(platform, projectScopedContainers, "string");
    node->Visit(validator);
    RequireNoFatalError(validator);
    RequireAllErrorsCount(validator, 1);
    REQUIRE(validator.GetAllErrors()[0]->GetMessage() ==
            "This behavior is not attached to this object.");
  }

  SECTION("Fuzzy/random tests") {
    {
      auto testExpression = [&parser, platform, projectScopedContainers](const gd::String &expression) {
        auto testExpressionWithType = [&parser, platform, projectScopedContainers,
                                       &expression](const gd::String &type) {
          auto node = parser.ParseExpression(expression);
          REQUIRE(node != nullptr);
          gd::ExpressionValidator validator(platform, projectScopedContainers, type);
          node->Visit(validator);
          REQUIRE(validator.GetFatalErrors().size() != 0);
        };

        testExpressionWithType("number");
        testExpressionWithType("string");
        testExpressionWithType("scenevar");
        testExpressionWithType("globalvar");
        testExpressionWithType("objectvar");
        testExpressionWithType("object");
        testExpressionWithType("objectPtr");
        testExpressionWithType("unknown");
      };

      REQUIRE_NOTHROW(testExpression(""));
      REQUIRE_NOTHROW(
          testExpression("!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
                         "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
                         "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"));
      REQUIRE_NOTHROW(testExpression(
          "2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/"
          "2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/"
          "2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/"
          "2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/"
          "2/2/2/2/2/2/2/2/2/2/2/2/2/2/2/2[]"));
      REQUIRE_NOTHROW(testExpression("-043jovn"));
      REQUIRE_NOTHROW(testExpression("-043jo\t\t\r\n+==\t-vn"));
      REQUIRE_NOTHROW(testExpression("--=frpvlf-=3ok"));
      REQUIRE_NOTHROW(testExpression("-[][\\][\\][]]"));
      REQUIRE_NOTHROW(testExpression("r3o4f-kef03-34=-pf[w]"));
      REQUIRE_NOTHROW(testExpression("-=-+))(_OK*UJKL}{\""));
      REQUIRE_NOTHROW(
          testExpression("\\|\"\\|\"\\|\"w|\"\\\"\\\" \\\\\\\\\" fweewf "
                         "\fe'f\fwe'\te'w\f'reg[pto43o]"));
    }
  }

  SECTION("Location") {
    SECTION("Single node locations") {
      {
        auto node = parser.ParseExpression("\"hello world\"");
        REQUIRE(node != nullptr);
        auto &textNode = dynamic_cast<gd::TextNode &>(*node);
        REQUIRE(textNode.text == "hello world");
        REQUIRE(textNode.location.GetStartPosition() == 0);
        REQUIRE(textNode.location.GetEndPosition() == 13);
      }
      {
        auto node = parser.ParseExpression("3.14159");
        REQUIRE(node != nullptr);
        auto &numberNode = dynamic_cast<gd::NumberNode &>(*node);
        REQUIRE(numberNode.number == "3.14159");
        REQUIRE(numberNode.location.GetStartPosition() == 0);
        REQUIRE(numberNode.location.GetEndPosition() == 7);
      }
      {
        auto node = parser.ParseExpression("345 +  678");
        REQUIRE(node != nullptr);
        auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
        REQUIRE(operatorNode.location.GetStartPosition() == 0);
        REQUIRE(operatorNode.location.GetEndPosition() == 10);
        REQUIRE(operatorNode.leftHandSide != nullptr);
        REQUIRE(operatorNode.rightHandSide != nullptr);
        REQUIRE(operatorNode.leftHandSide->location.GetStartPosition() == 0);
        REQUIRE(operatorNode.leftHandSide->location.GetEndPosition() == 3);
        REQUIRE(operatorNode.rightHandSide->location.GetStartPosition() == 7);
        REQUIRE(operatorNode.rightHandSide->location.GetEndPosition() == 10);
      }
    }
    SECTION("Variable locations (simple variable name)") {
      auto node = parser.ParseExpression("MyVariable");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "MyVariable");
      REQUIRE(identifierNode.location.GetStartPosition() == 0);
      REQUIRE(identifierNode.location.GetEndPosition() == 10);
      REQUIRE(identifierNode.childIdentifierName == "");
    }
    SECTION("Variable locations (with child)") {
      auto node = parser.ParseExpression("MyVariable.MyChild");
      REQUIRE(node != nullptr);
      auto &identifierNode = dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "MyVariable");
      REQUIRE(identifierNode.location.GetStartPosition() == 0);
      REQUIRE(identifierNode.location.GetEndPosition() == 18);
      REQUIRE(identifierNode.identifierNameLocation.GetStartPosition() == 0);
      REQUIRE(identifierNode.identifierNameLocation.GetEndPosition() == 10);
      REQUIRE(identifierNode.identifierNameDotLocation.GetStartPosition() == 10);
      REQUIRE(identifierNode.identifierNameDotLocation.GetEndPosition() == 11);
      REQUIRE(identifierNode.childIdentifierName == "MyChild");
      REQUIRE(identifierNode.childIdentifierNameLocation.GetStartPosition() == 11);
      REQUIRE(identifierNode.childIdentifierNameLocation.GetEndPosition() == 18);
    }
    SECTION("Free function locations") {
      auto node =
          parser.ParseExpression("WhateverFunction(1, \"2\", three)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "WhateverFunction");
      REQUIRE(functionNode.parameters.size() == 3);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*functionNode.parameters[0]);
      auto &textNode =
          dynamic_cast<gd::TextNode &>(*functionNode.parameters[1]);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);

      REQUIRE(numberNode.number == "1");
      REQUIRE(textNode.text == "2");
      REQUIRE(identifierNode.identifierName == "three");

      REQUIRE(functionNode.location.GetStartPosition() == 0);
      REQUIRE(functionNode.location.GetEndPosition() == 31);
      REQUIRE(functionNode.objectNameLocation.IsValid() == false);
      REQUIRE(functionNode.objectNameDotLocation.IsValid() == false);
      REQUIRE(functionNode.behaviorNameLocation.IsValid() == false);
      REQUIRE(functionNode.behaviorNameNamespaceSeparatorLocation.IsValid() ==
              false);
      REQUIRE(functionNode.functionNameLocation.GetStartPosition() == 0);
      REQUIRE(functionNode.functionNameLocation.GetEndPosition() == 16);
      REQUIRE(functionNode.openingParenthesisLocation.GetStartPosition() == 16);
      REQUIRE(functionNode.openingParenthesisLocation.GetEndPosition() == 17);
      REQUIRE(numberNode.location.GetStartPosition() == 17);
      REQUIRE(numberNode.location.GetEndPosition() == 18);
      REQUIRE(textNode.location.GetStartPosition() == 20);
      REQUIRE(textNode.location.GetEndPosition() == 23);
      REQUIRE(identifierNode.location.GetStartPosition() == 25);
      REQUIRE(identifierNode.location.GetEndPosition() == 30);
      REQUIRE(functionNode.closingParenthesisLocation.GetStartPosition() == 30);
      REQUIRE(functionNode.closingParenthesisLocation.GetEndPosition() == 31);
    }
    SECTION("Free function locations (with whitespaces)") {
      auto node = parser.ParseExpression("WhateverFunction  (1, \"2\", three)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "WhateverFunction");
      REQUIRE(functionNode.parameters.size() == 3);

      REQUIRE(functionNode.location.GetStartPosition() == 0);
      REQUIRE(functionNode.location.GetEndPosition() == 33);
      REQUIRE(functionNode.objectNameLocation.IsValid() == false);
      REQUIRE(functionNode.objectNameDotLocation.IsValid() == false);
      REQUIRE(functionNode.behaviorNameLocation.IsValid() == false);
      REQUIRE(functionNode.behaviorNameNamespaceSeparatorLocation.IsValid() ==
              false);
      REQUIRE(functionNode.functionNameLocation.GetStartPosition() == 0);
      REQUIRE(functionNode.functionNameLocation.GetEndPosition() == 16);
      REQUIRE(functionNode.openingParenthesisLocation.GetStartPosition() == 18);
      REQUIRE(functionNode.openingParenthesisLocation.GetEndPosition() == 19);
      REQUIRE(functionNode.closingParenthesisLocation.GetStartPosition() == 32);
      REQUIRE(functionNode.closingParenthesisLocation.GetEndPosition() == 33);
    }
    SECTION("Object function locations") {
      auto node = parser.ParseExpression(
          "WhateverObject.WhateverFunction(1, \"2\", three)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "WhateverFunction");
      REQUIRE(functionNode.objectName == "WhateverObject");
      REQUIRE(functionNode.parameters.size() == 3);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*functionNode.parameters[0]);
      auto &textNode =
          dynamic_cast<gd::TextNode &>(*functionNode.parameters[1]);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);

      REQUIRE(numberNode.number == "1");
      REQUIRE(textNode.text == "2");
      REQUIRE(identifierNode.identifierName == "three");

      REQUIRE(functionNode.location.GetStartPosition() == 0);
      REQUIRE(functionNode.location.GetEndPosition() == 46);
      REQUIRE(functionNode.objectNameLocation.GetStartPosition() == 0);
      REQUIRE(functionNode.objectNameLocation.GetEndPosition() == 14);
      REQUIRE(functionNode.objectNameDotLocation.GetStartPosition() == 14);
      REQUIRE(functionNode.objectNameDotLocation.GetEndPosition() == 15);
      REQUIRE(functionNode.behaviorNameLocation.IsValid() == false);
      REQUIRE(functionNode.behaviorNameNamespaceSeparatorLocation.IsValid() ==
              false);
      REQUIRE(functionNode.functionNameLocation.GetStartPosition() == 15);
      REQUIRE(functionNode.functionNameLocation.GetEndPosition() == 31);
      REQUIRE(functionNode.openingParenthesisLocation.GetStartPosition() == 31);
      REQUIRE(functionNode.openingParenthesisLocation.GetEndPosition() == 32);
      REQUIRE(numberNode.location.GetStartPosition() == 32);
      REQUIRE(numberNode.location.GetEndPosition() == 33);
      REQUIRE(textNode.location.GetStartPosition() == 35);
      REQUIRE(textNode.location.GetEndPosition() == 38);
      REQUIRE(identifierNode.location.GetStartPosition() == 40);
      REQUIRE(identifierNode.location.GetEndPosition() == 45);
      REQUIRE(functionNode.closingParenthesisLocation.GetStartPosition() == 45);
      REQUIRE(functionNode.closingParenthesisLocation.GetEndPosition() == 46);
    }
    SECTION("Object function name locations") {
      auto node =
          parser.ParseExpression("WhateverObject.WhateverFunction");
      REQUIRE(node != nullptr);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "WhateverObject");
      REQUIRE(identifierNode.childIdentifierName ==
              "WhateverFunction");

      REQUIRE(identifierNode.location.GetStartPosition() == 0);
      REQUIRE(identifierNode.location.GetEndPosition() == 31);
      REQUIRE(identifierNode.identifierNameLocation.GetStartPosition() ==
              0);
      REQUIRE(identifierNode.identifierNameLocation.GetEndPosition() == 14);
      REQUIRE(identifierNode.identifierNameDotLocation.GetStartPosition() ==
              14);
      REQUIRE(identifierNode.identifierNameDotLocation.GetEndPosition() ==
              15);
      REQUIRE(identifierNode.childIdentifierNameLocation
                  .GetStartPosition() == 15);
      REQUIRE(identifierNode.childIdentifierNameLocation
                  .GetEndPosition() == 31);
    }
    SECTION("Object function name locations (with whitespace)") {
      auto node = parser.ParseExpression(
          "WhateverObject  .  WhateverFunction  ");
      REQUIRE(node != nullptr);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "WhateverObject");
      REQUIRE(identifierNode.childIdentifierName ==
              "WhateverFunction");

      REQUIRE(identifierNode.location.GetStartPosition() == 0);
      REQUIRE(identifierNode.location.GetEndPosition() == 37);
      REQUIRE(identifierNode.identifierNameLocation.GetStartPosition() ==
              0);
      REQUIRE(identifierNode.identifierNameLocation.GetEndPosition() == 14);
      REQUIRE(identifierNode.identifierNameDotLocation.GetStartPosition() ==
              16);
      REQUIRE(identifierNode.identifierNameDotLocation.GetEndPosition() ==
              17);
      REQUIRE(identifierNode.childIdentifierNameLocation
                  .GetStartPosition() == 19);
      REQUIRE(identifierNode.childIdentifierNameLocation
                  .GetEndPosition() == 35);
    }
    SECTION("Object function locations (with whitespaces)") {
      auto node = parser.ParseExpression(
          "WhateverObject . WhateverFunction (1, \"2\", three)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "WhateverFunction");
      REQUIRE(functionNode.objectName == "WhateverObject");

      REQUIRE(functionNode.location.GetStartPosition() == 0);
      REQUIRE(functionNode.location.GetEndPosition() == 49);
      REQUIRE(functionNode.objectNameLocation.GetStartPosition() == 0);
      REQUIRE(functionNode.objectNameLocation.GetEndPosition() == 14);
      REQUIRE(functionNode.objectNameDotLocation.GetStartPosition() == 15);
      REQUIRE(functionNode.objectNameDotLocation.GetEndPosition() == 16);
      REQUIRE(functionNode.functionNameLocation.GetStartPosition() == 17);
      REQUIRE(functionNode.functionNameLocation.GetEndPosition() == 33);
      REQUIRE(functionNode.openingParenthesisLocation.GetStartPosition() == 34);
      REQUIRE(functionNode.openingParenthesisLocation.GetEndPosition() == 35);
      REQUIRE(functionNode.closingParenthesisLocation.GetStartPosition() == 48);
      REQUIRE(functionNode.closingParenthesisLocation.GetEndPosition() == 49);
    }
    SECTION("Behavior function locations") {
      auto node = parser.ParseExpression(
          "WhateverObject.WhateverBehavior::WhateverFunction(1, \"2\", three)");
      REQUIRE(node != nullptr);
      auto &functionNode = dynamic_cast<gd::FunctionCallNode &>(*node);
      REQUIRE(functionNode.functionName == "WhateverFunction");
      REQUIRE(functionNode.objectName == "WhateverObject");
      REQUIRE(functionNode.behaviorName == "WhateverBehavior");
      REQUIRE(functionNode.parameters.size() == 3);
      auto &numberNode =
          dynamic_cast<gd::NumberNode &>(*functionNode.parameters[0]);
      auto &textNode =
          dynamic_cast<gd::TextNode &>(*functionNode.parameters[1]);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*functionNode.parameters[2]);

      REQUIRE(numberNode.number == "1");
      REQUIRE(textNode.text == "2");
      REQUIRE(identifierNode.identifierName == "three");

      REQUIRE(functionNode.location.GetStartPosition() == 0);
      REQUIRE(functionNode.location.GetEndPosition() == 64);
      REQUIRE(functionNode.objectNameLocation.GetStartPosition() == 0);
      REQUIRE(functionNode.objectNameLocation.GetEndPosition() == 14);
      REQUIRE(functionNode.objectNameDotLocation.GetStartPosition() == 14);
      REQUIRE(functionNode.objectNameDotLocation.GetEndPosition() == 15);
      REQUIRE(functionNode.behaviorNameLocation.GetStartPosition() == 15);
      REQUIRE(functionNode.behaviorNameLocation.GetEndPosition() == 31);
      REQUIRE(functionNode.behaviorNameNamespaceSeparatorLocation
                  .GetStartPosition() == 31);
      REQUIRE(functionNode.behaviorNameNamespaceSeparatorLocation
                  .GetEndPosition() == 33);
      REQUIRE(functionNode.functionNameLocation.GetStartPosition() == 33);
      REQUIRE(functionNode.functionNameLocation.GetEndPosition() == 49);
      REQUIRE(functionNode.openingParenthesisLocation.GetStartPosition() == 49);
      REQUIRE(functionNode.openingParenthesisLocation.GetEndPosition() == 50);
      REQUIRE(numberNode.location.GetStartPosition() == 50);
      REQUIRE(numberNode.location.GetEndPosition() == 51);
      REQUIRE(textNode.location.GetStartPosition() == 53);
      REQUIRE(textNode.location.GetEndPosition() == 56);
      REQUIRE(identifierNode.location.GetStartPosition() == 58);
      REQUIRE(identifierNode.location.GetEndPosition() == 63);
      REQUIRE(functionNode.closingParenthesisLocation.GetStartPosition() == 63);
      REQUIRE(functionNode.closingParenthesisLocation.GetEndPosition() == 64);
    }
    SECTION("Behavior function name locations (with whitespace)") {
      auto node = parser.ParseExpression(
          "WhateverObject  .  WhateverFunction  ");
      REQUIRE(node != nullptr);
      auto &identifierNode =
          dynamic_cast<gd::IdentifierNode &>(*node);
      REQUIRE(identifierNode.identifierName == "WhateverObject");
      REQUIRE(identifierNode.childIdentifierName ==
              "WhateverFunction");

      REQUIRE(identifierNode.location.GetStartPosition() == 0);
      REQUIRE(identifierNode.location.GetEndPosition() == 37);
      REQUIRE(identifierNode.identifierNameLocation.GetStartPosition() ==
              0);
      REQUIRE(identifierNode.identifierNameLocation.GetEndPosition() == 14);
      REQUIRE(identifierNode.identifierNameDotLocation.GetStartPosition() ==
              16);
      REQUIRE(identifierNode.identifierNameDotLocation.GetEndPosition() ==
              17);
      REQUIRE(identifierNode.childIdentifierNameLocation
                  .GetStartPosition() == 19);
      REQUIRE(identifierNode.childIdentifierNameLocation
                  .GetEndPosition() == 35);
    }
    SECTION("Behavior function name locations") {
      auto node = parser.ParseExpression(
          "WhateverObject.WhateverBehavior::WhateverFunction");
      REQUIRE(node != nullptr);
      auto &objectFunctionNameNode =
          dynamic_cast<gd::ObjectFunctionNameNode &>(*node);
      REQUIRE(objectFunctionNameNode.objectName == "WhateverObject");
      REQUIRE(objectFunctionNameNode.objectFunctionOrBehaviorName ==
              "WhateverBehavior");
      REQUIRE(objectFunctionNameNode.behaviorFunctionName ==
              "WhateverFunction");

      REQUIRE(objectFunctionNameNode.location.GetStartPosition() == 0);
      REQUIRE(objectFunctionNameNode.location.GetEndPosition() == 49);
      REQUIRE(objectFunctionNameNode.objectNameLocation.GetStartPosition() ==
              0);
      REQUIRE(objectFunctionNameNode.objectNameLocation.GetEndPosition() == 14);
      REQUIRE(objectFunctionNameNode.objectNameDotLocation.GetStartPosition() ==
              14);
      REQUIRE(objectFunctionNameNode.objectNameDotLocation.GetEndPosition() ==
              15);
      REQUIRE(objectFunctionNameNode.objectFunctionOrBehaviorNameLocation
                  .GetStartPosition() == 15);
      REQUIRE(objectFunctionNameNode.objectFunctionOrBehaviorNameLocation
                  .GetEndPosition() == 31);
      REQUIRE(objectFunctionNameNode.behaviorNameNamespaceSeparatorLocation
                  .GetStartPosition() == 31);
      REQUIRE(objectFunctionNameNode.behaviorNameNamespaceSeparatorLocation
                  .GetEndPosition() == 33);
      REQUIRE(objectFunctionNameNode.behaviorFunctionNameLocation
                  .GetStartPosition() == 33);
      REQUIRE(objectFunctionNameNode.behaviorFunctionNameLocation
                  .GetEndPosition() == 49);
    }
    SECTION("Behavior function name locations (with whitespace)") {
      auto node = parser.ParseExpression(
          "WhateverObject.WhateverBehavior  ::  WhateverFunction");
      REQUIRE(node != nullptr);
      auto &objectFunctionNameNode =
          dynamic_cast<gd::ObjectFunctionNameNode &>(*node);
      REQUIRE(objectFunctionNameNode.objectName == "WhateverObject");
      REQUIRE(objectFunctionNameNode.objectFunctionOrBehaviorName ==
              "WhateverBehavior");
      REQUIRE(objectFunctionNameNode.behaviorFunctionName ==
              "WhateverFunction");

      REQUIRE(objectFunctionNameNode.location.GetStartPosition() == 0);
      REQUIRE(objectFunctionNameNode.location.GetEndPosition() == 53);
      REQUIRE(objectFunctionNameNode.objectNameLocation.GetStartPosition() ==
              0);
      REQUIRE(objectFunctionNameNode.objectNameLocation.GetEndPosition() == 14);
      REQUIRE(objectFunctionNameNode.objectNameDotLocation.GetStartPosition() ==
              14);
      REQUIRE(objectFunctionNameNode.objectNameDotLocation.GetEndPosition() ==
              15);
      REQUIRE(objectFunctionNameNode.objectFunctionOrBehaviorNameLocation
                  .GetStartPosition() == 15);
      REQUIRE(objectFunctionNameNode.objectFunctionOrBehaviorNameLocation
                  .GetEndPosition() == 31);
      REQUIRE(objectFunctionNameNode.behaviorNameNamespaceSeparatorLocation
                  .GetStartPosition() == 33);
      REQUIRE(objectFunctionNameNode.behaviorNameNamespaceSeparatorLocation
                  .GetEndPosition() == 35);
      REQUIRE(objectFunctionNameNode.behaviorFunctionNameLocation
                  .GetStartPosition() == 37);
      REQUIRE(objectFunctionNameNode.behaviorFunctionNameLocation
                  .GetEndPosition() == 53);
    }
    SECTION("Invalid/partial expression locations") {
      {
        auto node = parser.ParseExpression("3.14159 + ");
        REQUIRE(node != nullptr);
        auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
        REQUIRE(operatorNode.leftHandSide != nullptr);
        REQUIRE(operatorNode.rightHandSide != nullptr);
        REQUIRE(operatorNode.location.GetStartPosition() == 0);
        REQUIRE(operatorNode.location.GetEndPosition() == 10);

        auto &numberNode =
            dynamic_cast<gd::NumberNode &>(*operatorNode.leftHandSide);
        auto &emptyNode =
            dynamic_cast<gd::EmptyNode &>(*operatorNode.rightHandSide);
        REQUIRE(numberNode.location.GetStartPosition() == 0);
        REQUIRE(numberNode.location.GetEndPosition() == 7);
        REQUIRE(emptyNode.location.GetStartPosition() == 10);
        REQUIRE(emptyNode.location.GetEndPosition() == 10);
      }
      {
        auto node = parser.ParseExpression("\"abcde\" + ");
        REQUIRE(node != nullptr);
        auto &operatorNode = dynamic_cast<gd::OperatorNode &>(*node);
        REQUIRE(operatorNode.leftHandSide != nullptr);
        REQUIRE(operatorNode.rightHandSide != nullptr);
        REQUIRE(operatorNode.location.GetStartPosition() == 0);
        REQUIRE(operatorNode.location.GetEndPosition() == 10);

        auto &textNode =
            dynamic_cast<gd::TextNode &>(*operatorNode.leftHandSide);
        auto &emptyNode =
            dynamic_cast<gd::EmptyNode &>(*operatorNode.rightHandSide);
        REQUIRE(textNode.location.GetStartPosition() == 0);
        REQUIRE(textNode.location.GetEndPosition() == 7);
        REQUIRE(emptyNode.location.GetStartPosition() == 10);
        REQUIRE(emptyNode.location.GetEndPosition() == 10);
      }
    }
  }
}
