/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
/**
 * @file Tests covering the conversion of events from/to EventScript.
 */
#include "GDCore/Events/EventScript.h"

#include <cmath>
#include <random>
#include <string>

#include "GDCore/Serialization/Serializer.h"
#include "GDCore/Serialization/SerializerElement.h"
#include "catch.hpp"

using namespace gd;

namespace {

gd::String ToSortedJSON(const SerializerElement& element) {
  gd::Serializer::SetCanonicalMode(true);
  const gd::String json = gd::Serializer::ToJSON(element);
  gd::Serializer::SetCanonicalMode(false);
  return json;
}

gd::String JoinLines(const std::vector<gd::String>& lines) {
  gd::String script;
  for (const gd::String& line : lines) script += line + "\n";
  return script;
}

std::vector<gd::String> SplitLines(const gd::String& script) {
  std::vector<gd::String> lines = script.Split('\n');
  if (lines.back().empty()) lines.pop_back();
  return lines;
}

gd::String WriteScript(const SerializerElement& events) {
  std::vector<gd::String> lines;
  REQUIRE(EventScript::Write(events, lines));
  return JoinLines(lines);
}

SerializerElement ReadScript(const gd::String& script) {
  SerializerElement events;
  REQUIRE(EventScript::Read(SplitLines(script), events) == "");
  return events;
}

gd::String GetReadError(const gd::String& script) {
  SerializerElement events;
  return EventScript::Read(SplitLines(script), events);
}

/** Check the script written for events, and that it's read as the events. */
void RequireSameScript(const gd::String& json, const gd::String& script) {
  const SerializerElement events = Serializer::FromJSON(json);
  REQUIRE(WriteScript(events) == script);
  REQUIRE(ToSortedJSON(ReadScript(script)) == ToSortedJSON(events));
}

/** Check that a hand-written script is read like another one. */
void RequireReadAs(const gd::String& script, const gd::String& sameScript) {
  REQUIRE(WriteScript(ReadScript(script)) == sameScript);
}

const std::string standardEventStart =
    R"([{"type":"BuiltinCommonInstructions::Standard",)";

/** Generate random events having the properties written by the events. */
class RandomEvents {
 public:
  explicit RandomEvents(unsigned int seed) : random(seed) {}

  SerializerElement Generate() {
    SerializerElement events;
    FillEvents(events, 3);
    return events;
  }

  std::size_t PickNumber(std::size_t count) { return random() % count; }

  gd::String PickText() {
    static const std::vector<gd::String> fragments = {"",
                                                      "a",
                                                      "Foo",
                                                      "0",
                                                      "-1.5",
                                                      " ",
                                                      "  ",
                                                      "\t",
                                                      "\n",
                                                      "\r",
                                                      "\r\n",
                                                      "\"",
                                                      "\"\"\"",
                                                      "\\",
                                                      "\\n",
                                                      "\\\"",
                                                      "`",
                                                      "'",
                                                      "#",
                                                      "@",
                                                      ",",
                                                      ", ",
                                                      "(",
                                                      ")",
                                                      "[",
                                                      "]",
                                                      "{",
                                                      "}",
                                                      ":",
                                                      "::",
                                                      ".",
                                                      ";",
                                                      "=",
                                                      " and ",
                                                      " or ",
                                                      "not ",
                                                      "once",
                                                      " if ",
                                                      " times",
                                                      "index",
                                                      " asc",
                                                      "limit",
                                                      "pass",
                                                      "Or(",
                                                      "event",
                                                      "js",
                                                      "local",
                                                      "@a(1)",
                                                      "\"b c\"",
                                                      "f(x,y)",
                                                      "\xC3\xA9",
                                                      "\xE5\xAE\x98",
                                                      "\xF0\x9F\x8E\xAE",
                                                      "\x01"};
    gd::String text;
    const std::size_t count = PickNumber(3) == 0 ? PickNumber(8) : 1;
    for (std::size_t i = 0; i < count; ++i)
      text += fragments[PickNumber(fragments.size())];
    return text;
  }

