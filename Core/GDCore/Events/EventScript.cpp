/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/Events/EventScript.h"

#include <algorithm>
#include <cmath>
#include <map>
#include <set>
#include <string>

#include "GDCore/Serialization/Serializer.h"
#include "GDCore/Serialization/SerializerElement.h"

namespace gd {

namespace {

const std::string indentation = "  ";
const std::string onceType = "BuiltinCommonInstructions::Once";

/** The instructions containing other instructions, and how they are written. */
const std::map<std::string, std::string> subInstructionsTypes = {
    {"Or", "BuiltinCommonInstructions::Or"},
    {"And", "BuiltinCommonInstructions::And"},
    {"Not", "BuiltinCommonInstructions::Not"}};

/**
 * Words used by the syntax (in lower case): they can't be used as a name
 * without backticks, whatever their case is to not misread a mistake like
 * `Pass`.
 */
const std::set<std::string> reservedWords = {
    "or",     "and",   "not",   "once",     "triggeronce", "await",
    "local",  "pass",  "if",    "always",   "else",        "while",
    "repeat", "for",   "group", "link",     "comment",     "js",
    "event",  "index", "value", "key",      "times",       "order",
    "limit",  "asc",   "desc",  "disabled", "instruction", "variable"};

/** Words ending an expression written in the first line of an event: the ones
 * which can follow one in `eventSyntaxes`. */
const std::vector<std::string> clauseWords = {
    "index", "value", "key", "times", "order", "limit", "asc", "desc", "if"};

// ---------------------------------------------------------------------------
// Syntax of the events
// ---------------------------------------------------------------------------

enum class ClauseKind {
  Conditions,   ///< A list of conditions.
  Name,         ///< The name of an object or variable.
  Text,         ///< An expression, written as is.
  OrderedText,  ///< Same, followed by the "order" property (`asc` or `desc`).
  String,       ///< A double quoted string.
};

/** A part of the first line of an event, storing a property of the event. */
struct Clause {
  Clause(const std::string& keyword_,
         const std::string& property_ = "",
         ClauseKind kind_ = ClauseKind::Text,
         const std::string& endKeyword_ = "")
      : keyword(keyword_),
        property(property_),
        kind(kind_),
        endKeyword(endKeyword_) {}

