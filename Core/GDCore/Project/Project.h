/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */

#pragma once

#include <memory>
#include <vector>

#include "GDCore/Events/CodeGeneration/DiagnosticReport.h"
#include "GDCore/Project/ExtensionProperties.h"
#include "GDCore/Project/ProjectItemFolderOrItem.h"
#include "GDCore/Project/LoadingScreen.h"
#include "GDCore/Project/ObjectGroupsContainer.h"
#include "GDCore/Project/ObjectsContainer.h"
#include "GDCore/Project/PlatformSpecificAssets.h"
#include "GDCore/Project/ResourcesContainer.h"
#include "GDCore/Project/NamedEasingsContainer.h"
#include "GDCore/Project/TestsContainer.h"
#include "GDCore/Project/VariablesContainer.h"
#include "GDCore/Project/Watermark.h"
#include "GDCore/Project/MemoryTrackedRegistry.h"
#include "GDCore/String.h"
namespace gd {
class Platform;
class Layout;
class ExternalEvents;
class ResourcesContainer;
class ExternalLayout;
class EventsFunctionsExtension;
class EventsBasedObject;
class EventsBasedBehavior;
class Object;
class ObjectConfiguration;
class VariablesContainer;
class ArbitraryResourceWorker;
class Behavior;
class BehaviorsSharedData;
class BaseEvent;
class SerializerElement;
}  // namespace gd
#undef GetObject  // Disable an annoying macro
#undef CreateEvent

namespace gd {
/**
 * \brief Base class representing a project (game), including all resources,
 * scenes, objects, extensions...
 *
 * \ingroup PlatformDefinition
 */
class GD_CORE_API Project {
 public:
  Project();
  Project(const Project&);
  virtual ~Project();
  Project& operator=(const Project& rhs);

  /** \name Common properties
   * Some properties for the project
   */
  ///@{

  /**
   * \brief Change the project name
   */
  void SetName(const gd::String& name_) { name = name_; };

  /**
   * \brief Get the project name
   */
  const gd::String& GetName() const { return name; }

  /**
   * \brief Get the categories/genres of the project.
   */
  const std::vector<gd::String>& GetCategories() const { return categories; };

  /**
   * \brief Get the categories of the project, to modify them (non-const).
   */
  std::vector<gd::String>& GetCategories() { return categories; };

  /**
   * \brief Change the project description
   */
  void SetDescription(const gd::String& description_) {
    description = description_;
  };

  /**
   * \brief Get the project description
   */
  const gd::String& GetDescription() const { return description; }

  /**
   * \brief Change the version of the project.
   * This can be freely set, but should follow "X.Y.Z" format for compatibility
   * with some exporters.
   */
  void SetVersion(const gd::String& version_) { version = version_; };

  /**
   * \brief Get the project version.
   */
  const gd::String& GetVersion() const { return version; }

  /**
   * \brief Change the author of the project.
   */
  void SetAuthor(const gd::String& author_) { author = author_; };

  /**
   * \brief Get the project author name.
   */
  const gd::String& GetAuthor() const { return author; }

  /**
   * \brief Get the author ids of the project.
   */
  const std::vector<gd::String>& GetAuthorIds() const { return authorIds; };

  /**
   * \brief Get the author ids of the project, to modify them (non-const).
   */
  std::vector<gd::String>& GetAuthorIds() { return authorIds; };

  /**
   * \brief Get the author usernames of the project.
   */
  const std::vector<gd::String>& GetAuthorUsernames() const {
    return authorUsernames;
  };

  /**
   * \brief Get the author usernames of the project, to modify them (non-const).
   */
  std::vector<gd::String>& GetAuthorUsernames() { return authorUsernames; };

  /**
   * Define the project as playable with a keyboard.
   * \param enable True to define the project as playable with a keyboard.
   */
  void SetPlayableWithKeyboard(bool playable = true) {
    isPlayableWithKeyboard = playable;
  }

  /**
   * Check if the project is defined as playable with a keyboard.
   */
  bool IsPlayableWithKeyboard() const { return isPlayableWithKeyboard; }

  /**
   * Define the project as playable with a gamepad.
   * \param enable True to define the project as playable with a gamepad.
   */
  void SetPlayableWithGamepad(bool playable = true) {
    isPlayableWithGamepad = playable;
  }

  /**
   * Check if the project is defined as playable with a gamepad.
   */
  bool IsPlayableWithGamepad() const { return isPlayableWithGamepad; }

  /**
   * Define the project as playable on a mobile.
   * \param enable True to define the project as playable on a mobile.
   */
  void SetPlayableWithMobile(bool playable = true) {
    isPlayableWithMobile = playable;
  }

  /**
   * Check if the project is defined as playable on a mobile.
   */
  bool IsPlayableWithMobile() const { return isPlayableWithMobile; }

  /**
   * \brief Change the project package name.
   */
  void SetPackageName(const gd::String& packageName_) {
    packageName = packageName_;
  };

  /**
   * \brief Get the project package name.
   */
  const gd::String& GetPackageName() const { return packageName; }

  /**
   * \brief Change the slug of the template from which the project is created.
   */
  void SetTemplateSlug(const gd::String& templateSlug_) {
    templateSlug = templateSlug_;
  };