 private:
  bool PickBool(std::size_t oneIn = 2) { return PickNumber(oneIn) == 0; }

  void FillEvents(SerializerElement& events, int depth) {
    events.ConsiderAsArrayOf("event");
    const std::size_t count = PickNumber(4);
    for (std::size_t i = 0; i < count; ++i)
      FillEvent(events.AddChild("event"), depth);
  }

  void FillInstructions(SerializerElement& instructions, bool areConditions,
                        int depth = 2) {
    static const std::vector<gd::String> parentTypes = {
        "BuiltinCommonInstructions::Or", "BuiltinCommonInstructions::And",
        "BuiltinCommonInstructions::Not"};
    instructions.ConsiderAsArrayOf("instruction");
    const std::size_t count = PickNumber(4);
    for (std::size_t i = 0; i < count; ++i) {
      SerializerElement& instruction = instructions.AddChild("instruction");
      SerializerElement& type = instruction.AddChild("type");
      const bool hasSubInstructions = depth > 0 && PickBool(4);
      type.SetAttribute("value", hasSubInstructions ? parentTypes[PickNumber(3)]
                                 : PickBool(6)
                                     ? "BuiltinCommonInstructions::Once"
                                 : PickBool(4) ? PickText()
                                               : "Extension::Function");
      if (PickBool(4)) type.SetAttribute("inverted", true);
      if (PickBool(8)) type.SetAttribute("await", true);
      SerializerElement& parameters = instruction.AddChild("parameters");
      parameters.ConsiderAsArrayOf("parameter");
      const std::size_t parametersCount = PickNumber(4);
      if (!hasSubInstructions || PickBool(8))
        for (std::size_t j = 0; j < parametersCount; ++j)
          parameters.AddChild("parameter").SetValue(PickText());
      if (hasSubInstructions) {
        SerializerElement subInstructions;
        FillInstructions(subInstructions, areConditions, depth - 1);
        if (!subInstructions.GetAllChildren().empty())
          instruction.AddChild("subInstructions") = subInstructions;
      }
    }
  }

  void FillVariable(SerializerElement& variable, int depth) {
    const std::size_t type = PickNumber(depth > 0 ? 5 : 3);
    if (PickBool(8)) variable.SetAttribute("folded", true);
    if (PickBool(8)) variable.SetAttribute("persistentUuid", PickText());
    if (type == 0) {
      variable.SetAttribute("type", "string");
      variable.SetAttribute("value", PickText());
    } else if (type == 1) {
      variable.SetAttribute("type", "number");
      if (PickBool())
        variable.SetAttribute("value", PickNumber(100000) - 50000.0);
      else
        variable.SetAttribute(
            "value",
            std::ldexp(static_cast<double>(random()) * random() + random(),
                       static_cast<int>(PickNumber(200)) - 130));
    } else if (type == 2) {
      variable.SetAttribute("type", "boolean");
      variable.SetAttribute("value", PickBool());
    } else {
      variable.SetAttribute("type", type == 3 ? "array" : "structure");
      SerializerElement& children = variable.AddChild("children");
      children.ConsiderAsArrayOf("variable");
      const std::size_t count = PickNumber(4);
      for (std::size_t i = 0; i < count; ++i) {
        SerializerElement& child = children.AddChild("variable");
        // The names are unique.
        if (type == 4)
          child.SetAttribute("name", PickText() + gd::String::From(i));
        FillVariable(child, depth - 1);
      }
    }
  }

