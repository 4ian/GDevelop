/*
 * GDevelop JS Platform
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#pragma once

#include <map>
#include <set>
#include <string>
#include <unordered_map>
#include <vector>

#include "GDCore/IDE/CaptureOptions.h"
#include "GDCore/String.h"
#include "GDJS/IDE/ExtensionSourceFilesExporter.h"
namespace gd {
class Project;
class Layout;
class ExternalLayout;
class SerializerElement;
class AbstractFileSystem;
class ResourcesContainer;
class SourceFileMetadata;
class WholeProjectDiagnosticReport;
class CaptureOptions;
class Screenshot;
class InGameEditorResourceMetadata;
}  // namespace gd

namespace gdjs {

/**
 * \brief The options used to export a project for a preview.
 */
struct PreviewExportOptions {
  /**
   * \param project_ The project to export
   * \param exportPath_ The path in the filesystem where to export the files
   */
  PreviewExportOptions(gd::Project &project_, const gd::String &exportPath_)
      : project(project_),
        exportPath(exportPath_),
        useWindowMessageDebuggerClient(false),
        useMinimalDebuggerClient(false),
        nativeMobileApp(false),
        fullLoadingScreen(false),
        isDevelopmentEnvironment(false),
        isInGameEdition(false),
        nonRuntimeScriptsCacheBurst(0),
        inAppTutorialMessageInPreview(""),
        inAppTutorialMessagePositionInPreview(""),
        fallbackAuthorId(""),
        fallbackAuthorUsername(""),
        playerId(""),
        playerUsername(""),
        playerToken(""),
        allowAuthenticationUsingIframeForPreview(false) {};

  /**
   * \brief Set the address of the debugger server that the game should reach
   * out to, using the "WebSockets" debugger client.
   */
  PreviewExportOptions &UseWebsocketDebuggerClientWithServerAddress(
      const gd::String &address, const gd::String &port) {
    websocketDebuggerServerAddress = address;
    websocketDebuggerServerPort = port;
    return *this;
  }

  /**
   * \brief Set the message to display to the user in a preview (as part
   * of an in-app tutorial).
   */
  PreviewExportOptions &SetInAppTutorialMessageInPreview(
      const gd::String &message, const gd::String &position) {
    inAppTutorialMessageInPreview = message;
    inAppTutorialMessagePositionInPreview = position;
    return *this;
  }

  /**
   * \brief Set the fallback author info (if info not present in project
   * properties).
   */
  PreviewExportOptions &SetFallbackAuthor(const gd::String &id,
                                          const gd::String &username) {
    fallbackAuthorId = id;
    fallbackAuthorUsername = username;
    return *this;
  }

  /**
   * \brief Set the fallback author info (if info not present in project
   * properties).
   */
  PreviewExportOptions &SetAuthenticatedPlayer(const gd::String &id,
                                               const gd::String &username,
                                               const gd::String &token) {
    playerId = id;
    playerUsername = username;
    playerToken = token;
    return *this;
  }

  /**
   * \brief Set that the game should connect to the debugger server using
   * the "Window Message " debugger client.
   */
  PreviewExportOptions &UseWindowMessageDebuggerClient() {
    useWindowMessageDebuggerClient = true;
    return *this;
  }

  /**
   * \brief Set that the game should have a minimal debugger client.
   */
  PreviewExportOptions &UseMinimalDebuggerClient() {
    useMinimalDebuggerClient = true;
    return *this;
  }

  /**
   * \brief Set that the preview is launched from a GDevelop native mobile app
   * (iOS or Android).
   */
  PreviewExportOptions &SetNativeMobileApp(bool enable) {
    nativeMobileApp = enable;
    return *this;
  }

  /**
   * \brief Set the layout to be run first in the previewed game
   */
  PreviewExportOptions &SetLayoutName(const gd::String &layoutName_) {
    layoutName = layoutName_;
    return *this;
  }

  /**
   * \brief Set the (optional) external layout to be instantiated in the scene
   * at the beginning of the previewed game.
   */
  PreviewExportOptions &SetExternalLayoutName(
      const gd::String &externalLayoutName_) {
    externalLayoutName = externalLayoutName_;
    return *this;
  }