  /**
   * \brief Get the slug of the template from which the project is created.
   */
  const gd::String& GetTemplateSlug() const { return templateSlug; }

  /**
   * \brief Change the project orientation (in particular when exported with
   * Cordova). This has no effect on desktop and web browsers. \param
   * orientation The orientation to use ("default", "landscape", "portrait").
   */
  void SetOrientation(const gd::String& orientation_) {
    orientation = orientation_;
  };

  /**
   * \brief Get the project orientation ("default", "landscape", "portrait").
   */
  const gd::String& GetOrientation() const { return orientation; }

  /**
   * Called when project file has changed.
   */
  void SetProjectFile(const gd::String& file) { projectFile = file; }

  /**
   * Return project file
   * \see gd::Project::SetProjectFile
   */
  const gd::String& GetProjectFile() const { return projectFile; }

  /**
   * Set that the project should be saved as a folder project.
   * \param enable True to flag as a folder project, false to set it as single
   * file project.
   */
  void SetFolderProject(bool enable = true) { folderProject = enable; }

  /**
   * Check if the project is saved as a folder project.
   * \see gd::Project::SetFolderProject
   */
  bool IsFolderProject() const { return folderProject; }

  /**
   * Called when project file has changed.
   */
  void SetLastCompilationDirectory(const gd::String& dir) {
    latestCompilationDirectory = dir;
  }

  /**
   * Return the latest directory used to compile the game
   * \see gd::Project::SetLastCompilationDirectory
   */
  const gd::String& GetLastCompilationDirectory() const {
    return latestCompilationDirectory;
  }

  /**
   * \brief Return a reference to platform assets of the project (icons,
   * splashscreen...).
   */
  gd::PlatformSpecificAssets& GetPlatformSpecificAssets() {
    return platformSpecificAssets;
  }

  /**
   * \brief Return a reference to platform assets of the project (icons,
   * splashscreen...).
   */
  const gd::PlatformSpecificAssets& GetPlatformSpecificAssets() const {
    return platformSpecificAssets;
  }

  /**
   * \brief Return a reference to loading screen setup for the project
   */
  gd::LoadingScreen& GetLoadingScreen() { return loadingScreen; }

  /**
   * \brief Return a reference to loading screen setup for the project
   */
  const gd::LoadingScreen& GetLoadingScreen() const { return loadingScreen; }

  /**
   * \brief Return a reference to watermark setup for the project
   */
  gd::Watermark& GetWatermark() { return watermark; }

  /**
   * \brief Return a reference to watermark setup for the project
   */
  const gd::Watermark& GetWatermark() const { return watermark; }

  /**
   * Change game's main window default width.
   *
   * \note This is only the default width used when creating the main window for
   * the first time. To change the width at runtime, use the functions related
   * to RuntimeScene.renderWindow
   */
  void SetGameResolutionSize(unsigned int width, unsigned int height) {
    windowWidth = width;
    windowHeight = height;
  }

  /**
   * \brief Returns the default game resolution width.
   */
  unsigned int GetGameResolutionWidth() const { return windowWidth; }

  /**
   * \brief Returns the default game resolution height.
   */
  unsigned int GetGameResolutionHeight() const { return windowHeight; }

  /**
   * \brief Returns true if the game resolution should be adapted to the window
   * size at runtime.
   */
  bool GetAdaptGameResolutionAtRuntime() const {
    return adaptGameResolutionAtRuntime;
  }

  /**
   * \brief Set if the game resolution should be adapted to the window size at
   * runtime. \see SetSizeOnStartupMode
   */
  void SetAdaptGameResolutionAtRuntime(bool adaptGameResolutionAtRuntime_) {
    adaptGameResolutionAtRuntime = adaptGameResolutionAtRuntime_;
  }

  /**
   * \brief Get how the game size should be adapted to the screen.
   */
  const gd::String& GetSizeOnStartupMode() const { return sizeOnStartupMode; }

  /**
   * \brief Set how to adapt the game size to the screen.
   * \param mode The size to be used. Can be "adaptWidth", "adaptHeight" or
   * empty fpr no changes to game size.
   */
  void SetSizeOnStartupMode(const gd::String& mode) {
    sizeOnStartupMode = mode;
  }

  /**
   * \brief Returns true if the desktop app (Windows, macOS, Linux) should
   * open in fullscreen.
   */
  bool GetStartDesktopAppInFullscreen() const {
    return startDesktopAppInFullscreen;
  }

  /**
   * \brief Set if the desktop app (Windows, macOS, Linux) should open in
   * fullscreen.
   */
  void SetStartDesktopAppInFullscreen(bool enable) {
    startDesktopAppInFullscreen = enable;
  }

  /**
   * Change the default maximum number of frames allowed to be rendered per
   * seconds
   */
  void SetMaximumFPS(int maxFPS_) { maxFPS = maxFPS_; }

  /**
   * Get the default number of maximum frame par seconds
   */
  int GetMaximumFPS() const { return maxFPS; }

  /**
   * Change the default minimum number of frames allowed to be rendered per
   * seconds
   */
  void SetMinimumFPS(unsigned int minFPS_) { minFPS = minFPS_; }

  /**
   * Get the default number of minimum frame par seconds
   */
  unsigned int GetMinimumFPS() const { return minFPS; }