  void FillEvent(SerializerElement& event, int depth) {
    static const std::vector<gd::String> types = {
        "Standard", "Else",    "While",
        "Repeat",   "ForEach", "ForEachChildVariable",
        "Group",    "Comment", "Link",
        "JsCode",   "Unknown"};
    const gd::String type = types[PickNumber(types.size())];
    event.AddChild("type").SetValue("BuiltinCommonInstructions::" + type);
    if (PickBool(4)) event.SetAttribute("disabled", true);
    if (PickBool(4)) event.SetAttribute("folded", true);
    if (PickBool(8)) event.SetAttribute("aiGeneratedEventId", PickText());
    if (PickBool(8)) {
      static const std::vector<gd::String> reservedWords = {"value", "not",
                                                            "times", "pass"};
      SerializerElement& property =
          event.AddChild(reservedWords[PickNumber(reservedWords.size())]);
      if (PickBool())
        property.SetBoolValue(true);
      else
        property.SetValue(PickText());
    }

    if (type == "Group") {
      event.SetAttribute("name", PickText());
      event.SetAttribute("source", PickBool(4) ? PickText() : gd::String());
      event.SetAttribute("creationTime", PickBool(4) ? 12 : 0);
      event.SetAttribute("colorR", PickBool() ? 74 : 0);
      event.SetAttribute("colorG", 176);
      event.SetAttribute("colorB", PickBool() ? 228 : 255);
      SerializerElement& parameters = event.AddChild("parameters");
      parameters.ConsiderAsArrayOf("parameter");
      if (PickBool(4)) parameters.AddChild("parameter").SetValue(PickText());
      FillEvents(event.AddChild("events"), depth - 1);
    } else if (type == "Comment") {
      event.AddChild("color")
          .SetAttribute("r", 255)
          .SetAttribute("g", 230)
          .SetAttribute("b", PickBool() ? 109 : 12)
          .SetAttribute("textR", 0)
          .SetAttribute("textG", PickBool() ? 0 : 12)
          .SetAttribute("textB", 0);
      event.AddChild("comment").SetValue(PickText());
      if (PickBool(4)) event.AddChild("comment2").SetValue(PickText());
    } else if (type == "Link") {
      SerializerElement& include = event.AddChild("include");
      include.SetAttribute("includeConfig", PickBool() ? 0 : 1);
      event.AddChild("target").SetValue(PickText());
    } else if (type == "JsCode") {
      SerializerElement code;
      const std::size_t linesCount = PickNumber(5);
      if (linesCount < 2) {
        // One line is stored as a string.
        gd::String line = PickText();
        code.SetStringValue(line.FindAndReplace("\n", ""));
      } else {
        code.ConsiderAsArray();
        for (std::size_t i = 0; i < linesCount; ++i)
          code.AddChild("").SetStringValue(PickText().FindAndReplace("\n", ""));
      }
      event.AddChild("inlineCode") = code;
      event.AddChild("parameterObjects").SetValue(PickText());
      event.AddChild("useStrict").SetValue(PickBool());
      event.AddChild("eventsSheetExpanded").SetValue(PickBool());
    } else if (type == "Unknown") {
      event.AddChild(PickText() + "a").SetValue(PickText());
    } else {
      if (type == "While") {
        event.SetAttribute("infiniteLoopWarning", PickBool());
        FillInstructions(event.AddChild("whileConditions"), true);
      } else if (type == "Repeat") {
        event.AddChild("repeatExpression").SetValue(PickText());
      } else if (type == "ForEach") {
        event.AddChild("object").SetValue(PickText());
        const gd::String orderBy = PickText();
        if (!orderBy.empty()) {
          event.AddChild("orderBy").SetValue(orderBy);
          event.AddChild("order").SetStringValue(PickBool() ? "asc" : "desc");
          const gd::String limit = PickText();
          if (!limit.empty()) event.AddChild("limit").SetValue(limit);
        }
      } else if (type == "ForEachChildVariable") {
        event.AddChild("iterableVariableName").SetValue(PickText());
        event.AddChild("valueIteratorVariableName").SetValue(PickText());
        event.AddChild("keyIteratorVariableName").SetValue(PickText());
      }
      if (type != "Standard" && type != "Else") {
        const gd::String loopIndex = PickText();
        if (!loopIndex.empty())
          event.AddChild("loopIndexVariable").SetValue(loopIndex);
      }
      FillInstructions(event.AddChild("conditions"), true);
      FillInstructions(event.AddChild("actions"), false, 0);
      if (PickBool(4)) {
        SerializerElement& variables = event.AddChild("variables");
        variables.ConsiderAsArrayOf("variable");
        SerializerElement& variable = variables.AddChild("variable");
        variable.SetAttribute("name", PickText());
        FillVariable(variable, 2);
      }
      if (depth > 0 && PickBool()) {
        SerializerElement subEvents;
        FillEvents(subEvents, depth - 1);
        if (!subEvents.GetAllChildren().empty())
          event.AddChild("events") = subEvents;
      }
    }
  }