  /**
   * \brief Set the (optional) events-based object to be instantiated in the scene
   * at the beginning of the previewed game.
   */
  PreviewExportOptions &SetEventsBasedObjectType(
      const gd::String &eventsBasedObjectType_) {
    eventsBasedObjectType = eventsBasedObjectType_;
    return *this;
  }

  /**
   * \brief Set the (optional) events-based object variant to be instantiated in the scene
   * at the beginning of the previewed game.
   */
  PreviewExportOptions &SetEventsBasedObjectVariantName(
      const gd::String &eventsBasedObjectVariantName_) {
    eventsBasedObjectVariantName = eventsBasedObjectVariantName_;
    return *this;
  }

  /**
   * \brief Set the hash associated to an include file. Useful for the preview
   * hot-reload, to know if a file changed.
   */
  PreviewExportOptions &SetIncludeFileHash(const gd::String &includeFile,
                                           int hash) {
    includeFileHashes[includeFile] = hash;
    return *this;
  }

  /**
   * \brief Set if the exported folder should be cleared befor the export.
   */
  PreviewExportOptions &SetShouldClearExportFolder(bool enable) {
    shouldClearExportFolder = enable;
    return *this;
  }

  /**
   * \brief Set if the `ProjectData` must be reloaded.
   */
  PreviewExportOptions &SetShouldReloadProjectData(bool enable) {
    shouldReloadProjectData = enable;
    return *this;
  }

  /**
   * \brief Set if GDJS libraries must be reloaded.
   */
  PreviewExportOptions &SetShouldReloadLibraries(bool enable) {
    shouldReloadLibraries = enable;
    return *this;
  }

  /**
   * \brief Set if the export should export events code.
   */
  PreviewExportOptions &SetShouldGenerateScenesEventsCode(bool enable) {
    shouldGenerateScenesEventsCode = enable;
    return *this;
  }

  /**
   * \brief Set if the export should show the full loading screen (false
   * by default, skipping the minimum duration and GDevelop logo).
   */
  PreviewExportOptions &SetFullLoadingScreen(bool enable) {
    fullLoadingScreen = enable;
    return *this;
  }

  /**
   * \brief Set if the export should consider to be in a development environment
   * of GDevelop (the game should use GDevelop development APIs).
   */
  PreviewExportOptions &SetIsDevelopmentEnvironment(bool enable) {
    isDevelopmentEnvironment = enable;
    return *this;
  }

  /**
   * \brief Set if the export is made for being edited in the editor.
   */
  PreviewExportOptions &SetIsInGameEdition(bool enable) {
    isInGameEdition = enable;
    return *this;
  }

  /**
   * \brief Set the JSON string representation of the in-game editor settings.
   */
  PreviewExportOptions &SetInGameEditorSettingsJson(const gd::String &inGameEditorSettingsJson_) {
    inGameEditorSettingsJson = inGameEditorSettingsJson_;
    return *this;
  }

  /**
   * \brief Set the in-game editor identifier.
   */
  PreviewExportOptions &SetEditorId(const gd::String &editorId_) {
    editorId = editorId_;
    return *this;
  }

  /**
   * \brief Set the 3D camera state to use in the in-game editor.
   */
  PreviewExportOptions &
  SetEditorCameraState3D(const gd::String &cameraMode, double positionX,
                         double positionY, double positionZ,
                         double rotationAngle, double elevationAngle,
                         double distance) {
    editorCamera3DCameraMode = cameraMode;
    editorCamera3DPositionX = positionX;
    editorCamera3DPositionY = positionY;
    editorCamera3DPositionZ = positionZ;
    editorCamera3DRotationAngle = rotationAngle;
    editorCamera3DElevationAngle = elevationAngle;
    editorCamera3DDistance = distance;
    return *this;
  }

  /**
   * \brief Set the 2D camera state to use in the in-game editor.
   */
  PreviewExportOptions &SetEditorCameraState2D(double centerX, double centerY,
                                               double zoom) {
    editorCamera2DCenterX = centerX;
    editorCamera2DCenterY = centerY;
    editorCamera2DZoom = zoom;
    return *this;
  }

