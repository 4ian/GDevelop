/**

GDevelop - Platform Behavior Extension
Copyright (c) 2014-2016 Florian Rival (Florian.Rival@gmail.com)
This project is released under the MIT License.
*/

#include "PlatformerObjectBehavior.h"

#include <iostream>
#include <map>
#include <memory>

#include "GDCore/CommonTools.h"
#include "GDCore/Project/Layout.h"
#include "GDCore/Project/MeasurementUnit.h"
#include "GDCore/Project/PropertyDescriptor.h"
#include "GDCore/Serialization/SerializerElement.h"
#include "GDCore/Tools/Localization.h"
#include "PlatformBehavior.h"

void PlatformerObjectBehavior::InitializeContent(
    gd::SerializerElement& behaviorContent) {
  behaviorContent.SetAttribute("gravity", 1000);
  behaviorContent.SetAttribute("maxFallingSpeed", 700);
  behaviorContent.SetAttribute("ladderClimbingSpeed", 150);
  behaviorContent.SetAttribute("acceleration", 1500);
  behaviorContent.SetAttribute("deceleration", 1500);
  behaviorContent.SetAttribute("maxSpeed", 250);
  behaviorContent.SetAttribute("jumpSpeed", 600);
  behaviorContent.SetAttribute("jumpSustainTime", 0.2);
  behaviorContent.SetAttribute("ignoreDefaultControls", false);
  behaviorContent.SetAttribute("slopeMaxAngle", 60);
  behaviorContent.SetAttribute("canGrabPlatforms", false);
  behaviorContent.SetAttribute("canGrabWithoutMoving", true);
  behaviorContent.SetAttribute("yGrabOffset", 0);
  behaviorContent.SetAttribute("xGrabTolerance", 10);
  behaviorContent.SetAttribute("useLegacyTrajectory", false);
  behaviorContent.SetAttribute("useRepeatedJump", false);
  behaviorContent.SetAttribute("canGoDownFromJumpthru", true);
}

#if defined(GD_IDE_ONLY)
std::map<gd::String, gd::PropertyDescriptor>
PlatformerObjectBehavior::GetProperties(
    const gd::SerializerElement& behaviorContent) const {
  std::map<gd::String, gd::PropertyDescriptor> properties;

  properties["Gravity"]
      .SetLabel(_("Gravity"))
      .SetDescription(
          _("How fast the character accelerates downwards while jumping or "
            "falling."))
      .SetGroup(_("Jump"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelAcceleration())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("gravity")));
  properties["JumpSpeed"]
      .SetLabel(_("Jump speed"))
      .SetDescription(
          _("Upward speed at the start of a jump: the higher, the higher the "
            "jump."))
      .SetGroup(_("Jump"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelSpeed())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("jumpSpeed")));
  properties["JumpSustainTime"]
      .SetLabel(_("Jump sustain time"))
      .SetGroup(_("Jump"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetSecond())
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("jumpSustainTime", 0)))
      .SetDescription(
          _("How long holding the jump key keeps the initial jump speed, so "
            "that longer presses jump higher. Use 0 for fixed-height jumps."));
  properties["MaxFallingSpeed"]
      .SetLabel(_("Max. falling speed"))
      .SetGroup(_("Jump"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelSpeed())
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("maxFallingSpeed")));
  properties["LadderClimbingSpeed"]
      .SetLabel(_("Ladder climbing speed"))
      .SetGroup(_("Ladder"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelSpeed())
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("ladderClimbingSpeed", 150)));
  properties["Acceleration"]
      .SetLabel(_("Acceleration"))
      .SetDescription(
          _("How fast the character reaches its maximum speed when starting "
            "to walk."))
      .SetGroup(_("Walk"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelAcceleration())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("acceleration")));
  properties["Deceleration"]
      .SetLabel(_("Deceleration"))
      .SetDescription(
          _("How fast the character stops when no direction is pressed."))
      .SetGroup(_("Walk"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelAcceleration())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("deceleration")));
  properties["MaxSpeed"]
      .SetLabel(_("Max. speed"))
      .SetGroup(_("Walk"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixelSpeed())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("maxSpeed")));
  properties["IgnoreDefaultControls"]
      .SetLabel(_("Disable default keyboard controls"))
      .SetDescription(
          _("Stops the arrow keys and Shift/Space from controlling the "
            "character. Enable it to control the character with events only."))
      .SetValue(behaviorContent.GetBoolAttribute("ignoreDefaultControls")
                    ? "true"
                    : "false")
      .SetType("Boolean");
  properties["SlopeMaxAngle"]
      .SetLabel(_("Slope max. angle"))
      .SetDescription(
          _("Steepest slope the character can walk up. Steeper slopes block "
            "it like walls. Must be at least 0 and under 90."))
      .SetGroup(_("Walk"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetDegreeAngle())
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("slopeMaxAngle")));
  properties["CanGrabPlatforms"]
      .SetLabel(_("Can grab platform ledges"))
      .SetDescription(
          _("Lets the character catch and hang on the edge of platforms while "
            "jumping or falling next to them."))
      .SetGroup(_("Ledge"))
      .SetValue(behaviorContent.GetBoolAttribute("canGrabPlatforms", false)
                    ? "true"
                    : "false")
      .SetType("Boolean");
  properties["CanGrabWithoutMoving"]
      .SetLabel(_("Grab ledges without moving"))
      .SetDescription(
          _("Ledges are grabbed even when the character is not moving "
            "horizontally towards them."))
      .SetGroup(_("Ledge"))
      .SetValue(behaviorContent.GetBoolAttribute("canGrabWithoutMoving", false)
                    ? "true"
                    : "false")
      .SetType("Boolean");
  properties["YGrabOffset"]
      .SetLabel(_("Grab offset on Y axis"))
      .SetDescription(
          _("Vertical shift, from the Y position of the character, of the "
            "point that must reach a ledge to grab it."))
      .SetGroup(_("Ledge"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixel())
      .SetValue(
          gd::String::From(behaviorContent.GetDoubleAttribute("yGrabOffset")));
  properties["XGrabTolerance"]
      .SetLabel(_("Grab tolerance on X axis"))
      .SetDescription(
          _("Maximum horizontal distance between the character and a ledge "
            "for the ledge to be grabbed."))
      .SetGroup(_("Ledge"))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixel())
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("xGrabTolerance", 10)));
  properties["UseLegacyTrajectory"]
      .SetLabel(_("Use frame rate dependent trajectories "
                  "(deprecated — best left unchecked)"))
      .SetGroup(_("Deprecated options"))
      .SetDeprecated()
      .SetValue(behaviorContent.GetBoolAttribute("useLegacyTrajectory", true)
                    ? "true"
                    : "false")
      .SetType("Boolean");
  properties["UseRepeatedJump"]
      .SetLabel(_("Allows repeated jumps while holding the jump key "
                  "(deprecated — best left unchecked)"))
      .SetGroup(_("Deprecated options"))
      .SetDeprecated()
      .SetValue(behaviorContent.GetBoolAttribute("useRepeatedJump", true)
                    ? "true"
                    : "false")
      .SetType("Boolean");
  properties["CanGoDownFromJumpthru"]
      .SetLabel(_("Can go down from jumpthru platforms"))
      .SetDescription(
          _("Lets the character drop through the jumpthru platform it stands "
            "on when the down key is pressed."))
      .SetGroup(_("Walk"))
      .SetValue(behaviorContent.GetBoolAttribute("canGoDownFromJumpthru", false)
                    ? "true"
                    : "false")
      .SetType("Boolean");
  return properties;
}

