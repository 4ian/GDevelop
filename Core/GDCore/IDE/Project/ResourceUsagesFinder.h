/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#pragma once

#include <vector>

#include "GDCore/String.h"

namespace gd {
class Project;
}  // namespace gd

namespace gd {

/**
 * \brief A place of a project where a resource is used.
 *
 * The kind tells which getters are relevant:
 * - "object": an object configuration, one of its effects or behaviors.
 *   The object is global when there is no scene and no extension name, in a
 *   scene when there is a scene name, or a child of a custom object when there
 *   is an extension name (the variant name is empty for the default variant).
 * - "layer-effect": an effect of a layer of a scene, or of a custom object
 *   (with the extension and variant names, like for "object").
 * - "events": an event of a scene, of external events or of an extension
 *   function (with the events-based behavior or object name for their
 *   functions). The event is given by its path in the events tree.
 * - "platform-specific-assets": the project icons.
 * - "loading-screen": the loading screen background image.
 * - "extension-source-file": a JavaScript source file of an extension.
 *
 * \see gd::ResourceUsagesFinder
 * \ingroup IDE
 */
class GD_CORE_API ResourceUsage {
 public:
  ResourceUsage(const gd::String& kind_) : kind(kind_){};
  virtual ~ResourceUsage(){};

  const gd::String& GetKind() const { return kind; }
  const gd::String& GetSceneName() const { return sceneName; }
  const gd::String& GetExternalEventsName() const { return externalEventsName; }
  const gd::String& GetExtensionName() const { return extensionName; }
  const gd::String& GetEventsBasedBehaviorName() const {
    return eventsBasedBehaviorName;
  }
  const gd::String& GetEventsBasedObjectName() const {
    return eventsBasedObjectName;
  }
  const gd::String& GetVariantName() const { return variantName; }
  const gd::String& GetFunctionName() const { return functionName; }
  const gd::String& GetObjectName() const { return objectName; }
  const gd::String& GetLayerName() const { return layerName; }
  const gd::String& GetEffectName() const { return effectName; }
  const std::vector<std::size_t>& GetEventPath() const { return eventPath; }

  gd::String kind;
  gd::String sceneName;
  gd::String externalEventsName;
  gd::String extensionName;
  gd::String eventsBasedBehaviorName;
  gd::String eventsBasedObjectName;
  gd::String variantName;
  gd::String functionName;
  gd::String objectName;
  gd::String layerName;
  gd::String effectName;
  std::vector<std::size_t> eventPath;
};

/**
 * \brief Find where a resource is used in a project.
 *
 * It browses the same places as
 * gd::ResourceExposer::ExposeWholeProjectResources, so a resource has usages
 * if and only if it's not listed by gd::ProjectResourcesAdder::GetAllUseless.
 *
 * \ingroup IDE
 */
class GD_CORE_API ResourceUsagesFinder {
 public:
  static std::vector<gd::ResourceUsage> FindResourceUsages(
      gd::Project& project, const gd::String& resourceName);
};

}  // namespace gd
