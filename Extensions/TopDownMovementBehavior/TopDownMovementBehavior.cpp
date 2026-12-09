/**

GDevelop - Top-down movement Behavior Extension
Copyright (c) 2010-present Florian Rival (Florian.Rival@gmail.com)
This project is released under the MIT License.
*/

#include "TopDownMovementBehavior.h"

#include <algorithm>
#include <cmath>
#include <iostream>
#include <map>
#include <memory>
#include <set>

#include "GDCore/CommonTools.h"
#include "GDCore/Project/Layout.h"
#include "GDCore/Project/MeasurementUnit.h"
#include "GDCore/Project/PropertyDescriptor.h"
#include "GDCore/Serialization/SerializerElement.h"
#include "GDCore/Tools/Localization.h"

void TopDownMovementBehavior::InitializeContent(
    gd::SerializerElement& behaviorContent) {
  behaviorContent.SetAttribute("allowDiagonals", true);
  behaviorContent.SetAttribute("acceleration", 400);
  behaviorContent.SetAttribute("deceleration", 800);
  behaviorContent.SetAttribute("maxSpeed", 200);
  behaviorContent.SetAttribute("angularMaxSpeed", 180);
  behaviorContent.SetAttribute("rotateObject", true);
  behaviorContent.SetAttribute("angleOffset", 0);
  behaviorContent.SetAttribute("ignoreDefaultControls", false);
  behaviorContent.SetAttribute("viewpoint", "TopDown");
  behaviorContent.SetAttribute("customIsometryAngle", 30);
  behaviorContent.SetAttribute("movementAngleOffset", 0);
  behaviorContent.SetAttribute("useLegacyTurnBack", false);
}

std::map<gd::String, gd::PropertyDescriptor>
TopDownMovementBehavior::GetProperties(
    const gd::SerializerElement& behaviorContent) const {
  std::map<gd::String, gd::PropertyDescriptor> properties;

  properties["AllowDiagonals"]
      .SetLabel(_("Allow diagonals"))
      .SetDescription(
          _("Lets the object move in 8 directions. When disabled, it only "
            "moves left, right, up or down."))
      .SetGroup(_("Movement"))
      .SetValue(behaviorContent.GetBoolAttribute("allowDiagonals") ? "true"
                                                                   : "false")
      .SetType("Boolean");
  properties["Acceleration"]
      .SetLabel(_("Acceleration"))
      .SetDescription(
          _("How fast the object reaches its maximum speed when starting to "
            "move."))
      .SetGroup(_("Movement"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelAcceleration())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("acceleration")));
  properties["Deceleration"]
      .SetLabel(_("Deceleration"))
      .SetDescription(
          _("How fast the object stops when no direction is pressed."))
      .SetGroup(_("Movement"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelAcceleration())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("deceleration")));
  properties["MaxSpeed"]
      .SetLabel(_("Max. speed"))
      .SetGroup(_("Movement"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelSpeed())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("maxSpeed")));
  properties["AngularMaxSpeed"]
      .SetLabel(_("Rotation speed"))
      .SetDescription(
          _("How fast the object turns towards its movement direction. Use 0 "
            "to rotate instantly. Only used when \"Rotate object\" is "
            "enabled."))
      .SetGroup(_("Rotation"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetAngularSpeed())
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("angularMaxSpeed")));
  properties["RotateObject"]
      .SetLabel(_("Rotate object"))
      .SetDescription(
          _("Turns the object to face the direction it is moving in."))
      .SetGroup(_("Rotation"))
      .SetValue(behaviorContent.GetBoolAttribute("rotateObject") ? "true"
                                                                 : "false")
      .SetType("Boolean");
  properties["AngleOffset"]
      .SetLabel(_("Angle offset"))
      .SetDescription(
          _("Angle added to the movement direction to get the object angle, "
            "for images not facing right. Only used when \"Rotate object\" is "
            "enabled."))
      .SetGroup(_("Rotation"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetDegreeAngle())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("angleOffset")));
  properties["IgnoreDefaultControls"]
      .SetLabel(_("Disable default keyboard controls"))
      .SetDescription(
          _("Stops the arrow keys from controlling the object. Enable it to "
            "control the object with events only."))
      .SetValue(behaviorContent.GetBoolAttribute("ignoreDefaultControls")
                    ? "true"
                    : "false")
      .SetType("Boolean");
  properties["UseLegacyTurnBack"]
      .SetLabel(_("Only use acceleration to turn back "
                  "(deprecated — best left unchecked)"))
      .SetGroup(_("Deprecated options"))
      .SetDeprecated()
      .SetValue(behaviorContent.GetBoolAttribute("useLegacyTurnBack", true)
                    ? "true"
                    : "false")
      .SetType("Boolean");

  gd::String viewpoint = behaviorContent.GetStringAttribute("viewpoint");
  properties["Viewpoint"]
      .SetLabel(_("Viewpoint"))
      .SetDescription(
          _("Top-Down moves the object along the screen axes. Isometry "
            "viewpoints move it along the axes of an isometric grid instead."))
      .SetGroup(_("Viewpoint"))
      .SetAdvanced()
      .SetValue(viewpoint.empty() ? "TopDown" : viewpoint)
      .SetType("Choice")
      .AddChoice("TopDown", _("Top-Down"))
      .AddChoice("PixelIsometry", _("Isometry 2:1 (26.565°)"))
      .AddChoice("TrueIsometry", _("True Isometry (30°)"))
      .AddChoice("CustomIsometry", _("Custom Isometry"));
  properties["CustomIsometryAngle"]
      .SetLabel(_("Custom isometry angle"))
      .SetGroup(_("Viewpoint"))
      .SetAdvanced()
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetDegreeAngle())
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("customIsometryAngle")))
      .SetDescription(
          _("Angle of the isometric projection, between 1 and 44 degrees. "
            "Only used when the viewpoint is \"Custom Isometry\"."));
  properties["MovementAngleOffset"]
      .SetLabel(_("Movement angle offset"))
      .SetGroup(_("Viewpoint"))
      .SetAdvanced()
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetDegreeAngle())
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("movementAngleOffset")))
      .SetDescription(
          _("Angle added to the direction given by the controls. Usually 0, "
            "or -45 with an isometry viewpoint."));

  return properties;
}

