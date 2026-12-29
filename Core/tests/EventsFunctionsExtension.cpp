/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/Project/EventsFunctionsExtension.h"
#include "GDCore/Project/Project.h"
#include "GDCore/Serialization/SerializerElement.h"
#include "catch.hpp"

TEST_CASE("EventsFunctionsExtension", "[common]") {
  SECTION("Sanity checks") {
    gd::EventsFunctionsExtension eventsFunctionExtension;
    auto &freeEventsFunctions = eventsFunctionExtension.GetEventsFunctions();
    freeEventsFunctions.InsertNewEventsFunction("Function1", 0);
    freeEventsFunctions.InsertNewEventsFunction("Function2", 1);
    freeEventsFunctions.InsertNewEventsFunction("Function3", 2);
    eventsFunctionExtension.GetEventsBasedBehaviors().InsertNew("MyBehavior",
                                                                0);
    eventsFunctionExtension.GetEventsBasedBehaviors().InsertNew("MyBehavior2",
                                                                1);

    // Check that copy operator is working
    gd::EventsFunctionsExtension eventsFunctionExtension2 =
        eventsFunctionExtension;
    auto &freeEventsFunctions2 = eventsFunctionExtension2.GetEventsFunctions();
    REQUIRE(freeEventsFunctions2.GetEventsFunctionsCount() == 3);
    REQUIRE(freeEventsFunctions2.GetEventsFunction(0).GetName() ==
            "Function1");
    REQUIRE(freeEventsFunctions2.GetEventsFunction(1).GetName() ==
            "Function2");
    REQUIRE(freeEventsFunctions2.GetEventsFunction(2).GetName() ==
            "Function3");
    REQUIRE(eventsFunctionExtension2.GetEventsBasedBehaviors().GetCount() == 2);
    REQUIRE(
        eventsFunctionExtension2.GetEventsBasedBehaviors().Get(0).GetName() ==
        "MyBehavior");
    REQUIRE(
        eventsFunctionExtension2.GetEventsBasedBehaviors().Get(1).GetName() ==
        "MyBehavior2");

    // Check that the copy has not somehow shared the same pointers
    // to the events functions.
    freeEventsFunctions.GetEventsFunction(1).SetName("Function2.x");
    freeEventsFunctions2.GetEventsFunction(0).SetName("Function1.y");
    REQUIRE(freeEventsFunctions.GetEventsFunctionsCount() == 3);
    REQUIRE(freeEventsFunctions.GetEventsFunction(0).GetName() ==
            "Function1");
    REQUIRE(freeEventsFunctions.GetEventsFunction(1).GetName() ==
            "Function2.x");
    REQUIRE(freeEventsFunctions.GetEventsFunction(2).GetName() ==
            "Function3");
    REQUIRE(freeEventsFunctions2.GetEventsFunctionsCount() == 3);
    REQUIRE(freeEventsFunctions2.GetEventsFunction(0).GetName() ==
            "Function1.y");
    REQUIRE(freeEventsFunctions2.GetEventsFunction(1).GetName() ==
            "Function2");
    REQUIRE(freeEventsFunctions2.GetEventsFunction(2).GetName() ==
            "Function3");
  }

  SECTION("Search phrases are serialized, and omitted when empty") {
    gd::Project project;
    gd::EventsFunctionsExtension extension;
    extension.GetSearchPhrases().push_back("minimap in a corner");
    auto &behavior =
        extension.GetEventsBasedBehaviors().InsertNew("MinimapMarker", 0);
    behavior.GetSearchPhrases().push_back("dot on the minimap");
    behavior.GetSearchPhrases().push_back("radar marker");
    extension.GetEventsBasedObjects().InsertNew("Minimap", 0);

    gd::SerializerElement element;
    extension.SerializeTo(element);
    REQUIRE(element.HasChild("searchPhrases"));
    REQUIRE(!element.GetChild("eventsBasedObjects")
                 .GetChild(0)
                 .HasChild("searchPhrases"));

    gd::EventsFunctionsExtension readExtension;
    readExtension.UnserializeFrom(project, element);
    REQUIRE(readExtension.GetSearchPhrases().size() == 1);
    REQUIRE(readExtension.GetSearchPhrases()[0] == "minimap in a corner");
    const auto &readBehaviorSearchPhrases =
        readExtension.GetEventsBasedBehaviors()
            .Get("MinimapMarker")
            .GetSearchPhrases();
    REQUIRE(readBehaviorSearchPhrases.size() == 2);
    REQUIRE(readBehaviorSearchPhrases[0] == "dot on the minimap");
    REQUIRE(readBehaviorSearchPhrases[1] == "radar marker");
    REQUIRE(readExtension.GetEventsBasedObjects()
                .Get("Minimap")
                .GetSearchPhrases()
                .empty());

    gd::EventsFunctionsExtension copiedExtension = readExtension;
    REQUIRE(copiedExtension.GetSearchPhrases().size() == 1);
  }

  SECTION("Copying preserves dependencies and source files") {
    gd::EventsFunctionsExtension extension;
    extension.AddDependency()
        .SetName("MyDep")
        .SetExportName("my-dep")
        .SetVersion("1.0.0")
        .SetDependencyType("npm");
    extension.AddSourceFile()
        .SetResourceName("scripts/first.js")
        .SetIncludePosition("first");
    extension.AddSourceFile()
        .SetResourceName("scripts/last.js")
        .SetIncludePosition("last");

    gd::EventsFunctionsExtension copiedExtension = extension;
    REQUIRE(copiedExtension.GetAllDependencies().size() == 1);
    REQUIRE(copiedExtension.GetAllDependencies()[0].GetName() == "MyDep");
    REQUIRE(copiedExtension.GetAllSourceFiles().size() == 2);
    REQUIRE(copiedExtension.GetAllSourceFiles()[0].GetResourceName() ==
            "scripts/first.js");
    REQUIRE(copiedExtension.GetAllSourceFiles()[0].GetIncludePosition() ==
            "first");
    REQUIRE(copiedExtension.GetAllSourceFiles()[1].GetResourceName() ==
            "scripts/last.js");
    REQUIRE(copiedExtension.GetAllSourceFiles()[1].GetIncludePosition() ==
            "last");
  }
}