  /**
   * \brief If set to a non zero value, the exported script URLs will have an
   * extra search parameter added (with the given value) to ensure browser cache
   * is bypassed when they are loaded.
   */
  PreviewExportOptions &SetNonRuntimeScriptsCacheBurst(unsigned int value) {
    nonRuntimeScriptsCacheBurst = value;
    return *this;
  }

  /**
   * Set the path to use for the game engine to require "@electron/remote".
   * This is because the preview is run in a folder without any node_module, but
   * this is still required for now for some features. This should be removed
   * once the dependency to "@electron/remote" is removed.
   */
  PreviewExportOptions &SetElectronRemoteRequirePath(
      const gd::String &electronRemoteRequirePath_) {
    electronRemoteRequirePath = electronRemoteRequirePath_;
    return *this;
  }

  /**
   * Set the token to use by the game engine when requiring any resource stored
   * on GDevelop Cloud buckets. Note that this is only useful during previews.
   */
  PreviewExportOptions &SetGDevelopResourceToken(
      const gd::String &gdevelopResourceToken_) {
    gdevelopResourceToken = gdevelopResourceToken_;
    return *this;
  }

  /**
   * Set if the preview runs in the GDevelop mobile app: the editor then opens
   * the player authentication window for the game.
   * The name dates from when this was done with an iframe inside the game.
   */
  PreviewExportOptions &SetAllowAuthenticationUsingIframeForPreview(
      bool allowAuthenticationUsingIframeForPreview_) {
    allowAuthenticationUsingIframeForPreview =
        allowAuthenticationUsingIframeForPreview_;
    return *this;
  }

  /**
   * \brief Set the level of crash reports to be sent to GDevelop APIs.
   */
  PreviewExportOptions &SetCrashReportUploadLevel(
      const gd::String &crashReportUploadLevel_) {
    crashReportUploadLevel = crashReportUploadLevel_;
    return *this;
  }

  /**
   * \brief Set the context of the preview.
   */
  PreviewExportOptions &SetPreviewContext(const gd::String &previewContext_) {
    previewContext = previewContext_;
    return *this;
  }

  /**
   * \brief Set the GDevelop version so the game is aware of it.
   */
  PreviewExportOptions &SetGDevelopVersionWithHash(
      const gd::String &gdevelopVersionWithHash_) {
    gdevelopVersionWithHash = gdevelopVersionWithHash_;
    return *this;
  }

  /**
   * \brief Set the template slug that was used to create the project.
   */
  PreviewExportOptions &SetProjectTemplateSlug(
      const gd::String &projectTemplateSlug_) {
    projectTemplateSlug = projectTemplateSlug_;
    return *this;
  }

  /**
   * \brief Set the capture options to be used for taking screenshots or videos
   * of the preview.
   */
  PreviewExportOptions &AddScreenshotCapture(int delayTimeInSeconds,
                                             const gd::String &signedUrl,
                                             const gd::String &publicUrl) {
    gd::Screenshot screenshot;
    screenshot.SetDelayTimeInSeconds(delayTimeInSeconds);
    screenshot.SetSignedUrl(signedUrl);
    screenshot.SetPublicUrl(publicUrl);
    captureOptions.AddScreenshot(screenshot);
    return *this;
  }

  /**
   * \brief Set where to upload the short gameplay video recorded during the
   * preview, either automatically or by the user with a toolbar shown in the
   * preview.
   */
  PreviewExportOptions &SetPreviewVideoCapture(const gd::String &signedUrl,
                                               const gd::String &publicUrl,
                                               bool isRecordedByUser) {
    captureOptions.SetPreviewVideo(signedUrl, publicUrl, isRecordedByUser);
    return *this;
  }