bool TopDownMovementBehavior::UpdateProperty(
    gd::SerializerElement& behaviorContent,
    const gd::String& name,
    const gd::String& value) {
  if (name == "IgnoreDefaultControls") {
    behaviorContent.SetAttribute("ignoreDefaultControls", (value == "1"));
    return true;
  }
  if (name == "AllowDiagonals") {
    behaviorContent.SetAttribute("allowDiagonals", (value != "0"));
    return true;
  }
  if (name == "RotateObject") {
    behaviorContent.SetAttribute("rotateObject", (value != "0"));
    return true;
  }
  if (name == "UseLegacyTurnBack") {
    behaviorContent.SetAttribute("useLegacyTurnBack", (value == "1"));
  }
  if (name == "Viewpoint") {
    auto normalizedValue = value.LowerCase();
    // Fix the offset angle when switching between top-down and isometry
    const gd::String& oldValue =
        behaviorContent.GetStringAttribute("viewpoint", "TopDown", "");
    if (normalizedValue == "topdown" && oldValue != "TopDown") {
      behaviorContent.SetAttribute(
          "movementAngleOffset",
          behaviorContent.GetDoubleAttribute("movementAngleOffset", 0, "") +
              45);
    } else if (normalizedValue != "topdown" && oldValue == "TopDown") {
      behaviorContent.SetAttribute(
          "movementAngleOffset",
          behaviorContent.GetDoubleAttribute("movementAngleOffset", 45, "") -
              45);
    }

    if (normalizedValue == "pixelisometry")
      behaviorContent.SetAttribute("viewpoint", "PixelIsometry");
    else if (normalizedValue == "trueisometry")
      behaviorContent.SetAttribute("viewpoint", "TrueIsometry");
    else if (normalizedValue == "customisometry")
      behaviorContent.SetAttribute("viewpoint", "CustomIsometry");
    else
      behaviorContent.SetAttribute("viewpoint", "TopDown");
    return true;
  }
  if (name == "MovementAngleOffset") {
    behaviorContent.SetAttribute("movementAngleOffset", value.To<float>());
  }

  if (value.To<float>() < 0) return false;

  if (name == "Acceleration")
    behaviorContent.SetAttribute("acceleration", value.To<float>());
  else if (name == "Deceleration")
    behaviorContent.SetAttribute("deceleration", value.To<float>());
  else if (name == "MaxSpeed")
    behaviorContent.SetAttribute("maxSpeed", value.To<float>());
  else if (name == "AngularMaxSpeed")
    behaviorContent.SetAttribute("angularMaxSpeed", value.To<float>());
  else if (name == "AngleOffset")
    behaviorContent.SetAttribute("angleOffset", value.To<float>());
  else if (name == "CustomIsometryAngle") {
    if (value.To<float>() < 1 || value.To<float>() > 44) return false;
    behaviorContent.SetAttribute("customIsometryAngle", value.To<float>());
  } else
    return false;

  return true;
}
