namespace gdjs {
  const logger = new gdjs.Logger('Hot reloader');

  /**
   * @category Debugging > Hot reloader
   */
  export type HotReloaderLog = {
    message: string;
    kind: 'fatal' | 'error' | 'warning' | 'info';
  };

  /**
   * @category Debugging > Hot reloader
   */
  export type ChangedRuntimeBehavior = {
    oldBehaviorConstructor: Function;
    newBehaviorConstructor: Function;
    behaviorTypeName: string;
  };

  /** Each hot-reload has a unique ID to ease the debugging/reading logs. */
  let nextHotReloadId = 1;

  /**
   * Libraries, and the files initializing their WebAssembly module, that must
   * not run again. A script file is loaded again when it is added back to the
   * game, for example when a behavior is removed from the last object using
   * it, then added again or the removal is undone.
   */
  const scriptFilesLoadedOnlyOnce = [
    // Running these again would create a second physics or navigation library,
    // while the worlds and navigation meshes already created use the first one.
    'PhysicsBehavior/box2djs/box2d.js',
    'Physics2Behavior/Box2D_v2.3.1_min.wasm.js',
    'Physics3DBehavior/Physics3DRuntimeBehavior.js',
    'NavMeshPathfinding/A_recast-navigation-generators.js',
    'NavMeshPathfinding/NavMeshCharacterRuntimeBehavior.js',
    // Running it again would reset the Recast module set by
    // NavMeshCharacterRuntimeBehavior.js, which doesn't run again.
    'NavMeshPathfinding/NavMeshTileBuilder.js',
    // Running these again would register their PixiJS extensions twice.
    'TileMap/pixi-tilemap/dist/pixi-tilemap.umd.js',
    'Spine/spine-pixi-v7/A_spine-pixi-v7-pre.js',
    'Spine/spine-pixi-v7/B_spine-pixi-v7.js',
    'Spine/spine-pixi-v7/C_spine-pixi-v7-post.js',
    // Running these again would replace the global object of the library.
    'Firebase/A_firebasejs/A_firebase-base.js',
    'Firebase/A_firebasejs/B_firebase-analytics.js',
    'Firebase/A_firebasejs/B_firebase-auth.js',
    'Firebase/A_firebasejs/B_firebase-database.js',
    'Firebase/A_firebasejs/B_firebase-firestore.js',
    'Firebase/A_firebasejs/B_firebase-functions.js',
    'Firebase/A_firebasejs/B_firebase-messaging.js',
    'Firebase/A_firebasejs/B_firebase-performance.js',
    'Firebase/A_firebasejs/B_firebase-remote-config.js',
    'Firebase/A_firebasejs/B_firebase-storage.js',
    'SpatialSound/howler.spatial.min.js',
    'Multiplayer/peer.js',
    'P2P/A_peer.js',
    'Leaderboards/sha256.js',
    'Shopify/shopify-buy.umd.polyfilled.min.js',
    'BBText/pixi-multistyle-text/dist/pixi-multistyle-text.umd.js',
    'DialogueTree/bondage.js/dist/bondage.min.js',
    'ParticleSystem/pixi-particles-pixi-renderer.min.js',
    'TileMap/pako/dist/pako.min.js',
  ];

  type HotReloadOptions = {
    shouldReloadResources: boolean;
    projectData: ProjectData;
    runtimeGameOptions: RuntimeGameOptions;
  };

  const cloneHotReloadOptions = (
    options: HotReloadOptions
  ): HotReloadOptions => {
    return JSON.parse(JSON.stringify(options));
  };

  const getOptionsLogString = (options: HotReloadOptions): string => {
    return JSON.stringify({
      shouldReloadResources: options.shouldReloadResources,
      shouldReloadLibraries: options.runtimeGameOptions.shouldReloadLibraries,
      shouldGenerateScenesEventsCode:
        options.runtimeGameOptions.shouldGenerateScenesEventsCode,
      newScriptFilesCount: options.runtimeGameOptions.scriptFiles?.length,
    });
  };

  function findByName<T>(
    array: Array<T & { name: string }>,
    name: string
  ): (T & { name: string }) | undefined {
    return array.find((element) => element.name === name);
  }

  /**
   * Reload scripts/data of an exported game and applies the changes
   * to the running runtime game.
   * @category Debugging > Hot reloader
   */
  export class HotReloader {
    _runtimeGame: gdjs.RuntimeGame;
    _reloadedScriptElement: Record<string, HTMLScriptElement> = {};
    _logs: HotReloaderLog[] = [];
    _alreadyLoadedScriptFiles: Record<string, boolean> = {};
    _existingScriptFiles: RuntimeGameOptionsScriptFile[] | null = null;
    _isHotReloadingSince: number | null = null;

    _hotReloadsQueue: Array<{
      hotReloadId: number;
      onDone: (logs: HotReloaderLog[]) => void;
      options: HotReloadOptions;
    }> = [];
    _onIdleCallbacks: Array<() => void> = [];

    /**
     * @param runtimeGame - The `gdjs.RuntimeGame` to be hot-reloaded.
     */
    constructor(runtimeGame: gdjs.RuntimeGame) {
      this._runtimeGame = runtimeGame;

      // Remember the script files that were loaded when the game was started.
      if (this._runtimeGame._options.scriptFiles) {
        this._existingScriptFiles = this._runtimeGame._options.scriptFiles;
      }
    }

    static indexByPersistentUuid<
      ObjectWithPersistentId extends { persistentUuid: string | null },
    >(
      objectsWithPersistentId: ObjectWithPersistentId[]
    ): Map<string, ObjectWithPersistentId> {
      return objectsWithPersistentId.reduce(function (objectsMap, object) {
        if (object.persistentUuid) {
          objectsMap.set(object.persistentUuid, object);
        }
        return objectsMap;
      }, new Map<string, ObjectWithPersistentId>());
    }

    static indexByName<E extends { name: string | null }>(
      objectsWithName: E[]
    ): Map<string, E> {
      return objectsWithName.reduce(function (objectsMap, object) {
        if (object.name) {
          objectsMap.set(object.name, object);
        }
        return objectsMap;
      }, new Map<string, E>());
    }

    _canReloadScriptFile(srcFilename: string): boolean {
      function endsWith(str: string, suffix: string): boolean {
        const suffixPosition = str.indexOf(suffix);
        return (
          suffixPosition !== -1 && suffixPosition === str.length - suffix.length
        );
      }

      // Never reload .h script files, as they are leaking by mistake from C++ extensions.
      if (endsWith(srcFilename, '.h')) {
        return false;
      }

      // Make sure some files are loaded only once.
      if (
        this._alreadyLoadedScriptFiles[srcFilename] &&
        scriptFilesLoadedOnlyOnce.some((scriptFile) =>
          endsWith(srcFilename, scriptFile)
        )
      ) {
        return false;
      }
      return true;
    }

    _reloadScript(srcFilename: string): Promise<void> {
      function endsWith(str: string, suffix: string): boolean {
        const suffixPosition = str.indexOf(suffix);
        return (
          suffixPosition !== -1 && suffixPosition === str.length - suffix.length
        );
      }
      if (!this._canReloadScriptFile(srcFilename)) {
        this._logs.push({
          kind: 'info',
          message:
            'Not reloading ' +
            srcFilename +
            ' as it is blocked for hot-reloading.',
        });
        return Promise.resolve();
      }
      const head = document.getElementsByTagName('head')[0];
      if (!head) {
        return Promise.reject(
          new Error('No head element found, are you in a navigator?')
        );
      }
      return new Promise((resolve, reject) => {
        const existingScriptElement = this._reloadedScriptElement[srcFilename];
        if (existingScriptElement) {
          head.removeChild(existingScriptElement);
        } else {
          // Check if there is an existing scriptElement in head
          const headScriptElements = head.getElementsByTagName('script');
          for (let i = 0; i < headScriptElements.length; ++i) {
            const scriptElement = headScriptElements[i];
            if (endsWith(scriptElement.src, srcFilename)) {
              head.removeChild(scriptElement);
            }
          }
        }
        const reloadedScriptElement = document.createElement('script');
        const querySeparator = srcFilename.includes('?') ? '&' : '?';
        reloadedScriptElement.src =
          srcFilename + querySeparator + 'timestamp=' + Date.now();
        // Scripts added together (like a library, then the behavior using it)
        // must run in the order they are inserted, like the scripts of index.html.
        reloadedScriptElement.async = false;
        // Like the scripts of index.html: without it, a script from another
        // origin (like the runtime of the browser previews) has an
        // "about:blank" base URL, so its relative dynamic imports
        // (like the Jolt physics library) can't be resolved.
        reloadedScriptElement.crossOrigin = 'anonymous';
        reloadedScriptElement.onload = () => {
          resolve();
        };
        reloadedScriptElement.onerror = (event) => {
          reject(event);
        };
        head.appendChild(reloadedScriptElement);
        this._reloadedScriptElement[srcFilename] = reloadedScriptElement;
      });
    }

    /**
     * Trigger a hot-reload of the game.
     * The hot-reload is added to a queue and processed in order.
     *
     * This allows the editor to trigger multiple hot-reloads in a row (even if
     * it's sub-optimal) and not miss any (one could for example be reloading libraries
     * or code, while other are just reloading resources).
     */
    /**
     * Call `callback` once the hot-reloads in progress or queued are done
     * (right away if there are none).
     */
    onceIdle(callback: () => void): void {
      if (!this._isHotReloadingSince && this._hotReloadsQueue.length === 0) {
        callback();
        return;
      }
      this._onIdleCallbacks.push(callback);
    }

    async hotReload(options: HotReloadOptions): Promise<HotReloaderLog[]> {
      return new Promise((resolve) => {
        const hotReloadId = nextHotReloadId++;

        this._hotReloadsQueue.push({
          hotReloadId,
          onDone: resolve,
          // Clone the options to avoid any mutation while
          // waiting for the hot-reload to be processed.
          options: cloneHotReloadOptions(options),
        });

        if (this._hotReloadsQueue.length > 1) {
          logger.info(
            `Hot reload #${hotReloadId} added to queue. Options are: ${getOptionsLogString(options)}.`
          );
        }

        this._processHotReloadsQueue();
      });
    }