  /**
   * Return true if vertical synchronization is enabled by default.
   */
  bool IsVerticalSynchronizationEnabledByDefault() const {
    return verticalSync;
  }

  /**
   * Set if vertical synchronization is enabled by default.
   */
  void SetVerticalSyncActivatedByDefault(bool enable) { verticalSync = enable; }

  /**
   * Return the scale mode used by the game (usually "linear" or "nearest").
   */
  const gd::String& GetScaleMode() const { return scaleMode; }

  /**
   * Set the scale mode used by the game (usually "linear" or "nearest").
   */
  void SetScaleMode(const gd::String& scaleMode_) { scaleMode = scaleMode_; }

  /**
   * Return true if pixels rounding option is enabled.
   */
  bool GetPixelsRounding() const { return pixelsRounding; }

  /**
   * Set pixels rounding option to true or false.
   */
  void SetPixelsRounding(bool enable) { pixelsRounding = enable; }

  /**
   * Return the antialiasing mode used by the game ("none" or "MSAA").
   */
  const gd::String& GetAntialiasingMode() const { return antialiasingMode; }

  /**
   * Set the antialiasing mode used by the game ("none" or "MSAA").
   */
  void SetAntialiasingMode(const gd::String& antialiasingMode_) {
    antialiasingMode = antialiasingMode_;
  }

  /**
   * Return true if antialising is enabled on mobiles.
   */
  bool IsAntialisingEnabledOnMobile() const {
    return isAntialisingEnabledOnMobile;
  }

  /**
   * Set whether antialising is enabled on mobiles or not.
   */
  void SetAntialisingEnabledOnMobile(bool enable) {
    isAntialisingEnabledOnMobile = enable;
  }

  /**
   * \brief Return if the project should set 0 as Z-order for objects created
   * from events (which is deprecated) - instead of the highest Z order that was
   * found on each layer when the scene started.
   */
  bool GetUseDeprecatedZeroAsDefaultZOrder() const {
    return useDeprecatedZeroAsDefaultZOrder;
  }

  /**
   * \brief Set if the project should set 0 as Z-order for objects created from
   * events (which is deprecated) - instead of the highest Z order that was
   * found on each layer when the scene started.
   */
  void SetUseDeprecatedZeroAsDefaultZOrder(bool enable) {
    useDeprecatedZeroAsDefaultZOrder = enable;
  }

  /**
   * \brief Return if the game sends anonymous metrics when it starts
   * (events can still enable or disable them while the game is running).
   */
  bool AreMetricsEnabled() const { return areMetricsEnabled; }

  /**
   * \brief Set if the game sends anonymous metrics when it starts.
   */
  void SetMetricsEnabled(bool enable) { areMetricsEnabled = enable; }

  /**
   * \brief Return if the values stored by the game can be read and changed by
   * the other games of the same website.
   */
  bool IsStorageSharedWithOtherGames() const {
    return isStorageSharedWithOtherGames;
  }

  /**
   * \brief Set if the values stored by the game can be read and changed by the
   * other games of the same website.
   */
  void SetStorageSharedWithOtherGames(bool enable) {
    isStorageSharedWithOtherGames = enable;
  }

  /**
   * \brief Return if what the game saves on the device (storages and Save
   * States) is also saved online, for the players who are logged in.
   */
  bool AreCloudSavesEnabled() const { return areCloudSavesEnabled; }

  /**
   * \brief Set if what the game saves on the device (storages and Save States)
   * is also saved online, for the players who are logged in.
   */
  void SetCloudSavesEnabled(bool enable) { areCloudSavesEnabled = enable; }

  /**
   * \brief Return the names (separated by commas) of the storages that are
   * never saved online, for example the graphics settings of a device.
   */
  const gd::String& GetDeviceOnlyStorageNames() const {
    return deviceOnlyStorageNames;
  }

  /**
   * \brief Set the names (separated by commas) of the storages that are never
   * saved online.
   */
  void SetDeviceOnlyStorageNames(const gd::String& names) {
    deviceOnlyStorageNames = names;
  }

  /**
   * \brief Check if the project should use "0" as the default value for
   * unset string variables (deprecated behavior from before 5.6.267).
   */
  bool GetUseDeprecatedZeroAsDefaultStringVariable() const {
    return useDeprecatedZeroAsDefaultStringVariable;
  }

  /**
   * \brief Set if the project should use "0" as the default value for
   * unset string variables (deprecated behavior from before 5.6.267).
   */
  void SetUseDeprecatedZeroAsDefaultStringVariable(bool enable) {
    useDeprecatedZeroAsDefaultStringVariable = enable;
  }

  /**
   * \brief Change the project UUID.
   */
  void SetProjectUuid(const gd::String& projectUuid_) {
    projectUuid = projectUuid_;
  };

  /**
   * \brief Get the project UUID, useful when using the game on online services
   * that would require a unique identifier.
   */
  const gd::String& GetProjectUuid() const { return projectUuid; }

  /**
   * \brief Create a new project UUID.
   */
  void ResetProjectUuid();

  /**
   * \brief Get the properties set by extensions.
   *
   * Each extension can store arbitrary values indexed by a property name, which
   * are useful to store project wide settings (AdMob id, etc...).
   */
  gd::ExtensionProperties& GetExtensionProperties() {
    return extensionProperties;
  };