  std::string keyword;
  std::string property;  ///< Empty if there is only a keyword.
  ClauseKind kind;
  std::string endKeyword;
};

enum class BodyKind { None, EventsOnly, Full };

struct EventSyntax {
  std::string type;
  /** The first clause is always written, the others only if not empty. */
  std::vector<Clause> clauses;
  /** The properties not written when they have these values (as JSON). */
  std::string defaultProperties;
  BodyKind bodyKind;
};

const Clause indexClause = {"index", "loopIndexVariable", ClauseKind::Name};
const Clause ifClause = {"if", "conditions", ClauseKind::Conditions};

/**
 * Longest keywords are first when one starts like another.
 *
 * The default properties are part of the file format: changing them changes the
 * meaning of the saved projects.
 */
const std::vector<EventSyntax> eventSyntaxes = {
    {"BuiltinCommonInstructions::Standard", {ifClause}, "{}", BodyKind::Full},
    {"BuiltinCommonInstructions::Else",
     {Clause("else"), ifClause},
     "{}",
     BodyKind::Full},
    {"BuiltinCommonInstructions::While",
     {{"while", "whileConditions", ClauseKind::Conditions},
      indexClause,
      ifClause},
     R"({"infiniteLoopWarning":true})",
     BodyKind::Full},
    {"BuiltinCommonInstructions::Repeat",
     {{"repeat", "repeatExpression", ClauseKind::Text, "times"},
      indexClause,
      ifClause},
     "{}",
     BodyKind::Full},
    {"BuiltinCommonInstructions::ForEachChildVariable",
     {{"for each child in", "iterableVariableName", ClauseKind::Text},
      {"value", "valueIteratorVariableName", ClauseKind::Name},
      {"key", "keyIteratorVariableName", ClauseKind::Name},
      indexClause,
      ifClause},
     R"({"valueIteratorVariableName":"","keyIteratorVariableName":""})",
     BodyKind::Full},
    {"BuiltinCommonInstructions::ForEach",
     {{"for each", "object", ClauseKind::Name},
      {"order by", "orderBy", ClauseKind::OrderedText},
      {"limit", "limit", ClauseKind::Text},
      indexClause,
      ifClause},
     "{}",
     BodyKind::Full},
    {"BuiltinCommonInstructions::Group",
     {{"group", "name", ClauseKind::String}},
     R"({"source":"","creationTime":0,"parameters":[]})",
     BodyKind::EventsOnly},
    {"BuiltinCommonInstructions::Comment",
     {{"comment", "comment", ClauseKind::String}},
     "{}",
     BodyKind::None},
    {"BuiltinCommonInstructions::Link",
     {{"link", "target", ClauseKind::String}},
     R"({"include":{"includeConfig":0}})",
     BodyKind::None},
};

const std::string jsCodeType = "BuiltinCommonInstructions::JsCode";
const std::string jsCodeDefaultProperties =
    R"({"useStrict":true,"eventsSheetExpanded":false})";

const SerializerElement& GetDefaultProperties(const std::string& json) {
  static std::map<std::string, SerializerElement> elements;
  auto it = elements.find(json);
  if (it == elements.end())
    it = elements.emplace(json, Serializer::FromJSON(gd::String(json.c_str())))
             .first;
  return it->second;
}

/** The numbers of a color are written as a single `"R;G;B"` annotation. */
struct ColorSyntax {
  std::string type;
  std::string annotation;
  std::string defaultValue;
  std::string parentProperty;
  std::vector<std::string> properties;
};

const std::vector<ColorSyntax> colorSyntaxes = {
    {"BuiltinCommonInstructions::Group",
     "color",
     "74;176;228",
     "",
     {"colorR", "colorG", "colorB"}},
    {"BuiltinCommonInstructions::Comment",
     "color",
     "255;230;109",
     "color",
     {"r", "g", "b"}},
    {"BuiltinCommonInstructions::Comment",
     "textColor",
     "0;0;0",
     "color",
     {"textR", "textG", "textB"}},
};

// ---------------------------------------------------------------------------
// Tools for elements
// ---------------------------------------------------------------------------

const SerializerElement* FindChild(const SerializerElement& element,
                                   const std::string& name) {
  for (const auto& child : element.GetAllChildren())
    if (child.first.Raw() == name) return child.second.get();
  return nullptr;
}

gd::String ToGdString(const std::string& text) {
  gd::String string;
  string.Raw() = text;
  return string;
}

bool AreSameValues(const SerializerValue& a, const SerializerValue& b) {
  if (a.IsString() || b.IsString())
    return a.IsString() && b.IsString() &&
           a.GetRawString().Raw() == b.GetRawString().Raw();
  if (a.IsBoolean() || b.IsBoolean())
    return a.IsBoolean() && b.IsBoolean() && a.GetBool() == b.GetBool();
  return a.GetDouble() == b.GetDouble() &&
         std::signbit(a.GetDouble()) == std::signbit(b.GetDouble());
}

/** The value of a property, whether it's an attribute or a child. */
const SerializerValue* FindValue(const SerializerElement& element,
                                 const gd::String& name) {
  if (element.HasAttribute(name))
    return &element.GetAllAttributes().find(name)->second;
  const SerializerElement* child = FindChild(element, name.Raw());
  return child && !child->IsValueUndefined() ? &child->GetValue() : nullptr;
}

/** Events are read the same way with an empty array or without it. */
bool IsEmptyArray(const SerializerElement& element) {
  return element.ConsideredAsArray() && element.GetAllChildren().empty();
}

/** Check that `a` has all the properties of `b` (not that they are the same).
 */
bool HasAllPropertiesOf(const SerializerElement& a,
                        const SerializerElement& b) {
  if (b.HasAttributes())
    for (const auto& attribute : b.GetAllAttributes())
      if (!FindValue(a, attribute.first)) return false;
  for (const auto& child : b.GetAllChildren())
    if (!FindChild(a, child.first.Raw()) && !a.HasAttribute(child.first) &&
        !IsEmptyArray(*child.second))
      return false;
  return true;
}

bool AreSame(const SerializerElement& a, const SerializerElement& b);

bool HasSameProperties(const SerializerElement& a, const SerializerElement& b) {
  const auto isSameInB = [&b](const gd::String& name,
                              const SerializerValue& value) {
    const SerializerValue* bValue = FindValue(b, name);
    return bValue && AreSameValues(value, *bValue);
  };

  if (a.HasAttributes())
    for (const auto& attribute : a.GetAllAttributes())
      if (!isSameInB(attribute.first, attribute.second)) return false;
  for (const auto& child : a.GetAllChildren()) {
    const SerializerElement& aChild = *child.second;
    const SerializerElement* bChild = FindChild(b, child.first.Raw());
    if (bChild ? !AreSame(aChild, *bChild)
        : aChild.IsValueUndefined()
            ? !IsEmptyArray(aChild)
            : !isSameInB(child.first, aChild.GetValue()))
      return false;
  }
  return HasAllPropertiesOf(a, b);
}

bool AreSame(const SerializerElement& a, const SerializerElement& b) {
  if (a.IsValueUndefined() != b.IsValueUndefined()) return false;
  if (!a.IsValueUndefined()) return AreSameValues(a.GetValue(), b.GetValue());

  if (a.ConsideredAsArray() != b.ConsideredAsArray()) return false;
  if (!a.ConsideredAsArray()) return HasSameProperties(a, b);

  const auto& aChildren = a.GetAllChildren();
  const auto& bChildren = b.GetAllChildren();
  if (aChildren.size() != bChildren.size()) return false;
  for (std::size_t i = 0; i < aChildren.size(); ++i)
    if (!AreSame(*aChildren[i].second, *bChildren[i].second)) return false;
  return true;
}

/** Call `callback(name, property)` for each attribute and child. */
template <typename Callback>
void ForEachProperty(const SerializerElement& element, Callback callback) {
  if (element.HasAttributes())
    for (const auto& attribute : element.GetAllAttributes())
      callback(attribute.first.Raw(), SerializerElement(attribute.second));
  for (const auto& child : element.GetAllChildren())
    callback(child.first.Raw(), *child.second);
}

/** Add an array, or return the existing one. */
SerializerElement& GetOrAddArray(SerializerElement& element,
                                 const gd::String& name) {
  SerializerElement& array = element.AddChild(name);
  array.ConsiderAsArray();
  return array;
}

void SetProperty(SerializerElement& element,
                 const std::string& name,
                 const SerializerElement& value) {
  element.RemoveChild(ToGdString(name));
  element.AddChild(ToGdString(name)) = value;
}

std::string ToJson(const SerializerElement& element) {
  return Serializer::ToJSON(element).Raw();
}

std::string ToJsonString(const std::string& text) {
  return ToJson(SerializerElement(SerializerValue(ToGdString(text))));
}

// ---------------------------------------------------------------------------
// Tools for texts
// ---------------------------------------------------------------------------

bool IsWordCharacter(char character) {
  return (character >= 'a' && character <= 'z') ||
         (character >= 'A' && character <= 'Z') ||
         (character >= '0' && character <= '9') || character == '_' ||
         static_cast<unsigned char>(character) >= 0x80;
}

bool IsSpace(char character) { return character == ' ' || character == '\t'; }

std::string Trim(const std::string& text) {
  std::size_t start = 0, end = text.size();
  while (start < end && IsSpace(text[start])) ++start;
  while (end > start && (IsSpace(text[end - 1]) || text[end - 1] == '\r'))
    --end;
  return text.substr(start, end - start);
}

/** The position after the string starting at `start`, or npos if not closed. */
std::size_t SkipString(const std::string& text, std::size_t start) {
  for (std::size_t i = start + 1; i < text.size(); ++i) {
    if (text[i] == '\\')
      ++i;
    else if (text[i] == text[start])
      return i + 1;
  }
  return std::string::npos;
}

/**
 * \param isJsCodeEvent true if the line is the start of JavaScript code: the
 * quotes at the end are then not a string.
 */
std::string RemoveComment(const std::string& line, bool isJsCodeEvent = false) {
  if (line.find('#') == std::string::npos) return line;
  std::size_t i = 0;
  while (i < line.size() && line[i] != '#') {
    if (isJsCodeEvent && line.compare(i, 3, "\"\"\"") == 0)
      i = line.find_first_not_of('"', i);
    else
      i = line[i] == '"' || line[i] == '`' ? SkipString(line, i) : i + 1;
  }
  return line.substr(0, i);
}

bool IsJsCodeEvent(const std::string& line) {
  std::string text = Trim(line);
  if (text.compare(0, 9, "disabled ") == 0) text = Trim(text.substr(9));
  return text.compare(0, 3, "js ") == 0 || text.compare(0, 3, "js(") == 0;
}

std::string ToLowerCase(std::string text) {
  for (char& character : text)
    if (character >= 'A' && character <= 'Z') character += 'a' - 'A';
  return text;
}

/** What can follow a text written as is. */
enum class TextContext {
  Argument,      ///< `,` or `)`.
  FirstLine,     ///< `:` or a clause word.
  VariableValue  ///< `@`.
};

/**
 * Find where a text written as is ends, ignoring what is inside its strings and
 * brackets. Used both to read a text and to check that it can be written as is.
 *
 * \return npos if a string or a bracket is not closed.
 */
std::size_t FindTextEnd(const std::string& line,
                        std::size_t start,
                        TextContext context) {
  int depth = 0;
  std::size_t i = start;
  while (i < line.size()) {
    const char character = line[i];
    if (character == '"') {
      i = SkipString(line, i);
      if (i == std::string::npos) return i;
      continue;
    }
    if (character == '`') return std::string::npos;

    if (depth == 0) {
      if (context == TextContext::Argument &&
          (character == ',' || character == ')'))
        return i;
      if (context == TextContext::VariableValue && character == '@') return i;
      if (context == TextContext::FirstLine) {
        // Skip the `::` of functions.
        if (line.compare(i, 2, "::") == 0) {
          i += 2;
          continue;
        }
        if (character == ':') return i;
        if (IsWordCharacter(character)) {
          std::size_t wordEnd = i;
          while (wordEnd < line.size() && IsWordCharacter(line[wordEnd]))
            ++wordEnd;
          // `Object.limit` and `limit(...)` are parts of an expression.
          const bool canBeClause =
              (i == start || line[i - 1] != '.') &&
              (wordEnd == line.size() || line[wordEnd] != '(');
          if (canBeClause &&
              std::count(clauseWords.begin(),
                         clauseWords.end(),
                         ToLowerCase(line.substr(i, wordEnd - i))) > 0)
            return i;
          i = wordEnd;
          continue;
        }
      }
    }

    if (character == '(' || character == '[' || character == '{')
      ++depth;
    else if (character == ')' || character == ']' || character == '}') {
      if (--depth < 0) return std::string::npos;
    }
    ++i;
  }
  return depth == 0 ? i : std::string::npos;
}

std::string WriteInBackticks(const std::string& text) {
  std::string content;
  for (const char character : ToJsonString(text)) {
    if (character == '`')
      content += "\\u0060";
    else
      content += character;
  }
  return "`" + content.substr(1, content.size() - 2) + "`";
}

std::string WriteText(const std::string& text, TextContext context) {
  const bool canBeWrittenAsIs =
      Trim(text) == text && text.find_first_of("\n\r") == std::string::npos &&
      (text.empty()
           ? context == TextContext::Argument
           : FindTextEnd(text + (context == TextContext::Argument ? ")" : ":"),
                         0,
                         context) == text.size()) &&
      RemoveComment(text).size() == text.size();
  return canBeWrittenAsIs ? text : WriteInBackticks(text);
}

/** Check that a name only has letters, digits, `_`, `.` and `::`. */
bool HasOnlyNameCharacters(const std::string& name) {
  for (std::size_t i = 0; i < name.size(); ++i) {
    if (name.compare(i, 2, "::") == 0)
      ++i;
    else if (!IsWordCharacter(name[i]) && name[i] != '.')
      return false;
  }
  return true;
}

std::string WriteName(const std::string& name) {
  const bool canBeWrittenAsIs = !name.empty() && name.front() != ':' &&
                                name.back() != ':' &&
                                reservedWords.count(ToLowerCase(name)) == 0 &&
                                HasOnlyNameCharacters(name);
  return canBeWrittenAsIs ? name : WriteInBackticks(name);
}

// ---------------------------------------------------------------------------
// Writer
// ---------------------------------------------------------------------------

/**
 * The functions return an empty text (or false) for what has no syntax: the
 * JSON is then written instead.
 */
class Writer {
 public:
  explicit Writer(std::vector<gd::String>& lines_) : lines(lines_) {}

