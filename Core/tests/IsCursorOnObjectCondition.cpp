/*
 * GDevelop Core
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include <memory>
#include <vector>

#include "GDCore/Events/Expression.h"
#include "GDCore/Extensions/Builtin/AllBuiltinExtensions.h"
#include "GDCore/Extensions/Metadata/InstructionMetadata.h"
#include "GDCore/Extensions/Metadata/MetadataProvider.h"
#include "GDCore/Extensions/Metadata/ParameterMetadataTools.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/Extensions/PlatformExtension.h"
#include "catch.hpp"

namespace {
// The value given to the code generation for the parameter telling if the
// parts covered by the interface are ignored.
gd::String
GetIgnoreCoveredParameterValue(const gd::InstructionMetadata &metadata,
                               const std::vector<gd::Expression> &parameters) {
  gd::String value;
  gd::ParameterMetadataTools::IterateOverParametersWithIndex(
      parameters, metadata.GetParameters(),
      [&value](const gd::ParameterMetadata &parameterMetadata,
               const gd::Expression &parameterValue, size_t parameterIndex,
               const gd::String &lastObjectName, size_t lastObjectIndex) {
        if (parameterIndex == 4)
          value = parameterValue.GetPlainString();
      });
  return value;
}
} // namespace

TEST_CASE("IsCursorOnObjectCondition", "[common]") {
  gd::Platform platform;
  std::shared_ptr<gd::PlatformExtension> extension =
      std::make_shared<gd::PlatformExtension>();
  gd::BuiltinExtensionsImplementer::ImplementsBaseObjectExtension(*extension);
  platform.AddExtension(extension);

  // The parameters of an event made before the parameter existed.
  std::vector<gd::Expression> parametersWithoutIgnoreCovered = {
      gd::Expression("MyObject"), gd::Expression(""), gd::Expression("yes"),
      gd::Expression("")};

  SECTION("Existing events keep counting the covered parts") {
    for (const gd::String &type : {"IsCursorOnObject", "SourisSurObjet"}) {
      const auto &metadata =
          gd::MetadataProvider::GetConditionMetadata(platform, type);
      REQUIRE(metadata.IsHidden());
      REQUIRE(GetIgnoreCoveredParameterValue(
                  metadata, parametersWithoutIgnoreCovered) == "no");
    }
  }

  SECTION("New events ignore the covered parts by default") {
    const auto &metadata = gd::MetadataProvider::GetConditionMetadata(
        platform, "IsCursorOnObject2");
    REQUIRE_FALSE(metadata.IsHidden());
    REQUIRE(GetIgnoreCoveredParameterValue(
                metadata, parametersWithoutIgnoreCovered) == "yes");

    std::vector<gd::Expression> parametersWithIgnoreCoveredDisabled =
        parametersWithoutIgnoreCovered;
    parametersWithIgnoreCoveredDisabled.push_back(gd::Expression("no"));
    REQUIRE(GetIgnoreCoveredParameterValue(
                metadata, parametersWithIgnoreCoveredDisabled) == "no");
  }
}