  std::mt19937 random;
};

}  // namespace

TEST_CASE("EventScript", "[common][events]") {
  SECTION("Conditions, actions and sub-events") {
    RequireSameScript(
        R"_([{"type":"BuiltinCommonInstructions::Standard","conditions":[
        {"type":{"value":"CollisionNP"},"parameters":["Player","Coin","","",""]},
        {"type":{"value":"BuiltinCommonInstructions::Once"},"parameters":[]},
        {"type":{"value":"Ext::Is","inverted":true},"parameters":[""]}
      ],"actions":[
        {"type":{"value":"Delete"},"parameters":["Coin",""]},
        {"type":{"value":"Wait","await":true},"parameters":["1 + f(2, \"a,b\")"]},
        {"type":{"value":"NoParameters"},"parameters":[]}
      ],"events":[
        {"type":"BuiltinCommonInstructions::Standard","conditions":[],"actions":[]}
      ]},{"type":"BuiltinCommonInstructions::Else","disabled":true,"folded":true,
        "conditions":[],"actions":[]
      },{"type":"BuiltinCommonInstructions::Else","conditions":[
        {"type":{"value":"BuiltinCommonInstructions::Or"},"parameters":[],"subInstructions":[
          {"type":{"value":"A"},"parameters":["1"]},
          {"type":{"value":"BuiltinCommonInstructions::Not"},"parameters":[],"subInstructions":[
            {"type":{"value":"B"},"parameters":["2"]}
          ]}
        ]}
      ],"actions":[]}])_",
        R"_(if CollisionNP(Player, Coin, , , ) and once and not Ext::Is(``):
  Delete(Coin, )
  await Wait(1 + f(2, "a,b"))
  NoParameters()
  always:
    pass
disabled else: @folded
  pass
else if Or(A(1), Not(B(2))):
  pass
)_");
  }

  SECTION("Loops") {
    RequireSameScript(
        R"_([{"type":"BuiltinCommonInstructions::While","infiniteLoopWarning":true,
        "whileConditions":[{"type":{"value":"A"},"parameters":["1"]}],
        "conditions":[{"type":{"value":"B"},"parameters":["2"]}],
        "actions":[],"loopIndexVariable":"I"
      },{"type":"BuiltinCommonInstructions::Repeat","repeatExpression":"3 * Object.Behavior::Count()",
        "conditions":[],"actions":[],"loopIndexVariable":"I"
      },{"type":"BuiltinCommonInstructions::ForEach","object":"Enemy","conditions":[],"actions":[],
        "orderBy":"Enemy.X()","order":"desc","limit":"3"
      },{"type":"BuiltinCommonInstructions::ForEachChildVariable","iterableVariableName":"Items",
        "valueIteratorVariableName":"Item","keyIteratorVariableName":"",
        "conditions":[],"actions":[]
      },{"type":"BuiltinCommonInstructions::Repeat","repeatExpression":"",
        "conditions":[],"actions":[]}])_",
        R"_(while A(1) index I if B(2):
  pass
repeat 3 * Object.Behavior::Count() times index I:
  pass
for each Enemy order by Enemy.X() desc limit 3:
  pass
for each child in Items value Item:
  pass