  void WriteEvents(const SerializerElement& events, const std::string& indent) {
    for (const auto& child : events.GetAllChildren()) {
      if (!WriteEvent(*child.second, indent))
        AddLine(indent + "event(" + ToJson(*child.second) + ")");
    }
  }

 private:
  void AddLine(const std::string& line) { lines.push_back(ToGdString(line)); }

  bool WriteEvent(const SerializerElement& event, const std::string& indent) {
    const std::string type = event.GetStringAttribute("type").Raw();
    const std::string prefix =
        indent + (event.GetBoolAttribute("disabled") ? "disabled " : "");
    if (type == jsCodeType) return WriteJsCodeEvent(event, prefix, indent);

    const auto syntax = std::find_if(
        eventSyntaxes.begin(),
        eventSyntaxes.end(),
        [&type](const EventSyntax& syntax) { return syntax.type == type; });
    if (syntax == eventSyntaxes.end()) return false;

    std::set<std::string> writtenProperties = {"order"};
    std::string line;
    for (const Clause& clause : syntax->clauses) {
      if (!WriteClause(event, clause, line)) return false;
      writtenProperties.insert(clause.property);
    }
    if (syntax->bodyKind != BodyKind::None) line += ":";
    if (!WriteAnnotations(event,
                          type,
                          GetDefaultProperties(syntax->defaultProperties),
                          writtenProperties,
                          line))
      return false;

    AddLine(prefix + line);
    if (syntax->bodyKind == BodyKind::None) return true;

    const std::size_t linesCountBeforeBody = lines.size();
    const std::string bodyIndent = indent + indentation;
    if (const SerializerElement* variables = FindChild(event, "variables"))
      for (const auto& child : variables->GetAllChildren())
        AddLine(bodyIndent + WriteVariable(*child.second));
    if (const SerializerElement* actions = FindChild(event, "actions"))
      for (const auto& child : actions->GetAllChildren())
        AddLine(bodyIndent + WriteInstruction(*child.second, false));
    if (const SerializerElement* subEvents = FindChild(event, "events"))
      WriteEvents(*subEvents, bodyIndent);
    if (lines.size() == linesCountBeforeBody) AddLine(bodyIndent + "pass");
    return true;
  }