  gd::Project &project;
  gd::String exportPath;
  gd::String websocketDebuggerServerAddress;
  gd::String websocketDebuggerServerPort;
  bool useWindowMessageDebuggerClient;
  bool useMinimalDebuggerClient;
  gd::String layoutName;
  gd::String externalLayoutName;
  gd::String eventsBasedObjectType;
  gd::String eventsBasedObjectVariantName;
  gd::String fallbackAuthorUsername;
  gd::String fallbackAuthorId;
  gd::String playerId;
  gd::String playerUsername;
  gd::String playerToken;
  gd::String inAppTutorialMessageInPreview;
  gd::String inAppTutorialMessagePositionInPreview;
  bool nativeMobileApp;
  std::map<gd::String, int> includeFileHashes;
  bool shouldClearExportFolder = true;
  bool shouldReloadProjectData = true;
  bool shouldReloadLibraries = true;
  bool shouldGenerateScenesEventsCode = true;
  bool fullLoadingScreen;
  bool isDevelopmentEnvironment;
  bool isInGameEdition;
  gd::String editorId;
  gd::String editorCamera3DCameraMode;
  gd::String inGameEditorSettingsJson;
  double editorCamera3DPositionX = 0;
  double editorCamera3DPositionY = 0;
  double editorCamera3DPositionZ = 0;
  double editorCamera3DRotationAngle = 0;
  double editorCamera3DElevationAngle = 0;
  double editorCamera3DDistance = 0;
  double editorCamera2DCenterX = 0;
  double editorCamera2DCenterY = 0;
  double editorCamera2DZoom = 1;
  unsigned int nonRuntimeScriptsCacheBurst;
  gd::String electronRemoteRequirePath;
  gd::String gdevelopResourceToken;
  bool allowAuthenticationUsingIframeForPreview;
  gd::String crashReportUploadLevel;
  gd::String previewContext;
  gd::String gdevelopVersionWithHash;
  gd::String projectTemplateSlug;
  gd::CaptureOptions captureOptions;
};

/**
 * \brief The options used to export a project.
 */
struct ExportOptions {
  /**
   * \param project_ The project to export
   * \param exportPath_ The path in the filesystem where to export the files
   */
  ExportOptions(gd::Project &project_, const gd::String &exportPath_)
      : project(project_),
        exportPath(exportPath_),
        target(""),
        fallbackAuthorId(""),
        fallbackAuthorUsername("") {};

  /**
   * \brief Set the fallback author info (if info not present in project
   * properties).
   */
  ExportOptions &SetFallbackAuthor(const gd::String &id,
                                   const gd::String &username) {
    fallbackAuthorId = id;
    fallbackAuthorUsername = username;
    return *this;
  }

  /**
   * \brief Set the (optional) target platform.
   *
   * \param target_ The target platform (`cordova`, `facebookInstantGames` or
   * `electron`)
   */
  ExportOptions &SetTarget(const gd::String &target_) {
    target = target_;
    return *this;
  }

  gd::Project &project;
  gd::String exportPath;
  gd::String target;
  gd::String fallbackAuthorUsername;
  gd::String fallbackAuthorId;
};

/**
 * \brief Export a project or a layout to a playable HTML5/Javascript based
 * game.
 */
class ExporterHelper {
 public:
  ExporterHelper(gd::AbstractFileSystem &fileSystem,
                 gd::String gdjsRoot_,
                 gd::String codeOutputDir);
  virtual ~ExporterHelper() {};

  /**
   * \brief Return the error that occurred during the last export.
   */
  const gd::String &GetLastError() const { return lastError; };

  /**
   * \brief Export a project without its events and options to 2 JS variables
   *
   * \param fs The abstract file system to use to write the file
   * \param gdjsRoot The root directory of GDJS, used to copy runtime files.
   * \param project The project to be exported.
   * \param filename The filename where export the project
   * \param runtimeGameOptions The content of the extra configuration to store
   * in gdjs.runtimeGameOptions
   *
   * \return Empty string if everything is ok,
   * description of the error otherwise.
   */
  static gd::String
  ExportProjectData(gd::AbstractFileSystem &fs, const gd::String &gdjsRoot,
                    gd::Project &project, gd::String filename,
                    const gd::SerializerElement &runtimeGameOptions,
                    bool isInGameEdition);