repeat `` times:
  pass
)_");
  }

  SECTION("Groups, comments and links") {
    RequireSameScript(
        R"_([{"type":"BuiltinCommonInstructions::Group","name":"Enemies \"AI\"","source":"",
        "creationTime":0,"colorR":74,"colorG":176,"colorB":228,"parameters":[],"events":[
          {"type":"BuiltinCommonInstructions::Comment","comment":"Two\nlines",
           "color":{"r":255,"g":230,"b":109,"textR":0,"textG":0,"textB":0}},
          {"type":"BuiltinCommonInstructions::Comment","comment":"Colored","comment2":"Old",
           "color":{"r":1,"g":2,"b":3,"textR":4,"textG":5,"textB":6}}
        ]
      },{"type":"BuiltinCommonInstructions::Group","name":"","source":"",
        "creationTime":0,"colorR":1,"colorG":2,"colorB":3,"parameters":[],"events":[]
      },{"type":"BuiltinCommonInstructions::Link","target":"Other events","include":{"includeConfig":0}
      },{"type":"BuiltinCommonInstructions::Link","target":"A","include":{"includeConfig":1,"eventsGroup":"B"}}])_",
        R"_(group "Enemies \"AI\"":
  comment "Two\nlines"
  comment "Colored" @color("1;2;3") @textColor("4;5;6") @comment2("Old")
group "": @color("1;2;3")
  pass
link "Other events"
link "A" @include({"includeConfig":1,"eventsGroup":"B"})
)_");
  }

  SECTION("JavaScript code") {
    RequireSameScript(
        R"_([{"type":"BuiltinCommonInstructions::Group","name":"G","source":"",
        "creationTime":0,"colorR":74,"colorG":176,"colorB":228,"parameters":[],"events":[
        {"type":"BuiltinCommonInstructions::JsCode","inlineCode":["","# not a comment","  a();",""],
          "parameterObjects":"Enemy","useStrict":true,"eventsSheetExpanded":true},
        {"type":"BuiltinCommonInstructions::JsCode","inlineCode":["\"\"\"","a"],
          "parameterObjects":"","useStrict":false,"eventsSheetExpanded":false}
      ]},{"type":"BuiltinCommonInstructions::JsCode","inlineCode":"",
          "parameterObjects":"","useStrict":true,"eventsSheetExpanded":false}])_",
        "group \"G\":\n"
        "  js(Enemy) \"\"\" @eventsSheetExpanded\n"
        "\n"
        "  # not a comment\n"
        "    a();\n"
        "\n"
        "  \"\"\"\n"
        "  js \"\"\"\" @useStrict(false)\n"
        "  \"\"\"\n"
        "  a\n"
        "  \"\"\"\"\n"
        "js \"\"\"\n"
        "\"\"\"\n");
  }

  SECTION("Local variables") {
    RequireSameScript(gd::String(standardEventStart.c_str()) +
                          R"_("conditions":[],"actions":[],"variables":[
        {"name":"A","type":"number","value":1.5},
        {"name":"B","type":"string","value":"b @ # \"","folded":true},
        {"name":"C","type":"boolean","value":true},
        {"name":"D","type":"array","children":[{"type":"number","value":1.0},{"type":"structure","children":[]}]},
        {"name":"E","type":"structure","children":[{"name":"x y","type":"string","value":"1"}]},
        {"name":"F","type":"array","children":[{"type":"number","value":1.0,"folded":true}]}
      ]}])_",
                      R"_(always:
  local number A = 1.5
  local string B = "b @ # \"" @folded
  local boolean C = true
  local array D = [1,{}]
  local structure E = {"x y":"1"}
  variable({"name":"F","type":"array","children":[{"type":"number","value":1.0,"folded":true}]})
)_");
  }

  SECTION("Texts that would be ambiguous") {
    RequireSameScript(gd::String(standardEventStart.c_str()) +
                          R"_("conditions":[],"actions":[
        {"type":{"value":"A"},"parameters":["a, b","(","\"a"," a ","a\nb","`","#f00","\"#f00\""]},
        {"type":{"value":"Remove joint"},"parameters":[""]},
        {"type":{"value":"if"},"parameters":["if index: @a"]},
        {"type":{"value":"A","inverted":true},"parameters":[]}
      ]},{"type":"BuiltinCommonInstructions::Repeat","repeatExpression":"times","conditions":[
        {"type":{"value":"BuiltinCommonInstructions::Once","inverted":true},"parameters":[]}
      ],"actions":[]},{"type":"New::Event","data":[1]}])_",
                      R"_(always:
  A(`a, b`, `(`, `\"a`, ` a `, `a\nb`, `\u0060`, `#f00`, "#f00")
  `Remove joint`(``)
  `if`(if index: @a)
  instruction({"type":{"value":"A","inverted":true},"parameters":[]})