  static bool WriteClause(const SerializerElement& event,
                          const Clause& clause,
                          std::string& line) {
    const bool isFirst = line.empty();
    const std::string start = (isFirst ? "" : " ") + clause.keyword;
    if (clause.property.empty()) {
      line += start;
      return true;
    }

    if (clause.kind == ClauseKind::Conditions) {
      const SerializerElement* conditions = FindChild(event, clause.property);
      if (conditions && !conditions->GetAllChildren().empty())
        line += start + " " + WriteConditions(*conditions, " and ");
      else if (isFirst)
        line += clause.keyword == "if" ? "always" : clause.keyword;
      return true;
    }

    const std::string text =
        event.GetStringAttribute(ToGdString(clause.property)).Raw();
    if (text.empty() && !isFirst) return true;
    line += start + " " +
            (clause.kind == ClauseKind::String ? ToJsonString(text)
             : clause.kind == ClauseKind::Name
                 ? WriteName(text)
                 : WriteText(text, TextContext::FirstLine));
    if (!clause.endKeyword.empty()) line += " " + clause.endKeyword;
    if (clause.kind == ClauseKind::OrderedText) {
      const std::string order = event.GetStringAttribute("order").Raw();
      if (order != "asc" && order != "desc") return false;
      line += " " + order;
    }
    return true;
  }

  static std::string WriteConditions(const SerializerElement& conditions,
                                     const std::string& separator) {
    std::string text;
    for (const auto& child : conditions.GetAllChildren()) {
      if (!text.empty()) text += separator;
      text += WriteInstruction(*child.second, true);
    }
    return text;
  }

  static std::string WriteInstruction(const SerializerElement& instruction,
                                      bool isCondition) {
    const std::string text =
        WriteInstructionIfPossible(instruction, isCondition);
    return !text.empty() ? text : "instruction(" + ToJson(instruction) + ")";
  }

  static std::string WriteInstructionIfPossible(
      const SerializerElement& instruction, bool isCondition) {
    const SerializerElement* typeElement = FindChild(instruction, "type");
    const SerializerElement* parameters = FindChild(instruction, "parameters");
    const SerializerElement* subInstructions =
        FindChild(instruction, "subInstructions");
    if (!typeElement || !parameters) return "";

    const std::string type = typeElement->GetStringAttribute("value").Raw();
    const bool isInverted = typeElement->GetBoolAttribute("inverted");
    const bool isAwaited = typeElement->GetBoolAttribute("await");
    if (isCondition ? isAwaited : isInverted) return "";

    const auto& parameterElements = parameters->GetAllChildren();
    const auto subInstructionsType = std::find_if(
        subInstructionsTypes.begin(),
        subInstructionsTypes.end(),
        [&type](const std::pair<const std::string, std::string>& nameAndType) {
          return nameAndType.second == type;
        });
    if (type == onceType || subInstructionsType != subInstructionsTypes.end()) {
      // These ones are not inverted by `not`: their inversion is ignored when
      // the game runs.
      if (!isCondition || isInverted || !parameterElements.empty()) return "";
      if (type == onceType) return subInstructions ? "" : "once";
      return subInstructionsType->first + "(" +
             (subInstructions ? WriteConditions(*subInstructions, ", ") : "") +
             ")";
    }
    if (subInstructions) return "";

    std::string text = isInverted ? "not " : isAwaited ? "await " : "";
    text += WriteName(type);
    if (parameterElements.empty()) return text;
    text += "(";
    for (std::size_t i = 0; i < parameterElements.size(); ++i) {
      if (i > 0) text += ", ";
      text += WriteText(
          parameterElements[i].second->GetValue().GetRawString().Raw(),
          TextContext::Argument);
    }
    return text + ")";
  }

  /** Convert a variable to a simple JSON value, if nothing else is stored. */
  static bool ToSimpleValue(const SerializerElement& variable,
                            SerializerElement& value) {
    const std::string type = variable.GetStringAttribute("type").Raw();
    if (type == "string") {
      value.SetStringValue(variable.GetStringAttribute("value"));
    } else if (type == "boolean") {
      value.SetBoolValue(variable.GetBoolAttribute("value"));
    } else if (type == "number") {
      const double number = variable.GetDoubleAttribute("value");
      const bool isNegativeZero = number == 0 && std::signbit(number);
      if (number == std::floor(number) && std::abs(number) < 2147483647 &&
          !isNegativeZero)
        value.SetIntValue(static_cast<int>(number));
      else
        value.SetDoubleValue(number);
    } else if (type == "array" || type == "structure") {
      if (type == "array") value.ConsiderAsArray();
      const SerializerElement* children = FindChild(variable, "children");
      if (!children) return false;
      for (const auto& child : children->GetAllChildren()) {
        const SerializerElement& childVariable = *child.second;
        bool hasOtherProperties = false;
        ForEachProperty(childVariable,
                        [&](const std::string& name, const SerializerElement&) {
                          if (name != "type" && name != "value" &&
                              name != "children" &&
                              (name != "name" || type == "array"))
                            hasOtherProperties = true;
                        });
        if (hasOtherProperties ||
            !ToSimpleValue(
                childVariable,
                value.AddChild(type == "array"
                                   ? gd::String()
                                   : childVariable.GetStringAttribute("name"))))
          return false;
      }
    } else {
      return false;
    }
    return true;
  }

  static std::string WriteVariable(const SerializerElement& variable) {
    static const SerializerElement noProperties;
    SerializerElement value;
    if (ToSimpleValue(variable, value)) {
      std::string line = "local " + variable.GetStringAttribute("type").Raw() +
                         " " +
                         WriteName(variable.GetStringAttribute("name").Raw()) +
                         " = " + ToJson(value);
      if (WriteAnnotations(
              variable, "", noProperties, {"name", "value", "children"}, line))
        return line;
    }
    return "variable(" + ToJson(variable) + ")";
  }