    private async _processHotReloadsQueue(): Promise<void> {
      // Don't do anything if a hot-reload is already in progress:
      // it will be processed later (see the end).
      if (this._isHotReloadingSince || this._hotReloadsQueue.length === 0) {
        return;
      }

      // Mark the hot reload as started (so no other hot-reload is started).
      this._isHotReloadingSince = Date.now();

      const { options, onDone, hotReloadId } = this._hotReloadsQueue.shift()!;
      const {
        shouldReloadResources,
        projectData: newProjectData,
        runtimeGameOptions: newRuntimeGameOptions,
      } = options;

      logger.info(
        `Hot reload #${hotReloadId} started. Options are: ${getOptionsLogString(options)}.`
      );

      const wasPaused = this._runtimeGame.isPaused();
      this._runtimeGame.pause(true);
      this._logs = [];

      // Save old data of the project, to be used to compute
      // the difference between the old and new project data:
      const oldProjectData: ProjectData = gdjs.projectData;
      gdjs.projectData = newProjectData;

      (this._existingScriptFiles || []).forEach((scriptFile) => {
        this._alreadyLoadedScriptFiles[scriptFile.path] = true;
      });

      gdjs.runtimeGameOptions = newRuntimeGameOptions;

      const oldBehaviorConstructors: { [key: string]: Function } = {};
      for (let behaviorTypeName in gdjs.behaviorsTypes.items) {
        oldBehaviorConstructors[behaviorTypeName] =
          gdjs.behaviorsTypes.items[behaviorTypeName];
      }

      if (gdjs.inAppTutorialMessage) {
        gdjs.inAppTutorialMessage.displayInAppTutorialMessage(
          this._runtimeGame,
          newRuntimeGameOptions.inAppTutorialMessageInPreview,
          newRuntimeGameOptions.inAppTutorialMessagePositionInPreview || ''
        );
      }

      const newScriptFiles = newRuntimeGameOptions.scriptFiles;
      const shouldGenerateScenesEventsCode =
        !!newRuntimeGameOptions.shouldGenerateScenesEventsCode;
      const shouldReloadLibraries =
        !!newRuntimeGameOptions.shouldReloadLibraries;

      // Reload the changed scripts, which will have the side effects of re-running
      // the new scripts, potentially replacing the code of the free functions from
      // extensions (which is fine) and registering updated behaviors (which will
      // need to be re-instantiated in runtime objects).
      try {
        if (shouldReloadLibraries) {
          await this.reloadScriptFiles(
            newProjectData,
            this._existingScriptFiles,
            newScriptFiles,
            shouldGenerateScenesEventsCode
          );
          // A library added by these scripts (like Box2D, Jolt or Recast) can
          // only be used once its WebAssembly module is loaded.
          await gdjs.getAllAsynchronouslyLoadingLibraryPromise();
          this._runtimeGame
            .getRenderer()
            .createRendererPluginsRegisteredAfterCreation();
        }
        const newRuntimeGameStatus =
          newRuntimeGameOptions.initialRuntimeGameStatus;
        if (
          newRuntimeGameStatus &&
          newRuntimeGameStatus.editorId &&
          newRuntimeGameStatus.isInGameEdition
        ) {
          if (shouldReloadResources) {
            // The editor goes on running while the resources are loaded again:
            // its scene can't use the unloaded textures meanwhile.
            const inGameEditor = this._runtimeGame.getInGameEditor();
            if (inGameEditor) {
              inGameEditor.unloadCurrentScene();
            }
            // Unloading all resources will force them to be loaded again,
            // which is sufficient for ensuring they are up-to-date as
            // resources will be loaded with a 'cache bursting' parameter.
            this._runtimeGame._resourcesLoader.unloadAllResources();
          }
          this._runtimeGame._resourcesLoader.registerOptionalManagersForHotReload();
          // The editor don't need to hot-reload the current scene because the
          // editor always stays in the initial state.
          this._runtimeGame.setProjectData(newProjectData);
          // The `onFirstSceneLoaded` functions of extensions run when the scene
          // is loaded, and read the global variables of their extension, which
          // may have just been added to the project.
          this._hotReloadExtensionsGlobalVariables(
            oldProjectData,
            newProjectData,
            this._runtimeGame
          );
          await this._runtimeGame.loadFirstAssetsAndStartBackgroundLoading(
            newRuntimeGameStatus.sceneName || newProjectData.firstLayout,
            () => {}
          );
          const inGameEditor = this._runtimeGame.getInGameEditor();
          if (inGameEditor) {
            inGameEditor.onProjectDataChange(newProjectData);
            // The status leaves out the fields that are not set: they are
            // null for the in-game editor, as when the game starts.
            await inGameEditor.switchToSceneOrVariant(
              newRuntimeGameStatus.editorId || null,
              newRuntimeGameStatus.sceneName,
              newRuntimeGameStatus.injectedExternalLayoutName || null,
              newRuntimeGameStatus.eventsBasedObjectType || null,
              newRuntimeGameStatus.eventsBasedObjectVariantName || null,
              newRuntimeGameStatus.editorCamera || null
            );
          }
        } else {
          const changedRuntimeBehaviors = this._computeChangedRuntimeBehaviors(
            oldBehaviorConstructors,
            gdjs.behaviorsTypes.items
          );
          await this._hotReloadRuntimeGame(
            oldProjectData,
            newProjectData,
            changedRuntimeBehaviors,
            this._runtimeGame
          );
        }
      } catch (e) {
        const errorTarget = (e as ErrorEvent).target;
        if (errorTarget instanceof HTMLScriptElement) {
          this._logs.push({
            kind: 'fatal',
            message: 'Unable to reload script: ' + errorTarget.src,
          });
        } else {
          const error = e as Error;
          this._logs.push({
            kind: 'fatal',
            message:
              'Unexpected error happened while hot-reloading: ' +
              error.message +
              '\n' +
              error.stack,
          });
        }
      }

      // Remember the script files that were loaded for the game now that
      // the hot-reload is finished. This will allow a next hot-reload to
      // reload the scripts files that have been added or changed.
      // Note that some hot-reload options do not have any "scriptFiles", in which
      // case the game script files have not changed.
      if (newRuntimeGameOptions.scriptFiles) {
        this._existingScriptFiles = newRuntimeGameOptions.scriptFiles;
      }

      logger.info(
        `Hot reload #${hotReloadId} finished in ${Math.ceil(Date.now() - this._isHotReloadingSince)}ms with logs:\n${
          this._logs.length > 0
            ? this._logs.map((log) => '\n' + log.kind + ': ' + log.message)
            : '(no logs)'
        }`
      );
      this._isHotReloadingSince = null;
      this._runtimeGame.pause(wasPaused);
      onDone(this._logs);

      if (this._hotReloadsQueue.length > 0) {
        logger.info(
          `Still ${this._hotReloadsQueue.length} hot-reloads in queue. Starting the next one...`
        );
        this._processHotReloadsQueue();
      } else {
        const onIdleCallbacks = this._onIdleCallbacks;
        this._onIdleCallbacks = [];
        for (const onIdleCallback of onIdleCallbacks) onIdleCallback();
      }
    }

    _computeChangedRuntimeBehaviors(
      oldBehaviorConstructors: Record<string, Function>,
      newBehaviorConstructors: Record<string, Function>
    ): ChangedRuntimeBehavior[] {
      const changedRuntimeBehaviors: ChangedRuntimeBehavior[] = [];
      for (let behaviorTypeName in oldBehaviorConstructors) {
        const oldBehaviorConstructor =
          oldBehaviorConstructors[behaviorTypeName];
        const newBehaviorConstructor =
          newBehaviorConstructors[behaviorTypeName];
        if (!newBehaviorConstructor) {
          this._logs.push({
            kind: 'warning',
            message:
              'Behavior with type ' +
              behaviorTypeName +
              ' was removed from the registered behaviors in gdjs.',
          });
        } else {
          if (oldBehaviorConstructor !== newBehaviorConstructor) {
            this._logs.push({
              kind: 'info',
              message:
                'Behavior with type ' +
                behaviorTypeName +
                ' was changed, and will be re-instantiated in gdjs.RuntimeObjects using it.',
            });
            changedRuntimeBehaviors.push({
              oldBehaviorConstructor,
              newBehaviorConstructor,
              behaviorTypeName,
            });
          }
        }
      }
      return changedRuntimeBehaviors;
    }

