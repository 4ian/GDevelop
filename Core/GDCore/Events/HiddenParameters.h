/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#pragma once
#include "GDCore/String.h"

namespace gd {
class Platform;
class Project;
class SerializerElement;
}  // namespace gd

namespace gd {

/**
 * \brief Remove, then restore, the parameters of serialized instructions that
 * are hidden in the editor (see gd::ParameterMetadata::IsCodeOnly), so that
 * EventScript only has the visible ones.
 *
 * Hidden parameters are never at the wrong position when restored:
 * - For the instructions of GDevelop, they are given by their metadata.
 * - For the functions of extensions (which can be missing, or not loaded yet),
 *   the first parameter is always hidden for `Extension::Function` and never
 * for `Extension::Behavior::Function`. The last one is hidden too, but nothing
 * is after it: it does not have to be restored.
 *
 * The values of hidden parameters are not used by the code generation. They are
 * dropped, unless the metadata are unknown: the instruction then keeps all its
 * parameters, with `"allParameters": true`.
 */
class GD_CORE_API HiddenParameters {
 public:
  static void Remove(const gd::Platform& platform,
                     gd::SerializerElement& events);

  /** \return An empty string, or an error if there are too many parameters. */
  static gd::String Restore(const gd::Project& project,
                            gd::SerializerElement& events);
};

}  // namespace gd
