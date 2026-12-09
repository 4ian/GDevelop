/**

GDevelop - DestroyOutside Behavior Extension
Copyright (c) 2014-2016 Florian Rival (Florian.Rival@gmail.com)
This project is released under the MIT License.
*/

#include "DestroyOutsideBehavior.h"
#include "GDCore/CommonTools.h"
#include "GDCore/Project/PropertyDescriptor.h"
#include "GDCore/Serialization/SerializerElement.h"
#include "GDCore/Tools/Localization.h"

void DestroyOutsideBehavior::InitializeContent(gd::SerializerElement& content) {
  content.SetAttribute("extraBorder", 200);
  content.SetAttribute("unseenGraceDistance", 10000);
}

#if defined(GD_IDE_ONLY)
std::map<gd::String, gd::PropertyDescriptor>
DestroyOutsideBehavior::GetProperties(
    const gd::SerializerElement& behaviorContent) const {
  std::map<gd::String, gd::PropertyDescriptor> properties;

  properties["extraBorder"]
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("extraBorder", 0)))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixel())
      .SetLabel(_("Deletion margin"))
      .SetDescription(
          _("Extra distance the object must travel beyond the screen edges "
            "before being deleted."));

  properties["unseenGraceDistance"]
      .SetValue(gd::String::From(
          behaviorContent.GetDoubleAttribute("unseenGraceDistance", 0)))
      .SetType("Number")
      .SetMeasurementUnit(gd::MeasurementUnit::GetPixel())
      .SetLabel(_("Unseen object grace distance"))
      .SetDescription(
          _("Objects that were never visible are only deleted beyond this "
            "distance from the screen, so they are not deleted right when "
            "spawning off-screen."));

  return properties;
}

bool DestroyOutsideBehavior::UpdateProperty(
    gd::SerializerElement& behaviorContent,
    const gd::String& name,
    const gd::String& value) {
  if (name == "extraBorder")
    behaviorContent.SetAttribute("extraBorder", value.To<double>());
  else if (name == "unseenGraceDistance")
    behaviorContent.SetAttribute("unseenGraceDistance", value.To<double>());
  else
    return false;

  return true;
}
#endif
