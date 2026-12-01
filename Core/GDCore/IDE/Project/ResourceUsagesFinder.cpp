/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "ResourceUsagesFinder.h"

#include <functional>
#include <set>

#include "GDCore/Events/Event.h"
#include "GDCore/Events/EventsList.h"
#include "GDCore/IDE/Project/ArbitraryResourceWorker.h"
#include "GDCore/IDE/ProjectBrowserHelper.h"
#include "GDCore/IDE/ResourceExposer.h"
#include "GDCore/Project/Effect.h"
#include "GDCore/Project/EventsBasedObject.h"
#include "GDCore/Project/EventsBasedObjectVariant.h"
#include "GDCore/Project/EventsFunctionsExtension.h"
#include "GDCore/Project/Layer.h"
#include "GDCore/Project/LayersContainer.h"
#include "GDCore/Project/Layout.h"
#include "GDCore/Project/LoadingScreen.h"
#include "GDCore/Project/Object.h"
#include "GDCore/Project/PlatformSpecificAssets.h"
#include "GDCore/Project/Project.h"
#include "GDCore/Project/ResourcesContainer.h"

namespace gd {

namespace {

/**
 * \brief Tell if the resource was exposed, with the same name and kind, like
 * gd::ResourcesInUseHelper does.
 */
class ResourceMatcher : public gd::ArbitraryResourceWorker {
 public:
  ResourceMatcher(gd::ResourcesContainer &resourcesManager,
                  const gd::String &resourceName_)
      : gd::ArbitraryResourceWorker(resourcesManager),
        resourceName(resourceName_),
        resourceKind(resourcesManager.HasResource(resourceName_)
                         ? resourcesManager.GetResource(resourceName_).GetKind()
                         : ""){};
  virtual ~ResourceMatcher(){};

  bool AnyResourceMatches() const { return matches; }
  void Reset() { matches = false; }

  void ExposeFile(gd::String &resourceFileName) override{};
  void ExposeImage(gd::String &name) override { Match(name, "image"); };
  void ExposeAudio(gd::String &name) override { Match(name, "audio"); };
  void ExposeFont(gd::String &name) override { Match(name, "font"); };
  void ExposeJson(gd::String &name) override { Match(name, "json"); };
  void ExposeTilemap(gd::String &name) override { Match(name, "tilemap"); };
  void ExposeTileset(gd::String &name) override { Match(name, "tileset"); };
  void ExposeVideo(gd::String &name) override { Match(name, "video"); };
  void ExposeBitmapFont(gd::String &name) override {
    Match(name, "bitmapFont");
  };
  void ExposeModel3D(gd::String &name) override { Match(name, "model3D"); };
  void ExposeAtlas(gd::String &name) override { Match(name, "atlas"); };
  void ExposeSpine(gd::String &name) override { Match(name, "spine"); };
  void ExposeJavaScript(gd::String &name) override {
    Match(name, "javascript");
  };

 private:
  void Match(const gd::String &name, const gd::String &kind) {
    if (name == resourceName && kind == resourceKind) matches = true;
  }

  gd::String resourceName;
  gd::String resourceKind;
  bool matches = false;
};

bool FindEventPath(const gd::EventsList &events,
                   const gd::BaseEvent &searchedEvent,
                   std::vector<std::size_t> &path) {
  for (std::size_t i = 0; i < events.GetEventsCount(); ++i) {
    const gd::BaseEvent &event = events.GetEvent(i);
    path.push_back(i);
    if (&event == &searchedEvent) return true;
    if (event.CanHaveSubEvents() &&
        FindEventPath(event.GetSubEvents(), searchedEvent, path))
      return true;
    path.pop_back();
  }
  return false;
}

/**
 * \brief Add a usage for each event having an instruction using the resource.
 */
class ResourceUsagesInEventsWorker : public gd::ResourceWorkerInEventsWorker {
 public:
  ResourceUsagesInEventsWorker(const gd::Project &project,
                               ResourceMatcher &matcher_,
                               std::vector<gd::ResourceUsage> &usages_)
      : gd::ResourceWorkerInEventsWorker(project, matcher_),
        matcher(matcher_),
        usages(usages_){};
  virtual ~ResourceUsagesInEventsWorker(){};

 private:
  void DoVisitEventList(gd::EventsList &events) override {
    // Sub-events lists are registered when their parent event is visited,
    // so any other list is the root of the events being browsed.
    if (subEventsLists.find(&events) != subEventsLists.end()) return;

    rootEvents = &events;
    subEventsLists.clear();
    lastEventWithUsage = nullptr;
  }

  bool DoVisitEvent(gd::BaseEvent &event) override {
    currentEvent = &event;
    if (event.CanHaveSubEvents()) subEventsLists.insert(&event.GetSubEvents());
    return false;
  }