    reloadScriptFiles(
      newProjectData: ProjectData,
      oldScriptFiles: RuntimeGameOptionsScriptFile[] | null,
      newScriptFiles: RuntimeGameOptionsScriptFile[] | undefined,
      shouldGenerateScenesEventsCode: boolean
    ): Promise<void[]> {
      const reloadPromises: Array<Promise<void>> = [];

      // Reload events, only if they were exported.
      if (shouldGenerateScenesEventsCode) {
        newProjectData.layouts.forEach((_layoutData, index) => {
          reloadPromises.push(this._reloadScript('code' + index + '.js'));
        });
      }

      if (!newScriptFiles) {
        // Script files were not exported for this hot-reload.
        // This means the hot-reload was just done for a new resource, object
        // or other thing not reload to code generation. Just do nothing.
        logger.info(
          'Script files were not exported (previously or now for this hot-reload).'
        );
      } else if (!oldScriptFiles) {
        // Script files are not available. This is suspicious as we should always
        // have them stored.
        logger.error(
          'Existing script files are not available for the hot-reload. No new or modified script will be hot-reloaded.'
        );

        // TODO: Consider if this should be communicated as an error or fatal error.
      } else {
        for (let i = 0; i < newScriptFiles.length; ++i) {
          const newScriptFile = newScriptFiles[i];
          const oldScriptFile = oldScriptFiles.filter(
            (scriptFile) => scriptFile.path === newScriptFile.path
          )[0];
          if (!oldScriptFile) {
            // Script file added
            this._logs.push({
              kind: 'info',
              message:
                'Loading ' +
                newScriptFile.path +
                ' as it was added to the list of scripts.',
            });
            reloadPromises.push(this._reloadScript(newScriptFile.path));
          } else {
            // Script file changed, which can be the case for extensions created
            // from the editor, containing free functions or behaviors.
            if (newScriptFile.hash !== oldScriptFile.hash) {
              this._logs.push({
                kind: 'info',
                message:
                  'Reloading ' +
                  newScriptFile.path +
                  ' because it was changed.',
              });
              reloadPromises.push(this._reloadScript(newScriptFile.path));
            }
          }
        }
        for (let i = 0; i < oldScriptFiles.length; ++i) {
          const oldScriptFile = oldScriptFiles[i];
          const newScriptFile = newScriptFiles.filter(
            (scriptFile) => scriptFile.path === oldScriptFile.path
          )[0];

          // A file may be removed because of a partial preview.
          if (!newScriptFile && !shouldGenerateScenesEventsCode) {
            this._logs.push({
              kind: 'warning',
              message:
                'Script file ' + oldScriptFile.path + ' was removed. Ignoring.',
            });
          }
        }
      }
      return Promise.all(reloadPromises);
    }

    _hotReloadExtensionsGlobalVariables(
      oldProjectData: ProjectData,
      newProjectData: ProjectData,
      runtimeGame: gdjs.RuntimeGame
    ): void {
      for (const newExtensionData of newProjectData.eventsFunctionsExtensions) {
        const oldExtensionData = oldProjectData.eventsFunctionsExtensions.find(
          (oldExtensionData) => oldExtensionData.name === newExtensionData.name
        );

        const oldGlobalVariables = oldExtensionData
          ? oldExtensionData.globalVariables
          : [];
        const newGlobalVariables = newExtensionData.globalVariables;

        if (oldGlobalVariables.length > 0 || newGlobalVariables.length > 0) {
          const currentVariables = runtimeGame.getVariablesForExtension(
            newExtensionData.name
          );
          if (currentVariables) {
            this._hotReloadVariablesContainer(
              oldGlobalVariables,
              newGlobalVariables,
              currentVariables
            );
          } else {
            runtimeGame._variablesByExtensionName.set(
              newExtensionData.name,
              new gdjs.VariablesContainer(newGlobalVariables)
            );
          }
        }
      }
    }

    async _hotReloadRuntimeGame(
      oldProjectData: ProjectData,
      newProjectData: ProjectData,
      changedRuntimeBehaviors: ChangedRuntimeBehavior[],
      runtimeGame: gdjs.RuntimeGame
    ): Promise<void> {
      const sceneStack = runtimeGame.getSceneStack();
      const currentScene = sceneStack.getCurrentScene();
      if (!currentScene) {
        // It can't actually happen.
        this._logs.push({
          kind: 'error',
          message: "Can't hot-reload as no scene is opened.",
        });
        return;
      }
      // Update project data and re-load assets (sound/image/font/json managers
      // will take care of reloading only what is needed).
      runtimeGame.getResourceLoader().registerOptionalManagersForHotReload();
      runtimeGame.setProjectData(newProjectData);
      await runtimeGame.loadFirstAssetsAndStartBackgroundLoading(
        currentScene.getName(),
        () => {}
      );
      this._hotReloadVariablesContainer(
        oldProjectData.variables,
        newProjectData.variables,
        runtimeGame.getVariables()
      );

      this._hotReloadExtensionsGlobalVariables(
        oldProjectData,
        newProjectData,
        runtimeGame
      );

      const oldlayoutDataMap = HotReloader.indexByName(oldProjectData.layouts);
      const newlayoutDataMap = HotReloader.indexByName(newProjectData.layouts);

      // Reload runtime scenes
      sceneStack._stack.forEach((runtimeScene) => {
        const oldLayoutData = oldlayoutDataMap.get(runtimeScene.getName());
        const newLayoutData = newlayoutDataMap.get(runtimeScene.getName());
        if (oldLayoutData && newLayoutData) {
          this._hotReloadRuntimeScene(
            oldProjectData,
            newProjectData,
            oldLayoutData,
            newLayoutData,
            changedRuntimeBehaviors,
            runtimeScene
          );

          // Update extension's scene variables.
          for (const newExtensionData of newProjectData.eventsFunctionsExtensions) {
            const oldExtensionData =
              oldProjectData.eventsFunctionsExtensions.find(
                (oldExtensionData) =>
                  oldExtensionData.name === newExtensionData.name
              );

            const oldSceneVariables = oldExtensionData
              ? oldExtensionData.sceneVariables
              : [];
            const newSceneVariables = newExtensionData.sceneVariables;

            if (oldSceneVariables.length > 0 || newSceneVariables.length > 0) {
              const currentVariables = runtimeScene.getVariablesForExtension(
                newExtensionData.name
              );
              if (currentVariables) {
                this._hotReloadVariablesContainer(
                  oldSceneVariables,
                  newSceneVariables,
                  currentVariables
                );
              } else {
                runtimeScene._variablesByExtensionName.set(
                  newExtensionData.name,
                  new gdjs.VariablesContainer(newSceneVariables)
                );
              }
            }
          }
        } else {
          // A scene was removed. Not hot-reloading this.
          this._logs.push({
            kind: 'error',
            message:
              'Scene ' +
              (oldLayoutData && oldLayoutData.name) +
              ' was removed. A fresh preview should be launched.',
          });
        }
      });

      // Reload changes in external layouts
      newProjectData.externalLayouts.forEach((newExternalLayoutData) => {
        const oldExternalLayoutData = oldProjectData.externalLayouts.filter(
          (externalLayoutData) =>
            externalLayoutData.name === newExternalLayoutData.name
        )[0];
        if (
          oldExternalLayoutData &&
          // Check if there are actual changes, to avoid useless work trying to
          // hot-reload all the scenes.
          !HotReloader.deepEqual(oldExternalLayoutData, newExternalLayoutData)
        ) {
          const oldLayoutData = oldlayoutDataMap.get(
            oldExternalLayoutData.associatedLayout
          );
          const newLayoutData = newlayoutDataMap.get(
            newExternalLayoutData.associatedLayout
          );

          const oldObjectDataList =
            HotReloader.resolveCustomObjectConfigurations(
              oldProjectData,
              oldLayoutData
                ? [...oldProjectData.objects, ...oldLayoutData.objects]
                : oldProjectData.objects
            );
          const newObjectDataList =
            HotReloader.resolveCustomObjectConfigurations(
              newProjectData,
              newLayoutData
                ? [...newProjectData.objects, ...newLayoutData.objects]
                : newProjectData.objects
            );

          sceneStack._stack.forEach((runtimeScene) => {
            this._hotReloadRuntimeSceneInstances(
              oldProjectData,
              newProjectData,
              changedRuntimeBehaviors,
              oldObjectDataList,
              newObjectDataList,
              oldExternalLayoutData.instances,
              newExternalLayoutData.instances,
              runtimeScene
            );
          });
        }
      });
    }

    _hotReloadVariablesContainer(
      oldVariablesData: RootVariableData[],
      newVariablesData: RootVariableData[],
      variablesContainer: gdjs.VariablesContainer
    ): void {
      newVariablesData.forEach((newVariableData) => {
        const variableName = newVariableData.name;
        const oldVariableData = oldVariablesData.find(
          (variable) => variable.name === variableName
        );
        const variable = variablesContainer.get(newVariableData.name);

        if (!oldVariableData) {
          // New variable
          variablesContainer.add(
            variableName,
            new gdjs.Variable(newVariableData)
          );
        } else if (
          gdjs.Variable.isPrimitive(newVariableData.type || 'number') &&
          (oldVariableData.value !== newVariableData.value ||
            !gdjs.Variable.isPrimitive(oldVariableData.type || 'number'))
        ) {
          // Variable value was changed or was converted from
          // a structure to a variable with value.
          variablesContainer.remove(variableName);
          variablesContainer.add(
            variableName,
            new gdjs.Variable(newVariableData)
          );
        } else if (
          !gdjs.Variable.isPrimitive(newVariableData.type || 'number')
        ) {
          // Variable is a structure or array (or was converted from a primitive
          // to one of those).
          if (newVariableData.type === 'structure')
            this._hotReloadStructureVariable(
              //@ts-ignore If the type is structure, it is assured that the children have a name
              oldVariableData.children,
              newVariableData.children,
              variable
            );
          else {
            // Arrays cannot be hot reloaded.
            // As indices can change at runtime, and in the IDE, they can be desynchronized.
            // It will in that case mess up the whole array,
            // and there is no way to know if that was the case.
            //
            // We therefore just replace the old array with the new one.
            variablesContainer.remove(variableName);
            variablesContainer.add(
              variableName,
              new gdjs.Variable(newVariableData)
            );
          }
        }
      });
      oldVariablesData.forEach((oldVariableData) => {
        const newVariableData = newVariablesData.find(
          (variable) => variable.name === oldVariableData.name
        );

        if (!newVariableData) {
          // Variable was removed
          variablesContainer.remove(oldVariableData.name);
        }
      });
      variablesContainer.rebuildIndexFrom(newVariablesData);
    }

