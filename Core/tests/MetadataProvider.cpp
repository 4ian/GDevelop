/*
 * GDevelop Core
 * Copyright 2008-2026 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
/**
 * @file Tests covering the searches of metadata in extensions.
 */
#include "GDCore/Extensions/Metadata/MetadataProvider.h"

#include <memory>

#include "DummyPlatform.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/Extensions/PlatformExtension.h"
#include "GDCore/Project/Project.h"
#include "catch.hpp"

namespace {
std::shared_ptr<gd::PlatformExtension> CreateExtensionWithAction(
    const gd::String& actionFullName) {
  auto extension = std::make_shared<gd::PlatformExtension>();
  extension->SetExtensionInformation("CachedExtension", "", "", "", "");
  extension->AddAction("DoSomething", actionFullName, "", "", "", "", "");
  return extension;
}
}  // namespace

TEST_CASE("MetadataProvider", "[common]") {
  SECTION("Searches give the same results with a cache") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);

    const auto& action = gd::MetadataProvider::GetActionMetadata(
        platform, "MyExtension::DoSomething");
    const auto& object = gd::MetadataProvider::GetObjectMetadata(
        platform, "MyExtension::Sprite");
    REQUIRE(!gd::MetadataProvider::IsBadInstructionMetadata(action));
    REQUIRE(!gd::MetadataProvider::IsBadObjectMetadata(object));

    gd::MetadataProvider::SearchCache searchCache;
    for (int i = 0; i < 2; i++) {
      REQUIRE(&gd::MetadataProvider::GetActionMetadata(
                  platform, "MyExtension::DoSomething") == &action);
      REQUIRE(&gd::MetadataProvider::GetObjectMetadata(
                  platform, "MyExtension::Sprite") == &object);
      REQUIRE(gd::MetadataProvider::IsBadInstructionMetadata(
          gd::MetadataProvider::GetConditionMetadata(
              platform, "MyExtension::DoSomething")));
      REQUIRE(gd::MetadataProvider::IsBadObjectMetadata(
          gd::MetadataProvider::GetObjectMetadata(platform, "Unknown")));
    }
  }

  SECTION("The cache is discarded when the extensions change") {
    gd::Project project;
    gd::Platform platform;
    SetupProjectWithDummyPlatform(project, platform);
    const gd::String actionType = "CachedExtension::DoSomething";
    auto getAction = [&]() -> const gd::InstructionMetadata& {
      return gd::MetadataProvider::GetActionMetadata(platform, actionType);
    };

    gd::MetadataProvider::SearchCache searchCache;
    REQUIRE(gd::MetadataProvider::IsBadInstructionMetadata(getAction()));

    platform.AddExtension(CreateExtensionWithAction("First"));
    REQUIRE(getAction().GetFullName() == "First");

    platform.AddExtension(CreateExtensionWithAction("Second"));
    REQUIRE(getAction().GetFullName() == "Second");

    platform.RemoveExtension("CachedExtension");
    REQUIRE(gd::MetadataProvider::IsBadInstructionMetadata(getAction()));
  }
}