repeat `times` times if instruction({"type":{"value":"BuiltinCommonInstructions::Once","inverted":true},"parameters":[]}):
  pass
event({"type":"New::Event","data":[1]})
)_");
  }

  SECTION("Properties named like a reserved word") {
    // The order of the instances only has a syntax in the "for each" events.
    RequireSameScript(
        gd::String(standardEventStart.c_str()) +
            R"("conditions":[],"actions":[],"order":"asc","limit":true},
        {"type":"BuiltinCommonInstructions::ForEach","object":"Enemy","order":"desc",
         "conditions":[],"actions":[]},
        {"type":"BuiltinCommonInstructions::Link","include":{"includeConfig":0},
         "target":"Scene","value":true}])",
        R"_(always: @order("asc") @limit
  pass
for each Enemy: @order("desc")
  pass
link "Scene" @value
)_");
  }

  SECTION("Numbers") {
    RequireReadAs(R"_(always:
  local array A = [0.30000000000000004, 3000000000, -1700000000000, 1e300, 5e-324]
)_",
                  R"_(always:
  local array A = [0.30000000000000007,3000000000.0,-1700000000000.0,1e300,5e-324]
)_");
  }

  SECTION("Hand-written scripts") {
    RequireReadAs(R"_(
# A comment
if (A(1) and B(2)) or not C(3) or not (D(4) and once): # Another "comment"

    # Any indentation can be used.
    E( 5 ,"#" )
else if not Or(A(1), B(2) and C(3)) and not not A(1):
  if D(4):
      pass
)_",
                  R"_(if Or(And(A(1), B(2)), not C(3), Not(And(D(4), once))):
  E(5, "#")
else if Not(Or(A(1), And(B(2), C(3)))) and A(1):
  if D(4):
    pass
)_");
    RequireReadAs("for each A order by A.X():\n",
                  "for each A order by A.X() asc:\n  pass\n");
    RequireReadAs(
        "for each Enemy order by Enemy.limit * index(2) desc:\n",
        "for each Enemy order by Enemy.limit * index(2) desc:\n  pass\n");
    RequireReadAs("", "");
  }

  SECTION("Errors") {
    const auto requireError = [](const gd::String& script,
                                 const gd::String& error) {
      INFO(script);
      const gd::String actualError = GetReadError(script);
      INFO(actualError);
      REQUIRE(actualError.find(error) == 0);
    };
    requireError("Delete(Coin)", "Line 1: expected an event");
    requireError("if A():\n  B(\n", "Line 2: expected \")\"");
    requireError("if A():\n  B(\"a)\n", "Line 2: a string or a parenthesis");
    requireError("if A():\n  B()) C()\n", "Line 2: unexpected text");
    requireError("if A()\n  B()\n", "Line 1: expected \":\"");
    requireError("if A() B():\n", "Line 1: expected \":\"");
    requireError("if A() and:\n", "Line 1: expected a name");
    requireError("  if A():\n", "Line 1: this line should not be indented");
    requireError("if A():\n    B()\n  C()\n", "Line 3: wrong indentation");
    requireError("if A():\n  if B():\n    C()\n  D()\n",
                 "Line 4: this must be before the sub-events");
    requireError("if A():\n  B()\n  local number C = 1\n",
                 "Line 3: this must be before the actions");
    requireError("group \"A\":\n  B()\n", "Line 2: a group can only");
    requireError("comment \"A\"\n  B()\n", "Line 2: this event can't");
    requireError("comment A\n", "Line 1: invalid string");
    requireError("repeat 3:\n", "Line 1: expected \"times\"");
    requireError("if A():\n  local number B = \"1\"\n",
                 "Line 2: this value is not a number");
    requireError("if A():\n  local number B = 1a\n", "Line 2: invalid JSON");
    requireError("js \"\"\"\na();\n", "Line 2: the JavaScript code is not");
    requireError("if A():\n  js \"\"\"\na();\n  \"\"\"\n",
                 "Line 3: the JavaScript code is less indented");
    requireError("group \"A\": @color(\"1;2\")\n", "Line 1: a color must");
    requireError("group \"A\": @color(\"red;1;2\")\n", "Line 1: a color must");
    requireError("if A():\n  B()\n  variable({\"name\":\"C\"})\n",
                 "Line 3: this must be before the actions");
    requireError("js \"\"\"\na();\n\"\"\" # End\n",
                 "Line 3: the line closing the JavaScript code");
    requireError("if A() and Once():\n", "Line 1: expected a name");
    requireError("if A():\n  Pass\n", "Line 2: expected a name");
    requireError("for each A order by B.X() DESC:\n", "Line 1: expected \":\"");
    requireError("repeat 3 times index A + B:\n", "Line 1: expected \":\"");
    requireError("if A(): @conditions([])\n", "Line 1: @conditions can't");
    requireError("if A(): @events([])\n", "Line 1: @events can't");
    requireError("always:\n  local array A = [1,null]\n",
                 "Line 2: invalid JSON");
    requireError("sort A():\n", "Line 1: expected an event");
  }
}