  /**
   * \brief Get the properties set by extensions.
   *
   * Each extension can store arbitrary values indexed by a property name, which
   * are useful to store project wide settings (AdMob id, etc...).
   */
  const gd::ExtensionProperties& GetExtensionProperties() const {
    return extensionProperties;
  };

  /**
   * Return the list of platforms used by the project.
   */
  const std::vector<Platform*>& GetUsedPlatforms() const { return platforms; };

  /**
   * Add a platform to the project
   */
  void AddPlatform(Platform& platform);

  /**
   * Remove a platform from the project.
   *
   * \note The remove will fail if there is only one platform left.
   * \return true if the platform was removed, false otherwise.
   */
  bool RemovePlatform(const gd::String& platformName);

  /**
   * \brief Return a reference to the platform being currently used to edit the
   * project.
   */
  Platform& GetCurrentPlatform() const;

  /**
   * \brief Set the platform to be used to edit the project.
   * \param platformName The name of the new current platform. If not found, the
   * current platform won't be changed.
   */
  void SetCurrentPlatform(const gd::String& platformName);

  /**
   * Check if the effects are shown.
   */
  bool AreEffectsHiddenInEditor() const { return areEffectsHiddenInEditor; }

  /**
   * Define the project as playable on a mobile.
   * \param enable True When false effects are not shown and a default light is
   * used for 3D layers.
   */
  void SetEffectsHiddenInEditor(bool enable = true) {
    areEffectsHiddenInEditor = enable;
  }

  ///@}

  /** \name Factory method
   * Member functions used to create objects for the project
   */
  ///@{

  /**
   * Create an object of the given type with the specified name.
   *
   * \param type The type of the object
   * \param name The name of the object
   */
  std::unique_ptr<gd::Object> CreateObject(const gd::String& type,
                                           const gd::String& name) const;

  void EnsureObjectDefaultBehaviors(gd::Object& object) const;

  /**
   * Create an event of the given type.
   *
   * \note A project can use more than one platform. In this case, the first
   * platform supporting the event is used, unless \a platformName argument is
   * not empty.<br> It is assumed that each platform provides equivalent events.
   *
   * \param project The project for which the event must be created.
   * \param type The type of the event
   * \param platformName The name of the platform to be used. If empty, the
   * first platform supporting the object is used.
   */
  std::shared_ptr<gd::BaseEvent> CreateEvent(
      const gd::String& type, const gd::String& platformName = "") const;
  ///@}

  /** \name Layouts management
   * Members functions related to layout management.
   */
  ///@{
  /**
   * \brief Return true if layout called "name" exists.
   */
  bool HasLayoutNamed(const gd::String& name) const;

  /**
   * \brief Return a reference to the layout called "name".
   */
  Layout& GetLayout(const gd::String& name);

  /**
   * \brief Return a reference to the layout called "name".
   */
  const Layout& GetLayout(const gd::String& name) const;

  /**
   * \brief Return a reference to the layout at position "index" in the layout
   * list
   */
  Layout& GetLayout(std::size_t index);

  /**
   * \brief Return a reference to the layout at position "index" in the layout
   * list
   */
  const Layout& GetLayout(std::size_t index) const;

  /**
   * \brief Return the position of the layout called "name" in the layout list
   */
  std::size_t GetLayoutPosition(const gd::String& name) const;

  /**
   * Change the position of the specified layout in the layouts list.
   *
   * \note This has no effect on the order shown to the user, which is given by
   * the layouts folder structure (see GetLayoutsRootFolder).
   */
  void MoveLayout(std::size_t oldIndex, std::size_t newIndex);

  /**
   * \brief Swap the specified layouts in the layouts list.
   *
   * Do nothing if indexes are not correct.
   *
   * \note This has no effect on the order shown to the user, which is given by
   * the layouts folder structure (see GetLayoutsRootFolder).
   */
  void SwapLayouts(std::size_t first, std::size_t second);

  /**
   * \brief Return the number of layouts.
   */
  std::size_t GetLayoutsCount() const;

  /**
   * \brief Add a new empty layout called "name" at the specified
   * position in the layout list.
   */
  gd::Layout& InsertNewLayout(const gd::String& name, std::size_t position);

  /**
   * \brief Add a new layout constructed from the layout passed as
   * parameter.
   * \param layout The layout that must be copied and inserted
   * into the project
   * \param position Insertion position. Even if the position
   * is invalid, the layout must be inserted at the end of the layout list.
   *
   * \note No pointer or reference must be kept on the layout passed
   * as parameter.
   *
   */
  gd::Layout& InsertLayout(const Layout& layout, std::size_t position);

  /**
   * \brief Delete layout named "name".
   */
  void RemoveLayout(const gd::String& name);

  /**
   * \brief Return the root folder used to organize the layouts (scenes) in
   * folders.
   */
  gd::LayoutFolderOrLayout& GetLayoutsRootFolder() {
    return *layoutsRootFolder;
  }

  /**
   * \brief Return the root folder used to organize the layouts (scenes) in
   * folders.
   */
  const gd::LayoutFolderOrLayout& GetLayoutsRootFolder() const {
    return *layoutsRootFolder;
  }

  ///@}

  /**
   * \brief Unserialize the project from an element.
   */
  void UnserializeFrom(const SerializerElement& element);

