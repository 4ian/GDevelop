/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/IDE/Project/ResourceUsagesFinder.h"

#include <algorithm>
#include <vector>

#include "DummyPlatform.h"
#include "GDCore/Events/Builtin/StandardEvent.h"
#include "GDCore/Events/Instruction.h"
#include "GDCore/Extensions/Builtin/SpriteExtension/SpriteObject.h"
#include "GDCore/Extensions/Metadata/ParameterMetadata.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/IDE/Project/ProjectResourcesAdder.h"
#include "GDCore/Project/Behavior.h"
#include "GDCore/Project/Effect.h"
#include "GDCore/Project/EventsBasedBehavior.h"
#include "GDCore/Project/EventsBasedObject.h"
#include "GDCore/Project/EventsBasedObjectVariant.h"
#include "GDCore/Project/EventsFunctionsExtension.h"
#include "GDCore/Project/ExternalEvents.h"
#include "GDCore/Project/Layer.h"
#include "GDCore/Project/Layout.h"
#include "GDCore/Project/LoadingScreen.h"
#include "GDCore/Project/Object.h"
#include "GDCore/Project/PlatformSpecificAssets.h"
#include "GDCore/Project/Project.h"
#include "catch.hpp"

namespace {

gd::String DescribeUsage(const gd::ResourceUsage &usage) {
  gd::String description = usage.GetKind();
  auto addField = [&description](const gd::String &key,
                                 const gd::String &value) {
    if (!value.empty()) description += " " + key + "=" + value;
  };
  addField("scene", usage.GetSceneName());
  addField("externalEvents", usage.GetExternalEventsName());
  addField("extension", usage.GetExtensionName());
  addField("behavior", usage.GetEventsBasedBehaviorName());
  addField("eventsBasedObject", usage.GetEventsBasedObjectName());
  addField("variant", usage.GetVariantName());
  addField("function", usage.GetFunctionName());
  addField("object", usage.GetObjectName());
  addField("layer", usage.GetLayerName());
  addField("effect", usage.GetEffectName());
  if (!usage.GetEventPath().empty()) {
    description += " path=";
    for (std::size_t i = 0; i < usage.GetEventPath().size(); ++i) {
      if (i != 0) description += ".";
      description += gd::String::From(usage.GetEventPath()[i]);
    }
  }
  return description;
}

std::vector<gd::String> FindUsageDescriptions(gd::Project &project,
                                              const gd::String &resourceName) {
  std::vector<gd::String> descriptions;
  for (const auto &usage :
       gd::ResourceUsagesFinder::FindResourceUsages(project, resourceName)) {
    descriptions.push_back(DescribeUsage(usage));
  }
  return descriptions;
}

void AddResources(gd::Project &project) {
  auto &resourcesManager = project.GetResourcesManager();
  resourcesManager.AddResource("image1", "image1.png", "image");
  resourcesManager.AddResource("image2", "image2.png", "image");
  resourcesManager.AddResource("audio1", "audio1.mp3", "audio");
  resourcesManager.AddResource("font1", "font1.fnt", "bitmapFont");
  resourcesManager.AddResource("script1", "script1.js", "javascript");
}

gd::SpriteObject MakeSpriteConfiguration(const gd::String &imageName) {
  gd::SpriteObject spriteConfiguration;
  gd::Animation animation;
  gd::Sprite sprite;
  sprite.SetImageName(imageName);
  animation.SetDirectionsCount(1);
  animation.GetDirection(0).AddSprite(sprite);
  spriteConfiguration.GetAnimations().AddAnimation(animation);
  return spriteConfiguration;
}

void InsertSpriteObject(gd::ObjectsContainer &objectsContainer,
                        const gd::String &objectName,
                        const gd::String &imageName) {
  gd::Object object(objectName, "",
                    MakeSpriteConfiguration(imageName).Clone());
  objectsContainer.InsertObject(object, objectsContainer.GetObjectsCount());
}

gd::Instruction MakeDoSomethingWithResourcesAction(
    const gd::String &bitmapFontName, const gd::String &imageName,
    const gd::String &audioName) {
  gd::Instruction action;
  action.SetType("MyExtension::DoSomethingWithResources");
  action.SetParametersCount(3);
  action.SetParameter(0, bitmapFontName);
  action.SetParameter(1, imageName);
  action.SetParameter(2, audioName);
  return action;
}

gd::BaseEvent &InsertEventWithAction(gd::EventsList &events,
                                     const gd::Instruction &action) {
  gd::StandardEvent event;
  event.GetActions().Insert(action);
  return events.InsertEvent(event, events.GetEventsCount());
}

}  // namespace