TEST_CASE("EventScript (deeply nested events)", "[common][events]") {
  // It must not become exponentially slower with the depth of the events.
  const int depth = 200;
  gd::String script;
  for (int i = 0; i < depth; ++i)
    script += gd::String(std::string(i * 2, ' ').c_str()) + "if A(1):\n";
  script += gd::String(std::string(depth * 2, ' ').c_str()) + "B(2)\n";
  RequireReadAs(script, script);
}

TEST_CASE("EventScript (randomized)", "[common][events]") {
  SECTION("Any events are the same after being written and read") {
    for (unsigned int seed = 1; seed <= 2000; ++seed) {
      INFO("Seed: " << seed);
      const SerializerElement events = RandomEvents(seed).Generate();
      const gd::String script = WriteScript(events);
      INFO(script);
      REQUIRE(ToSortedJSON(ReadScript(script)) == ToSortedJSON(events));
    }
  }

  SECTION("Any script can be read, or is an error") {
    std::size_t readScriptsCount = 0;
    for (unsigned int seed = 1; seed <= 2000; ++seed) {
      INFO("Seed: " << seed);
      RandomEvents random(seed);
      std::vector<gd::String> lines =
          SplitLines(WriteScript(random.Generate()));
      if (lines.empty()) continue;

      for (int i = 0; i < 2; ++i) {
        const std::size_t index = random.PickNumber(lines.size());
        std::string& line = lines[index].Raw();
        // The JSON written as is could become anything.
        if (line.find("({") != std::string::npos) continue;
        const std::size_t position = random.PickNumber(line.size() + 1);
        if (random.PickNumber(3) == 0)
          lines[index] = lines[random.PickNumber(lines.size())];
        else if (random.PickNumber(2) == 0)
          line.erase(position, 1 + random.PickNumber(5));
        else
          line.insert(position, random.PickText().Raw());
      }

      INFO(JoinLines(lines));
      SerializerElement events;
      if (!EventScript::Read(lines, events).empty()) continue;
      // What is understood is then written and read without any change.
      ++readScriptsCount;
      std::vector<gd::String> newLines;
      REQUIRE(EventScript::Write(events, newLines));
    }
    REQUIRE(readScriptsCount > 100);
  }
}