    _hotReloadStructureVariable(
      oldChildren: RootVariableData[],
      newChildren: RootVariableData[],
      variable: gdjs.Variable
    ): void {
      if (oldChildren) {
        oldChildren.forEach((oldChildVariableData) => {
          const newChildVariableData = newChildren.find(
            (childVariableData) =>
              childVariableData.name === oldChildVariableData.name
          );

          if (!newChildVariableData) {
            // Child variable was removed.
            variable.removeChild(oldChildVariableData.name);
          } else if (
            gdjs.Variable.isPrimitive(newChildVariableData.type || 'number') &&
            (oldChildVariableData.value !== newChildVariableData.value ||
              !gdjs.Variable.isPrimitive(oldChildVariableData.type || 'number'))
          ) {
            // The child variable value was changed or was converted from
            // structure to a variable with value.
            variable.addChild(
              newChildVariableData.name,
              new gdjs.Variable(newChildVariableData)
            );
          } else if (
            !gdjs.Variable.isPrimitive(newChildVariableData.type || 'number')
          ) {
            // Variable is a structure or array (or was converted from a primitive
            // to one of those).
            if (newChildVariableData.type === 'structure')
              this._hotReloadStructureVariable(
                //@ts-ignore If the type is structure, it is assured that the children have a name
                oldChildVariableData.children,
                newChildVariableData.children as Required<VariableData>[],
                variable.getChild(newChildVariableData.name)
              );
            else {
              // Arrays cannot be hot reloaded.
              // As indices can change at runtime, and in the IDE, they can be desynchronized.
              // It will in that case mess up the whole array,
              // and there is no way to know if that was the case.
              //
              // We therefore just replace the old array with the new one.
              variable.addChild(
                newChildVariableData.name,
                new gdjs.Variable(newChildVariableData)
              );
            }
          }
        });
        newChildren.forEach((newChildVariableData) => {
          const oldChildVariableData = oldChildren.find(
            (childVariableData) =>
              childVariableData.name === newChildVariableData.name
          );

          if (!oldChildVariableData) {
            // Child variable was added
            variable.addChild(
              newChildVariableData.name,
              new gdjs.Variable(newChildVariableData)
            );
          }
        });
      } else {
        // Variable was converted from a value to a structure:
        newChildren.forEach((newChildVariableData) => {
          variable.addChild(
            newChildVariableData.name,
            new gdjs.Variable(newChildVariableData)
          );
        });
      }
    }

    _hotReloadRuntimeScene(
      oldProjectData: ProjectData,
      newProjectData: ProjectData,
      oldLayoutData: LayoutData,
      newLayoutData: LayoutData,
      changedRuntimeBehaviors: ChangedRuntimeBehavior[],
      runtimeScene: gdjs.RuntimeScene
    ): void {
      runtimeScene.setBackgroundColor(
        newLayoutData.r,
        newLayoutData.v,
        newLayoutData.b
      );
      runtimeScene.setRenderer3DWorldScale(newLayoutData.renderer3DWorldScale);
      if (oldLayoutData.title !== newLayoutData.title) {
        runtimeScene
          .getGame()
          .getRenderer()
          .setWindowTitle(newLayoutData.title);
      }
      this._hotReloadVariablesContainer(
        oldLayoutData.variables as Required<VariableData>[],
        newLayoutData.variables as Required<VariableData>[],
        runtimeScene.getVariables()
      );
      this._hotReloadRuntimeSceneBehaviorsSharedData(
        oldLayoutData.behaviorsSharedData,
        newLayoutData.behaviorsSharedData,
        runtimeScene
      );

      this._hotReloadRuntimeInstanceContainer(
        oldProjectData,
        newProjectData,
        oldLayoutData,
        newLayoutData,
        changedRuntimeBehaviors,
        runtimeScene
      );

      // Update the events generated code launched at each frame. Events generated code
      // script files were already reloaded at the beginning of the hot-reload. Note that
      // if they have not changed, it's still fine to call this, it will be basically a
      // no-op.
      runtimeScene.setEventsGeneratedCodeFunction(newLayoutData);
    }

    /**
     * Add the children object data into every custom object data.
     *
     * At the runtime, this is done at the object instantiation.
     * For hot-reloading, it's done before hands to optimize.
     *
     * @param projectData The project data
     * @param objectDatas The object datas to modify
     * @returns
     */
    static resolveCustomObjectConfigurations(
      projectData: ProjectData,
      objectDatas: ObjectData[]
    ): ObjectData[] {
      return objectDatas.map((objectData) => {
        const [extensionName, eventsBasedObjectName] =
          objectData.type.split('::');

        const extensionData = projectData.eventsFunctionsExtensions.find(
          (extension) => extension.name === extensionName
        );
        if (!extensionData) {
          return objectData;
        }

        const eventsBasedObjectData =
          extensionData &&
          extensionData.eventsBasedObjects.find(
            (object) => object.name === eventsBasedObjectName
          );
        if (!eventsBasedObjectData) {
          return objectData;
        }
        const customObjectConfiguration = objectData as ObjectData &
          CustomObjectConfiguration;
        const eventsBasedObjectVariantData =
          gdjs.RuntimeGame._getEventsBasedObjectVariantData(
            eventsBasedObjectData,
            customObjectConfiguration.variant
          );

        // Apply the legacy children configuration overriding if any.
        const mergedChildObjectDataList =
          gdjs.CustomRuntimeObjectInstanceContainer.hasChildrenConfigurationOverriding(
            customObjectConfiguration,
            eventsBasedObjectVariantData
          )
            ? eventsBasedObjectData.objects.map((objectData) =>
                customObjectConfiguration.childrenContent
                  ? {
                      ...objectData,
                      ...customObjectConfiguration.childrenContent[
                        objectData.name
                      ],
                    }
                  : objectData
              )
            : eventsBasedObjectData.objects;

        const mergedObjectConfiguration = {
          // ObjectData doesn't have an `objects` nor `instances` attribute.
          // This is a small optimization to avoid to create an
          // InstanceContainerData for each instance to hot-reload their inner
          // scene (see `_hotReloadRuntimeInstanceContainer` call from
          // `_hotReloadRuntimeSceneInstances`).
          ...eventsBasedObjectData,
          ...eventsBasedObjectVariantData,
          objects: mergedChildObjectDataList,
          // It must be the last one to ensure the object name won't be overridden.
          ...objectData,
        };
        return mergedObjectConfiguration;
      });
    }

    _hotReloadRuntimeInstanceContainer(
      oldProjectData: ProjectData,
      newProjectData: ProjectData,
      oldLayoutData: InstanceContainerData,
      newLayoutData: InstanceContainerData,
      changedRuntimeBehaviors: ChangedRuntimeBehavior[],
      runtimeInstanceContainer: gdjs.RuntimeInstanceContainer
    ): void {
      if (!oldLayoutData.objects || !newLayoutData.objects) {
        // It can happen when `hotReloadRuntimeInstances` is executed.
        // `hotReloadRuntimeInstances` doesn't resolve the custom objects
        // because it can only modify the 1st level of instances.
        return;
      }
      const oldObjectDataList = HotReloader.resolveCustomObjectConfigurations(
        oldProjectData,
        [...oldProjectData.objects, ...oldLayoutData.objects]
      );
      const newObjectDataList = HotReloader.resolveCustomObjectConfigurations(
        newProjectData,
        [...newProjectData.objects, ...newLayoutData.objects]
      );

      // Re-instantiate any gdjs.RuntimeBehavior that was changed.
      this._reinstantiateRuntimeSceneRuntimeBehaviors(
        changedRuntimeBehaviors,
        newObjectDataList,
        runtimeInstanceContainer
      );
      this._hotReloadRuntimeSceneObjects(
        oldObjectDataList,
        newObjectDataList,
        runtimeInstanceContainer,
        { shouldReplaceRegisteredObjectData: true }
      );
      this._hotReloadRuntimeSceneInstances(
        oldProjectData,
        newProjectData,
        changedRuntimeBehaviors,
        oldObjectDataList,
        newObjectDataList,
        oldLayoutData.instances,
        newLayoutData.instances,
        runtimeInstanceContainer
      );
      this._hotReloadRuntimeSceneLayers(
        oldLayoutData.layers,
        newLayoutData.layers,
        runtimeInstanceContainer
      );
    }

    _hotReloadRuntimeSceneBehaviorsSharedData(
      oldBehaviorsSharedData: BehaviorSharedData[],
      newBehaviorsSharedData: BehaviorSharedData[],
      runtimeScene: gdjs.RuntimeScene
    ): void {
      oldBehaviorsSharedData.forEach((oldBehaviorSharedData) => {
        const name = oldBehaviorSharedData.name;
        const newBehaviorSharedData = newBehaviorsSharedData.filter(
          (behaviorSharedData) => behaviorSharedData.name === name
        )[0];
        if (!newBehaviorSharedData) {
          // Behavior shared data was removed.
          runtimeScene.setInitialSharedDataForBehavior(
            oldBehaviorSharedData.name,
            null
          );
        } else {
          if (
            !HotReloader.deepEqual(oldBehaviorSharedData, newBehaviorSharedData)
          ) {
            // Behavior shared data was modified
            runtimeScene.setInitialSharedDataForBehavior(
              newBehaviorSharedData.name,
              newBehaviorSharedData
            );
          }
        }
      });
      newBehaviorsSharedData.forEach((newBehaviorSharedData) => {
        const name = newBehaviorSharedData.name;
        const oldBehaviorSharedData = oldBehaviorsSharedData.filter(
          (behaviorSharedData) => behaviorSharedData.name === name
        )[0];
        if (!oldBehaviorSharedData) {
          // Behavior shared data was added
          runtimeScene.setInitialSharedDataForBehavior(
            newBehaviorSharedData.name,
            newBehaviorSharedData
          );
        }
      });
    }

