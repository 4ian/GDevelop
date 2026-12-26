/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */

#ifndef GDCORE_SERIALIZER_H
#define GDCORE_SERIALIZER_H
#include <string>
#include "GDCore/Serialization/SerializerElement.h"

namespace gd {

/**
 * \brief The class used to save/load projects and GDCore classes
 * from/to XML or JSON.
 */
class GD_CORE_API Serializer {
 public:
/** \name XML serialization.
 * Convert a gd::SerializerElement from/to XML.
 */
///@{

  /**
   * \brief Escape a string for inclusion in a XML tag
   */
  static gd::String ToEscapedXMLString(const gd::String& str);
  ///@}

  /** \name JSON serialization.
   * Convert a gd::SerializerElement from/to JSON.
   * This uses RapidJSON for fast parsing and stringification.
   * See https://github.com/miloyip/nativejson-benchmark
   */
  ///@{
  /**
   * \brief Serialize a gd::SerializerElement to a JSON string.
   */
  static gd::String ToJSON(const SerializerElement& element);

  /**
   * \brief Construct a gd::SerializerElement from a JSON string.
   */
  static SerializerElement FromJSON(const char* json);

  /**
   * \brief Construct a gd::SerializerElement from a JSON string.
   */
  static SerializerElement FromJSON(const gd::String& json) {
    return FromJSON(json.c_str());
  }
  ///@}

  /** \name Canonical serialization mode.
   * When enabled, ToJSON writes object keys in alphabetical order and
   * various SerializeTo helpers write default values (false, "", []) for
   * properties that would otherwise be omitted.
   *
   * This makes git diffs minimal and shift-free when toggling boolean
   * flags or adding/removing optional sub-structures (e.g. sub-events,
   * local variables).
   */
  ///@{
  /**
   * \brief Enable/disable canonical serialization mode globally.
   *
   * Affects ToJSON (alphabetical key order) and various SerializeTo helpers
   * (always writing default values for optional properties).
   */
  static void SetCanonicalMode(bool canonical) { canonicalMode = canonical; }

  /**
   * \brief Returns true if canonical serialization mode is currently active.
   */
  static bool IsCanonicalMode() { return canonicalMode; }
  ///@}

  /**
   * \brief Enable or disable the writing of events as EventScript (lines of
   * text) instead of JSON objects. Both are always recognized when reading.
   *
   * Like the canonical mode, it is global: restore it after a serialization.
   * When a whole project is serialized, gd::Project::AreEventsSavedAsEventScript
   * is used instead.
   *
   * \see gd::EventScript
   */
  static void SetEventScriptMode(bool enable) { eventScriptMode = enable; }

  static bool IsEventScriptMode() { return eventScriptMode; }

  virtual ~Serializer(){};

 private:
  Serializer(){};

  static bool canonicalMode;
  static bool eventScriptMode;
};

}  // namespace gd

#endif
