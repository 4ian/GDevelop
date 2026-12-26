/*
 * GDevelop JS Platform
 * Copyright 2008-present Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#pragma once

#include <vector>

#include "GDCore/String.h"

namespace gd {
class AbstractFileSystem;
class Project;
class SourceFileMetadata;
}  // namespace gd

namespace gdjs {

/**
 * \brief An extension JS source file resolved and exported for inclusion in
 * index.html and hot-reload script lists.
 */
struct ExportedExtensionSourceFile {
  gd::String scriptSrc;
  gd::String relativeFilePath;
  bool isExternalUrl = false;
  int hash = 0;
};

/**
 * \brief Extension JS source files partitioned by loading position.
 */
struct ExportedExtensionSourceFiles {
  std::vector<ExportedExtensionSourceFile> firstFiles;
  std::vector<ExportedExtensionSourceFile> lastFiles;

  void Clear() {
    firstFiles.clear();
    lastFiles.clear();
  }

  bool IsEmpty() const { return firstFiles.empty() && lastFiles.empty(); }
};

/**
 * \brief Resolves, deduplicates and copies extension JS source files into a
 * dedicated export subdirectory (`extension-source-files/`) to avoid filename
 * collisions with GDJS runtime files and across OSes.
 */
class ExtensionSourceFilesExporter {
 public:
  static constexpr const char *outputSubdirectory = "extension-source-files";

  /**
   * \brief Export extension JS source files from `originalProject` (whose
   * resource paths are still unmodified) into `exportDir`.
   *
   * \param originalProject Project with original resource file paths.
   * \param fs File system abstraction.
   * \param exportDir Root directory of the exported game or preview.
   * \param sourceFiles Source files metadata collected from used extensions.
   * \param computeContentHashes If true, hashes local file contents for
   * hot-reload change detection.
   */
  static ExportedExtensionSourceFiles ExportSourceFiles(
      const gd::Project &originalProject,
      gd::AbstractFileSystem &fs,
      const gd::String &exportDir,
      const std::vector<gd::SourceFileMetadata> &sourceFiles,
      bool computeContentHashes);
};

}  // namespace gdjs