    _reinstantiateRuntimeSceneRuntimeBehaviors(
      changedRuntimeBehaviors: ChangedRuntimeBehavior[],
      newObjects: ObjectData[],
      runtimeInstanceContainer: gdjs.RuntimeInstanceContainer
    ): void {
      newObjects.forEach((newObjectData) => {
        const objectName = newObjectData.name;
        const newBehaviors = newObjectData.behaviors;
        const runtimeObjects = runtimeInstanceContainer.getObjects(objectName)!;
        changedRuntimeBehaviors.forEach((changedRuntimeBehavior) => {
          const behaviorTypeName = changedRuntimeBehavior.behaviorTypeName;

          // If the changed behavior is used by the object, re-instantiate
          // it.
          newBehaviors
            .filter((behaviorData) => behaviorData.type === behaviorTypeName)
            .forEach((changedBehaviorNewData) => {
              const name = changedBehaviorNewData.name;
              this._logs.push({
                kind: 'info',
                message:
                  'Re-instantiating behavior named "' +
                  name +
                  '" for instances of object "' +
                  objectName +
                  '".',
              });
              runtimeObjects.forEach((runtimeObject) => {
                this._reinstantiateRuntimeObjectRuntimeBehavior(
                  changedBehaviorNewData,
                  runtimeObject
                );
              });
            });
        });
      });
    }

    _reinstantiateRuntimeObjectRuntimeBehavior(
      behaviorData: BehaviorData,
      runtimeObject: gdjs.RuntimeObject
    ): void {
      const behaviorName = behaviorData.name;
      const oldRuntimeBehavior = runtimeObject.getBehavior(behaviorName);
      if (!oldRuntimeBehavior) {
        return;
      }

      // Remove and re-add the behavior so that it's using the newly
      // registered gdjs.RuntimeBehavior.
      runtimeObject.removeBehavior(behaviorName);
      runtimeObject.addNewBehavior(behaviorData);
      const newRuntimeBehavior = runtimeObject.getBehavior(behaviorName);
      if (!newRuntimeBehavior) {
        this._logs.push({
          kind: 'error',
          message:
            'Could not create behavior ' +
            behaviorName +
            ' (type: ' +
            behaviorData.type +
            ') for object ' +
            runtimeObject.getName(),
        });
        return;
      }

      // Copy the properties from the old behavior to the new one.
      for (let behaviorProperty in oldRuntimeBehavior) {
        if (!oldRuntimeBehavior.hasOwnProperty(behaviorProperty)) {
          continue;
        }
        if (behaviorProperty === '_behaviorData') {
          // For property "_behaviorData"  that we know to be an object,
          // do a copy of each property of
          // this object so that we keep the new ones (useful if a new property was added).
          newRuntimeBehavior[behaviorProperty] =
            newRuntimeBehavior[behaviorProperty] || {};
          for (let property in oldRuntimeBehavior[behaviorProperty]) {
            newRuntimeBehavior[behaviorProperty][property] =
              oldRuntimeBehavior[behaviorProperty][property];
          }
        } else {
          newRuntimeBehavior[behaviorProperty] =
            oldRuntimeBehavior[behaviorProperty];
        }
      }
      return;
    }

    hotReloadRuntimeSceneObjects(
      updatedObjects: Array<ObjectData>,
      // runtimeInstanceContainer gives an access as a map.
      runtimeInstanceContainer: gdjs.RuntimeInstanceContainer
    ): void {
      // The registered object data are the ones from the ProjectData:
      // they are registered when the scene is loaded and they are the ones
      // updated below.
      //
      // In gdjs.CustomRuntimeObjectInstanceContainer.loadFrom, object can
      // be registered with a different instance from the ProjectData. This
      // is only done for children of a custom object with a children overriding.
      // In the case of the editor, the fake custom object used for editing
      // variants has no children overriding (see
      // gdjs.RuntimeGame._createSceneWithCustomObject).
      const projectObjectDataList: Array<ObjectData | null> =
        updatedObjects.map(
          (objectData) =>
            runtimeInstanceContainer._objects.get(objectData.name) || null
        );

      const projectData: ProjectData = this._runtimeGame._data;
      const newObjectDataList = HotReloader.resolveCustomObjectConfigurations(
        projectData,
        updatedObjects
      );

      this._hotReloadRuntimeSceneObjects(
        projectObjectDataList,
        newObjectDataList,
        runtimeInstanceContainer,
        // Replacing them with a copy (`newObjectDataList`) would make the next
        // hot-reload update the copy, and a scene loaded again from the
        // ProjectData (when the editor switches back to it) would lose the
        // changes.
        { shouldReplaceRegisteredObjectData: false }
      );
      for (let index = 0; index < updatedObjects.length; index++) {
        const projectObjectData = projectObjectDataList[index];
        // When the object is new, the hot-reload call `registerObject`
        // so `_objects` is already updated.
        if (projectObjectData) {
          HotReloader.assignOrDelete(projectObjectData, updatedObjects[index]);
        } else {
          console.warn(
            `Can't update object data for "${updatedObjects[index].name}" because it doesn't exist.`
          );
        }
      }
    }

    _hotReloadRuntimeSceneObjects(
      oldObjects: Array<ObjectData | null>,
      newObjects: ObjectData[],
      runtimeInstanceContainer: gdjs.RuntimeInstanceContainer,
      options: { shouldReplaceRegisteredObjectData: boolean }
    ): void {
      oldObjects.forEach((oldObjectData) => {
        if (!oldObjectData) {
          return;
        }
        const name = oldObjectData.name;
        const newObjectData = newObjects.find(
          (objectData) => objectData.name === name
        );

        // Note: if an object is renamed in the editor, it will be considered as removed,
        // and the new object name as a new object to register.
        // It's not ideal because living instances of the object will be destroyed,
        // but it would be complex to iterate over instances of the object and change
        // its name (it's not expected to change).
        if (!newObjectData || oldObjectData.type !== newObjectData.type) {
          // Object was removed or object type was changed (considered as a removal of the old object)
          runtimeInstanceContainer.unregisterObject(name);
        } else {
          if (runtimeInstanceContainer.isObjectRegistered(name)) {
            this._hotReloadRuntimeSceneObject(
              oldObjectData,
              newObjectData,
              runtimeInstanceContainer,
              options
            );
          }
        }
      });
      newObjects.forEach((newObjectData) => {
        const name = newObjectData.name;
        const oldObjectData = oldObjects.find(
          (layerData) => layerData && layerData.name === name
        );
        if (
          (!oldObjectData || oldObjectData.type !== newObjectData.type) &&
          !runtimeInstanceContainer.isObjectRegistered(name)
        ) {
          // Object was added or object type was changed (considered as adding the new object)
          runtimeInstanceContainer.registerObject(newObjectData);
        }
      });
    }

    _hotReloadRuntimeSceneObject(
      oldObjectData: ObjectData,
      newObjectData: ObjectData,
      runtimeInstanceContainer: gdjs.RuntimeInstanceContainer,
      {
        shouldReplaceRegisteredObjectData,
      }: {
        shouldReplaceRegisteredObjectData: boolean;
      }
    ): void {
      let hotReloadSucceeded = true;
      if (!HotReloader.deepEqual(oldObjectData, newObjectData)) {
        this._logs.push({
          kind: 'info',
          message:
            'Object "' +
            newObjectData.name +
            '" was modified and is hot-reloaded.',
        });

        if (shouldReplaceRegisteredObjectData) {
          // Replace the registered object data, used for new instances.
          runtimeInstanceContainer.updateObject(newObjectData);
        }

        // Update existing instances
        const runtimeObjects = runtimeInstanceContainer.getObjects(
          newObjectData.name
        )!;

        // Update instances state
        runtimeObjects.forEach((runtimeObject) => {
          // Update the runtime object
          hotReloadSucceeded =
            runtimeObject.updateFromObjectData(oldObjectData, newObjectData) &&
            hotReloadSucceeded;
        });

        // Don't update behaviors and effects for each runtime object to avoid
        // doing the check for differences for every single object.

        // Update behaviors
        this._hotReloadRuntimeObjectsBehaviors(
          oldObjectData.behaviors,
          newObjectData.behaviors,
          runtimeObjects
        );

        // Update effects
        this._hotReloadRuntimeObjectsEffects(
          oldObjectData.effects,
          newObjectData.effects,
          runtimeObjects
        );
      }
      if (!hotReloadSucceeded) {
        this._logs.push({
          kind: 'error',
          message:
            'Object "' +
            newObjectData.name +
            '" could not be hot-reloaded. A fresh preview should be run.',
        });
      }
    }

    _hotReloadRuntimeObjectsBehaviors(
      oldBehaviors: BehaviorData[],
      newBehaviors: BehaviorData[],
      runtimeObjects: gdjs.RuntimeObject[]
    ): void {
      oldBehaviors.forEach((oldBehaviorData) => {
        const name = oldBehaviorData.name;
        const newBehaviorData = newBehaviors.filter(
          (behaviorData) => behaviorData.name === name
        )[0];
        if (!newBehaviorData) {
          // Behavior was removed
          runtimeObjects.forEach((runtimeObject) => {
            if (runtimeObject.hasBehavior(name)) {
              if (!runtimeObject.removeBehavior(name)) {
                this._logs.push({
                  kind: 'error',
                  message:
                    'Behavior ' +
                    name +
                    ' could not be removed from object' +
                    runtimeObject.getName(),
                });
              }
            }
          });
        } else {
          if (!HotReloader.deepEqual(oldBehaviorData, newBehaviorData)) {
            let hotReloadSucceeded = true;
            runtimeObjects.forEach((runtimeObject) => {
              const runtimeBehavior = runtimeObject.getBehavior(
                newBehaviorData.name
              );
              if (runtimeBehavior) {
                hotReloadSucceeded =
                  this._hotReloadRuntimeBehavior(
                    oldBehaviorData,
                    newBehaviorData,
                    runtimeBehavior
                  ) && hotReloadSucceeded;
              }
            });
            if (!hotReloadSucceeded) {
              this._logs.push({
                kind: 'error',
                message:
                  newBehaviorData.name + ' behavior could not be hot-reloaded.',
              });
            }
          }
        }
      });
      newBehaviors.forEach((newBehaviorData) => {
        const name = newBehaviorData.name;
        const oldBehaviorData = oldBehaviors.filter(
          (layerData) => layerData.name === name
        )[0];
        if (!oldBehaviorData) {
          // Behavior was added
          let hotReloadSucceeded = true;
          runtimeObjects.forEach((runtimeObject) => {
            hotReloadSucceeded =
              runtimeObject.addNewBehavior(newBehaviorData) &&
              hotReloadSucceeded;
          });
          if (!hotReloadSucceeded) {
            this._logs.push({
              kind: 'error',
              message:
                newBehaviorData.name +
                ' behavior could not be added during hot-reload.',
            });
          }
        }
      });
    }