  bool DoVisitInstruction(gd::Instruction &instruction,
                          bool isCondition) override {
    matcher.Reset();
    gd::ResourceWorkerInEventsWorker::DoVisitInstruction(instruction,
                                                         isCondition);
    // Several instructions of an event can use the resource.
    if (!matcher.AnyResourceMatches() || !rootEvents || !currentEvent ||
        currentEvent == lastEventWithUsage)
      return false;

    usages.push_back(MakeEventsUsage());
    lastEventWithUsage = currentEvent;
    return false;
  }

  gd::ResourceUsage MakeEventsUsage() {
    gd::ResourceUsage usage("events");
    const auto &projectScopedContainers = GetProjectScopedContainers();
    if (!projectScopedContainers.GetScopeExtensionName().empty()) {
      usage.extensionName = projectScopedContainers.GetScopeExtensionName();
      usage.eventsBasedBehaviorName =
          projectScopedContainers.GetScopeBehaviorName();
      usage.eventsBasedObjectName =
          projectScopedContainers.GetScopeObjectName();
      usage.functionName = projectScopedContainers.GetScopeFunctionName();
    } else if (!projectScopedContainers.GetScopeExternalEventsName().empty()) {
      // External events also have the name of their associated scene.
      usage.externalEventsName =
          projectScopedContainers.GetScopeExternalEventsName();
    } else {
      usage.sceneName = projectScopedContainers.GetScopeSceneName();
    }
    FindEventPath(*rootEvents, *currentEvent, usage.eventPath);
    return usage;
  }

  ResourceMatcher &matcher;
  std::vector<gd::ResourceUsage> &usages;
  const gd::EventsList *rootEvents = nullptr;
  const gd::BaseEvent *currentEvent = nullptr;
  const gd::BaseEvent *lastEventWithUsage = nullptr;
  std::set<const gd::EventsList *> subEventsLists;
};

std::function<bool(const gd::Object &)> checkAllObjects =
    [](const gd::Object &object) { return true; };

/**
 * \brief Add a usage for each object whose configuration, effects or
 * behaviors use the resource.
 */
class ResourceUsagesInObjectsWorker : public gd::ResourceWorkerInObjectsWorker {
 public:
  ResourceUsagesInObjectsWorker(const gd::Project &project,
                                ResourceMatcher &matcher_,
                                std::vector<gd::ResourceUsage> &usages_)
      : gd::ResourceWorkerInObjectsWorker(project, matcher_, checkAllObjects),
        matcher(matcher_),
        usages(usages_),
        containerUsage("object"){};
  virtual ~ResourceUsagesInObjectsWorker(){};

  /**
   * \param containerUsage_ The usage to add for an object of the container,
   * without the object name.
   */
  void LaunchOnContainer(gd::ObjectsContainer &objectsContainer,
                         const gd::ResourceUsage &containerUsage_) {
    containerUsage = containerUsage_;
    Launch(objectsContainer);
  }

 private:
  void DoVisitObject(gd::Object &object) override {
    currentObject = &object;
    matcher.Reset();
    gd::ResourceWorkerInObjectsWorker::DoVisitObject(object);
    AddUsageIfMatched();
  }

  void DoVisitBehavior(gd::Behavior &behavior) override {
    matcher.Reset();
    gd::ResourceWorkerInObjectsWorker::DoVisitBehavior(behavior);
    AddUsageIfMatched();
  }

  void AddUsageIfMatched() {
    // The configuration and several behaviors of an object can use the
    // resource.
    if (!matcher.AnyResourceMatches() || !currentObject ||
        currentObject == lastObjectWithUsage)
      return;

    gd::ResourceUsage usage = containerUsage;
    usage.objectName = currentObject->GetName();
    usages.push_back(usage);
    lastObjectWithUsage = currentObject;
  }