  /**
   * \brief Serialize the project.
   *
   * "Dirty" flag is set to false when serialization is done.
   */
  void SerializeTo(SerializerElement& element) const;

  /**
   * Get the major version of GDevelop used to save the project.
   */
  unsigned int GetLastSaveGDMajorVersion() { return gdMajorVersion; };

  /**
   * Get the minor version of GDevelop used to save the project.
   */
  unsigned int GetLastSaveGDMinorVersion() { return gdMinorVersion; };

  /**
   * Get the minor version of GDevelop used to save the project.
   */
  unsigned int GetLastSaveGDBuildVersion() { return gdBuildVersion; };

  /**
   * Get the version of GDevelop used to create the project.
   */
  const gd::String& GetInitialGDVersion() const { return initialGDVersion; };

  /** \name External events management
   * Members functions related to external events management.
   */
  ///@{
  /**
   * Return true if external events called "name" exists.
   */
  bool HasExternalEventsNamed(const gd::String& name) const;

  /**
   * Return a reference to the external events called "name".
   */
  ExternalEvents& GetExternalEvents(const gd::String& name);

  /**
   * Return a reference to the external events called "name".
   */
  const ExternalEvents& GetExternalEvents(const gd::String& name) const;

  /**
   * Return a reference to the external events at position "index" in the
   * external events list
   */
  ExternalEvents& GetExternalEvents(std::size_t index);

  /**
   * Return a reference to the external events at position "index" in the
   * external events list
   */
  const ExternalEvents& GetExternalEvents(std::size_t index) const;

  /**
   * Return the position of the external events called "name" in the external
   * events list
   */
  std::size_t GetExternalEventsPosition(const gd::String& name) const;

  /**
   * Change the position of the specified external events.
   */
  void MoveExternalEvents(std::size_t oldIndex, std::size_t newIndex);

  /**
   * \brief Swap the specified external events.
   *
   * Do nothing if indexes are not correct.
   */
  void SwapExternalEvents(std::size_t first, std::size_t second);

  /**
   * Return the number of external events.
   */
  std::size_t GetExternalEventsCount() const;

  /**
   * \brief Adds a new empty external events sheet called "name" at the
   * specified position in the layout list.
   */
  ExternalEvents& InsertNewExternalEvents(const gd::String& name,
                                          std::size_t position);

  /**
   * \brief Adds a new external events sheet constructed from the layout passed
   * as parameter. \note No pointer or reference must be kept on the external
   * events passed as parameter. \param externalEvents The external events that
   * must be copied and inserted into the project \param position Insertion
   * position. Even if the position is invalid, the external events must be
   * inserted at the end of the external events list.
   */
  ExternalEvents& InsertExternalEvents(const ExternalEvents& externalEvents,
                                       std::size_t position);

  /**
   * \brief Delete external events named "name".
   */
  void RemoveExternalEvents(const gd::String& name);

  /**
   * \brief Return the root folder used to organize the external events in
   * folders.
   */
  gd::ExternalEventsFolderOrExternalEvents& GetExternalEventsRootFolder() {
    return *externalEventsRootFolder;
  }
  ///@}

  /** \name Tests management
   * Members functions related to the tests of the project.
   */
  ///@{
  /**
   * \brief Return a reference to the tests of the project.
   */
  gd::TestsContainer& GetTests() { return tests; }

  /**
   * \brief Return a const reference to the tests of the project.
   */
  const gd::TestsContainer& GetTests() const { return tests; }
  ///@}

  /** \name Named easings management
   */
  ///@{
  gd::NamedEasingsContainer& GetNamedEasings() { return namedEasings; }

  const gd::NamedEasingsContainer& GetNamedEasings() const {
    return namedEasings;
  }
  ///@}

  /** \name External layout management
   * Members functions related to external layout management.
   */
  ///@{

  /**
   * Return true if external layout called "name" exists.
   */
  bool HasExternalLayoutNamed(const gd::String& name) const;

  /**
   * Return a reference to the external layout called "name".
   */
  ExternalLayout& GetExternalLayout(const gd::String& name);

  /**
   * Return a reference to the external layout called "name".
   */
  const ExternalLayout& GetExternalLayout(const gd::String& name) const;

  /**
   * Return a reference to the external layout at position "index" in the
   * external layout list
   */
  ExternalLayout& GetExternalLayout(std::size_t index);

  /**
   * Return a reference to the external layout at position "index" in the
   * external layout list
   */
  const ExternalLayout& GetExternalLayout(std::size_t index) const;

  /**
   * Return the position of the external layout called "name" in the external
   * layout list
   */
  std::size_t GetExternalLayoutPosition(const gd::String& name) const;

  /**
   * Change the position of the specified external layout.
   */
  void MoveExternalLayout(std::size_t oldIndex, std::size_t newIndex);

  /**
   * \brief Swap the specified external layouts.
   *
   * Do nothing if indexes are not correct.
   */
  void SwapExternalLayouts(std::size_t first, std::size_t second);

  /**
   * Return the number of external layout.
   */
  std::size_t GetExternalLayoutsCount() const;

  /**
   * \brief Adds a new empty external layout called "name" at the specified
   * position in the layout list.
   */
  gd::ExternalLayout& InsertNewExternalLayout(const gd::String& name,
                                              std::size_t position);

