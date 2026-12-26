/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#pragma once
#include <vector>

#include "GDCore/String.h"

namespace gd {
class SerializerElement;
}

namespace gd {

/**
 * \brief Lossless conversion between serialized events and EventScript: a
 * concise, line-based text.
 *
 * It works on the elements written by gd::BaseEvent::SerializeTo and read by
 * gd::BaseEvent::UnserializeFrom, so the events don't know about it. It does
 * not use the metadata of the instructions: ALL the parameters are written
 * (including the hidden ones, usually empty), so a project can be read whatever
 * the extensions (and their version) are.
 *
 * One construction by line, sub-events are indented (by 2 spaces when written):
 *
 *     if|always|else|else if <conditions>:
 *     while <conditions> [index I] [if <conditions>]:
 *     repeat <expression> times [index I] [if <conditions>]:
 *     for each <Object> [order by <expression> asc|desc [limit <expression>]]
 *         [index I] [if <conditions>]:
 *     for each child in <Variable> [value V] [key K] [index I]
 *         [if <conditions>]:
 *     group "Name":
 *     comment "Text"
 *     link "Target"
 *     js """  or  js(<Object>) """    (then the code, then a line with """)
 *     event(<JSON>)                   (an event that has no syntax)
 *
 * - The body of an event contains `local <type> <Name> = <JSON value>`, then
 *   `[await] Action(...)`, then sub-events. `pass` is an empty body.
 * - JavaScript code is indented like its event. If a line of the code is `"""`,
 *   more quotes are used before and after the code.
 * - Conditions are separated by `and`. `not` is an inverted condition, `once`
 *   is a "Trigger once". `Or(...)`, `And(...)` and `Not(...)` have
 *   sub-conditions. `or` and parentheses can be read too (but not written).
 * - `Name` is an instruction without parameters, `Name()` has one empty
 *   parameter, `Name(, )` has two.
 * - `instruction(<JSON>)` and `variable(<JSON>)` are the ones that can't be
 *   written otherwise.
 * - `` `...` `` is a name or parameter that would be ambiguous if written as is
 *   (JSON string escaping).
 * - `disabled` before an event disables it. `@name` or `@name(<JSON value>)` at
 *   the end of the line is any other property without its default value, like
 *   `@folded` or `@color("255;0;0")`.
 * - `#` starts a comment, ignored.
 */
class GD_CORE_API EventScript {
 public:
  /**
   * \brief Write events (an array of serialized events) as EventScript lines.
   *
   * The lines are read again to check that nothing is lost.
   *
   * \return false if the events can't be written without losing something. The
   * events must then be kept as they are.
   */
  static bool Write(const gd::SerializerElement& events,
                    std::vector<gd::String>& lines);

  /**
   * \brief Read EventScript lines into an array of serialized events.
   *
   * \return An empty string, or the first error (with its line number). The
   * events must not be used in case of an error.
   */
  static gd::String Read(const std::vector<gd::String>& lines,
                         gd::SerializerElement& events);
};

}  // namespace gd
