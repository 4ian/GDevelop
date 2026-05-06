/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "AllBuiltinExtensions.h"
#include "GDCore/Events/Builtin/CommentEvent.h"
#include "GDCore/Events/Builtin/ElseEvent.h"
#include "GDCore/Events/Builtin/ForEachChildVariableEvent.h"
#include "GDCore/Events/Builtin/ForEachEvent.h"
#include "GDCore/Events/Builtin/GroupEvent.h"
#include "GDCore/Events/Builtin/LinkEvent.h"
#include "GDCore/Events/Builtin/RepeatEvent.h"
#include "GDCore/Events/Builtin/StandardEvent.h"
#include "GDCore/Events/Builtin/WhileEvent.h"
#include "GDCore/Events/Event.h"
#include "GDCore/Tools/Localization.h"

using namespace std;
namespace gd {

void GD_CORE_API
BuiltinExtensionsImplementer::ImplementsCommonInstructionsExtension(
    gd::PlatformExtension& extension) {
  extension
      .SetExtensionInformation(
          "BuiltinCommonInstructions",
          _("Events and control flow"),
          "GDevelop comes with a set of events and conditions that allow to "
          "express the game logic and rules.",
          "Florian Rival",
          "Open source (MIT License)")
      .SetShortDescription("Standard events, sub-events, for-each, repeat, while, event groups, links to external events.")
      .SetCategory("Advanced")
      .SetExtensionHelpPath("/all-features/advanced-conditions");
  extension
      .AddInstructionOrExpressionGroupMetadata(_("Events and control flow"))
      .SetIcon("res/conditions/toujours24_black.png");

  // This condition is deprecated as this does not bring anything new
  // and can be confusing or misleading for beginners.
  extension
      .AddCondition("Always",
                    _("Always"),
                    _("This condition always returns true (or always false, if "
                      "the condition is inverted)."),
                    _("Always"),
                    "",
                    "res/conditions/toujours24_black.png",
                    "res/conditions/toujours_black.png")
      .SetHelpPath("/all-features/advanced-conditions")
      .AddCodeOnlyParameter("conditionInverted", "")
      .MarkAsAdvanced()
      .SetHidden();

  // Compatibility with GD <= 5.0.127
  extension
      .AddDuplicatedCondition(
          "Toujours", "BuiltinCommonInstructions::Always", {.unscoped = true})
      .SetHidden();
  // end of compatibility code

  extension
      .AddCondition(
          "Or",
          _("Or"),
          _("Checks if at least one sub-condition is true. If no "
            "sub-condition is specified, it will always be false. "
            "This is rarely used — multiple events and sub-events are "
            "usually a better approach.\n\n"
            "Picked objects: each branch contributes the objects it "
            "actually picked. Objects that no true branch referenced are "
            "left as they were before the Or."),
          _("If one of these conditions is true:"),
          "",
          "res/conditions/or24_black.png",
          "res/conditions/or_black.png")
      .SetCanHaveSubInstructions()
      .MarkAsAdvanced();

  extension
      .AddCondition(
          "OrDistributive",
          _("Or (independent object picking)"),
          _("Checks if at least one sub-condition is true, while keeping "
            "object picking independent across branches. A branch that "
            "does not constrain a given object behaves as if all instances "
            "of that object were picked for that branch (instead of "
            "contributing nothing).\n\n"
            "Use this when the action acts on objects that are unrelated "
            "to the branch that fired (for example: \"text input was "
            "submitted OR submit button was clicked\" → read the text "
            "input). Do not use this when the action should act only on "
            "the specific object whose state was tested in the branch "
            "that fired (for example: \"door collided OR coin collided\" "
            "→ hide the touched object) — use the regular Or for that."),
          _("If one of these conditions is true (independent object "
            "picking):"),
          "",
          "res/conditions/or24_black.png",
          "res/conditions/or_black.png")
      .SetCanHaveSubInstructions()
      .MarkAsAdvanced();

  extension
      .AddCondition(
          "And",
          _("And"),
          _("Checks if all sub-conditions are true. If no sub-condition is "
            "specified, it will always be false. This is rarely needed, as "
            "events already check all conditions before running actions."),
          _("If all of these conditions are true:"),
          "",
          "res/conditions/and24_black.png",
          "res/conditions/and_black.png")
      .SetCanHaveSubInstructions()
      .MarkAsAdvanced();

  extension
      .AddCondition("Not",
                    _("Not"),
                    _("Returns the opposite of the sub-condition(s) result. "
                      "This is rarely needed, as most conditions can be "
                      "inverted or expressed more simply."),
                    _("Invert the logical result of these conditions:"),
                    "",
                    "res/conditions/not24_black.png",
                    "res/conditions/not_black.png")
      .SetCanHaveSubInstructions()
      .MarkAsAdvanced();

  extension
      .AddCondition(
          "Once",
          _("Trigger once while true"),
          _("Run the actions once when the previous conditions are true. If "
            "they become false and later true again, the actions will run "
            "again.\nThis condition is always last in the list.\n\nNote: "
            "internally, this uses a global trigger state; it's not "
            "tracked per object instance. Be careful if you use this in a loop "
            "or For Each event (consider using object variables instead if "
            "needed)."),
          _("Trigger once"),
          "",
          "res/conditions/once24.png",
          "res/conditions/once.png")
      .SetHelpPath("/all-features/advanced-conditions/trigger-once");

  extension
      .AddCondition("CompareNumbers",
                    _("Compare two numbers"),
                    _("Compare the two numbers. It does not pick objects: with an "
                      "object expression (like Enemy.X()), only the first "
                      "instance is compared. To compare each instance, use a "
                      "condition of the object (or a \"For each object\" "
                      "event)."),
                    _("_PARAM0_ _PARAM1_ _PARAM2_"),
                    "",
                    "res/conditions/egal24_black.png",
                    "res/conditions/egal_black.png")
      .SetHelpPath("/all-features/advanced-conditions")
      .AddParameter("expression", _("First expression"))
      .AddParameter("relationalOperator", _("Sign of the test"), "number")
      .AddParameter("expression", _("Second expression"))
      .MarkAsAdvanced();

  // Compatibility with GD <= 5.0.127
  extension
      .AddDuplicatedCondition("Egal",
                              "BuiltinCommonInstructions::CompareNumbers",
                              {.unscoped = true})
      .SetHidden();
  // end of compatibility code

  extension
      .AddCondition("CompareStrings",
                    _("Compare two strings"),
                    _("Compare the two strings. It does not pick objects: with an "
                      "object expression (like Enemy.X()), only the first "
                      "instance is compared. To compare each instance, use a "
                      "condition of the object (or a \"For each object\" "
                      "event)."),
                    _("_PARAM0_ _PARAM1_ _PARAM2_"),
                    "",
                    "res/conditions/egal24_black.png",
                    "res/conditions/egal_black.png")
      .SetHelpPath("/all-features/advanced-conditions")
      .AddParameter("string", _("First string expression"))
      .AddParameter("relationalOperator", _("Sign of the test"), "string")
      .AddParameter("string", _("Second string expression"))
      .MarkAsAdvanced();

  // Compatibility with GD <= 5.0.127
  extension
      .AddDuplicatedCondition("StrEqual",
                              "BuiltinCommonInstructions::CompareStrings",
                              {.unscoped = true})
      .SetHidden();
  // end of compatibility code

  extension.AddEvent(
      "Standard",
      _("Standard event"),
      _("Standard event: Actions are run if conditions are fulfilled."),
      "",
      "res/eventaddicon.png",
      std::make_shared<gd::StandardEvent>());

  extension.AddEvent("Else",
                     _("Else"),
                     _("Else event: Actions are run if previous events in the chain were not fulfilled."),
                     "",
                     "res/eventaddicon.png",
                     std::make_shared<gd::ElseEvent>());

  extension.AddEvent("Link",
                     _("Link external events"),
                     _("Link to external events."),
                     "",
                     "res/lienaddicon.png",
                     std::make_shared<gd::LinkEvent>());

  extension.AddEvent("Comment",
                     _("Comment"),
                     _("Event displaying a text in the events editor."),
                     "",
                     "res/comment.png",
                     std::make_shared<gd::CommentEvent>());

  extension.AddEvent("While",
                     _("While"),
                     _("Repeat the event while the conditions are true."),
                     "",
                     "res/while.png",
                     std::make_shared<gd::WhileEvent>());

  extension.AddEvent("Repeat",
                     _("Repeat"),
                     _("Repeat the event for a specified number of times."),
                     "",
                     "res/repeat.png",
                     std::make_shared<gd::RepeatEvent>());

  extension.AddEvent("ForEach",
                     _("For each object"),
                     _("Repeat the event for each specified object."),
                     "",
                     "res/foreach.png",
                     std::make_shared<gd::ForEachEvent>());

  extension.AddEvent(
      "ForEachChildVariable",
      _("For each child variable (of a structure or array)"),
      _("Repeat the event for each child variable of a structure or array."),
      "",
      "res/foreach.png",
      std::make_shared<gd::ForEachChildVariableEvent>());

  extension.AddEvent("Group",
                     _("Event group"),
                     _("Group containing events."),
                     "",
                     "res/foreach.png",
                     std::make_shared<gd::GroupEvent>());
}

}  // namespace gd
