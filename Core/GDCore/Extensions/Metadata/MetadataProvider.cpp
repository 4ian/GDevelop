/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDCore/Extensions/Metadata/MetadataProvider.h"

#include <algorithm>
#include <memory>
#include <unordered_map>

#include "GDCore/Events/Parsers/ExpressionParser2.h"
#include "GDCore/Extensions/Metadata/BehaviorMetadata.h"
#include "GDCore/Extensions/Metadata/EffectMetadata.h"
#include "GDCore/Extensions/Metadata/InstructionMetadata.h"
#include "GDCore/Extensions/Metadata/ObjectMetadata.h"
#include "GDCore/Extensions/Platform.h"
#include "GDCore/Extensions/PlatformExtension.h"
#include "GDCore/Project/Layout.h"  // For GetTypeOfObject and GetTypeOfBehavior
#include "GDCore/Project/ObjectsContainersList.h"
#include "GDCore/String.h"
#include "GDCore/Tools/MakeUnique.h"

using namespace std;

namespace gd {

gd::BehaviorMetadata MetadataProvider::badBehaviorMetadata;
gd::ObjectMetadata MetadataProvider::badObjectInfo;
gd::EffectMetadata MetadataProvider::badEffectMetadata;
gd::InstructionMetadata MetadataProvider::badInstructionMetadata;
gd::ExpressionMetadata MetadataProvider::badExpressionMetadata;
gd::PlatformExtension MetadataProvider::badExtension;

namespace {

template <class T>
using SearchResults =
    std::unordered_map<const gd::Platform*,
                       std::unordered_map<gd::String, ExtensionAndMetadata<T>>>;

struct SearchCacheData {
  SearchResults<BehaviorMetadata> behaviors;
  SearchResults<ObjectMetadata> objects;
  SearchResults<InstructionMetadata> actions;
  SearchResults<InstructionMetadata> conditions;
};

// Only set when a gd::MetadataProvider::SearchCache exists.
std::unique_ptr<SearchCacheData> searchCacheData;

template <class T, class SearchFunction>
ExtensionAndMetadata<T> SearchWithCache(
    SearchResults<T> SearchCacheData::*results, const gd::Platform& platform,
    const gd::String& type, SearchFunction search) {
  if (!searchCacheData) return search();

  auto& platformResults = ((*searchCacheData).*results)[&platform];
  const auto it = platformResults.find(type);
  if (it != platformResults.end()) return it->second;

  return platformResults.emplace(type, search()).first->second;
}

}  // namespace

MetadataProvider::SearchCache::SearchCache() {
  searchCacheData = gd::make_unique<SearchCacheData>();
}

MetadataProvider::SearchCache::~SearchCache() { Discard(); }

void MetadataProvider::SearchCache::Discard() { searchCacheData.reset(); }

ExtensionAndMetadata<BehaviorMetadata>
MetadataProvider::GetExtensionAndBehaviorMetadata(
    const gd::Platform& platform, const gd::String& behaviorType) {
  return SearchWithCache<BehaviorMetadata>(
      &SearchCacheData::behaviors, platform, behaviorType,
      [&]() -> ExtensionAndMetadata<BehaviorMetadata> {
        for (auto& extension : platform.GetAllPlatformExtensions()) {
          if (extension->HasBehavior(behaviorType))
            return ExtensionAndMetadata<BehaviorMetadata>(
                *extension, extension->GetBehaviorMetadata(behaviorType));
        }

        return ExtensionAndMetadata<BehaviorMetadata>(badExtension,
                                                      badBehaviorMetadata);
      });
}

const BehaviorMetadata& MetadataProvider::GetBehaviorMetadata(
    const gd::Platform& platform, const gd::String& behaviorType) {
  return GetExtensionAndBehaviorMetadata(platform, behaviorType).GetMetadata();
}

ExtensionAndMetadata<ObjectMetadata>
MetadataProvider::GetExtensionAndObjectMetadata(const gd::Platform& platform,
                                                const gd::String& objectType) {
  return SearchWithCache<ObjectMetadata>(
      &SearchCacheData::objects, platform, objectType,
      [&]() -> ExtensionAndMetadata<ObjectMetadata> {
        for (auto& extension : platform.GetAllPlatformExtensions()) {
          const auto objectIt = extension->objectsInfos.find(objectType);
          if (objectIt != extension->objectsInfos.end())
            return ExtensionAndMetadata<ObjectMetadata>(*extension,
                                                        objectIt->second);
        }

        return ExtensionAndMetadata<ObjectMetadata>(badExtension,
                                                    badObjectInfo);
      });
}

const ObjectMetadata& MetadataProvider::GetObjectMetadata(
    const gd::Platform& platform, const gd::String& objectType) {
  return GetExtensionAndObjectMetadata(platform, objectType).GetMetadata();
}

ExtensionAndMetadata<EffectMetadata>
MetadataProvider::GetExtensionAndEffectMetadata(const gd::Platform& platform,
                                                const gd::String& type) {
  for (auto& extension : platform.GetAllPlatformExtensions()) {
    const auto effectIt = extension->effectsMetadata.find(type);
    if (effectIt != extension->effectsMetadata.end())
      return ExtensionAndMetadata<EffectMetadata>(*extension, effectIt->second);
  }

  return ExtensionAndMetadata<EffectMetadata>(badExtension, badEffectMetadata);
}

const EffectMetadata& MetadataProvider::GetEffectMetadata(
    const gd::Platform& platform, const gd::String& objectType) {
  return GetExtensionAndEffectMetadata(platform, objectType).GetMetadata();
}

ExtensionAndMetadata<InstructionMetadata>
MetadataProvider::GetExtensionAndActionMetadata(const gd::Platform& platform,
                                                const gd::String& actionType) {
  return SearchWithCache<InstructionMetadata>(
      &SearchCacheData::actions, platform, actionType,
      [&]() -> ExtensionAndMetadata<InstructionMetadata> {
        auto& extensions = platform.GetAllPlatformExtensions();
        for (auto& extension : extensions) {
          // Iterate directly on the maps of metadata: this is called for every
          // instruction of a project, so avoid copying the lists of types.
          const auto& allActions = extension->GetAllActions();
          const auto actionIt = allActions.find(actionType);
          if (actionIt != allActions.end())
            return ExtensionAndMetadata<InstructionMetadata>(*extension,
                                                             actionIt->second);

          for (const auto& typeAndMetadata : extension->objectsInfos) {
            const auto& allObjectActions = typeAndMetadata.second.actionsInfos;
            const auto objectActionIt = allObjectActions.find(actionType);
            if (objectActionIt != allObjectActions.end())
              return ExtensionAndMetadata<InstructionMetadata>(
                  *extension, objectActionIt->second);
          }

          for (const auto& typeAndMetadata : extension->behaviorsInfo) {
            const auto& allBehaviorActions =
                typeAndMetadata.second.actionsInfos;
            const auto behaviorActionIt = allBehaviorActions.find(actionType);
            if (behaviorActionIt != allBehaviorActions.end())
              return ExtensionAndMetadata<InstructionMetadata>(
                  *extension, behaviorActionIt->second);
          }
        }

        return ExtensionAndMetadata<InstructionMetadata>(
            badExtension, badInstructionMetadata);
      });
}

const gd::InstructionMetadata& MetadataProvider::GetActionMetadata(
    const gd::Platform& platform, const gd::String& actionType) {
  return GetExtensionAndActionMetadata(platform, actionType).GetMetadata();
}

ExtensionAndMetadata<InstructionMetadata>
MetadataProvider::GetExtensionAndConditionMetadata(
    const gd::Platform& platform, const gd::String& conditionType) {
  return SearchWithCache<InstructionMetadata>(
      &SearchCacheData::conditions, platform, conditionType,
      [&]() -> ExtensionAndMetadata<InstructionMetadata> {
        auto& extensions = platform.GetAllPlatformExtensions();
        for (auto& extension : extensions) {
          // Iterate directly on the maps of metadata: this is called for every
          // instruction of a project, so avoid copying the lists of types.
          const auto& allConditions = extension->GetAllConditions();
          const auto conditionIt = allConditions.find(conditionType);
          if (conditionIt != allConditions.end())
            return ExtensionAndMetadata<InstructionMetadata>(
                *extension, conditionIt->second);

          for (const auto& typeAndMetadata : extension->objectsInfos) {
            const auto& allObjectConditions =
                typeAndMetadata.second.conditionsInfos;
            const auto objectConditionIt =
                allObjectConditions.find(conditionType);
            if (objectConditionIt != allObjectConditions.end())
              return ExtensionAndMetadata<InstructionMetadata>(
                  *extension, objectConditionIt->second);
          }

          for (const auto& typeAndMetadata : extension->behaviorsInfo) {
            const auto& allBehaviorConditions =
                typeAndMetadata.second.conditionsInfos;
            const auto behaviorConditionIt =
                allBehaviorConditions.find(conditionType);
            if (behaviorConditionIt != allBehaviorConditions.end())
              return ExtensionAndMetadata<InstructionMetadata>(
                  *extension, behaviorConditionIt->second);
          }
        }

        return ExtensionAndMetadata<InstructionMetadata>(
            badExtension, badInstructionMetadata);
      });
}

const gd::InstructionMetadata& MetadataProvider::GetConditionMetadata(
    const gd::Platform& platform, const gd::String& conditionType) {
  return GetExtensionAndConditionMetadata(platform, conditionType)
      .GetMetadata();
}

ExtensionAndMetadata<ExpressionMetadata>
MetadataProvider::GetExtensionAndObjectExpressionMetadata(
    const gd::Platform& platform, const gd::String& objectType,
    const gd::String& exprType) {
  auto& extensions = platform.GetAllPlatformExtensions();
  for (auto& extension : extensions) {
    if (extension->objectsInfos.find(objectType) !=
        extension->objectsInfos.end()) {
      const auto& allObjectExpressions =
          extension->GetAllExpressionsForObject(objectType);
      if (allObjectExpressions.find(exprType) != allObjectExpressions.end())
        return ExtensionAndMetadata<ExpressionMetadata>(
            *extension, allObjectExpressions.find(exprType)->second);
    }
  }

  // Then check base
  for (auto& extension : extensions) {
    const auto& allObjectExpressions =
        extension->GetAllExpressionsForObject("");
    if (allObjectExpressions.find(exprType) != allObjectExpressions.end())
      return ExtensionAndMetadata<ExpressionMetadata>(
          *extension, allObjectExpressions.find(exprType)->second);
  }

  return ExtensionAndMetadata<ExpressionMetadata>(badExtension,
                                                  badExpressionMetadata);
}

const gd::ExpressionMetadata& MetadataProvider::GetObjectExpressionMetadata(
    const gd::Platform& platform, const gd::String& objectType,
    const gd::String& exprType) {
  return GetExtensionAndObjectExpressionMetadata(platform, objectType, exprType)
      .GetMetadata();
}

ExtensionAndMetadata<ExpressionMetadata>
MetadataProvider::GetExtensionAndBehaviorExpressionMetadata(
    const gd::Platform& platform, const gd::String& autoType,
    const gd::String& exprType) {
  auto& extensions = platform.GetAllPlatformExtensions();
  for (auto& extension : extensions) {
    if (extension->HasBehavior(autoType)) {
      const auto& allAutoExpressions =
          extension->GetAllExpressionsForBehavior(autoType);
      if (allAutoExpressions.find(exprType) != allAutoExpressions.end())
        return ExtensionAndMetadata<ExpressionMetadata>(
            *extension, allAutoExpressions.find(exprType)->second);
    }
  }

  // Then check base
  for (auto& extension : extensions) {
    const auto& allAutoExpressions =
        extension->GetAllExpressionsForBehavior("");
    if (allAutoExpressions.find(exprType) != allAutoExpressions.end())
      return ExtensionAndMetadata<ExpressionMetadata>(
          *extension, allAutoExpressions.find(exprType)->second);
  }

  return ExtensionAndMetadata<ExpressionMetadata>(badExtension,
                                                  badExpressionMetadata);
}

const gd::ExpressionMetadata& MetadataProvider::GetBehaviorExpressionMetadata(
    const gd::Platform& platform, const gd::String& autoType,
    const gd::String& exprType) {
  return GetExtensionAndBehaviorExpressionMetadata(platform, autoType, exprType)
      .GetMetadata();
}

ExtensionAndMetadata<ExpressionMetadata>
MetadataProvider::GetExtensionAndExpressionMetadata(
    const gd::Platform& platform, const gd::String& exprType) {
  auto& extensions = platform.GetAllPlatformExtensions();
  for (auto& extension : extensions) {
    const auto& allExpr = extension->GetAllExpressions();
    if (allExpr.find(exprType) != allExpr.end())
      return ExtensionAndMetadata<ExpressionMetadata>(
          *extension, allExpr.find(exprType)->second);
  }

  return ExtensionAndMetadata<ExpressionMetadata>(badExtension,
                                                  badExpressionMetadata);
}

const gd::ExpressionMetadata& MetadataProvider::GetExpressionMetadata(
    const gd::Platform& platform, const gd::String& exprType) {
  return GetExtensionAndExpressionMetadata(platform, exprType).GetMetadata();
}

ExtensionAndMetadata<ExpressionMetadata>
MetadataProvider::GetExtensionAndObjectStrExpressionMetadata(
    const gd::Platform& platform, const gd::String& objectType,
    const gd::String& exprType) {
  auto& extensions = platform.GetAllPlatformExtensions();
  for (auto& extension : extensions) {
    if (extension->objectsInfos.find(objectType) !=
        extension->objectsInfos.end()) {
      const auto& allObjectStrExpressions =
          extension->GetAllStrExpressionsForObject(objectType);
      if (allObjectStrExpressions.find(exprType) !=
          allObjectStrExpressions.end())
        return ExtensionAndMetadata<ExpressionMetadata>(
            *extension, allObjectStrExpressions.find(exprType)->second);
    }
  }

  // Then check in functions of "Base object".
  for (auto& extension : extensions) {
    const auto& allObjectStrExpressions =
        extension->GetAllStrExpressionsForObject("");
    if (allObjectStrExpressions.find(exprType) != allObjectStrExpressions.end())
      return ExtensionAndMetadata<ExpressionMetadata>(
          *extension, allObjectStrExpressions.find(exprType)->second);
  }

  return ExtensionAndMetadata<ExpressionMetadata>(badExtension,
                                                  badExpressionMetadata);
}

const gd::ExpressionMetadata& MetadataProvider::GetObjectStrExpressionMetadata(
    const gd::Platform& platform, const gd::String& objectType,
    const gd::String& exprType) {
  return GetExtensionAndObjectStrExpressionMetadata(
             platform, objectType, exprType)
      .GetMetadata();
}

ExtensionAndMetadata<ExpressionMetadata>
MetadataProvider::GetExtensionAndBehaviorStrExpressionMetadata(
    const gd::Platform& platform, const gd::String& autoType,
    const gd::String& exprType) {
  auto& extensions = platform.GetAllPlatformExtensions();
  for (auto& extension : extensions) {
    if (extension->HasBehavior(autoType)) {
      const auto& allBehaviorStrExpressions =
          extension->GetAllStrExpressionsForBehavior(autoType);
      if (allBehaviorStrExpressions.find(exprType) !=
          allBehaviorStrExpressions.end())
        return ExtensionAndMetadata<ExpressionMetadata>(
            *extension, allBehaviorStrExpressions.find(exprType)->second);
    }
  }

  // Then check in functions of "Base object".
  for (auto& extension : extensions) {
    const auto& allBehaviorStrExpressions =
        extension->GetAllStrExpressionsForBehavior("");
    if (allBehaviorStrExpressions.find(exprType) !=
        allBehaviorStrExpressions.end())
      return ExtensionAndMetadata<ExpressionMetadata>(
          *extension, allBehaviorStrExpressions.find(exprType)->second);
  }

  return ExtensionAndMetadata<ExpressionMetadata>(badExtension,
                                                  badExpressionMetadata);
}

const gd::ExpressionMetadata&
MetadataProvider::GetBehaviorStrExpressionMetadata(const gd::Platform& platform,
                                                   const gd::String& autoType,
                                                   const gd::String& exprType) {
  return GetExtensionAndBehaviorStrExpressionMetadata(
             platform, autoType, exprType)
      .GetMetadata();
}

ExtensionAndMetadata<ExpressionMetadata>
MetadataProvider::GetExtensionAndStrExpressionMetadata(
    const gd::Platform& platform, const gd::String& exprType) {
  auto& extensions = platform.GetAllPlatformExtensions();
  for (auto& extension : extensions) {
    const auto& allExpr = extension->GetAllStrExpressions();
    if (allExpr.find(exprType) != allExpr.end())
      return ExtensionAndMetadata<ExpressionMetadata>(
          *extension, allExpr.find(exprType)->second);
  }

  return ExtensionAndMetadata<ExpressionMetadata>(badExtension,
                                                  badExpressionMetadata);
}

const gd::ExpressionMetadata& MetadataProvider::GetStrExpressionMetadata(
    const gd::Platform& platform, const gd::String& exprType) {
  return GetExtensionAndStrExpressionMetadata(platform, exprType).GetMetadata();
}

const gd::ExpressionMetadata& MetadataProvider::GetAnyExpressionMetadata(
    const gd::Platform& platform, const gd::String& exprType) {
  const auto& numberExpressionMetadata =
      GetExpressionMetadata(platform, exprType);
  if (&numberExpressionMetadata != &badExpressionMetadata) {
    return numberExpressionMetadata;
  }
  const auto& stringExpressionMetadata =
      GetStrExpressionMetadata(platform, exprType);
  if (&stringExpressionMetadata != &badExpressionMetadata) {
    return stringExpressionMetadata;
  }
  return badExpressionMetadata;
}

const gd::ExpressionMetadata& MetadataProvider::GetObjectAnyExpressionMetadata(
    const gd::Platform& platform, const gd::String& objectType,
    const gd::String& exprType) {
  const auto& numberExpressionMetadata =
      GetObjectExpressionMetadata(platform, objectType, exprType);
  if (&numberExpressionMetadata != &badExpressionMetadata) {
    return numberExpressionMetadata;
  }
  const auto& stringExpressionMetadata =
      GetObjectStrExpressionMetadata(platform, objectType, exprType);
  if (&stringExpressionMetadata != &badExpressionMetadata) {
    return stringExpressionMetadata;
  }
  return badExpressionMetadata;
}

const gd::ExpressionMetadata&
MetadataProvider::GetBehaviorAnyExpressionMetadata(const gd::Platform& platform,
                                                   const gd::String& autoType,
                                                   const gd::String& exprType) {
  const auto& numberExpressionMetadata =
      GetBehaviorExpressionMetadata(platform, autoType, exprType);
  if (&numberExpressionMetadata != &badExpressionMetadata) {
    return numberExpressionMetadata;
  }
  const auto& stringExpressionMetadata =
      GetBehaviorStrExpressionMetadata(platform, autoType, exprType);
  if (&stringExpressionMetadata != &badExpressionMetadata) {
    return stringExpressionMetadata;
  }
  return badExpressionMetadata;
}

const gd::ExpressionMetadata& MetadataProvider::GetFunctionCallMetadata(
    const gd::Platform& platform,
    const gd::ObjectsContainersList &objectsContainersList,
    FunctionCallNode& node) {

  if (!node.behaviorName.empty()) {
    gd::String behaviorType =
        objectsContainersList.GetTypeOfBehavior(node.behaviorName);
    return MetadataProvider::GetBehaviorAnyExpressionMetadata(
            platform, behaviorType, node.functionName);
  }
  else if (!node.objectName.empty()) {
    gd::String objectType =
        objectsContainersList.GetTypeOfObject(node.objectName);
    return MetadataProvider::GetObjectAnyExpressionMetadata(
                  platform, objectType, node.functionName);
  }

  return MetadataProvider::GetAnyExpressionMetadata(platform, node.functionName);
}

const gd::ParameterMetadata* MetadataProvider::GetFunctionCallParameterMetadata(
    const gd::Platform& platform,
    const gd::ObjectsContainersList &objectsContainersList,
    FunctionCallNode& functionCall,
    ExpressionNode& parameter) {
      int parameterIndex = -1;
      for (int i = 0; i < functionCall.parameters.size(); i++) {
        if (functionCall.parameters.at(i).get() == &parameter) {
          parameterIndex = i;
          break;
        }
      }
      if (parameterIndex < 0) {
        return nullptr;
      }
      return MetadataProvider::GetFunctionCallParameterMetadata(
          platform,
          objectsContainersList,
          functionCall,
          parameterIndex);
}

const gd::ParameterMetadata* MetadataProvider::GetFunctionCallParameterMetadata(
    const gd::Platform& platform,
    const gd::ObjectsContainersList &objectsContainersList,
    FunctionCallNode& functionCall,
    int parameterIndex) {
      // Search the parameter metadata index skipping invisible ones.
      size_t visibleParameterIndex = 0;
      size_t metadataParameterIndex =
          ExpressionParser2::WrittenParametersFirstIndex(
              functionCall.objectName, functionCall.behaviorName);
      const gd::ExpressionMetadata &metadata = MetadataProvider::GetFunctionCallMetadata(
          platform, objectsContainersList, functionCall);

      if (IsBadExpressionMetadata(metadata)) {
        return nullptr;
      }

      // TODO use a badMetadata instead of a nullptr?
      const gd::ParameterMetadata* parameterMetadata = nullptr;
      while (metadataParameterIndex <
             metadata.GetParameters().GetParametersCount()) {
        if (!metadata.GetParameters().GetParameter(metadataParameterIndex)
                 .IsCodeOnly()) {
          if (visibleParameterIndex == parameterIndex) {
            parameterMetadata =
                &metadata.GetParameters().GetParameter(metadataParameterIndex);
          }
          visibleParameterIndex++;
        }
        metadataParameterIndex++;
      }
      const int visibleParameterCount = visibleParameterIndex;
      // It can be null if there are too many parameters in the expression, this text node is
      // not actually linked to a parameter expected by the function call.
      return parameterMetadata;
}

MetadataProvider::~MetadataProvider() {}
MetadataProvider::MetadataProvider() {}

}  // namespace gd
