/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#if defined(GD_IDE_ONLY)
#include "EventsCodeNameMangler.h"
#include "GDCore/CommonTools.h"
#include "GDCore/String.h"

namespace {
/**
 * Replace all unallowed characters by an underscore and the number of the
 * character.
 */
gd::String ReplaceUnallowedCharacters(const gd::String &name,
                                      bool isUnderscoreAllowed) {
  gd::String mangledName;
  for (const char32_t character : name) {
    const bool isAllowed = (character >= 'a' && character <= 'z') ||
                           (character >= 'A' && character <= 'Z') ||
                           (character >= '0' && character <= '9') ||
                           (character == '_' && isUnderscoreAllowed);
    if (isAllowed) {
      mangledName += character;
    } else {
      mangledName += "_";
      mangledName += gd::String::From(static_cast<unsigned int>(character));
    }
  }
  return mangledName;
}
}  // namespace

EventsCodeNameMangler *EventsCodeNameMangler::_singleton = nullptr;

const gd::String& EventsCodeNameMangler::GetMangledObjectsListName(
    const gd::String &originalObjectName) {
  auto it = mangledObjectNames.find(originalObjectName);
  if (it != mangledObjectNames.end()) {
    return it->second;
  }

  // The name is mangled twice (so "My Object" gives "My_9532Object"). This must
  // be kept, as the generated names must not change.
  gd::String partiallyMangledName = GetMangledNameWithForbiddenUnderscore(
      GetMangledNameWithForbiddenUnderscore(originalObjectName));

  mangledObjectNames[originalObjectName] = "GD" + partiallyMangledName + "Objects";
  return mangledObjectNames[originalObjectName];
}

const gd::String& EventsCodeNameMangler::GetExternalEventsFunctionMangledName(
    const gd::String &externalEventsName) {
  auto it = mangledExternalEventsNames.find(externalEventsName);
  if (it != mangledExternalEventsNames.end()) {
    return it->second;
  }

  gd::String partiallyMangledName = GetMangledNameWithForbiddenUnderscore(externalEventsName);

  mangledExternalEventsNames[externalEventsName] = "GDExternalEvents" + partiallyMangledName;
  return mangledExternalEventsNames[externalEventsName];
}

gd::String EventsCodeNameMangler::GetMangledNameWithForbiddenUnderscore(
    const gd::String &name) {
  return ReplaceUnallowedCharacters(name, /*isUnderscoreAllowed=*/false);
}

gd::String EventsCodeNameMangler::GetMangledName(
    const gd::String &name) {
  return ReplaceUnallowedCharacters(name, /*isUnderscoreAllowed=*/true);
}

const gd::String& ManObjListName(const gd::String &objectName) {
  return EventsCodeNameMangler::Get()->GetMangledObjectsListName(objectName);
}

EventsCodeNameMangler *EventsCodeNameMangler::Get() {
  if (nullptr == _singleton) _singleton = new EventsCodeNameMangler;

  return (static_cast<EventsCodeNameMangler *>(_singleton));
}

void EventsCodeNameMangler::DestroySingleton() {
  if (nullptr != _singleton) {
    delete _singleton;
    _singleton = nullptr;
  }
}

#endif