  /**
   * \brief Serialize a project without its events to JSON
   *
   * \param fs The abstract file system to use to write the file
   * \param gdjsRoot The root directory of GDJS, used to copy runtime files.
   * \param project The project to be exported.
   * \param options The content of the extra configuration
   * \param projectDataElement The element where the project data is serialized
   * \param inGameEditorResources The list of in-game editor resources to be used.
   */
  static void SerializeProjectData(gd::AbstractFileSystem &fs,
                                   const gd::String &gdjsRoot,
                                   const gd::Project &project,
                                   const PreviewExportOptions &options,
                                   gd::SerializerElement &projectDataElement);

  /**
   * List all the in-game editor resources, so they can be later included in the
   * exported project resources.
   * \param fs The abstract file system to use to write the file
   * \param gdjsRoot The root directory of GDJS, used to copy runtime files.
   * \param project The project to be exported.
   * \param inGameEditorResources The resources list where the in-game editor
   * resources are added
   */
  static void AddAllInGameEditorResources(
      gd::AbstractFileSystem &fs, const gd::String &gdjsRoot,
      const gd::Project &project,
      std::vector<gd::InGameEditorResourceMetadata> &inGameEditorResources);

  /**
   * \brief Serialize the content of the extra configuration to store
   * in gdjs.runtimeGameOptions to JSON
   *
   * \param fs The abstract file system to use to write the file
   * \param gdjsRoot The root directory of GDJS, used to copy runtime files.
   * \param options The content of the extra configuration
   * \param includesFiles The list of scripts files - useful for hot-reloading
   * \param runtimeGameOptionsElement The element where the game options are
   * serialized
   */
  static void
  SerializeRuntimeGameOptions(
      gd::AbstractFileSystem &fs,
      const gd::String &gdjsRoot,
      const PreviewExportOptions &options,
      std::vector<gd::String> &includesFiles,
      const ExportedExtensionSourceFiles &exportedSourceFiles,
      gd::SerializerElement &runtimeGameOptionsElement);

  /**
   * \brief Copy all the resources of the project to to the export directory,
   * updating the resources filenames.
   *
   * \param fs The abstract file system to use
   * \param project The project with resources to be exported.
   * \param exportDir The directory where the preview must be created.
   * \param progressDlg Optional wxProgressDialog which will be updated with the
   * progress.
   */
  static void ExportResources(gd::AbstractFileSystem &fs,
                              gd::Project &project,
                              gd::String exportDir);

  /**
   * \brief Add libraries files to the list of includes, and the files they
   * need at runtime to the list of resources files (these are copied next to
   * the game, but not included with a script tag).
   */
  void AddLibsInclude(bool pixiRenderers,
                      bool pixiInThreeRenderers,
                      bool isInGameEdition,
                      bool includeWebsocketDebuggerClient,
                      bool includeWindowMessageDebuggerClient,
                      bool includeMinimalDebuggerClient,
                      bool includeCaptureManager,
                      bool includeInAppTutorialMessage,
                      gd::String gdevelopLogoStyle,
                      std::vector<gd::String> &includesFiles,
                      std::vector<gd::String> &resourcesFiles);

  /**
   * \brief Add the files saving online what the game saves on the device, if
   * enabled in the project: no event is needed for it.
   */
  void AddCloudSavesInclude(const gd::Project &project,
                            std::vector<gd::String> &includesFiles);

  /**
   * \brief Remove include files that are Pixi renderers.
   */
  void RemoveIncludes(bool pixiRenderers,
                      std::vector<gd::String> &includesFiles);

  /**
   * \brief Copy all the specified files to the
   * export directory. Relative files are copied from "<GDJS root>/Runtime"
   * directory.
   *
   * \param includesFiles A vector with filenames to be copied.
   * \param exportDir The directory where the files must be copied.
   * \param exportSourceMaps Should the source maps be copied? Should be true on
   * previews only.
   */
  bool ExportIncludesAndLibs(const std::vector<gd::String> &includesFiles,
                             gd::String exportDir,
                             bool exportSourceMaps);