  ResourceMatcher &matcher;
  std::vector<gd::ResourceUsage> &usages;
  gd::ResourceUsage containerUsage;
  const gd::Object *currentObject = nullptr;
  const gd::Object *lastObjectWithUsage = nullptr;
};

}  // namespace

std::vector<gd::ResourceUsage> ResourceUsagesFinder::FindResourceUsages(
    gd::Project &project, const gd::String &resourceName) {
  std::vector<gd::ResourceUsage> usages;
  if (resourceName.empty()) return usages;

  ResourceMatcher matcher(project.GetResourcesManager(), resourceName);
  auto addUsageIfExposed = [&matcher, &usages](
                                const gd::ResourceUsage &usage,
                                const std::function<void()> &expose) {
    matcher.Reset();
    expose();
    if (matcher.AnyResourceMatches()) usages.push_back(usage);
  };

  // Browse the same places as ResourceExposer::ExposeWholeProjectResources.
  addUsageIfExposed(gd::ResourceUsage("platform-specific-assets"), [&]() {
    project.GetPlatformSpecificAssets().ExposeResources(matcher);
  });

  ResourceUsagesInEventsWorker eventsWorker(project, matcher, usages);
  gd::ProjectBrowserHelper::ExposeProjectEvents(project, eventsWorker);

  // Same containers as ProjectBrowserHelper::ExposeProjectObjects.
  ResourceUsagesInObjectsWorker objectsWorker(project, matcher, usages);
  objectsWorker.LaunchOnContainer(project.GetObjects(),
                                  gd::ResourceUsage("object"));
  for (std::size_t i = 0; i < project.GetLayoutsCount(); i++) {
    auto &layout = project.GetLayout(i);
    gd::ResourceUsage sceneObjectUsage("object");
    sceneObjectUsage.sceneName = layout.GetName();
    objectsWorker.LaunchOnContainer(layout.GetObjects(), sceneObjectUsage);
  }
  for (std::size_t i = 0; i < project.GetEventsFunctionsExtensionsCount();
       i++) {
    auto &extension = project.GetEventsFunctionsExtension(i);
    for (auto &&eventsBasedObject :
         extension.GetEventsBasedObjects().GetInternalVector()) {
      gd::ResourceUsage childObjectUsage("object");
      childObjectUsage.extensionName = extension.GetName();
      childObjectUsage.eventsBasedObjectName = eventsBasedObject->GetName();
      objectsWorker.LaunchOnContainer(eventsBasedObject->GetObjects(),
                                      childObjectUsage);

      for (auto &&variant :
           eventsBasedObject->GetVariants().GetInternalVector()) {
        childObjectUsage.variantName = variant->GetName();
        objectsWorker.LaunchOnContainer(variant->GetObjects(),
                                        childObjectUsage);
      }
    }
  }

  // Same layers as ResourceExposer::ExposeWholeProjectResources.
  auto addLayerEffectUsages = [&](gd::LayersContainer &layers,
                                  const gd::ResourceUsage &layersUsage) {
    for (std::size_t i = 0; i < layers.GetLayersCount(); i++) {
      auto &layer = layers.GetLayer(i);
      auto &effects = layer.GetEffects();
      for (std::size_t j = 0; j < effects.GetEffectsCount(); j++) {
        auto &effect = effects.GetEffect(j);
        gd::ResourceUsage layerEffectUsage = layersUsage;
        layerEffectUsage.layerName = layer.GetName();
        layerEffectUsage.effectName = effect.GetName();
        addUsageIfExposed(layerEffectUsage, [&]() {
          gd::ResourceExposer::ExposeEffectResources(
              project.GetCurrentPlatform(), effect, matcher);
        });
      }
    }
  };
  for (std::size_t i = 0; i < project.GetLayoutsCount(); i++) {
    auto &layout = project.GetLayout(i);
    gd::ResourceUsage sceneLayersUsage("layer-effect");
    sceneLayersUsage.sceneName = layout.GetName();
    addLayerEffectUsages(layout.GetLayers(), sceneLayersUsage);
  }
  for (std::size_t i = 0; i < project.GetEventsFunctionsExtensionsCount();
       i++) {
    auto &extension = project.GetEventsFunctionsExtension(i);
    for (auto &&eventsBasedObject :
         extension.GetEventsBasedObjects().GetInternalVector()) {
      gd::ResourceUsage customObjectLayersUsage("layer-effect");
      customObjectLayersUsage.extensionName = extension.GetName();
      customObjectLayersUsage.eventsBasedObjectName =
          eventsBasedObject->GetName();
      addLayerEffectUsages(eventsBasedObject->GetLayers(),
                           customObjectLayersUsage);
      for (auto &&variant :
           eventsBasedObject->GetVariants().GetInternalVector()) {
        customObjectLayersUsage.variantName = variant->GetName();
        addLayerEffectUsages(variant->GetLayers(), customObjectLayersUsage);
      }
    }
  }

  gd::String loadingScreenImageName =
      project.GetLoadingScreen().GetBackgroundImageResourceName();
  if (!loadingScreenImageName.empty()) {
    addUsageIfExposed(gd::ResourceUsage("loading-screen"), [&]() {
      matcher.ExposeImage(loadingScreenImageName);
    });
  }

  for (std::size_t i = 0; i < project.GetEventsFunctionsExtensionsCount();
       i++) {
    auto &extension = project.GetEventsFunctionsExtension(i);
    gd::ResourceUsage sourceFileUsage("extension-source-file");
    sourceFileUsage.extensionName = extension.GetName();
    addUsageIfExposed(sourceFileUsage, [&]() {
      gd::ResourceExposer::ExposeExtensionResources(extension, matcher);
    });
  }

  return usages;
}

}  // namespace gd