TEST_CASE("ResourceUsagesFinder", "[common][resources]") {
  SECTION("Finds nothing for an unused resource or an empty name") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    auto &layout = project.InsertNewLayout("Scene", 0);
    InsertSpriteObject(layout.GetObjects(), "MyObject", "image1");

    REQUIRE(FindUsageDescriptions(project, "image2").empty());
    REQUIRE(FindUsageDescriptions(project, "unknown-resource").empty());
    REQUIRE(FindUsageDescriptions(project, "").empty());
  }

  SECTION("Finds objects in all object containers") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);

    InsertSpriteObject(project.GetObjects(), "GlobalObject", "image1");
    auto &layout = project.InsertNewLayout("Scene", 0);
    InsertSpriteObject(layout.GetObjects(), "OtherObject", "image2");
    InsertSpriteObject(layout.GetObjects(), "SceneObject", "image1");
    auto &extension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    auto &eventsBasedObject =
        extension.GetEventsBasedObjects().InsertNew("MyCustomObject", 0);
    InsertSpriteObject(eventsBasedObject.GetObjects(), "DefaultVariantChild",
                       "image1");
    auto &variant =
        eventsBasedObject.GetVariants().InsertNewVariant("MyVariant", 0);
    InsertSpriteObject(variant.GetObjects(), "VariantChild", "image1");

    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{
                "object object=GlobalObject",
                "object scene=Scene object=SceneObject",
                "object extension=MyEventsExtension "
                "eventsBasedObject=MyCustomObject object=DefaultVariantChild",
                "object extension=MyEventsExtension "
                "eventsBasedObject=MyCustomObject variant=MyVariant "
                "object=VariantChild",
            }));
  }

  SECTION("Finds objects using the resource in their effects or behaviors, "
          "once per object") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    auto &layout = project.InsertNewLayout("Scene", 0);

    auto &objectWithEffect = layout.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "ObjectWithEffect", 0);
    auto &effect = objectWithEffect.GetEffects().InsertNewEffect("MyEffect", 0);
    effect.SetEffectType("MyExtension::EffectWithResource");
    effect.SetStringParameter("texture", "image1");

    auto &objectWithBehavior = layout.GetObjects().InsertNewObject(
        project, "MyExtension::Sprite", "ObjectWithBehavior", 1);
    objectWithBehavior
        .AddNewBehavior(project,
                        "MyExtension::BehaviorWithRequiredBehaviorProperty",
                        "BehaviorWithResource")
        ->UpdateProperty("resourceProperty", "image1");

    // An object using the resource in its configuration and its behaviors.
    gd::Object objectUsingResourceTwice(
        "ObjectUsingResourceTwice", "",
        MakeSpriteConfiguration("image1").Clone());
    auto &insertedObjectUsingResourceTwice =
        layout.GetObjects().InsertObject(objectUsingResourceTwice, 2);
    insertedObjectUsingResourceTwice
        .AddNewBehavior(project,
                        "MyExtension::BehaviorWithRequiredBehaviorProperty",
                        "FirstBehaviorWithResource")
        ->UpdateProperty("resourceProperty", "image1");
    insertedObjectUsingResourceTwice
        .AddNewBehavior(project,
                        "MyExtension::BehaviorWithRequiredBehaviorProperty",
                        "SecondBehaviorWithResource")
        ->UpdateProperty("resourceProperty", "image1");

    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{
                "object scene=Scene object=ObjectWithEffect",
                "object scene=Scene object=ObjectWithBehavior",
                "object scene=Scene object=ObjectUsingResourceTwice",
            }));
  }

  SECTION("Finds events of scenes with their paths, once per event") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    auto &layout = project.InsertNewLayout("Scene", 0);
    auto &events = layout.GetEvents();

    InsertEventWithAction(
        events, MakeDoSomethingWithResourcesAction("font1", "image2", "audio1"));
    auto &parentEvent = InsertEventWithAction(
        events, MakeDoSomethingWithResourcesAction("font1", "image1", ""));
    // Several instructions of the same event use the resource.
    dynamic_cast<gd::StandardEvent &>(parentEvent)
        .GetActions()
        .Insert(MakeDoSomethingWithResourcesAction("", "image1", ""));
    auto &subEvent = InsertEventWithAction(
        parentEvent.GetSubEvents(),
        MakeDoSomethingWithResourcesAction("", "image2", ""));
    InsertEventWithAction(
        subEvent.GetSubEvents(),
        MakeDoSomethingWithResourcesAction("", "image1", ""));
    InsertEventWithAction(
        subEvent.GetSubEvents(),
        MakeDoSomethingWithResourcesAction("", "image1", ""));
    InsertEventWithAction(
        parentEvent.GetSubEvents(),
        MakeDoSomethingWithResourcesAction("", "image1", ""));

    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{
                "events scene=Scene path=1",
                "events scene=Scene path=1.0.0",
                "events scene=Scene path=1.0.1",
                "events scene=Scene path=1.1",
            }));
    REQUIRE(FindUsageDescriptions(project, "font1") ==
            (std::vector<gd::String>{
                "events scene=Scene path=0",
                "events scene=Scene path=1",
            }));
    REQUIRE(FindUsageDescriptions(project, "audio1") ==
            (std::vector<gd::String>{"events scene=Scene path=0"}));
  }

  SECTION("Finds events of external events and extension functions") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    auto action = MakeDoSomethingWithResourcesAction("", "image1", "");

    project.InsertNewLayout("Scene", 0);
    auto &externalEvents = project.InsertNewExternalEvents("MyExternalEvents", 0);
    // The external events name is given, not the scene one.
    externalEvents.SetAssociatedLayout("Scene");
    InsertEventWithAction(externalEvents.GetEvents(), action);

    auto &extension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    auto &freeFunction =
        extension.GetEventsFunctions().InsertNewEventsFunction("FreeFunction",
                                                               0);
    InsertEventWithAction(freeFunction.GetEvents(), action);
    auto &eventsBasedBehavior =
        extension.GetEventsBasedBehaviors().InsertNew("MyBehavior", 0);
    auto &behaviorFunction =
        eventsBasedBehavior.GetEventsFunctions().InsertNewEventsFunction(
            "BehaviorFunction", 0);
    InsertEventWithAction(behaviorFunction.GetEvents(), action);
    auto &eventsBasedObject =
        extension.GetEventsBasedObjects().InsertNew("MyCustomObject", 0);
    auto &objectFunction =
        eventsBasedObject.GetEventsFunctions().InsertNewEventsFunction(
            "ObjectFunction", 0);
    InsertEventWithAction(objectFunction.GetEvents(), action);

    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{
                "events externalEvents=MyExternalEvents path=0",
                "events extension=MyEventsExtension function=FreeFunction "
                "path=0",
                "events extension=MyEventsExtension behavior=MyBehavior "
                "function=BehaviorFunction path=0",
                "events extension=MyEventsExtension "
                "eventsBasedObject=MyCustomObject function=ObjectFunction "
                "path=0",
            }));
  }

  SECTION("Finds events using audio and video resource parameters") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    project.GetResourcesManager().AddResource("video1", "video1.mp4", "video");
    auto &layout = project.InsertNewLayout("Scene", 0);
    gd::Instruction action;
    action.SetType("MyExtension::DoSomethingWithAudioAndVideoResources");
    action.SetParametersCount(2);
    action.SetParameter(0, "audio1");
    action.SetParameter(1, "video1");
    InsertEventWithAction(layout.GetEvents(), action);

    REQUIRE(FindUsageDescriptions(project, "audio1") ==
            (std::vector<gd::String>{"events scene=Scene path=0"}));
    REQUIRE(FindUsageDescriptions(project, "video1") ==
            (std::vector<gd::String>{"events scene=Scene path=0"}));
  }

  SECTION("Ignores function parameters named like the resource") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);

    auto &extension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    auto &eventsFunction =
        extension.GetEventsFunctions().InsertNewEventsFunction("MyFunction",
                                                               0);
    eventsFunction.GetParameters()
        .AddNewParameter("image1")
        .GetValueTypeMetadata()
        .SetName("imageResource");
    InsertEventWithAction(
        eventsFunction.GetEvents(),
        MakeDoSomethingWithResourcesAction("", "image1", ""));

    REQUIRE(FindUsageDescriptions(project, "image1").empty());
  }

  SECTION("Finds events nested in events with local variables in functions") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    const auto action = MakeDoSomethingWithResourcesAction("", "image1", "");
    const auto insertNestedEvents = [&](gd::EventsFunction &function) {
      auto &parent = InsertEventWithAction(function.GetEvents(), action);
      parent.GetVariables().InsertNew("MyVariable");
      auto &child = InsertEventWithAction(parent.GetSubEvents(), action);
      child.GetVariables().InsertNew("MyVariable");
      InsertEventWithAction(child.GetSubEvents(), action);
    };

    auto &extension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    auto &functions = extension.GetEventsFunctions();
    auto &functionWithParameter =
        functions.InsertNewEventsFunction("FunctionWithParameter", 0);
    functionWithParameter.GetParameters()
        .AddNewParameter("image1")
        .GetValueTypeMetadata()
        .SetName("imageResource");
    insertNestedEvents(functionWithParameter);
    insertNestedEvents(functions.InsertNewEventsFunction("MyFunction", 1));

    // In the first function, the name refers to the parameter.
    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{
                "events extension=MyEventsExtension function=MyFunction path=0",
                "events extension=MyEventsExtension function=MyFunction "
                "path=0.0",
                "events extension=MyEventsExtension function=MyFunction "
                "path=0.0.0",
            }));
  }

  SECTION("Ignores resource names used in unknown instructions") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    auto &layout = project.InsertNewLayout("Scene", 0);
    auto action = MakeDoSomethingWithResourcesAction("", "image1", "");
    InsertEventWithAction(layout.GetEvents(), action);
    action.SetType("MissingExtension::MissingAction");
    InsertEventWithAction(layout.GetEvents(), action);

    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{"events scene=Scene path=0"}));
  }

  SECTION("Ignores a resource name given where another kind is expected") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    auto &layout = project.InsertNewLayout("Scene", 0);
    // The image resource name is given to the audio parameter.
    InsertEventWithAction(
        layout.GetEvents(),
        MakeDoSomethingWithResourcesAction("", "", "image1"));

    REQUIRE(FindUsageDescriptions(project, "image1").empty());
  }

  SECTION("Finds resources embedded in a used resource") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    project.GetResourcesManager().AddResource("map1", "map1.json", "json");
    project.GetResourcesManager().GetResource("map1").SetMetadata(
        "{\"embeddedResourcesMapping\": {\"tileset.png\": \"image1\"}}");
    auto &layout = project.InsertNewLayout("Scene", 0);
    gd::Instruction action;
    action.SetType("MyExtension::DoSomethingWithJsonResource");
    action.SetParametersCount(1);
    action.SetParameter(0, "map1");
    InsertEventWithAction(layout.GetEvents(), action);

    REQUIRE(FindUsageDescriptions(project, "map1") ==
            (std::vector<gd::String>{"events scene=Scene path=0"}));
    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{"events scene=Scene path=0"}));
  }

  SECTION("Finds layer effects of scenes and custom objects") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    auto &layout = project.InsertNewLayout("Scene", 0);
    layout.InsertNewLayer("MyLayer", 0);
    auto &effects = layout.GetLayer("MyLayer").GetEffects();
    effects.InsertNewEffect("UnrelatedEffect", 0)
        .SetEffectType("MyExtension::EffectWithResource");
    auto &effect = effects.InsertNewEffect("MyEffect", 1);
    effect.SetEffectType("MyExtension::EffectWithResource");
    effect.SetStringParameter("texture", "image1");

    auto &extension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    auto &eventsBasedObject =
        extension.GetEventsBasedObjects().InsertNew("MyCustomObject", 0);
    auto &defaultVariantEffect =
        eventsBasedObject.GetLayers().GetLayer("").GetEffects().InsertNewEffect(
            "DefaultVariantEffect", 0);
    defaultVariantEffect.SetEffectType("MyExtension::EffectWithResource");
    defaultVariantEffect.SetStringParameter("texture", "image1");
    auto &variant =
        eventsBasedObject.GetVariants().InsertNewVariant("MyVariant", 0);
    auto &variantEffect =
        variant.GetLayers().GetLayer("").GetEffects().InsertNewEffect(
            "VariantEffect", 0);
    variantEffect.SetEffectType("MyExtension::EffectWithResource");
    variantEffect.SetStringParameter("texture", "image1");

    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{
                "layer-effect scene=Scene layer=MyLayer effect=MyEffect",
                "layer-effect extension=MyEventsExtension "
                "eventsBasedObject=MyCustomObject effect=DefaultVariantEffect",
                "layer-effect extension=MyEventsExtension "
                "eventsBasedObject=MyCustomObject variant=MyVariant "
                "effect=VariantEffect"}));
  }

  SECTION("Finds project icons, the loading screen and extension source "
          "files") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    AddResources(project);
    project.GetPlatformSpecificAssets().Set("android", "icon-192", "image1");
    project.GetLoadingScreen().SetBackgroundImageResourceName("image1");
    auto &extension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    extension.AddSourceFile().SetResourceName("script1");

    REQUIRE(FindUsageDescriptions(project, "image1") ==
            (std::vector<gd::String>{"platform-specific-assets",
                                    "loading-screen"}));
    REQUIRE(FindUsageDescriptions(project, "script1") ==
            (std::vector<gd::String>{
                "extension-source-file extension=MyEventsExtension"}));
  }

  SECTION("Agrees with the unused resources of ProjectResourcesAdder") {
    gd::Platform platform;
    gd::Project project;
    SetupProjectWithDummyPlatform(project, platform);
    auto &resourcesManager = project.GetResourcesManager();
    AddResources(project);
    resourcesManager.AddResource("image3", "image3.png", "image");
    resourcesManager.AddResource("image4", "image4.png", "image");
    resourcesManager.AddResource("image5", "image5.png", "image");
    resourcesManager.AddResource("image6", "image6.png", "image");
    resourcesManager.AddResource("audio2", "audio2.mp3", "audio");
    resourcesManager.AddResource("map1", "map1.json", "json");
    resourcesManager.GetResource("map1").SetMetadata(
        "{\"embeddedResourcesMapping\": {\"tileset.png\": \"image6\"}}");

    InsertSpriteObject(project.GetObjects(), "GlobalObject", "image1");
    auto &layout = project.InsertNewLayout("Scene", 0);
    InsertEventWithAction(
        layout.GetEvents(),
        MakeDoSomethingWithResourcesAction("font1", "image2", "image3"));
    layout.InsertNewLayer("MyLayer", 0);
    auto &effect =
        layout.GetLayer("MyLayer").GetEffects().InsertNewEffect("MyEffect", 0);
    effect.SetEffectType("MyExtension::EffectWithResource");
    effect.SetStringParameter("texture", "image4");
    project.GetLoadingScreen().SetBackgroundImageResourceName("image5");
    gd::Instruction jsonAction;
    jsonAction.SetType("MyExtension::DoSomethingWithJsonResource");
    jsonAction.SetParametersCount(1);
    jsonAction.SetParameter(0, "map1");
    InsertEventWithAction(layout.GetEvents(), jsonAction);
    auto &extension =
        project.InsertNewEventsFunctionsExtension("MyEventsExtension", 0);
    extension.AddSourceFile().SetResourceName("script1");
    resourcesManager.AddResource("image7", "image7.png", "image");
    auto &customObjectEffect = extension.GetEventsBasedObjects()
                                   .InsertNew("MyCustomObject", 0)
                                   .GetLayers()
                                   .GetLayer("")
                                   .GetEffects()
                                   .InsertNewEffect("MyEffect", 0);
    customObjectEffect.SetEffectType("MyExtension::EffectWithResource");
    customObjectEffect.SetStringParameter("texture", "image7");
    resourcesManager.AddResource("video1", "video1.mp4", "video");
    gd::Instruction audioAndVideoAction;
    audioAndVideoAction.SetType(
        "MyExtension::DoSomethingWithAudioAndVideoResources");
    audioAndVideoAction.SetParametersCount(2);
    audioAndVideoAction.SetParameter(0, "audio2");
    audioAndVideoAction.SetParameter(1, "video1");
    InsertEventWithAction(layout.GetEvents(), audioAndVideoAction);

    for (const gd::String &resourceKind :
         {"image", "audio", "video", "bitmapFont", "javascript", "json"}) {
      std::vector<gd::String> unusedResourceNames =
          gd::ProjectResourcesAdder::GetAllUseless(project, resourceKind);
      for (const gd::String &resourceName :
           resourcesManager.GetAllResourceNames()) {
        if (resourcesManager.GetResource(resourceName).GetKind() !=
            resourceKind)
          continue;

        INFO("Resource: " << resourceName);
        bool isUnused = std::find(unusedResourceNames.begin(),
                                  unusedResourceNames.end(),
                                  resourceName) != unusedResourceNames.end();
        REQUIRE(isUnused ==
                gd::ResourceUsagesFinder::FindResourceUsages(project,
                                                             resourceName)
                    .empty());
      }
    }
    REQUIRE(gd::ProjectResourcesAdder::GetAllUseless(project, "image") ==
            (std::vector<gd::String>{"image3"}));
    REQUIRE(gd::ProjectResourcesAdder::GetAllUseless(project, "audio") ==
            (std::vector<gd::String>{"audio1"}));
    REQUIRE(
        gd::ProjectResourcesAdder::GetAllUseless(project, "video").empty());
  }
}