  bool WriteJsCodeEvent(const SerializerElement& event,
                        const std::string& prefix,
                        const std::string& indent) {
    const SerializerElement* inlineCode = FindChild(event, "inlineCode");
    if (!inlineCode) return false;
    std::vector<std::string> codeLines;
    if (inlineCode->ConsideredAsArray()) {
      for (const auto& child : inlineCode->GetAllChildren())
        codeLines.push_back(child.second->GetStringValue().Raw());
    } else if (!inlineCode->GetStringValue().empty()) {
      codeLines.push_back(inlineCode->GetStringValue().Raw());
    }

    // Like in Markdown, use more quotes if the code contains the last line.
    std::string fence = "\"\"\"";
    while (std::any_of(codeLines.begin(),
                       codeLines.end(),
                       [&fence](const std::string& codeLine) {
                         return Trim(codeLine).compare(
                                    0, fence.size(), fence) == 0;
                       }))
      fence += "\"";

    const std::string objects =
        event.GetStringAttribute("parameterObjects").Raw();
    std::string line = "js" +
                       (objects.empty() ? "" : "(" + WriteName(objects) + ")") +
                       " " + fence;
    if (!WriteAnnotations(event,
                          jsCodeType,
                          GetDefaultProperties(jsCodeDefaultProperties),
                          {"inlineCode", "parameterObjects"},
                          line))
      return false;

    AddLine(prefix + line);
    for (const std::string& codeLine : codeLines)
      AddLine(codeLine.empty() ? "" : indent + codeLine);
    AddLine(indent + fence);
    return true;
  }

  /**
   * Write the properties that are not already written and don't have their
   * default value.
   */
  static bool WriteAnnotations(const SerializerElement& element,
                               const std::string& type,
                               const SerializerElement& defaultProperties,
                               std::set<std::string> writtenProperties,
                               std::string& line) {
    writtenProperties.insert({"type", "variables", "actions", "events"});
    if (element.GetBoolAttribute("disabled"))
      writtenProperties.insert("disabled");

    for (const ColorSyntax& syntax : colorSyntaxes) {
      if (syntax.type != type) continue;
      const SerializerElement* color =
          syntax.parentProperty.empty()
              ? &element
              : FindChild(element, syntax.parentProperty);
      if (!color) return false;
      std::string value;
      for (const std::string& property : syntax.properties)
        value += (value.empty() ? "" : ";") +
                 std::to_string(color->GetIntAttribute(ToGdString(property)));
      if (value != syntax.defaultValue)
        line += " @" + syntax.annotation + "(" + ToJsonString(value) + ")";
      writtenProperties.insert(syntax.parentProperty);
      writtenProperties.insert(syntax.properties.begin(),
                               syntax.properties.end());
    }

    bool canBeWritten = true;
    ForEachProperty(
        element,
        [&](const std::string& name, const SerializerElement& property) {
          if (writtenProperties.count(name) > 0) return;
          const SerializerElement* defaultProperty =
              FindChild(defaultProperties, name);
          if (defaultProperty && AreSame(property, *defaultProperty)) return;

          if (name.empty() ||
              !std::all_of(name.begin(), name.end(), IsWordCharacter))
            canBeWritten = false;
          const bool isTrue = !property.IsValueUndefined() &&
                              property.GetValue().IsBoolean() &&
                              property.GetBoolValue();
          line += " @" + name + (isTrue ? "" : "(" + ToJson(property) + ")");
        });
    return canBeWritten;
  }

  std::vector<gd::String>& lines;
};

// ---------------------------------------------------------------------------
// Reader
// ---------------------------------------------------------------------------

/**
 * After the first error, there are no more lines to read: the functions can
 * then continue without checking if there was an error.
 */
class Reader {
 public:
  explicit Reader(const std::vector<gd::String>& lines_) : lines(lines_) {
    ReadNextLine();
  }

  gd::String ReadAll(SerializerElement& events) {
    events.ConsiderAsArrayOf("event");
    while (hasLine) {
      if (!indent.empty()) SetError("this line should not be indented");
      ReadEvent(events.AddChild("event"));
    }
    return error;
  }

 private:
  // ----- Lines

  /** Go to the next line, ignoring the empty ones and the comments. */
  void ReadNextLine() {
    hasLine = false;
    while (!hasLine && nextLineIndex < lines.size()) {
      const std::string rawLine = lines[nextLineIndex++].Raw();
      line = Trim(RemoveComment(rawLine, IsJsCodeEvent(rawLine)));
      position = 0;
      hasLine = !line.empty();
      indent = rawLine.substr(0, rawLine.find_first_not_of(" \t"));
    }
  }

  void EndLine() {
    if (!IsAtLineEnd()) SetError("unexpected text");
    ReadNextLine();
  }

  void SetError(const std::string& message) {
    if (!error.empty()) return;
    error =
        ToGdString("Line " + std::to_string(nextLineIndex) + ": " + message +
                   ", at \"" + line.substr(position) + "\" in: " + line);
    nextLineIndex = lines.size();
    hasLine = false;
    line.clear();
    position = 0;
  }

  // ----- Texts

  bool IsAtLineEnd() {
    while (position < line.size() && IsSpace(line[position])) ++position;
    return position == line.size();
  }

  char PeekCharacter() { return IsAtLineEnd() ? '\0' : line[position]; }

  bool Match(char character) {
    if (PeekCharacter() != character) return false;
    ++position;
    return true;
  }

  void Expect(char character) {
    if (!Match(character))
      SetError(std::string("expected \"") + character + "\"");
  }

  /** Match one or more words, not used as the name of an instruction. */
  bool MatchKeyword(const std::string& keyword) {
    const std::size_t start = position;
    if (PeekCharacter() == keyword[0] &&
        line.compare(position, keyword.size(), keyword) == 0) {
      position += keyword.size();
      const char next = position < line.size() ? line[position] : '\0';
      const bool isStartOfName = IsWordCharacter(next) || next == '.' ||
                                 line.compare(position, 2, "::") == 0;
      if (!isStartOfName) return true;
    }
    position = start;
    return false;
  }