  /**
   * \brief Adds a new external layout constructed from the layout passed as
   * parameter.
   *
   * \note No pointer or reference must be kept on the external
   * layout passed as parameter.
   *
   * \param externalLayout The external layout that
   * must be copied and inserted into the projects
   * \param position Insertion position. Even if the position is invalid, the
   * external layout must be inserted at the end of the external layout list.
   */
  gd::ExternalLayout& InsertExternalLayout(const ExternalLayout& externalLayout,
                                           std::size_t position);

  /**
   * \brief Delete external layout named "name".
   */
  void RemoveExternalLayout(const gd::String& name);

  /**
   * \brief Return the root folder used to organize the external layouts in
   * folders.
   */
  gd::ExternalLayoutFolderOrExternalLayout& GetExternalLayoutsRootFolder() {
    return *externalLayoutsRootFolder;
  }

  /**
   * Set the first layout of the project.
   */
  void SetFirstLayout(const gd::String& name) { firstLayout = name; }

  /**
   * Get the first layout of the project.
   */
  const gd::String& GetFirstLayout() { return firstLayout; }

  /**
   * Set the layout used by the IDE to start all previews.
   * An empty string means there is no preview override.
   */
  void SetPreviewLayout(const gd::String& name) { previewLayout = name; }

  /**
   * Get the layout used by the IDE to start all previews.
   * Returns an empty string if there is no preview override.
   */
  const gd::String& GetPreviewLayout() const { return previewLayout; }

  ///@}

  /** \name Events functions extensions management
   */
  ///@{
  /**
   * \brief  Check if events functions extension called "name" exists.
   */
  bool HasEventsFunctionsExtensionNamed(const gd::String& name) const;

  /**
   * \brief Return a reference to the events functions extension called "name".
   */
  EventsFunctionsExtension& GetEventsFunctionsExtension(const gd::String& name);

  /**
   * \brief Return a reference to the events functions extension called "name".
   */
  const EventsFunctionsExtension& GetEventsFunctionsExtension(
      const gd::String& name) const;

  /**
   * \brief Return a reference to the events functions extension at position
   * "index" in the list
   */
  EventsFunctionsExtension& GetEventsFunctionsExtension(std::size_t index);

  /**
   * \brief Return a reference to the events functions extension at position
   * "index" in the list
   */
  const EventsFunctionsExtension& GetEventsFunctionsExtension(
      std::size_t index) const;

  /**
   * \brief Return the position of the events functions extension called "name"
   * in the list.
   */
  std::size_t GetEventsFunctionsExtensionPosition(const gd::String& name) const;

  /**
   * Change the position of the specified events function extension.
   */
  void MoveEventsFunctionsExtension(std::size_t oldIndex, std::size_t newIndex);

  /**
   * \brief Swap the specified events functions extensions.
   *
   * Do nothing if indexes are not correct.
   */
  void SwapEventsFunctionsExtensions(std::size_t first, std::size_t second);

  /**
   * \brief Returns the number of events functions extension.
   */
  std::size_t GetEventsFunctionsExtensionsCount() const;

  /**
   * \brief Adds a new empty events functions extension called "name" at the
   * specified position in the list.
   */
  gd::EventsFunctionsExtension& InsertNewEventsFunctionsExtension(
      const gd::String& name, std::size_t position);

  /**
   * \brief Adds an events functions extension to the list.
   *
   * \note A copy of it is stored in the project (and returned).
   * \return The newly stored events functions extension (a copy of the one
   * passed as parameter).
   */
  gd::EventsFunctionsExtension& InsertEventsFunctionsExtension(
      const EventsFunctionsExtension& eventsFunctionExtension,
      std::size_t position);

  /**
   * \brief Unserialize and insert in the project the extensions.
   *
   * Unserialization is done in two passe to allow dependencies between extensions.
   *
   * \note If an extension with the same name already exists, it will be overwritten.
   */
  void UnserializeAndInsertExtensionsFrom(
      const gd::SerializerElement& eventsFunctionsExtensionsElement);

  /**
   * \brief Delete the events functions extension named "name".
   */
  void RemoveEventsFunctionsExtension(const gd::String& name);

  /**
   * \brief Remove all the events functions extensions.
   */
  void ClearEventsFunctionsExtensions();

  /**
   * \brief Return the root folder used to organize the events functions
   * extensions in folders.
   */
  gd::ExtensionFolderOrExtension& GetEventsFunctionsExtensionsRootFolder() {
    return *eventsFunctionsExtensionsRootFolder;
  }

  /**
   * \brief Return the root folder used to organize the events functions
   * extensions in folders.
   */
  const gd::ExtensionFolderOrExtension& GetEventsFunctionsExtensionsRootFolder()
      const {
    return *eventsFunctionsExtensionsRootFolder;
  }

  /**
   * \brief Add, at the root of the extensions folder structure, the default
   * folders ("GDevelop Store" for the extensions coming from the extension store,
   * "Custom" for the others) if they don't exist, then move into them the
   * extensions that are at the root.
   *
   * \note This is done when loading a project saved without extensions
   * folders, and when creating a new project. Users are then free to rename,
   * delete or add folders.
   */
  void AddDefaultEventsFunctionsExtensionsFolders();