    _hotReloadRuntimeObjectsEffects(
      oldEffects: EffectData[],
      newEffects: EffectData[],
      runtimeObjects: RuntimeObject[]
    ): void {
      oldEffects.forEach((oldEffectData) => {
        const name = oldEffectData.name;
        const newEffectData = newEffects.filter(
          (effectData) => effectData.name === name
        )[0];
        if (!newEffectData) {
          // Effect was removed.
          runtimeObjects.forEach((runtimeObject) => {
            if (runtimeObject.hasEffect(name)) {
              if (!runtimeObject.removeEffect(name)) {
                this._logs.push({
                  kind: 'error',
                  message:
                    'Effect ' +
                    name +
                    ' could not be removed from object' +
                    runtimeObject.getName(),
                });
              }
            }
          });
        } else {
          if (!HotReloader.deepEqual(oldEffectData, newEffectData)) {
            let hotReloadSucceeded = true;
            runtimeObjects.forEach((runtimeObject) => {
              if (oldEffectData.effectType === newEffectData.effectType) {
                hotReloadSucceeded =
                  runtimeObject.updateAllEffectParameters(newEffectData) &&
                  hotReloadSucceeded;
                if (oldEffectData.disabled !== newEffectData.disabled) {
                  runtimeObject.enableEffect(
                    newEffectData.name,
                    !newEffectData.disabled
                  );
                }
              } else {
                // Another effect type was applied
                runtimeObject.removeEffect(oldEffectData.name);
                runtimeObject.addEffect(newEffectData);
                if (newEffectData.disabled) {
                  runtimeObject.enableEffect(newEffectData.name, false);
                }
              }
            });
            if (!hotReloadSucceeded) {
              this._logs.push({
                kind: 'error',
                message:
                  newEffectData.name + ' effect could not be hot-reloaded.',
              });
            }
          }
        }
      });
      newEffects.forEach((newEffectData) => {
        const name = newEffectData.name;
        const oldEffectData = oldEffects.filter(
          (oldEffectData) => oldEffectData.name === name
        )[0];
        if (!oldEffectData) {
          // Effect was added
          let hotReloadSucceeded = true;
          runtimeObjects.forEach((runtimeObject) => {
            hotReloadSucceeded =
              runtimeObject.addEffect(newEffectData) && hotReloadSucceeded;
            if (newEffectData.disabled) {
              runtimeObject.enableEffect(newEffectData.name, false);
            }
          });
          if (!hotReloadSucceeded) {
            this._logs.push({
              kind: 'error',
              message:
                newEffectData.name +
                ' effect could not be added during hot-reload.',
            });
          }
        }
      });
    }

    /**
     * @returns true if hot-reload succeeded, false otherwise.
     */
    _hotReloadRuntimeBehavior(
      oldBehaviorData: BehaviorData,
      newBehaviorData: BehaviorData,
      runtimeBehavior: gdjs.RuntimeBehavior
    ): boolean {
      // Don't check here for deep equality between oldBehaviorData and newBehaviorData.
      // This would be too costly to do for each runtime object.
      // It's supposed to be done once by the caller.
      return runtimeBehavior.updateFromBehaviorData(
        oldBehaviorData,
        newBehaviorData
      );
    }

    hotReloadRuntimeSceneLayers(
      newLayers: LayerData[],
      oldLayers: LayerData[],
      runtimeInstanceContainer: gdjs.RuntimeInstanceContainer
    ): void {
      this._hotReloadRuntimeSceneLayers(
        oldLayers.filter(Boolean) as LayerData[],
        newLayers,
        runtimeInstanceContainer
      );
      // Update the GameData
      gdjs.copyArray(newLayers, oldLayers);
    }

    _hotReloadRuntimeSceneLayers(
      oldLayers: LayerData[],
      newLayers: LayerData[],
      runtimeInstanceContainer: gdjs.RuntimeInstanceContainer
    ): void {
      oldLayers.forEach((oldLayerData) => {
        const name = oldLayerData.name;
        const newLayerData = newLayers.filter(
          (layerData) => layerData.name === name
        )[0];
        if (!newLayerData) {
          // Layer was removed
          runtimeInstanceContainer.removeLayer(name);
        } else {
          if (runtimeInstanceContainer.hasLayer(name)) {
            const layer = runtimeInstanceContainer.getLayer(name);
            this._hotReloadRuntimeLayer(oldLayerData, newLayerData, layer);
          }
        }
      });
      newLayers.forEach((newLayerData) => {
        const name = newLayerData.name;
        const oldLayerData = oldLayers.filter(
          (layerData) => layerData.name === name
        )[0];
        if (!oldLayerData && !runtimeInstanceContainer.hasLayer(name)) {
          // Layer was added
          runtimeInstanceContainer.addLayer(newLayerData);
        }
      });
      newLayers.forEach((newLayerData, index) => {
        runtimeInstanceContainer.setLayerIndex(newLayerData.name, index);
      });
    }

    _hotReloadRuntimeLayer(
      oldLayer: LayerData,
      newLayer: LayerData,
      runtimeLayer: gdjs.RuntimeLayer
    ): void {
      // Properties
      if (oldLayer.visibility !== newLayer.visibility) {
        runtimeLayer.show(newLayer.visibility);
      }
      if (newLayer.isLightingLayer) {
        if (
          oldLayer.ambientLightColorR !== newLayer.ambientLightColorR ||
          oldLayer.ambientLightColorG !== newLayer.ambientLightColorG ||
          oldLayer.ambientLightColorB !== newLayer.ambientLightColorB
        ) {
          runtimeLayer.setClearColor(
            newLayer.ambientLightColorR,
            newLayer.ambientLightColorG,
            newLayer.ambientLightColorB
          );
        }
        if (oldLayer.followBaseLayerCamera !== newLayer.followBaseLayerCamera) {
          runtimeLayer.setFollowBaseLayerCamera(newLayer.followBaseLayerCamera);
        }
      }

      // Rendering type can't be easily changed at runtime.
      if (oldLayer.renderingType !== newLayer.renderingType) {
        this._logs.push({
          kind: 'error',
          message: `Could not change the rendering type (2D, 3D...) layer at runtime (for layer "${newLayer.name}").`,
        });
      }
      if (newLayer.isLightingLayer !== oldLayer.isLightingLayer) {
        this._logs.push({
          kind: 'error',
          message: `Could not add/remove a lighting layer at runtime (for layer "${newLayer.name}").`,
        });
      }
      if (
        newLayer.camera3DNearPlaneDistance &&
        newLayer.camera3DNearPlaneDistance !==
          oldLayer.camera3DNearPlaneDistance
      ) {
        runtimeLayer.setCamera3DNearPlaneDistance(
          newLayer.camera3DNearPlaneDistance
        );
        runtimeLayer._initialCamera3DNearPlaneDistance =
          newLayer.camera3DNearPlaneDistance;
      }
      if (
        newLayer.camera3DFarPlaneDistance &&
        newLayer.camera3DFarPlaneDistance !== oldLayer.camera3DFarPlaneDistance
      ) {
        runtimeLayer.setCamera3DFarPlaneDistance(
          newLayer.camera3DFarPlaneDistance
        );
        // The in-game editor sets the far plane from this value at every frame,
        // and the renderer resets the near and far planes from these values
        // when the world scale changes.
        runtimeLayer._initialCamera3DFarPlaneDistance =
          newLayer.camera3DFarPlaneDistance;
      }
      if (
        newLayer.camera3DFieldOfView &&
        newLayer.camera3DFieldOfView !== oldLayer.camera3DFieldOfView
      ) {
        runtimeLayer.setCamera3DFieldOfView(newLayer.camera3DFieldOfView);
        runtimeLayer._initialCamera3DFieldOfView = newLayer.camera3DFieldOfView;
      }
      if (
        newLayer.camera2DPlaneMaxDrawingDistance &&
        newLayer.camera2DPlaneMaxDrawingDistance !==
          oldLayer.camera2DPlaneMaxDrawingDistance
      ) {
        runtimeLayer.setCamera2DPlaneMaxDrawingDistance(
          newLayer.camera2DPlaneMaxDrawingDistance
        );
      }

      // Effects
      this._hotReloadRuntimeLayerEffects(
        oldLayer.effects,
        newLayer.effects,
        runtimeLayer
      );

      runtimeLayer._initialLayerData = newLayer;
    }

    _hotReloadRuntimeLayerEffects(
      oldEffectsData: EffectData[],
      newEffectsData: EffectData[],
      runtimeLayer: gdjs.RuntimeLayer
    ): void {
      oldEffectsData.forEach((oldEffectData) => {
        const name = oldEffectData.name;
        const newEffectData = newEffectsData.filter(
          (effectData) => effectData.name === name
        )[0];
        if (!newEffectData) {
          // Effect was removed
          runtimeLayer.removeEffect(name);
        } else {
          if (runtimeLayer.hasEffect(name)) {
            if (oldEffectData.effectType !== newEffectData.effectType) {
              // Effect changed type, consider it was removed and added back.
              runtimeLayer.removeEffect(name);
              runtimeLayer.addEffect(newEffectData);
              if (newEffectData.disabled) {
                runtimeLayer.enableEffect(newEffectData.name, false);
              }
            } else {
              this._hotReloadRuntimeLayerEffect(
                oldEffectData,
                newEffectData,
                runtimeLayer,
                name
              );
            }
          }
        }
      });
      newEffectsData.forEach((newEffectData) => {
        const name = newEffectData.name;
        const oldEffectData = oldEffectsData.filter(
          (layerData) => layerData.name === name
        )[0];
        if (!oldEffectData && !runtimeLayer.hasEffect(name)) {
          // Effect was added
          runtimeLayer.addEffect(newEffectData);
          if (newEffectData.disabled) {
            runtimeLayer.enableEffect(newEffectData.name, false);
          }
        }
      });
      runtimeLayer.setEffectsOrder(
        newEffectsData.map((effectData) => effectData.name)
      );
    }

