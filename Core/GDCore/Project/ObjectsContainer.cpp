/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/Project/ObjectsContainer.h"

#include <algorithm>
#include <unordered_set>

#include "GDCore/Extensions/Platform.h"
#include "GDCore/Extensions/Metadata/BehaviorMetadata.h"
#include "GDCore/Extensions/Metadata/MetadataProvider.h"
#include "GDCore/Project/BehaviorsSharedData.h"
#include "GDCore/Project/CustomBehaviorsSharedData.h"
#include "GDCore/Project/Object.h"
#include "GDCore/Project/ObjectFolderOrObject.h"
#include "GDCore/Project/Project.h"
#include "GDCore/Serialization/SerializerElement.h"
#include "GDCore/Tools/Log.h"
#include "GDCore/Tools/PolymorphicClone.h"

namespace gd {

gd::BehaviorsSharedData ObjectsContainer::badBehaviorSharedData("", "");

ObjectsContainer::ObjectsContainer(
    const ObjectsContainer::SourceType sourceType_)
    : sourceType(sourceType_) {
  rootFolder = gd::make_unique<gd::ObjectFolderOrObject>("__ROOT");
}

ObjectsContainer::~ObjectsContainer() {}

ObjectsContainer::ObjectsContainer(const ObjectsContainer& other) {
  Init(other);
}

ObjectsContainer& ObjectsContainer::operator=(const ObjectsContainer& other) {
  if (this != &other) Init(other);

  return *this;
}

void ObjectsContainer::Init(const gd::ObjectsContainer& other) {
  sourceType = other.sourceType;
  initialObjects = gd::Clone(other.initialObjects);
  InvalidateObjectsByName();
  objectGroups = other.objectGroups;
  // The objects folders are not copied.
  // It's not an issue because the UI uses the serialization for duplication.
  rootFolder = gd::make_unique<gd::ObjectFolderOrObject>("__ROOT");
  behaviorsSharedData = gd::Clone(other.behaviorsSharedData);
}

void ObjectsContainer::SerializeObjectsTo(SerializerElement& element) const {
  element.ConsiderAsArrayOf("object");
  for (std::size_t j = 0; j < initialObjects.size(); j++) {
    initialObjects[j]->SerializeTo(element.AddChild("object"));
  }
}
void ObjectsContainer::SerializeFoldersTo(SerializerElement& element) const {
  rootFolder->SerializeTo(element);
}

void ObjectsContainer::UnserializeFoldersFrom(
    gd::Project& project, const SerializerElement& element) {
  rootFolder->UnserializeFrom(project, element, *this);
}

void ObjectsContainer::AddMissingObjectsInRootFolder() {
  // Get the names of the objects already in the folders once: searching the
  // folders for each object would be O(number of objects^2).
  std::unordered_set<gd::String> objectNamesInFolders;
  rootFolder->AddObjectNamesTo(objectNamesInFolders);

  for (std::size_t i = 0; i < initialObjects.size(); ++i) {
    const gd::String& objectName = initialObjects[i]->GetName();
    if (objectNamesInFolders.find(objectName) == objectNamesInFolders.end()) {
      rootFolder->InsertObject(&(*initialObjects[i]));
      // The object is now in the folders (unless the root is not a folder,
      // which only happens with an invalid serialized folder structure).
      if (rootFolder->IsFolder()) objectNamesInFolders.insert(objectName);
    }
  }
}

void ObjectsContainer::UnserializeObjectsFrom(
    gd::Project& project, const SerializerElement& element) {
  Clear();
  element.ConsiderAsArrayOf("object", "Objet");
  for (std::size_t i = 0; i < element.GetChildrenCount(); ++i) {
    const SerializerElement& objectElement = element.GetChild(i);

    gd::String type = objectElement.GetStringAttribute("type");
    std::unique_ptr<gd::Object> newObject = project.CreateObject(
        type, objectElement.GetStringAttribute("name", "", "nom"));

    if (newObject) {
      newObject->UnserializeFrom(project, objectElement);
      initialObjects.push_back(std::move(newObject));
    } else
      std::cout << "WARNING: Unknown object type \"" << type << "\""
                << std::endl;
  }
  InvalidateObjectsByName();
}

void ObjectsContainer::UnserializeBehaviorSharedDataFrom(
    gd::Project &project, const SerializerElement &element) {
  // Compatibility with GD <= 4
  gd::String deprecatedTag1 = "automatismsSharedData";
  gd::String deprecatedTag2 = "automatismSharedData";
  if (!element.HasChild(deprecatedTag1)) {
    deprecatedTag1 = "AutomatismsSharedDatas";
    deprecatedTag2 = "AutomatismSharedDatas";
  }
  // end of compatibility code
  if (element.HasChild("behaviorsSharedData") ||
      element.HasChild(deprecatedTag1)) {
    SerializerElement &behaviorsDataElement =
        element.GetChild("behaviorsSharedData", 0, deprecatedTag1);
    behaviorsDataElement.ConsiderAsArrayOf("behaviorSharedData",
                                           deprecatedTag2);
    for (unsigned int i = 0; i < behaviorsDataElement.GetChildrenCount(); ++i) {
      SerializerElement &sharedDataElement = behaviorsDataElement.GetChild(i);
      gd::String type =
          sharedDataElement.GetStringAttribute("type", "", "Type")
              .FindAndReplace("Automatism",
                              "Behavior"); // Compatibility with GD <= 4
      gd::String name =
          sharedDataElement.GetStringAttribute("name", "", "Name");

      auto sharedData = CreateBehaviorsSharedData(project, name, type);
      if (sharedData) {
        // Compatibility with GD <= 4.0.98
        // If there is only one child called "content" (in addition to "type"
        // and "name"), it's the content of a JavaScript behavior. Move the
        // content out of the "content" object (to put it directly at the root
        // of the behavior shared data element).
        if (sharedDataElement.HasChild("content")) {
          sharedData->UnserializeFrom(sharedDataElement.GetChild("content"));
        }
        // end of compatibility code
        else {
          sharedData->UnserializeFrom(sharedDataElement);
        }

        behaviorsSharedData[name] = std::move(sharedData);
      }
    }
  }
}

void ObjectsContainer::SerializeBehaviorSharedDataTo(
    SerializerElement &element) const {
  if (!behaviorsSharedData.empty()) {
    SerializerElement &behaviorDatasElement =
        element.AddChild("behaviorsSharedData");
    behaviorDatasElement.ConsiderAsArrayOf("behaviorSharedData");
    for (const auto &it : behaviorsSharedData) {
      const gd::BehaviorsSharedData &sharedData = *it.second;
      SerializerElement &dataElement =
          behaviorDatasElement.AddChild("behaviorSharedData");

      sharedData.SerializeTo(dataElement);
      dataElement.RemoveChild("type"); // The content can contain type or name
                                       // properties, remove them.
      dataElement.RemoveChild("name");
      dataElement.SetAttribute("type", sharedData.GetTypeName());
      dataElement.SetAttribute("name", sharedData.GetName());

      // Compatibility with projects saved with the removed Quick Customization:
      // the content can contain its former visibilities, remove them.
      dataElement.RemoveChild("propertiesQuickCustomizationVisibilities");
      dataElement.RemoveAttribute("quickCustomizationVisibility");
      // end of compatibility code
    }
  }
}

gd::Object* ObjectsContainer::FindObject(const gd::String& name) const {
  const std::size_t nameGeneration = gd::Object::GetNameGeneration();
  if (!objectsByNameUpToDate || objectsByNameGeneration != nameGeneration) {
    objectsByName.clear();
    for (const auto& object : initialObjects) {
      // If several objects have the same name, the first one wins (as it
      // would with a linear search).
      objectsByName.emplace(object->GetName(), object.get());
    }
    objectsByNameGeneration = nameGeneration;
    objectsByNameUpToDate = true;
  }

  auto it = objectsByName.find(name);
  return it == objectsByName.end() ? nullptr : it->second;
}

bool ObjectsContainer::HasObjectNamed(const gd::String& name) const {
  return FindObject(name) != nullptr;
}
gd::Object& ObjectsContainer::GetObject(const gd::String& name) {
  return *FindObject(name);
}
const gd::Object& ObjectsContainer::GetObject(const gd::String& name) const {
  return *FindObject(name);
}
gd::Object& ObjectsContainer::GetObject(std::size_t index) {
  return *initialObjects[index];
}
const gd::Object& ObjectsContainer::GetObject(std::size_t index) const {
  return *initialObjects[index];
}
std::size_t ObjectsContainer::GetObjectPosition(const gd::String& name) const {
  for (std::size_t i = 0; i < initialObjects.size(); ++i) {
    if (initialObjects[i]->GetName() == name) return i;
  }
  return gd::String::npos;
}
std::size_t ObjectsContainer::GetObjectsCount() const {
  return initialObjects.size();
}
gd::Object& ObjectsContainer::InsertNewObject(const gd::Project& project,
                                              const gd::String& objectType,
                                              const gd::String& name,
                                              std::size_t position) {
  gd::Object& newlyCreatedObject = *(*(initialObjects.insert(
      position < initialObjects.size() ? initialObjects.begin() + position
                                       : initialObjects.end(),
      project.CreateObject(objectType, name))));
  InvalidateObjectsByName();

  rootFolder->InsertObject(&newlyCreatedObject);

  return newlyCreatedObject;
}

gd::Object& ObjectsContainer::InsertNewObjectInFolder(
    const gd::Project& project,
    const gd::String& objectType,
    const gd::String& name,
    gd::ObjectFolderOrObject& objectFolderOrObject,
    std::size_t position) {
  gd::Object& newlyCreatedObject = *(*(initialObjects.insert(
      initialObjects.end(), project.CreateObject(objectType, name))));
  InvalidateObjectsByName();

  objectFolderOrObject.InsertObject(&newlyCreatedObject, position);

  return newlyCreatedObject;
}

gd::Object& ObjectsContainer::InsertObject(const gd::Object& object,
                                           std::size_t position) {
  gd::Object& newlyCreatedObject = *(*(initialObjects.insert(
      position < initialObjects.size() ? initialObjects.begin() + position
                                       : initialObjects.end(),
      std::unique_ptr<gd::Object>(object.Clone()))));
  InvalidateObjectsByName();

  return newlyCreatedObject;
}

void ObjectsContainer::MoveObject(std::size_t oldIndex, std::size_t newIndex) {
  if (oldIndex >= initialObjects.size() || newIndex >= initialObjects.size())
    return;

  std::unique_ptr<gd::Object> object = std::move(initialObjects[oldIndex]);
  initialObjects.erase(initialObjects.begin() + oldIndex);
  initialObjects.insert(initialObjects.begin() + newIndex, std::move(object));
  InvalidateObjectsByName();
}

void ObjectsContainer::RemoveObject(const gd::String& name) {
  std::vector<std::unique_ptr<gd::Object>>::iterator objectIt =
      find_if(initialObjects.begin(),
              initialObjects.end(),
              [&](const std::unique_ptr<gd::Object>& object) {
                return object->GetName() == name;
              });
  if (objectIt == initialObjects.end()) return;

  rootFolder->RemoveRecursivelyObjectNamed(name);

  initialObjects.erase(objectIt);
  InvalidateObjectsByName();
}

void ObjectsContainer::Clear() {
  rootFolder->Clear();
  initialObjects.clear();
  InvalidateObjectsByName();
}

void ObjectsContainer::MoveObjectFolderOrObjectToAnotherContainerInFolder(
    gd::ObjectFolderOrObject& objectFolderOrObject,
    gd::ObjectsContainer& newContainer,
    gd::ObjectFolderOrObject& newParentFolder,
    std::size_t newPosition) {
  if (objectFolderOrObject.IsFolder() || !newParentFolder.IsFolder()) return;

  std::vector<std::unique_ptr<gd::Object>>::iterator objectIt = find_if(
      initialObjects.begin(),
      initialObjects.end(),
      [&objectFolderOrObject](std::unique_ptr<gd::Object>& object) {
        return object->GetName() == objectFolderOrObject.GetObject().GetName();
      });
  if (objectIt == initialObjects.end()) return;

  std::unique_ptr<gd::Object> object = std::move(*objectIt);
  initialObjects.erase(objectIt);
  InvalidateObjectsByName();

  newContainer.initialObjects.push_back(std::move(object));
  newContainer.InvalidateObjectsByName();

  objectFolderOrObject.GetParent().MoveObjectFolderOrObjectToAnotherFolder(
      objectFolderOrObject, newParentFolder, newPosition);
}

std::set<gd::String> ObjectsContainer::GetAllObjectNames() const {
  std::set<gd::String> names;
  for (const auto& object : initialObjects) {
    names.insert(object->GetName());
  }
  return names;
}

std::vector<const ObjectFolderOrObject*>
ObjectsContainer::GetAllObjectFolderOrObjects() const {
  std::vector<const ObjectFolderOrObject*> results;

  std::function<void(const ObjectFolderOrObject& folder)> addChildrenOfFolder =
      [&](const ObjectFolderOrObject& folder) {
        for (size_t i = 0; i < folder.GetChildrenCount(); ++i) {
          const auto& child = folder.GetChildAt(i);
          results.push_back(&child);

          if (child.IsFolder()) {
            addChildrenOfFolder(child);
          }
        }
      };

  addChildrenOfFolder(*rootFolder);

  return results;
}

bool ObjectsContainer::HasBehaviorSharedData(const gd::String &behaviorName) {
  return behaviorsSharedData.find(behaviorName) != behaviorsSharedData.end();
}

std::vector<gd::String>
ObjectsContainer::GetAllBehaviorSharedDataNames() const {
  std::vector<gd::String> allNames;

  for (auto &it : behaviorsSharedData)
    allNames.push_back(it.first);

  return allNames;
}

const gd::BehaviorsSharedData &
ObjectsContainer::GetBehaviorSharedData(const gd::String &behaviorName) const {
  auto it = behaviorsSharedData.find(behaviorName);
  if (it != behaviorsSharedData.end())
    return *it->second;

  return badBehaviorSharedData;
}

gd::BehaviorsSharedData &
ObjectsContainer::GetBehaviorSharedData(const gd::String &behaviorName) {
  auto it = behaviorsSharedData.find(behaviorName);
  if (it != behaviorsSharedData.end())
    return *it->second;

  return badBehaviorSharedData;
}

const std::map<gd::String, std::unique_ptr<gd::BehaviorsSharedData>> &
ObjectsContainer::GetAllBehaviorSharedData() const {
  return behaviorsSharedData;
}

void ObjectsContainer::UpdateBehaviorsSharedData(gd::Project &project) {
  std::vector<gd::String> allBehaviorsTypes;
  std::vector<gd::String> allBehaviorsNames;

  // Search in objects for the type and the name of every behaviors.
  for (std::size_t i = 0; i < GetObjectsCount(); ++i) {
    std::vector<gd::String> objectBehaviors =
        GetObject(i).GetAllBehaviorNames();
    for (unsigned int j = 0; j < objectBehaviors.size(); ++j) {
      auto &behavior = GetObject(i).GetBehavior(objectBehaviors[j]);
      allBehaviorsTypes.push_back(behavior.GetTypeName());
      allBehaviorsNames.push_back(behavior.GetName());
    }
  }
  auto &globalObjects = project.GetObjects();
  for (std::size_t i = 0; i < globalObjects.GetObjectsCount(); ++i) {
    std::vector<gd::String> objectBehaviors =
        globalObjects.GetObject(i).GetAllBehaviorNames();
    for (std::size_t j = 0; j < objectBehaviors.size(); ++j) {
      auto &behavior =
          globalObjects.GetObject(i).GetBehavior(objectBehaviors[j]);
      allBehaviorsTypes.push_back(behavior.GetTypeName());
      allBehaviorsNames.push_back(behavior.GetName());
    }
  }

  // Create non existing shared data
  for (std::size_t i = 0;
       i < allBehaviorsTypes.size() && i < allBehaviorsNames.size(); ++i) {
    const gd::String &name = allBehaviorsNames[i];

    if (behaviorsSharedData.find(name) != behaviorsSharedData.end())
      continue;

    auto sharedData =
        CreateBehaviorsSharedData(project, name, allBehaviorsTypes[i]);
    if (sharedData) {
      behaviorsSharedData[name] = std::move(sharedData);
    }
  }

  // Remove useless shared data:
  // First construct the list of existing shared data.
  std::vector<gd::String> allSharedData;
  for (const auto &it : behaviorsSharedData) {
    allSharedData.push_back(it.first);
  }

  // Then delete shared data not linked to a behavior
  for (std::size_t i = 0; i < allSharedData.size(); ++i) {
    if (std::find(allBehaviorsNames.begin(), allBehaviorsNames.end(),
                  allSharedData[i]) == allBehaviorsNames.end())
      behaviorsSharedData.erase(allSharedData[i]);
  }
}

std::unique_ptr<gd::BehaviorsSharedData>
ObjectsContainer::CreateBehaviorsSharedData(gd::Project &project,
                                            const gd::String &name,
                                            const gd::String &behaviorsType) {
  if (project.HasEventsBasedBehavior(behaviorsType)) {
    auto sharedData = gd::make_unique<gd::CustomBehaviorsSharedData>(
        name, project, behaviorsType);
    sharedData->InitializeContent();
    return std::move(sharedData);
  }
  const gd::BehaviorMetadata &behaviorMetadata =
      gd::MetadataProvider::GetBehaviorMetadata(project.GetCurrentPlatform(),
                                                behaviorsType);
  if (gd::MetadataProvider::IsBadBehaviorMetadata(behaviorMetadata)) {
    gd::LogWarning(
        "Tried to create a behavior shared data with an unknown type: " +
        behaviorsType);
    // It's probably an events-based behavior that was removed.
    // Create a custom behavior shared data to preserve the properties values.
    auto sharedData = gd::make_unique<gd::CustomBehaviorsSharedData>(
        name, project, behaviorsType);
    sharedData->InitializeContent();
    return std::move(sharedData);
  }

  gd::BehaviorsSharedData *behaviorsSharedDataBluePrint =
      behaviorMetadata.GetSharedDataInstance();
  if (!behaviorsSharedDataBluePrint)
    return nullptr;

  auto sharedData = behaviorsSharedDataBluePrint->Clone();
  sharedData->SetName(name);
  sharedData->SetTypeName(behaviorsType);
  sharedData->InitializeContent();
  return std::unique_ptr<gd::BehaviorsSharedData>(sharedData);
}

}  // namespace gd