  /** Match a word followed by an opening parenthesis. */
  bool MatchCall(const std::string& name) {
    const std::size_t start = position;
    if (MatchKeyword(name) && position < line.size() && line[position] == '(') {
      ++position;
      return true;
    }
    position = start;
    return false;
  }

  SerializerElement ReadJson(TextContext context) {
    PeekCharacter();
    SerializerElement element;
    const std::size_t end = FindTextEnd(line, position, context);
    if (end != std::string::npos) {
      const std::string json = Trim(line.substr(position, end - position));
      element = Serializer::FromJSON(ToGdString(json));
      // Nothing is read from an invalid JSON.
      const bool isValid =
          !element.IsValueUndefined() || element.ConsideredAsArray() ||
          !element.IsEmpty() ||
          (json.compare(0, 1, "{") == 0 && Trim(json.substr(1)) == "}");
      if (isValid && !HasNull(json)) {
        position = end;
        return element;
      }
    }
    SetError("invalid JSON");
    return element;
  }

  /** There is no equivalent of `null` for variables and events. */
  static bool HasNull(const std::string& json) {
    // Outside of strings, only `null` has a "n".
    std::size_t i = 0;
    while (i < json.size() && json[i] != 'n')
      i = json[i] == '"' ? SkipString(json, i) : i + 1;
    return i < json.size();
  }

  /** Read a string using the escape sequences of JSON. */
  gd::String ReadString(char quote) {
    const std::size_t end = PeekCharacter() == quote
                                ? SkipString(line, position)
                                : std::string::npos;
    if (end != std::string::npos) {
      const SerializerElement element = Serializer::FromJSON(ToGdString(
          "\"" + line.substr(position + 1, end - position - 2) + "\""));
      if (!element.IsValueUndefined()) {
        position = end;
        return element.GetStringValue();
      }
    }
    SetError("invalid string");
    return "";
  }

  gd::String ReadText(TextContext context) {
    if (PeekCharacter() == '`') return ReadString('`');
    const std::size_t end = FindTextEnd(line, position, context);
    if (end == std::string::npos) {
      SetError("a string or a parenthesis is not closed");
      return "";
    }
    const std::string text = Trim(line.substr(position, end - position));
    position = end;
    if (text.empty() && context != TextContext::Argument)
      SetError("missing text");
    return ToGdString(text);
  }

  gd::String ReadName() {
    if (PeekCharacter() == '`') return ReadString('`');
    const std::size_t start = position;
    while (position < line.size() &&
           (IsWordCharacter(line[position]) || line[position] == ':' ||
            line[position] == '.'))
      ++position;
    // The last `:` is the end of the first line of an event.
    while (position > start && line[position - 1] == ':') --position;
    const std::string name = line.substr(start, position - start);
    if (name.empty() || reservedWords.count(ToLowerCase(name)) > 0) {
      position = start;
      SetError("expected a name");
    }
    return ToGdString(name);
  }

  // ----- Events

  bool IsAtEventStart() {
    const std::size_t start = position;
    bool isAtEventStart = MatchKeyword("disabled") || MatchKeyword("always") ||
                          MatchKeyword("js") || MatchKeyword("event");
    for (const EventSyntax& syntax : eventSyntaxes)
      isAtEventStart =
          isAtEventStart || MatchKeyword(syntax.clauses[0].keyword);
    position = start;
    return isAtEventStart;
  }

  void ReadEvent(SerializerElement& event) {
    const std::string eventIndent = indent;
    const bool isDisabled = MatchKeyword("disabled");

    if (MatchCall("event")) {
      event = ReadJson(TextContext::Argument);
      Expect(')');
      EndLine();
    } else if (MatchKeyword("js")) {
      event.AddChild("type").SetStringValue(ToGdString(jsCodeType));
      ReadJsCodeEvent(event, eventIndent);
    } else {
      const EventSyntax* syntax = ReadFirstLine(event);
      if (!syntax) {
        SetError("expected an event");
        return;
      }
      if (syntax->bodyKind != BodyKind::None) Expect(':');
      ReadAnnotations(
          event, syntax->type, GetDefaultProperties(syntax->defaultProperties));
      EndLine();
      if (hasLine && indent.size() > eventIndent.size())
        ReadBody(event, syntax->bodyKind, eventIndent);
    }
    if (isDisabled) event.SetBoolAttribute("disabled", true);
  }

  /** Read everything before the `:` or the annotations. */
  const EventSyntax* ReadFirstLine(SerializerElement& event) {
    for (const EventSyntax& syntax : eventSyntaxes) {
      const Clause& firstClause = syntax.clauses[0];
      const bool isAlways =
          firstClause.keyword == "if" && MatchKeyword("always");
      if (!isAlways && !MatchKeyword(firstClause.keyword)) continue;

      event = GetDefaultProperties(syntax.defaultProperties);
      event.AddChild("type").SetStringValue(ToGdString(syntax.type));
      if (syntax.bodyKind == BodyKind::Full) GetOrAddArray(event, "actions");
      if (syntax.bodyKind == BodyKind::EventsOnly)
        GetOrAddArray(event, "events");
      for (const Clause& clause : syntax.clauses) {
        const bool isWritten =
            &clause == &firstClause ? !isAlways : MatchKeyword(clause.keyword);
        if (clause.kind == ClauseKind::Conditions)
          GetOrAddArray(event, ToGdString(clause.property));
        if (isWritten && !clause.property.empty()) ReadClause(event, clause);
      }
      return &syntax;
    }
    return nullptr;
  }

  void ReadClause(SerializerElement& event, const Clause& clause) {
    const gd::String property = ToGdString(clause.property);
    if (clause.kind == ClauseKind::Conditions) {
      const std::size_t start = position;
      const bool isEmpty = PeekCharacter() == ':' ||
                           std::any_of(clauseWords.begin(),
                                       clauseWords.end(),
                                       [this](const std::string& word) {
                                         return MatchKeyword(word);
                                       });
      position = start;
      if (!isEmpty) ReadConditions(event.GetChild(property));
      return;
    }

    event.RemoveChild(property);
    event.AddChild(property).SetStringValue(
        clause.kind == ClauseKind::String ? ReadString('"')
        : clause.kind == ClauseKind::Name ? ReadName()
                                          : ReadText(TextContext::FirstLine));
    if (!clause.endKeyword.empty() && !MatchKeyword(clause.endKeyword))
      SetError("expected \"" + clause.endKeyword + "\"");
    if (clause.kind == ClauseKind::OrderedText) {
      const bool isDescending = MatchKeyword("desc");
      if (!isDescending) MatchKeyword("asc");
      event.AddChild("order").SetStringValue(isDescending ? "desc" : "asc");
    }
  }