    _hotReloadRuntimeLayerEffect(
      oldEffectData: EffectData,
      newEffectData: EffectData,
      runtimeLayer: gdjs.RuntimeLayer,
      effectName: string
    ): void {
      if (oldEffectData.disabled !== newEffectData.disabled) {
        runtimeLayer.enableEffect(newEffectData.name, !newEffectData.disabled);
      }
      // We consider oldEffectData.effectType and newEffectData.effectType
      // are the same - it's responsibility of the caller to verify this.
      for (let parameterName in newEffectData.booleanParameters) {
        const value = newEffectData.booleanParameters[parameterName];
        if (value !== oldEffectData.booleanParameters[parameterName]) {
          runtimeLayer.setEffectBooleanParameter(
            effectName,
            parameterName,
            value
          );
        }
      }
      for (let parameterName in newEffectData.doubleParameters) {
        const value = newEffectData.doubleParameters[parameterName];
        if (value !== oldEffectData.doubleParameters[parameterName]) {
          runtimeLayer.setEffectDoubleParameter(
            effectName,
            parameterName,
            value
          );
        }
      }
      for (let parameterName in newEffectData.stringParameters) {
        const value = newEffectData.stringParameters[parameterName];
        if (value !== oldEffectData.stringParameters[parameterName]) {
          runtimeLayer.setEffectStringParameter(
            effectName,
            parameterName,
            value
          );
        }
      }
    }

    hotReloadRuntimeInstances(
      oldInstances: InstanceData[],
      newInstances: InstanceData[],
      runtimeInstanceContainer: RuntimeInstanceContainer
    ): void {
      const projectData: ProjectData = gdjs.projectData;
      const objects: Array<ObjectData> = [];
      runtimeInstanceContainer._objects.values(objects);
      projectData.layouts;
      this._hotReloadRuntimeSceneInstances(
        projectData,
        projectData,
        [],
        objects,
        objects,
        oldInstances,
        newInstances,
        runtimeInstanceContainer
      );
      gdjs.copyArray(newInstances, oldInstances);
    }

    _hotReloadRuntimeSceneInstances(
      oldProjectData: ProjectData,
      newProjectData: ProjectData,
      changedRuntimeBehaviors: ChangedRuntimeBehavior[],
      oldObjects: ObjectData[],
      newObjects: ObjectData[],
      oldInstances: InstanceData[],
      newInstances: InstanceData[],
      runtimeInstanceContainer: gdjs.RuntimeInstanceContainer
    ): void {
      const runtimeObjects =
        runtimeInstanceContainer.getAdhocListOfAllInstances();
      const oldInstanceByUuid = HotReloader.indexByPersistentUuid(oldInstances);
      const newInstanceByUuid = HotReloader.indexByPersistentUuid(newInstances);
      const runtimeObjectByUuid =
        HotReloader.indexByPersistentUuid(runtimeObjects);

      const oldObjectsMap = HotReloader.indexByName(oldObjects);
      const newObjectsMap = HotReloader.indexByName(newObjects);

      for (const persistentUuid of oldInstanceByUuid.keys()) {
        const oldInstance = oldInstanceByUuid.get(persistentUuid);
        const newInstance = newInstanceByUuid.get(persistentUuid);
        const runtimeObject = runtimeObjectByUuid.get(persistentUuid);

        if (
          oldInstance &&
          (!newInstance || oldInstance.name !== newInstance.name)
        ) {
          // Instance was deleted (or object name changed, in which case it will be re-created later)
          if (runtimeObject) {
            runtimeObject.deleteFromScene();
          }
        } else {
        }
      }

      for (const runtimeObject of runtimeObjects) {
        const oldObjectData = oldObjectsMap.get(runtimeObject.getName());
        const newObjectData = newObjectsMap.get(runtimeObject.getName());
        if (!runtimeObject || !oldObjectData || !newObjectData) {
          // New objects or deleted objects can't have instances to hot-reload.
          continue;
        }
        const oldInstance = oldInstanceByUuid.get(
          // @ts-ignore Private attribute
          runtimeObject.persistentUuid
        );
        const newInstance = newInstanceByUuid.get(
          // @ts-ignore Private attribute
          runtimeObject.persistentUuid
        );
        if (oldInstance && newInstance) {
          // Instance was not deleted nor created, maybe modified (or not):
          this._hotReloadRuntimeInstance(
            oldProjectData,
            newProjectData,
            changedRuntimeBehaviors,
            oldObjectData,
            newObjectData,
            oldInstance,
            newInstance,
            runtimeObject
          );
        } else {
          // Reload objects that were created at runtime.
          // This is a subset of what is done by `_hotReloadRuntimeInstance`.
          // Since the instance doesn't exist in the editor, it's properties
          // can't be updated, only the object changes are applied.

          // Update variables
          this._hotReloadVariablesContainer(
            oldObjectData.variables,
            newObjectData.variables,
            runtimeObject.getVariables()
          );

          // Update the content of custom object
          if (runtimeObject instanceof gdjs.CustomRuntimeObject) {
            const childrenInstanceContainer =
              runtimeObject.getChildrenContainer();

            // The `objects` attribute is already resolved by `resolveCustomObjectConfigurations()`.
            const oldCustomObjectData = oldObjectData as ObjectData &
              CustomObjectConfiguration &
              InstanceContainerData;
            const newCustomObjectData = newObjectData as ObjectData &
              CustomObjectConfiguration &
              InstanceContainerData;

            // Variant swapping is handled by `CustomRuntimeObject.updateFromObjectData`.
            if (newCustomObjectData.variant === oldCustomObjectData.variant) {
              // Reload the content of custom objects that were created at runtime.
              this._hotReloadRuntimeInstanceContainer(
                oldProjectData,
                newProjectData,
                oldCustomObjectData,
                newCustomObjectData,
                changedRuntimeBehaviors,
                childrenInstanceContainer
              );
            }
          }
        }
      }

      for (const persistentUuid of newInstanceByUuid.keys()) {
        const oldInstance = oldInstanceByUuid.get(persistentUuid);
        const newInstance = newInstanceByUuid.get(persistentUuid);
        const runtimeObject = runtimeObjectByUuid.get(persistentUuid);
        if (
          newInstance &&
          (!oldInstance || oldInstance.name !== newInstance.name) &&
          !runtimeObject
        ) {
          // Instance was created (or object name changed, in which case it was destroyed previously)
          // and we verified that runtimeObject does not exist.
          runtimeInstanceContainer.createObjectsFrom(
            [newInstance],
            0,
            0,
            0,
            /*trackByPersistentUuid=*/
            true
          );
        }
      }
    }

