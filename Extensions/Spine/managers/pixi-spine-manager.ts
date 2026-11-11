/*
 * GDevelop JS Platform
 * Copyright 2013-present Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  const logger = new gdjs.Logger('Spine Manager');

  const resourceKinds: ResourceKind[] = ['spine'];

  /**
   * Aliases used to instantiate a Spine container via `Spine.from`.
   */
  export type SpineAssetAliases = {
    skeletonAlias: string;
    atlasAlias: string;
  };

  /**
   * SpineManager loads Spine skeleton (`.json` / `.skel`) resources via the
   * official `@esotericsoftware/spine-pixi-v7` asset loader. The skeleton is
   * stored in the global `PIXI.Assets` cache under its loading URL, ready to be
   * consumed by `spine.Spine.from(...)`.
   * @category Resources > Spine
   */
  export class SpineManager implements gdjs.ResourceManager {
    private _spineAtlasManager: SpineAtlasManager;
    private _resourceLoader: ResourceLoader;
    /**
     * Stores the asset aliases needed to construct a Spine container.
     * The atlas page textures are tracked separately by the SpineAtlasManager.
     */
    private _loadedSpines = new Map<string, SpineAssetAliases>();
    private _loadingSpines = new Map<
      string,
      Promise<SpineAssetAliases | null>
    >();
    private _unloadingSpines = new Map<string, Promise<void>>();
    private _loadGenerations = new Map<string, number>();
    private _disposeGeneration = 0;

    /**
     * @param resourceLoader The resources loader of the game.
     * @param spineAtlasManager The Spine atlas manager of the game.
     */
    constructor(
      resourceLoader: gdjs.ResourceLoader,
      spineAtlasManager: SpineAtlasManager
    ) {
      this._resourceLoader = resourceLoader;
      this._spineAtlasManager = spineAtlasManager;
    }

    getResourceKinds(): ResourceKind[] {
      return resourceKinds;
    }

    async processResource(_resourceName: string): Promise<void> {
      // The spine-pixi-v7 skeleton loader parses the resource itself.
    }

    async loadResource(resourceName: string): Promise<void> {
      const resource = this._getSpineResource(resourceName);

      if (!resource) {
        return logger.error(
          `Unable to find spine skeleton for resource ${resourceName}.`
        );
      }

      if (this._loadedSpines.get(resource.name)) {
        return;
      }
      const inflight = this._loadingSpines.get(resource.name);
      if (inflight) {
        await inflight;
        return;
      }

      const generation = (this._loadGenerations.get(resource.name) || 0) + 1;
      this._loadGenerations.set(resource.name, generation);
      const disposeGeneration = this._disposeGeneration;

      const loadingPromise = Promise.resolve(
        this._unloadingSpines.get(resource.name)
      )
        .then(() => this._load(resource, generation, disposeGeneration))
        .then((aliases) => {
          if (
            aliases &&
            this._loadingSpines.get(resource.name) === loadingPromise &&
            this._loadGenerations.get(resource.name) === generation &&
            this._disposeGeneration === disposeGeneration
          ) {
            this._loadedSpines.set(resource.name, aliases);
          }
          return aliases;
        })
        .finally(() => {
          if (this._loadingSpines.get(resource.name) === loadingPromise) {
            this._loadingSpines.delete(resource.name);
          }
        });
      this._loadingSpines.set(resource.name, loadingPromise);
      await loadingPromise;
    }

    private _isSuperseded(
      resourceName: string,
      generation: number,
      disposeGeneration: number
    ): boolean {
      return (
        this._loadGenerations.get(resourceName) !== generation ||
        this._disposeGeneration !== disposeGeneration
      );
    }

    private _getLoadParserForSkeletonUrl(url: string): string | undefined {
      const urlWithoutQueryOrHash = url.split(/[?#]/)[0].toLowerCase();
      if (urlWithoutQueryOrHash.endsWith('.skel')) {
        return 'spineSkeletonLoader';
      }
      if (urlWithoutQueryOrHash.endsWith('.json')) {
        return 'loadJson';
      }
      return undefined;
    }

    private _buildIsolatedSrc(
      url: string,
      resourceName: string,
      loadParser: string | undefined
    ): string {
      if (!loadParser || url.startsWith('data:')) {
        return url;
      }
      const separator = url.includes('#') ? '&' : '#';
      return `${url}${separator}gd-resource=${encodeURIComponent(resourceName)}`;
    }

    private async _load(
      resource: ResourceData,
      generation: number,
      disposeGeneration: number
    ): Promise<SpineAssetAliases | null> {
      const skeletonUrl = this._resourceLoader.getFullUrl(resource.file);
      const loadParser = this._getLoadParserForSkeletonUrl(skeletonUrl);
      const skeletonSrc = this._buildIsolatedSrc(
        skeletonUrl,
        resource.name,
        loadParser
      );
      const skeletonAlias = `${resource.name}::${skeletonUrl}`;
      let isSkeletonAdded = false;

      try {
        const game = this._resourceLoader.getRuntimeGame();
        const embeddedResourcesNames = game.getEmbeddedResourcesNames(
          resource.name
        );

        // there should be exactly one embedded resource (the atlas)
        if (embeddedResourcesNames.length !== 1) {
          logger.error(
            `Unable to find atlas metadata for resource spine skeleton ${resource.name}.`
          );
          return null;
        }

        if (this._isSuperseded(resource.name, generation, disposeGeneration)) {
          return null;
        }

        const atlasResourceName = game.resolveEmbeddedResource(
          resource.name,
          embeddedResourcesNames[0]
        );
        const textureAtlas =
          await this._spineAtlasManager.getOrLoad(atlasResourceName);
        if (
          this._isSuperseded(resource.name, generation, disposeGeneration) ||
          !textureAtlas
        ) {
          return null;
        }

        const atlasAlias =
          this._spineAtlasManager.getAtlasAlias(atlasResourceName);

        if (!atlasAlias) {
          // The atlas may have been unloaded concurrently while awaiting getOrLoad.
          return null;
        }

        PIXI.Assets.setPreferences({
          preferWorkers: false,
          crossOrigin: this._resourceLoader.checkIfCredentialsRequired(
            skeletonUrl
          )
            ? 'use-credentials'
            : 'anonymous',
        });
        PIXI.Assets.add({
          alias: skeletonAlias,
          src: skeletonSrc,
          ...(loadParser ? { loadParser } : {}),
        });
        isSkeletonAdded = true;
        PIXI.Assets.resolver.prefer();
        await PIXI.Assets.load(skeletonAlias);

        if (this._isSuperseded(resource.name, generation, disposeGeneration)) {
          await PIXI.Assets.unload(skeletonAlias).catch(() => {});
          PIXI.Assets.resolver.prefer();
          return null;
        }

        return { skeletonAlias, atlasAlias };
      } catch (error) {
        if (isSkeletonAdded) {
          await PIXI.Assets.unload(skeletonAlias).catch((unloadError) => {
            logger.error(
              `Error while unloading spine resource ${resource.name}: ${unloadError}`
            );
          });
          PIXI.Assets.resolver.prefer();
        }
        if (this._isSuperseded(resource.name, generation, disposeGeneration)) {
          return null;
        }
        logger.error(
          `Error while preloading spine resource ${resource.name}: ${error}`
        );
        throw error;
      }
    }

    /**
     * Returns the asset aliases required to instantiate a Spine container,
     * or `null` if the resource is not loaded yet.
     */
    getSpineAliases(resourceName: string): SpineAssetAliases | null {
      const resource = this._getSpineResource(resourceName);
      return (resource && this._loadedSpines.get(resource.name)) || null;
    }

    /**
     * Check if the given spine skeleton was loaded.
     */
    isSpineLoaded(resourceName: string): boolean {
      return !!this.getSpineAliases(resourceName);
    }

    private _getSpineResource(resourceName: string): ResourceData | null {
      const resource = this._resourceLoader.getResource(resourceName);
      return resource && this.getResourceKinds().includes(resource.kind)
        ? resource
        : null;
    }

    private _unloadSpineAliases(
      loadedAliases: SpineAssetAliases
    ): Promise<void> {
      // Drop cached SkeletonData entries created by Spine.from for this skeleton.
      const skeletonCache = spine.Spine.skeletonCache;
      const cachePrefix = `${loadedAliases.skeletonAlias}-${loadedAliases.atlasAlias}-`;
      for (const cacheKey of Object.keys(skeletonCache)) {
        if (cacheKey.startsWith(cachePrefix)) {
          delete skeletonCache[cacheKey];
        }
      }
      return PIXI.Assets.unload(loadedAliases.skeletonAlias);
    }

    /**
     * To be called when the game is disposed.
     */
    dispose(): void {
      this._disposeGeneration++;

      const loadedSpines = Array.from(this._loadedSpines.values());
      const loadingSpines = Array.from(this._loadingSpines.values());

      this._loadedSpines.clear();
      this._loadingSpines.clear();
      this._unloadingSpines.clear();
      this._loadGenerations.clear();

      for (const loadedAliases of loadedSpines) {
        this._unloadSpineAliases(loadedAliases)
          .catch(() => {})
          .finally(() => {
            PIXI.Assets.resolver.prefer();
          });
      }
      for (const loadingPromise of loadingSpines) {
        loadingPromise
          .then(
            (loadedAliases) => {
              if (!loadedAliases) return;
              return this._unloadSpineAliases(loadedAliases);
            },
            () => {}
          )
          .catch(() => {})
          .finally(() => {
            PIXI.Assets.resolver.prefer();
          });
      }
      if (loadedSpines.length > 0 || loadingSpines.length > 0) {
        PIXI.Assets.resolver.prefer();
      }
    }

    unloadResource(resourceData: ResourceData): Promise<void> {
      const resourceName = resourceData.name;
      this._loadGenerations.set(
        resourceName,
        (this._loadGenerations.get(resourceName) || 0) + 1
      );

      const aliases = this._loadedSpines.get(resourceName);
      const loading = this._loadingSpines.get(resourceName);
      if (!aliases && !loading) {
        return this._unloadingSpines.get(resourceName) || Promise.resolve();
      }

      this._loadedSpines.delete(resourceName);
      this._loadingSpines.delete(resourceName);

      const unloadPromise = (
        loading
          ? loading.then(
              (value) => value,
              () => null
            )
          : Promise.resolve(aliases)
      )
        .then(async (loadedAliases) => {
          if (!loadedAliases) return;
          await this._unloadSpineAliases(loadedAliases);
        })
        .catch((error) => {
          logger.error(
            `Error while unloading spine resource ${resourceData.name}: ${error}`
          );
        })
        .finally(() => {
          PIXI.Assets.resolver.prefer();
          if (this._unloadingSpines.get(resourceName) === unloadPromise) {
            this._unloadingSpines.delete(resourceName);
          }
        });
      this._unloadingSpines.set(resourceName, unloadPromise);
      return unloadPromise;
    }
  }
}