  /**
   * \brief Generate the events JS code, and save them to the export directory.
   *
   * Files are named "codeX.js", X being the number of the layout in the
   * project. \param project The project with resources to be exported. \param
   * outputDir The directory where the events code must be generated. \param
   * includesFiles A reference to a vector that will be filled with JS files to
   * be exported along with the project. ( including "codeX.js" files ).
   */
  bool ExportScenesEventsCode(
      const gd::Project &project,
      gd::String outputDir,
      std::vector<gd::String> &includesFiles,
      gd::WholeProjectDiagnosticReport &wholeProjectDiagnosticReport,
      bool exportForPreview);

  /**
   * \brief Add the project effects include files.
   */
  bool ExportEffectIncludes(gd::Project &project,
                            std::vector<gd::String> &includesFiles);

  /**
   * \brief Generate the standard index file and save it to the export
   * directory.
   *
   * The includes files must be relative to the export directory.
   *
   * \param project The project with layouts to be exported.
   * \param source The file to be used as a template for the final file.
   * \param exportDir The directory where the preview must be created.
   * \param includesFiles The JS files to be included in the HTML file. Order is
   * important.
   * \param nonRuntimeScriptsCacheBurst If non zero, add an additional cache
   * bursting parameter to scripts, that are not part of the runtime/extensions,
   * to force the browser to reload them.
   * \param additionalSpec JSON string that will be passed to the
   * gdjs.RuntimeGame object.
   */
  bool ExportIndexFile(const gd::String &source,
                       gd::String exportDir,
                       const std::vector<gd::String> &includesFiles,
                       const ExportedExtensionSourceFiles &exportedSourceFiles,
                       unsigned int nonRuntimeScriptsCacheBurst,
                       gd::String additionalSpec = "");

  /**
   * \brief Replace the annotations in a index.html file by the specified
   * content.
   *
   * \param indexFileContent The source of the index.html file.
   * \param exportDir The directory where the project must be generated.
   * \param includesFiles "<!--GDJS_CODE_FILES -->" will be
   * replaced by HTML tags to include the filenames
   * contained inside the vector.
   * \param exportedSourceFiles Extension JS source files to inject before and
   * after GDJS includes.
   * \param nonRuntimeScriptsCacheBurst If non zero, add an additional cache
   * bursting parameter to scripts, that are not part of the runtime/extensions,
   * to force the browser to reload them.
   * \param additionalSpec The string "GDJS_ADDITIONAL_SPEC"
   * surrounded by comments marks will be replaced by the
   * content of this string.
   */
  bool CompleteIndexFile(gd::String &indexFileContent,
                         gd::String exportDir,
                         const std::vector<gd::String> &includesFiles,
                         const ExportedExtensionSourceFiles &exportedSourceFiles,
                         unsigned int nonRuntimeScriptsCacheBurst,
                         gd::String additionalSpec);

  /**
   * \brief Generates a WebManifest, a metadata file that allow to make the
   * exported game a working PWA.
   *
   * \param project The project containing the game properties to generate the
   * manifest from.
   */
  const gd::String GenerateWebManifest(const gd::Project &project);

  /**
   * \brief Generate the Cordova configuration file and save it to the export
   * directory.
   *
   * \param project The project to be used to generate the configuration file.
   * \param exportDir The directory where the config.xml must be created.
   */
  bool ExportCordovaFiles(const gd::Project &project,
                          gd::String exportDir,
                          std::set<gd::String> usedExtensions);

  /**
   * \brief Generate the Electron files for packaging and save it to the export
   * directory.
   *
   * \param project The project to be used to generate the files.
   * \param exportDir The directory where the files must be created.
   */
  bool ExportElectronFiles(const gd::Project &project,
                           gd::String exportDir,
                           std::set<gd::String> usedExtensions);

  /**
   * \brief Generate the Build Resources files for Electron (mainly for the
   * icons) for packaging and save it to the export directory.
   *
   * \param project The original (non modified) project to be used.
   * \param exportDir The directory where the files must be created.
   */
  bool ExportBuildResourcesElectronFiles(const gd::Project &project,
                                         gd::String exportDir);