  void ReadAnnotations(SerializerElement& element,
                       const std::string& type,
                       const SerializerElement& defaultProperties) {
    std::map<std::string, SerializerElement> annotations;
    while (Match('@')) {
      const std::string name = ReadName().Raw();
      SerializerElement& value = annotations[name];
      value.SetBoolValue(true);
      if (Match('(')) {
        value = ReadJson(TextContext::Argument);
        Expect(')');
      }
    }

    for (const ColorSyntax& syntax : colorSyntaxes) {
      if (syntax.type != type) continue;
      const auto annotation = annotations.find(syntax.annotation);
      const std::vector<gd::String> numbers =
          (annotation == annotations.end()
               ? ToGdString(syntax.defaultValue)
               : annotation->second.GetStringValue())
              .Split(';');
      const bool areNumbersValid = std::all_of(
          numbers.begin(), numbers.end(), [](const gd::String& number) {
            const std::string& digits = number.Raw();
            return !digits.empty() && digits.size() < 10 &&
                   digits.find_first_not_of("0123456789") == std::string::npos;
          });
      if (!areNumbersValid || numbers.size() != syntax.properties.size()) {
        SetError("a color must be written \"R;G;B\"");
        return;
      }
      annotations.erase(syntax.annotation);
      SerializerElement& color =
          syntax.parentProperty.empty()
              ? element
              : element.AddChild(ToGdString(syntax.parentProperty));
      for (std::size_t i = 0; i < numbers.size(); ++i)
        color.AddChild(ToGdString(syntax.properties[i]))
            .SetIntValue(numbers[i].To<int>());
    }

    static const std::set<std::string> otherSyntaxProperties = {
        "disabled", "variables", "actions", "events"};
    for (const auto& annotation : annotations) {
      const std::string& name = annotation.first;
      // Don't replace what is written before or after.
      if (otherSyntaxProperties.count(name) > 0 ||
          (FindChild(element, name) && !FindChild(defaultProperties, name))) {
        SetError("@" + name + " can't be used here");
        return;
      }
      SetProperty(element, name, annotation.second);
    }
  }

  void ReadBody(SerializerElement& event,
                BodyKind bodyKind,
                const std::string& eventIndent) {
    const std::string bodyIndent = indent;
    bool hasActions = false, hasSubEvents = false;
    if (bodyKind == BodyKind::None)
      SetError("this event can't contain anything");
    while (hasLine && indent.size() > eventIndent.size()) {
      if (indent != bodyIndent) {
        SetError("wrong indentation");
      } else if (IsAtEventStart()) {
        hasSubEvents = true;
        ReadEvent(GetOrAddArray(event, "events").AddChild(""));
      } else if (MatchKeyword("pass")) {
        EndLine();
      } else if (bodyKind == BodyKind::EventsOnly) {
        SetError("a group can only contain events");
      } else if (hasSubEvents) {
        SetError("this must be before the sub-events");
      } else if (MatchCall("variable")) {
        if (hasActions) SetError("this must be before the actions");
        GetOrAddArray(event, "variables").AddChild("") =
            ReadJson(TextContext::Argument);
        Expect(')');
        EndLine();
      } else if (MatchKeyword("local")) {
        if (hasActions) SetError("this must be before the actions");
        ReadVariable(GetOrAddArray(event, "variables").AddChild(""));
        EndLine();
      } else {
        hasActions = true;
        ReadAction(event.GetChild("actions").AddChild(""));
        EndLine();
      }
    }
  }

  void ReadJsCodeEvent(SerializerElement& event,
                       const std::string& eventIndent) {
    gd::String objects;
    if (Match('(')) {
      objects = ReadName();
      Expect(')');
    }
    std::string fence;
    while (position < line.size() && Match('"')) fence += "\"";
    if (fence.size() < 3) SetError("expected \"\"\"");
    ForEachProperty(
        GetDefaultProperties(jsCodeDefaultProperties),
        [&event](const std::string& name, const SerializerElement& property) {
          SetProperty(event, name, property);
        });
    ReadAnnotations(
        event, jsCodeType, GetDefaultProperties(jsCodeDefaultProperties));
    if (!IsAtLineEnd()) SetError("unexpected text");

    std::vector<gd::String> codeLines;
    bool isClosed = false;
    while (error.empty() && !isClosed) {
      if (nextLineIndex >= lines.size()) {
        SetError("the JavaScript code is not closed by " + fence);
        return;
      }
      const std::string& codeLine = lines[nextLineIndex++].Raw();
      if (Trim(codeLine) == fence)
        isClosed = true;
      else if (Trim(codeLine).compare(0, fence.size(), fence) == 0)
        SetError("the line closing the JavaScript code must only be " + fence);
      else if (codeLine.compare(0, eventIndent.size(), eventIndent) == 0)
        codeLines.push_back(ToGdString(codeLine.substr(eventIndent.size())));
      else if (Trim(codeLine).empty())
        codeLines.push_back("");
      else
        SetError("the JavaScript code is less indented than its event");
    }

    event.AddChild("parameterObjects").SetStringValue(objects);
    SerializerElement& inlineCode = event.AddChild("inlineCode");
    if (codeLines.size() > 1) {
      inlineCode.ConsiderAsArray();
      for (const gd::String& codeLine : codeLines)
        inlineCode.AddChild("").SetStringValue(codeLine);
    } else {
      inlineCode.SetStringValue(codeLines.empty() ? "" : codeLines[0]);
    }
    ReadNextLine();
  }

  // ----- Variables

