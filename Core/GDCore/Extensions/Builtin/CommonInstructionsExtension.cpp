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
          _("True if at least one sub-condition is true.\n\n"
            "Picked objects: the action only sees objects picked by a "
            "true branch. Objects mentioned only by false branches end "
            "up with no selection.\n\n"
            "Use this when the action acts on the specific object whose "
            "condition was tested.\n"
            "Example: \"Door collided with Player OR Coin collided with "
            "Player\" → hide the touched object. (When the Door branch "
            "fires, the Door and Player from that collision are picked; "
            "the Coin is not selected, so an action on Coin does "
            "nothing.)"),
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
          _("True if at least one sub-condition is true.\n\n"
            "Picked objects stay the same as before the Or, unless a "
            "true branch explicitly filters them. A true branch that "
            "does not reference an object leaves that object's "
            "selection alone.\n\n"
            "Use this when the action acts on an object that some "
            "branches do not mention.\n"
            "Example: \"Text input is submitted OR Submit button is "
            "clicked\" → set a variable to the text input's value. "
            "(The button branch doesn't pick the text input; with the "
            "regular Or the input would no longer be selected.)"),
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