    _hotReloadRuntimeInstance(
      oldProjectData: ProjectData,
      newProjectData: ProjectData,
      changedRuntimeBehaviors: ChangedRuntimeBehavior[],
      oldObjectData: ObjectData,
      newObjectData: ObjectData,
      oldInstance: InstanceData,
      newInstance: InstanceData,
      runtimeObject: gdjs.RuntimeObject
    ): void {
      let somethingChanged = false;

      // Check if default properties changed
      if (oldInstance.x !== newInstance.x) {
        runtimeObject.setX(newInstance.x);
        somethingChanged = true;
      }
      if (oldInstance.y !== newInstance.y) {
        runtimeObject.setY(newInstance.y);
        somethingChanged = true;
      }
      if (oldInstance.angle !== newInstance.angle) {
        runtimeObject.setAngle(newInstance.angle);
        somethingChanged = true;
      }
      if (oldInstance.zOrder !== newInstance.zOrder) {
        runtimeObject.setZOrder(newInstance.zOrder);
        somethingChanged = true;
      }
      if (oldInstance.layer !== newInstance.layer) {
        runtimeObject.setLayer(newInstance.layer);
        somethingChanged = true;
      }
      if (
        // Instances hidden at start are not hidden in the in-game editor:
        // they must stay visible to be seen and manipulated.
        !this._runtimeGame.isInGameEdition() &&
        !oldInstance.hidden !== !newInstance.hidden
      ) {
        runtimeObject.hide(!!newInstance.hidden);
        somethingChanged = true;
      }
      if (gdjs.Base3DHandler && gdjs.Base3DHandler.is3D(runtimeObject)) {
        if (oldInstance.z !== newInstance.z) {
          runtimeObject.setZ(newInstance.z || 0);
          somethingChanged = true;
        }
        if (oldInstance.rotationX !== newInstance.rotationX) {
          runtimeObject.setRotationX(newInstance.rotationX || 0);
          somethingChanged = true;
        }
        if (oldInstance.rotationY !== newInstance.rotationY) {
          runtimeObject.setRotationY(newInstance.rotationY || 0);
          somethingChanged = true;
        }
      }

      // Check if size changed
      let sizeChanged = false;
      if (newInstance.customSize) {
        if (!oldInstance.customSize) {
          // A custom size was set
          runtimeObject.setWidth(newInstance.width);
          runtimeObject.setHeight(newInstance.height);
          somethingChanged = true;
          sizeChanged = true;
        } else {
          // The custom size was changed
          if (oldInstance.width !== newInstance.width) {
            runtimeObject.setWidth(newInstance.width);
            somethingChanged = true;
            sizeChanged = true;
          }
          if (oldInstance.height !== newInstance.height) {
            runtimeObject.setHeight(newInstance.height);
            somethingChanged = true;
            sizeChanged = true;
          }
        }
      } else {
        if (!newInstance.customSize && oldInstance.customSize) {
          // The custom size was removed: restore the original size, as objects
          // don't reset it in `extraInitializationFromInitialInstance`.
          runtimeObject.setWidth(runtimeObject.getOriginalWidth());
          runtimeObject.setHeight(runtimeObject.getOriginalHeight());
          somethingChanged = true;
          sizeChanged = true;
        }
      }
      if (gdjs.Base3DHandler && gdjs.Base3DHandler.is3D(runtimeObject)) {
        // A custom depth was set or changed
        if (
          oldInstance.depth !== newInstance.depth &&
          newInstance.depth !== undefined
        ) {
          runtimeObject.setDepth(newInstance.depth);
          somethingChanged = true;
          sizeChanged = true;
        } else if (
          newInstance.depth === undefined &&
          oldInstance.depth !== undefined
        ) {
          // The custom depth was removed: restore the original depth, as
          // objects don't reset it in `extraInitializationFromInitialInstance`.
          runtimeObject.setDepth(runtimeObject.getOriginalDepth());
          somethingChanged = true;
          sizeChanged = true;
        }
      }
      // Check if opacity or flipping changed. They are applied by the object in
      // `extraInitializationFromInitialInstance`, so just flag them as changed.
      const opacityOrFlipChanged =
        (oldInstance.opacity === undefined ? 255 : oldInstance.opacity) !==
          (newInstance.opacity === undefined ? 255 : newInstance.opacity) ||
        !oldInstance.flippedX !== !newInstance.flippedX ||
        !oldInstance.flippedY !== !newInstance.flippedY ||
        !oldInstance.flippedZ !== !newInstance.flippedZ;

      if (runtimeObject instanceof gdjs.CustomRuntimeObject) {
        // The `objects` attribute is already resolved by `resolveCustomObjectConfigurations()`.
        const oldCustomObjectData = oldObjectData as ObjectData &
          CustomObjectConfiguration &
          InstanceContainerData;
        const newCustomObjectData = newObjectData as ObjectData &
          CustomObjectConfiguration &
          InstanceContainerData;

        // Variant swapping is handled by `CustomRuntimeObject.updateFromObjectData`.
        if (newCustomObjectData.variant === oldCustomObjectData.variant) {
          const childrenInstanceContainer =
            runtimeObject.getChildrenContainer();
          this._hotReloadRuntimeInstanceContainer(
            oldProjectData,
            newProjectData,
            oldCustomObjectData,
            newCustomObjectData,
            changedRuntimeBehaviors,
            childrenInstanceContainer
          );
        }
      }

      // Update variables
      this._hotReloadVariablesContainer(
        this._mergeObjectVariablesData(
          oldObjectData.variables,
          oldInstance.initialVariables
        ),
        this._mergeObjectVariablesData(
          newObjectData.variables,
          newInstance.initialVariables
        ),
        runtimeObject.getVariables()
      );

      // Check if custom properties changed (specific to each object type)
      const numberPropertiesChanged = newInstance.numberProperties.some(
        (numberProperty) => {
          const name = numberProperty.name;
          const value = numberProperty.value;
          const oldNumberProperty = oldInstance.numberProperties.filter(
            (numberProperty) => numberProperty.name === name
          )[0];
          return !oldNumberProperty || oldNumberProperty.value !== value;
        }
      );
      const stringPropertiesChanged = newInstance.stringProperties.some(
        (stringProperty) => {
          const name = stringProperty.name;
          const value = stringProperty.value;
          const oldStringProperty = oldInstance.stringProperties.filter(
            (stringProperty) => stringProperty.name === name
          )[0];
          return !oldStringProperty || oldStringProperty.value !== value;
        }
      );
      if (
        numberPropertiesChanged ||
        stringPropertiesChanged ||
        sizeChanged ||
        opacityOrFlipChanged
      ) {
        runtimeObject.extraInitializationFromInitialInstance(newInstance);
        if (this._runtimeGame.isInGameEdition()) {
          gdjs.RuntimeObject.applyInGameEditorMinimumOpacity(runtimeObject);
        }
        somethingChanged = true;
      }

      this._hotReloadBehaviorOverridings(
        oldObjectData,
        newObjectData,
        oldInstance,
        newInstance,
        runtimeObject
      );

      if (somethingChanged) {
        // If we changed the runtime object position/size/angle or another property,
        // notify behaviors that the runtime object was reloaded.
        // This is useful for behaviors like the physics engine that are watching the
        // object position/size and need to be notified when changed (otherwise, they
        // would continue using the previous position, so the object would not be moved
        // or updated according to the changes made in the project instance).
        runtimeObject.notifyBehaviorsObjectHotReloaded();
      }
    }

    hotReloadBehaviorOverridings(
      oldInstance: InstanceData,
      newInstance: InstanceData,
      runtimeObject: gdjs.RuntimeObject
    ): void {
      const objectData = runtimeObject
        .getInstanceContainer()
        ._objects.get(newInstance.name);
      this._hotReloadBehaviorOverridings(
        objectData,
        objectData,
        oldInstance,
        newInstance,
        runtimeObject
      );
      oldInstance.behaviorOverridings = newInstance.behaviorOverridings;
    }

    private _hotReloadBehaviorOverridings(
      oldObjectData: ObjectData,
      newObjectData: ObjectData,
      oldInstance: InstanceData,
      newInstance: InstanceData,
      runtimeObject: gdjs.RuntimeObject
    ): void {
      if (
        (oldInstance.behaviorOverridings &&
          oldInstance.behaviorOverridings.length > 0) ||
        (newInstance.behaviorOverridings &&
          newInstance.behaviorOverridings.length > 0)
      ) {
        const oldBehaviorOverridings = oldInstance.behaviorOverridings || [];
        const newBehaviorOverridings = newInstance.behaviorOverridings || [];

        // Add resolved old behavior overriding
        const oldBehaviors: Array<BehaviorData> = [];
        for (const behaviorOverriding of oldBehaviorOverridings) {
          const { name } = behaviorOverriding;
          const behavior = findByName(oldObjectData.behaviors, name);
          if (behavior) {
            oldBehaviors.push({ ...behavior, ...behaviorOverriding });
          }
        }
        // Add missing old behavior overriding
        for (const behaviorOverriding of newBehaviorOverridings) {
          const { name } = behaviorOverriding;
          const existingBehavior = findByName(oldBehaviors, name);
          if (existingBehavior) {
            continue;
          }
          const behavior =
            findByName(oldObjectData.behaviors, name) ||
            // A behavior just added to the object was already added to the
            // instance by the hot-reload of objects: only override it.
            findByName(newObjectData.behaviors, name);
          if (behavior) {
            oldBehaviors.push(behavior);
          }
        }
        // Add resolved new behavior overriding
        const newBehaviors: Array<BehaviorData> = [];
        for (const behaviorOverriding of newBehaviorOverridings) {
          const { name } = behaviorOverriding;
          const behavior = findByName(newObjectData.behaviors, name);
          if (behavior) {
            newBehaviors.push({ ...behavior, ...behaviorOverriding });
          }
        }
        // Add missing new behavior overriding
        for (const behaviorOverriding of oldBehaviorOverridings) {
          const { name } = behaviorOverriding;
          const existingBehavior = findByName(newBehaviors, name);
          if (existingBehavior) {
            continue;
          }
          const behavior = findByName(newObjectData.behaviors, name);
          if (behavior) {
            newBehaviors.push(behavior);
          }
        }
        this._hotReloadRuntimeObjectsBehaviors(oldBehaviors, newBehaviors, [
          runtimeObject,
        ]);
      }
    }

    _mergeObjectVariablesData(
      objectVariablesData: RootVariableData[],
      instanceVariablesData: RootVariableData[]
    ): RootVariableData[] {
      if (instanceVariablesData.length === 0) {
        return objectVariablesData;
      }
      const variablesData = [...objectVariablesData];
      for (const instanceVariableData of instanceVariablesData) {
        const index = variablesData.indexOf(
          (variableData) => variableData.name === instanceVariableData.name
        );
        if (index >= 0) {
          variablesData[index] = instanceVariableData;
        }
      }
      return variablesData;
    }

    /**
     * Deep check equality between the two objects/arrays/primitives.
     *
     * Inspired from https://github.com/epoberezkin/fast-deep-equal
     * @param a The first object/array/primitive to compare
     * @param b The second object/array/primitive to compare
     */
    static deepEqual(a: any, b: any): boolean {
      if (a === b) {
        return true;
      }
      if (a && b && typeof a == 'object' && typeof b == 'object') {
        if (a.constructor !== b.constructor) {
          return false;
        }
        let length, i, keys;
        if (Array.isArray(a)) {
          length = a.length;
          if (length != b.length) {
            return false;
          }
          for (i = length; i-- !== 0; ) {
            if (!HotReloader.deepEqual(a[i], b[i])) {
              return false;
            }
          }
          return true;
        }
        if (a.valueOf !== Object.prototype.valueOf) {
          return a.valueOf() === b.valueOf();
        }
        if (a.toString !== Object.prototype.toString) {
          return a.toString() === b.toString();
        }
        keys = Object.keys(a);
        length = keys.length;
        if (length !== Object.keys(b).length) {
          return false;
        }
        for (i = length; i-- !== 0; ) {
          if (!Object.prototype.hasOwnProperty.call(b, keys[i])) {
            return false;
          }
        }
        for (i = length; i-- !== 0; ) {
          const key = keys[i];
          if (!HotReloader.deepEqual(a[key], b[key])) {
            return false;
          }
        }
        return true;
      }

      // true if both NaN, false otherwise
      return a !== a && b !== b;
    }

    static assignOrDelete(
      target: any,
      source: any,
      ignoreKeys: string[] = []
    ): void {
      Object.assign(target, source);
      for (const key in target) {
        if (ignoreKeys.includes(key)) {
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(target, key)) {
          if (source[key] === undefined) {
            delete target[key];
          }
        }
      }
    }
  }
}