  void ReadVariable(SerializerElement& variable) {
    static const std::vector<std::string> types = {
        "number", "string", "boolean", "array", "structure"};
    const auto type = std::find_if(
        types.begin(), types.end(), [this](const std::string& type) {
          return MatchKeyword(type);
        });
    if (type == types.end()) {
      SetError("expected a type of variable");
      return;
    }
    variable.AddChild("name").SetStringValue(ReadName());
    Expect('=');
    FromSimpleValue(ReadJson(TextContext::VariableValue), variable);
    if (variable.GetStringAttribute("type").Raw() != *type)
      SetError("this value is not a " + *type);
    ReadAnnotations(variable, "", SerializerElement());
  }

  static void FromSimpleValue(const SerializerElement& value,
                              SerializerElement& variable) {
    SerializerElement& type = variable.AddChild("type");
    if (!value.IsValueUndefined()) {
      type.SetStringValue(value.GetValue().IsString()    ? "string"
                          : value.GetValue().IsBoolean() ? "boolean"
                                                         : "number");
      variable.AddChild("value") = value;
      return;
    }

    type.SetStringValue(value.ConsideredAsArray() ? "array" : "structure");
    SerializerElement& children = GetOrAddArray(variable, "children");
    for (const auto& child : value.GetAllChildren()) {
      SerializerElement& childVariable = children.AddChild("");
      if (!value.ConsideredAsArray())
        childVariable.AddChild("name").SetStringValue(child.first);
      FromSimpleValue(*child.second, childVariable);
    }
  }

  // ----- Instructions

  void ReadAction(SerializerElement& action) {
    if (MatchCall("instruction")) {
      action = ReadJson(TextContext::Argument);
      Expect(')');
      return;
    }
    const bool isAwaited = MatchKeyword("await");
    ReadCall(action);
    if (isAwaited) action.GetChild("type").SetBoolAttribute("await", true);
  }

  /** Read a name, then the parameters if there are any. */
  void ReadCall(SerializerElement& instruction) {
    SetInstructionType(instruction, ReadName());
    SerializerElement& parameters = instruction.GetChild("parameters");
    if (!Match('(')) return;
    do {
      parameters.AddChild("").SetStringValue(ReadText(TextContext::Argument));
    } while (Match(','));
    Expect(')');
  }

  static void SetInstructionType(SerializerElement& instruction,
                                 const gd::String& type) {
    instruction.AddChild("type").SetStringAttribute("value", type);
    GetOrAddArray(instruction, "parameters");
  }

  /** Read conditions separated by `and` or `or` (`and` has precedence). */
  void ReadConditions(SerializerElement& conditions) {
    std::vector<SerializerElement> alternatives;
    while (true) {
      ReadCondition(conditions.AddChild(""));
      if (MatchKeyword("and")) continue;
      const bool hasOr = MatchKeyword("or");
      if (hasOr || !alternatives.empty()) {
        alternatives.push_back(conditions);
        conditions.Clear();
      }
      if (!hasOr) break;
    }

    if (alternatives.empty()) return;
    SerializerElement& subInstructions = SetSubInstructionsType(
        conditions.AddChild(""), subInstructionsTypes.at("Or"));
    for (const SerializerElement& alternative : alternatives)
      SetToSingleCondition(subInstructions.AddChild(""), alternative);
  }

  void ReadCondition(SerializerElement& condition) {
    if (MatchCall("instruction")) {
      condition = ReadJson(TextContext::Argument);
      Expect(')');
      return;
    }
    if (MatchKeyword("not")) {
      SerializerElement& subConditions =
          SetSubInstructionsType(condition, subInstructionsTypes.at("Not"));
      SerializerElement& subCondition = subConditions.AddChild("");
      ReadCondition(subCondition);
      // Only the conditions without a special syntax can be inverted.
      if (!subCondition.HasChild("subInstructions") &&
          subCondition.GetChild("type").GetStringAttribute("value").Raw() !=
              onceType) {
        const SerializerElement invertedCondition = subCondition;
        condition = invertedCondition;
        SerializerElement& type = condition.GetChild("type");
        if (type.GetBoolAttribute("inverted"))
          type.RemoveAttribute("inverted");
        else
          type.SetBoolAttribute("inverted", true);
      }
      return;
    }
    if (MatchKeyword("once")) {
      SetInstructionType(condition, ToGdString(onceType));
      return;
    }
    if (Match('(')) {
      SerializerElement conditions;
      conditions.ConsiderAsArray();
      ReadConditions(conditions);
      Expect(')');
      SetToSingleCondition(condition, conditions);
      return;
    }
    for (const auto& nameAndType : subInstructionsTypes) {
      if (!MatchCall(nameAndType.first)) continue;
      SetInstructionType(condition, ToGdString(nameAndType.second));
      if (Match(')')) return;
      SerializerElement& subInstructions =
          GetOrAddArray(condition, "subInstructions");
      do {
        SerializerElement conditions;
        conditions.ConsiderAsArray();
        ReadConditions(conditions);
        SetToSingleCondition(subInstructions.AddChild(""), conditions);
      } while (Match(','));
      Expect(')');
      return;
    }
    ReadCall(condition);
  }

  static SerializerElement& SetSubInstructionsType(
      SerializerElement& instruction, const std::string& type) {
    SetInstructionType(instruction, ToGdString(type));
    return GetOrAddArray(instruction, "subInstructions");
  }

  static void SetToSingleCondition(SerializerElement& condition,
                                   const SerializerElement& conditions) {
    if (conditions.GetAllChildren().size() == 1)
      condition = *conditions.GetAllChildren()[0].second;
    else
      SetSubInstructionsType(condition, subInstructionsTypes.at("And")) =
          conditions;
  }

  const std::vector<gd::String>& lines;
  std::size_t nextLineIndex = 0;

  // The current line, without its indentation nor comment.
  bool hasLine = false;
  std::string line;
  std::string indent;
  std::size_t position = 0;

  gd::String error;
};

}  // namespace

bool EventScript::Write(const SerializerElement& events,
                        std::vector<gd::String>& lines) {
  lines.clear();
  Writer(lines).WriteEvents(events, "");

  SerializerElement readEvents;
  return Read(lines, readEvents).empty() && AreSame(events, readEvents);
}

gd::String EventScript::Read(const std::vector<gd::String>& lines,
                             SerializerElement& events) {
  return Reader(lines).ReadAll(events);
}

}  // namespace gd