  /**
   * \brief Generate the Facebook Instant Games files for packaging and save it
   * to the export directory.
   *
   * \param project The project to be used to generate the files.
   * \param exportDir The directory where the files must be created.
   */
  bool ExportFacebookInstantGamesFiles(const gd::Project &project,
                                       gd::String exportDir);

  /**
   * \brief Generate any HTML5 specific file.
   *
   * \param project The project to be used to generate the files.
   * \param exportDir The directory where the files must be created.
   */
  bool ExportHtml5Files(const gd::Project &project, gd::String exportDir);

  /**
   * \brief Create a preview for the specified options.
   * \note The preview is not launched, it is the caller responsibility to open
   * a browser pointing to the preview.
   *
   * \param options The options to generate the preview.
   * \param includesFiles The list of scripts files - useful for hot-reloading
   */
  bool ExportProjectForPixiPreview(
      const PreviewExportOptions &options,
      std::vector<gd::String> &includesFiles,
      ExportedExtensionSourceFiles &exportedSourceFiles);

  /**
   * \brief Given an include file, returns the name of the file to reference
   * in the exported game.
   *
   * \param fs The abstract file system to use
   * \param gdjsRoot The root directory of GDJS, used to copy runtime files.
   */
  static gd::String GetExportedIncludeFilename(
      gd::AbstractFileSystem &fs, const gd::String &gdjsRoot,
      const gd::String &include, unsigned int nonRuntimeScriptsCacheBurst = 0);

  /**
   * \brief Returns the base URL (or relative path) from which the game engine
   * files are served in the exported game or preview.
   *
   * Most of the time, they are copied next to the game index.html (in which
   * case this is "./"), but some previews serve them from a server.
   *
   * \param fs The abstract file system to use
   * \param gdjsRoot The root directory of GDJS, used to copy runtime files.
   */
  static gd::String GetExportedRuntimeFilesBaseUrl(
      gd::AbstractFileSystem &fs, const gd::String &gdjsRoot);

  /**
   * \brief Change the directory where code files are generated.
   *
   * By default, this is set to a temporary directory.
   */
  void SetCodeOutputDirectory(gd::String codeOutputDir_) {
    codeOutputDir = codeOutputDir_;
  }

  static void AddDeprecatedFontFilesToFontResources(
      gd::AbstractFileSystem &fs,
      gd::ResourcesContainer &resourcesManager,
      const gd::String &exportDir,
      gd::String urlPrefix = "");

  gd::AbstractFileSystem
      &fs;  ///< The abstract file system to be used for exportation.
  gd::String lastError;  ///< The last error that occurred.
  gd::String
      gdjsRoot;  ///< The root directory of GDJS, used to copy runtime files.
  gd::String codeOutputDir;  ///< The directory where JS code is outputted. Will
                             ///< be then copied to the final output directory.

 private:
   static void SerializeUsedResourcesForRuntime(
       gd::Project &project, gd::SerializerElement &rootElement,
       std::set<gd::String> &projectUsedResources,
       std::unordered_map<gd::String, std::set<gd::String>>
           &layersUsedResources);

   static void SerializeUsedResourcesForInGameEditor(
       gd::Project &project, gd::SerializerElement &rootElement,
       std::unordered_map<gd::String, std::set<gd::String>>
           &eventsBasedObjectVariantsUsedResources);

   static void SerializeUsedResources(gd::SerializerElement &element,
                                      std::set<gd::String> &usedResources);
   /**
    * \brief Strip a project and serialize it to JSON.
    */
   static void StripAndSerializeProjectData(gd::Project &project,
                                             gd::SerializerElement &rootElement,
                                             bool isInGameEdition,
                                             const std::vector<gd::InGameEditorResourceMetadata> &inGameEditorResources);

   /**
    * \brief Add additional resources that are used by the in-game editor to the
    * project.
    */
   static void
   AddInGameEditorResources(gd::Project &project,
                            std::set<gd::String> &projectUsedResources,
                            const std::vector<gd::InGameEditorResourceMetadata> &inGameEditorResources);
};

}  // namespace gdjs