  /**
   * \brief Move the extension with the given name into its default folder
   * ("GDevelop Store" or "Custom", according to its origin), only if it's at the
   * root of the extensions folder structure and if this default folder still
   * exists at the root.
   */
  void MoveEventsFunctionsExtensionToDefaultFolder(const gd::String& name);

  /**
   * \brief  Check if events based object with a given type exists.
   */
  bool HasEventsBasedObject(const gd::String& type) const;

  /**
   * \brief Return the events based object with a given type.
   */
  gd::EventsBasedObject& GetEventsBasedObject(const gd::String& type);

  /**
   * \brief Return the events based object with a given type.
   */
  const gd::EventsBasedObject& GetEventsBasedObject(
      const gd::String& type) const;

  /**
   * \brief  Check if events based behavior with a given type exists.
   */
  bool HasEventsBasedBehavior(const gd::String& type) const;

  /**
   * \brief Return the events based behavior with a given type.
   */
  gd::EventsBasedBehavior& GetEventsBasedBehavior(const gd::String& type);

  /**
   * \brief Return the events based behavior with a given type.
   */
  const gd::EventsBasedBehavior& GetEventsBasedBehavior(
      const gd::String& type) const;

  ///@}

  /** \name Resources management
   * Members functions related to resources management.
   */
  ///@{
  /**
   * \brief Provide access to the ResourcesContainer member containing the list of
   * the resources.
   */
  const ResourcesContainer& GetResourcesManager() const {
    return resourcesContainer;
  }

  /**
   * \brief Provide access to the ResourcesContainer member containing the list of
   * the resources.
   */
  ResourcesContainer& GetResourcesManager() { return resourcesContainer; }

  /**
   * Set when the scenes must preload their resources: `at-startup` (default),
   * `never`.
   */
  void SetSceneResourcesPreloading(gd::String sceneResourcesPreloading_) {
    sceneResourcesPreloading = sceneResourcesPreloading_;
  }

  /**
   * Get when the scenes must preload their resources: `at-startup` (default),
   * `never`.
   */
  const gd::String& GetSceneResourcesPreloading() const {
    return sceneResourcesPreloading;
  }

  /**
   * Set when the scenes must unload their resources: `at-scene-exit`, `never`
   * (default).
   */
  void SetSceneResourcesUnloading(gd::String sceneResourcesUnloading_) {
    sceneResourcesUnloading = sceneResourcesUnloading_;
  }

  /**
   * Get when the scenes must unload their resources: `at-scene-exit`, `never`
   * (default).
   */
  const gd::String& GetSceneResourcesUnloading() const {
    return sceneResourcesUnloading;
  }
  ///@}

  /** \name Variable management
   * Members functions related to global variables management.
   */
  ///@{

  /**
   * Provide access to the gd::VariablesContainer member containing the global
   * variables
   */
  inline const gd::VariablesContainer& GetVariables() const {
    return variables;
  }

  /**
   * Provide access to the gd::VariablesContainer member containing the global
   * variables
   */
  inline gd::VariablesContainer& GetVariables() { return variables; }

  ///@}

  /** \name Global objects
   */
  ///@{
  /**
   * \brief return the objects of the project.
   */
  gd::ObjectsContainer& GetObjects() { return objectsContainer; }

  /**
   * \brief Return the objects of the project.
   */
  const gd::ObjectsContainer& GetObjects() const { return objectsContainer; }
  ///@}

  /** \name Identifier names
   */
  ///@{

  /**
   * Return true if \a name is valid (can be used safely for an object,
   * behavior, events function name, etc...).
   */
  static bool IsNameSafe(const gd::String& name);

  /**
   * Return a name, based on the one passed in parameter, that can be safely
   * used for an object, behavior, events function name, etc...
   */
  static gd::String GetSafeName(const gd::String& name);
  ///@}

  gd::WholeProjectDiagnosticReport& GetWholeProjectDiagnosticReport() {
    return wholeProjectDiagnosticReport;
  }

 private:
  /**
   * Initialize from another game. Used by copy-ctor and assign-op.
   * Don't forget to update me if members were changed!
   */
  void Init(const gd::Project& project);

  /**
   * Create an object configuration of the given type.
   *
   * \param type The type of the object
   */
  std::unique_ptr<gd::ObjectConfiguration> CreateObjectConfiguration(
      const gd::String& type) const;

  gd::MemoryTracked _memoryTracked{this, "Project"};

