/*
 * GDevelop JS Platform
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#include "GDJS/IDE/ExtensionSourceFilesExporter.h"

#include <cstdint>
#include <set>

#include "GDCore/Extensions/Metadata/SourceFileMetadata.h"
#include "GDCore/IDE/AbstractFileSystem.h"
#include "GDCore/IDE/NewNameGenerator.h"
#include "GDCore/Project/Project.h"
#include "GDCore/Project/ResourcesContainer.h"
#include "GDCore/Tools/Localization.h"
#include "GDCore/Tools/Log.h"

#undef CopyFile  // Disable Windows macro

namespace gdjs {

namespace {

int ComputeContentHash(const gd::String &content) {
  uint32_t hash = 2166136261u;
  for (unsigned char byte : content.Raw()) {
    hash ^= byte;
    hash *= 16777619u;
  }
  return static_cast<int>(hash);
}

gd::String EncodeRelativePathForUrl(const gd::String &path) {
  return path.FindAndReplace("%", "%25")
      .FindAndReplace("#", "%23")
      .FindAndReplace("?", "%3F")
      .FindAndReplace("\"", "%22");
}

bool IsUrl(const gd::String &path) {
  return path.find("http://") == 0 || path.find("https://") == 0 ||
         path.find("ftp://") == 0 || path.find("blob:") == 0 ||
         path.find("data:") == 0;
}

}  // namespace

ExportedExtensionSourceFiles ExtensionSourceFilesExporter::ExportSourceFiles(
    const gd::Project &originalProject,
    gd::AbstractFileSystem &fs,
    const gd::String &exportDir,
    const std::vector<gd::SourceFileMetadata> &sourceFiles,
    bool computeContentHashes) {
  ExportedExtensionSourceFiles result;
  if (sourceFiles.empty()) {
    return result;
  }

  const auto &resourcesManager = originalProject.GetResourcesManager();
  const gd::String projectDirectory = gd::AbstractFileSystem::NormalizeSeparator(
      fs.DirNameFrom(originalProject.GetProjectFile()));

  std::set<gd::String> firstPathsSet;
  std::vector<gd::String> firstSourcePaths;
  std::vector<gd::String> lastCandidatePaths;

  for (const auto &sourceFile : sourceFiles) {
    const gd::String &includePosition = sourceFile.GetIncludePosition();
    if (includePosition != "first" && includePosition != "last") {
      continue;
    }

    const gd::String &resourceName = sourceFile.GetResourceName();
    if (!resourcesManager.HasResource(resourceName)) {
      continue;
    }

    const gd::String &rawFile =
        resourcesManager.GetResource(resourceName).GetFile();
    if (rawFile.empty()) {
      continue;
    }

    gd::String sourcePath = gd::AbstractFileSystem::NormalizeSeparator(rawFile);
    fs.MakeAbsolute(sourcePath, projectDirectory);
    sourcePath = gd::AbstractFileSystem::NormalizeSeparator(sourcePath);

    if (includePosition == "first") {
      if (firstPathsSet.insert(sourcePath).second) {
        firstSourcePaths.push_back(sourcePath);
      }
    } else {
      lastCandidatePaths.push_back(sourcePath);
    }
  }

  std::set<gd::String> lastPathsSet;
  std::vector<gd::String> lastSourcePaths;
  for (const auto &sourcePath : lastCandidatePaths) {
    if (firstPathsSet.find(sourcePath) == firstPathsSet.end() &&
        lastPathsSet.insert(sourcePath).second) {
      lastSourcePaths.push_back(sourcePath);
    }
  }

  std::set<gd::String> usedLowercaseFilenames;
  bool destinationDirCreated = false;
  const gd::String normalizedExportDir =
      gd::AbstractFileSystem::NormalizeSeparator(exportDir).RightTrim("/");
  const gd::String destinationDir =
      normalizedExportDir + "/" + outputSubdirectory;

  auto exportOneSourcePath =
      [&](const gd::String &sourcePath,
          std::vector<ExportedExtensionSourceFile> &targetFiles) {
        ExportedExtensionSourceFile exportedFile;
        gd::String fileName = fs.FileNameFrom(sourcePath);

        // Non-downloaded URLs stay absolute after FileNameFrom in preview
        // filesystems; keep them as external script URLs without copying.
        if (fs.IsAbsolute(fileName)) {
          exportedFile.scriptSrc = fileName;
          exportedFile.isExternalUrl = true;
          targetFiles.push_back(exportedFile);
          return;
        }

        fileName = gd::AbstractFileSystem::NormalizeSeparator(fileName);
        const size_t extensionPos = fileName.find_last_of(".");
        const bool hasExtension =
            extensionPos != gd::String::npos && extensionPos > 0;
        const gd::String extension =
            hasExtension ? fileName.substr(extensionPos) : "";
        const gd::String baseName =
            hasExtension ? fileName.substr(0, extensionPos) : fileName;

        // Compare lowercase to avoid silent overwrites on case-insensitive OSes
        // (Windows NTFS, macOS APFS).
        const gd::String uniqueFileName =
            gd::NewNameGenerator::Generate(
                baseName,
                [&usedLowercaseFilenames, &extension](
                    const gd::String &candidateBaseName) {
                  return usedLowercaseFilenames.find(
                             (candidateBaseName + extension).LowerCase()) !=
                         usedLowercaseFilenames.end();
                }) +
            extension;

        if (!destinationDirCreated) {
          if (!fs.DirExists(destinationDir)) {
            fs.MkDir(destinationDir);
          }
          destinationDirCreated = true;
        }

        const gd::String destinationFile =
            destinationDir + "/" + uniqueFileName;
        if (!fs.CopyFile(sourcePath, destinationFile)) {
          gd::LogWarning(_("Unable to copy \"") + sourcePath + _("\" to \"") +
                         destinationFile + _("\"."));
          return;
        }

        usedLowercaseFilenames.insert(uniqueFileName.LowerCase());

        exportedFile.relativeFilePath =
            gd::String(outputSubdirectory) + "/" + uniqueFileName;
        exportedFile.scriptSrc =
            EncodeRelativePathForUrl(exportedFile.relativeFilePath);
        exportedFile.isExternalUrl = false;
        if (computeContentHashes && !IsUrl(sourcePath) &&
            fs.FileExists(sourcePath)) {
          exportedFile.hash = ComputeContentHash(fs.ReadFile(sourcePath));
        }

        targetFiles.push_back(exportedFile);
      };

  for (const auto &sourcePath : firstSourcePaths) {
    exportOneSourcePath(sourcePath, result.firstFiles);
  }
  for (const auto &sourcePath : lastSourcePaths) {
    exportOneSourcePath(sourcePath, result.lastFiles);
  }

  return result;
}

}  // namespace gdjs