bool PlatformerObjectBehavior::UpdateProperty(
    gd::SerializerElement& behaviorContent,
    const gd::String& name,
    const gd::String& value) {
  if (name == "IgnoreDefaultControls")
    behaviorContent.SetAttribute("ignoreDefaultControls", (value == "1"));
  else if (name == "CanGrabPlatforms")
    behaviorContent.SetAttribute("canGrabPlatforms", (value == "1"));
  else if (name == "CanGrabWithoutMoving")
    behaviorContent.SetAttribute("canGrabWithoutMoving", (value == "1"));
  else if (name == "UseLegacyTrajectory")
    behaviorContent.SetAttribute("useLegacyTrajectory", (value == "1"));
  else if (name == "UseRepeatedJump")
    behaviorContent.SetAttribute("useRepeatedJump", (value == "1"));
  else if (name == "CanGoDownFromJumpthru")
    behaviorContent.SetAttribute("canGoDownFromJumpthru", (value == "1"));
  else if (name == "YGrabOffset")
    behaviorContent.SetAttribute("yGrabOffset", value.To<double>());
  else {
    if (value.To<double>() < 0) return false;

    if (name == "Gravity")
      behaviorContent.SetAttribute("gravity", value.To<double>());
    else if (name == "MaxFallingSpeed")
      behaviorContent.SetAttribute("maxFallingSpeed", value.To<double>());
    else if (name == "LadderClimbingSpeed")
      behaviorContent.SetAttribute("ladderClimbingSpeed", value.To<double>());
    else if (name == "Acceleration")
      behaviorContent.SetAttribute("acceleration", value.To<double>());
    else if (name == "Deceleration")
      behaviorContent.SetAttribute("deceleration", value.To<double>());
    else if (name == "MaxSpeed")
      behaviorContent.SetAttribute("maxSpeed", value.To<double>());
    else if (name == "JumpSpeed")
      behaviorContent.SetAttribute("jumpSpeed", value.To<double>());
    else if (name == "JumpSustainTime")
      behaviorContent.SetAttribute("jumpSustainTime", value.To<double>());
    else if (name == "SlopeMaxAngle") {
      double newMaxAngle = value.To<double>();
      if (newMaxAngle < 0 || newMaxAngle >= 90) return false;

      behaviorContent.SetAttribute("slopeMaxAngle", newMaxAngle);
    } else if (name == "XGrabTolerance")
      behaviorContent.SetAttribute("xGrabTolerance", value.To<double>());
    else
      return false;
  }

  return true;
}

#endif