  gd::String name;         ///< Game name
  gd::String description;  ///< Game description
  gd::String version;      ///< Game version number (used for some exports)
  unsigned int windowWidth = 0;   ///< Window default width
  unsigned int windowHeight = 0;  ///< Window default height
  int maxFPS = 0;           ///< Maximum Frame Per Seconds, -1 for unlimited
  unsigned int minFPS = 0;  ///< Minimum Frame Per Seconds ( slow down game if
                            ///< FPS are below this number )
  bool verticalSync =
      false;  ///< If true, must activate vertical synchronization.
  gd::String scaleMode;
  bool pixelsRounding = false;  ///< If true, the rendering should stop pixel
                                ///< interpolation of rendered objects.
  bool adaptGameResolutionAtRuntime =
      true;  ///< Should the game resolution be adapted
             ///< to the window size at runtime
  gd::String
      sizeOnStartupMode;  ///< How to adapt the game size to the screen. Can be
                          ///< "adaptWidth", "adaptHeight" or empty
  bool startDesktopAppInFullscreen =
      false;  ///< If true, the desktop app opens in fullscreen.
  gd::String antialiasingMode;
  bool isAntialisingEnabledOnMobile = false;
  gd::String projectUuid;  ///< UUID useful to identify the game in online
                           ///< services or database that would require it.
  bool areMetricsEnabled = true;  ///< If false, the game sends no metrics
                                  ///< until an event enables them.
  bool isStorageSharedWithOtherGames =
      false;  ///< If true, the keys of the stored values don't contain the id
              ///< of the game.
  bool areCloudSavesEnabled = false;  ///< If true, what the game saves on the
                                      ///< device is also saved online.
  gd::String deviceOnlyStorageNames;  ///< Names, separated by commas, of the
                                      ///< storages never saved online.
  bool useDeprecatedZeroAsDefaultZOrder =
      false;  ///< If true, objects created from
              ///< events will have 0 as Z order,
              ///< instead of the highest Z order
              ///< found on the layer at the scene
              ///< startup.
  bool useDeprecatedZeroAsDefaultStringVariable =
      false;  ///< If true, string variables with
              ///< no stored value default to "0"
              ///< at runtime (behavior before
              ///< 5.6.267).
  std::vector<std::unique_ptr<gd::Layout> > scenes;  ///< List of all scenes
  std::unique_ptr<gd::LayoutFolderOrLayout>
      layoutsRootFolder;  ///< Folder structure used to organize the scenes.
  gd::VariablesContainer variables;  ///< Initial global variables
  gd::ObjectsContainer objectsContainer;
  std::vector<std::unique_ptr<gd::ExternalLayout> >
      externalLayouts;  ///< List of all externals layouts
  std::unique_ptr<gd::ExternalLayoutFolderOrExternalLayout>
      externalLayoutsRootFolder;  ///< Folder structure used to organize the
                                  ///< external layouts.
  std::vector<std::unique_ptr<gd::EventsFunctionsExtension> >
      eventsFunctionsExtensions;
  std::unique_ptr<gd::ExtensionFolderOrExtension>
      eventsFunctionsExtensionsRootFolder;  ///< Folder structure used to
                                            ///< organize the extensions.
  gd::ResourcesContainer
      resourcesContainer;  ///< Contains all resources used by the project
  std::vector<gd::Platform*>
      platforms;  ///< Pointers to the platforms this project supports.
  gd::String firstLayout;
  gd::String previewLayout;  ///< Editor-only: layout used by the IDE to start
                             ///< all previews. Empty if not set.
  gd::String author;        ///< Game author name, for publishing purpose.
  std::vector<gd::String>
      authorIds;  ///< Game author ids, from GDevelop users DB.
  std::vector<gd::String>
      authorUsernames;  ///< Game author usernames, from GDevelop users DB.
  std::vector<gd::String> categories;  ///< Game categories
  bool isPlayableWithKeyboard =
      false;  ///< The project is playable with a keyboard.
  bool isPlayableWithGamepad =
      false;  ///< The project is playable with a gamepad.
  bool isPlayableWithMobile = false;  ///< The project is playable on a mobile.
  gd::String packageName;             ///< Game package name
  gd::String templateSlug;  ///< The slug of the template from which the game is
                            ///< created.
  gd::String orientation;   ///< Lock game orientation (on mobile devices).
                            ///< "default", "landscape" or "portrait".
  bool folderProject =
      false;  ///< True if folder project, false if single file project.
  gd::String
      projectFile;  ///< Path to the project file - when editing a local file.
  gd::String latestCompilationDirectory;
  gd::Platform* currentPlatform =
      nullptr;  ///< The platform being used to edit the project.
  gd::PlatformSpecificAssets platformSpecificAssets;
  gd::LoadingScreen loadingScreen;
  gd::Watermark watermark;
  std::vector<std::unique_ptr<gd::ExternalEvents> >
      externalEvents;  ///< List of all externals events
  std::unique_ptr<gd::ExternalEventsFolderOrExternalEvents>
      externalEventsRootFolder;  ///< Folder structure used to organize the
                                 ///< external events.
  gd::TestsContainer tests;  ///< The tests of the project.
  gd::NamedEasingsContainer namedEasings;
  ExtensionProperties
      extensionProperties;  ///< The properties of the extensions.
  gd::WholeProjectDiagnosticReport wholeProjectDiagnosticReport;
  gd::String sceneResourcesPreloading;  ///< `at-startup` or `never`
                                        ///< (default: `at-startup`).
  gd::String sceneResourcesUnloading;   ///< `at-scene-exit` or `never`
                                        ///< (default: `never`).
  mutable unsigned int gdMajorVersion =
      0;  ///< The GD major version used the last
          ///< time the project was saved.
  mutable unsigned int gdMinorVersion =
      0;  ///< The GD minor version used the last
          ///< time the project was saved.
  mutable unsigned int gdBuildVersion =
      0;  ///< The GD build version used the last
          ///< time the project was saved.
  gd::String initialGDVersion; ///< The GD version used to create the project.
  bool areEffectsHiddenInEditor =
      false; ///< When false effects are not shown and a default light is used
             ///< for 3D layers.
};

}  // namespace gd
