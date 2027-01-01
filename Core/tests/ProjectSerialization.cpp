/*
 * GDevelop Core
 * Copyright 2008-2026 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
/**
 * @file Tests covering the serialization of the project properties.
 */
#include "GDCore/Project/Project.h"
#include "GDCore/Serialization/SerializerElement.h"
#include "catch.hpp"

TEST_CASE("ProjectSerialization", "[common]") {
  SECTION("Cloud saves are disabled by default") {
    gd::Project project;
    gd::SerializerElement element;
    project.SerializeTo(element);
    REQUIRE(!element.GetChild("properties").HasAttribute(
        "areCloudSavesEnabled"));

    gd::Project loadedProject;
    loadedProject.SetCloudSavesEnabled(true);
    loadedProject.SetDeviceOnlyStorageNames("Settings");
    loadedProject.UnserializeFrom(element);
    REQUIRE(loadedProject.AreCloudSavesEnabled() == false);
    REQUIRE(loadedProject.GetDeviceOnlyStorageNames() == "");
  }

  SECTION("Cloud saves settings are saved, loaded and copied") {
    gd::Project project;
    project.SetCloudSavesEnabled(true);
    project.SetDeviceOnlyStorageNames("Settings, Graphics");
    gd::SerializerElement element;
    project.SerializeTo(element);

    gd::Project loadedProject;
    loadedProject.UnserializeFrom(element);
    REQUIRE(loadedProject.AreCloudSavesEnabled() == true);
    REQUIRE(loadedProject.GetDeviceOnlyStorageNames() == "Settings, Graphics");

    gd::Project copiedProject = loadedProject;
    REQUIRE(copiedProject.AreCloudSavesEnabled() == true);
    REQUIRE(copiedProject.GetDeviceOnlyStorageNames() == "Settings, Graphics");
  }
}
