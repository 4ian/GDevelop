/*
 * GDevelop JS Platform
 * Copyright 2013-present Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  const logger = new gdjs.Logger('Spine Manager');

  const resourceKinds: ResourceKind[] = ['spine'];
  let nextSpineSkeletonAliasId = 0;

  const hasSkelExtension = (path: string): boolean =>
    path.split('?')[0].split('#')[0].toLowerCase().endsWith('.skel');

  const isBinarySkeletonResource = (resource: ResourceData): boolean =>
    hasSkelExtension(resource.file) || hasSkelExtension(resource.name);

  const evictCachedSpineData = ({
    skeletonAlias,
    atlasAlias,
  }: SpineAssetAliases): void => {
    if (
      typeof spine !== 'undefined' &&
      spine.Spine &&
      spine.Spine.skeletonCache
    ) {
      const skeletonCache = spine.Spine.skeletonCache;
      const cachePrefix = `${skeletonAlias}-${atlasAlias}-`;
      for (const cacheKey of Object.keys(skeletonCache)) {
        if (cacheKey.startsWith(cachePrefix)) {
          delete skeletonCache[cacheKey];
        }
      }
    }
    PIXI.Assets.cache.remove(skeletonAlias);
  };

  /**
   * Aliases used to instantiate a Spine container via `Spine.from`.
   */
  export type SpineAssetAliases = {
    skeletonAlias: string;
    atlasAlias: string;
  };

  /**
   * SpineManager loads Spine skeleton (`.json` / `.skel`) resources and stores
   * them in `PIXI.Assets.cache` under unique aliases, ready to be consumed by
   * `spine.Spine.from(...)`.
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
    private _loadingSpines = new Map<string, Promise<void>>();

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
      // Nothing to do: the skeleton is loaded during loadResource.
    }

    async loadResource(resourceName: string): Promise<void> {
      const resource = this._getSpineResource(resourceName);
      if (!resource) {
        logger.error(
          `Unable to find spine skeleton for resource ${resourceName}.`
        );
        return;
      }

      if (this.getSpineAliases(resource.name)) {
        return;
      }

      const game = this._resourceLoader.getRuntimeGame();
      const embeddedResourcesNames = game.getEmbeddedResourcesNames(
        resource.name
      );

      // There should be exactly one embedded resource (the atlas).
      if (embeddedResourcesNames.length !== 1) {
        logger.error(
          `Unable to find atlas metadata for resource spine skeleton ${resourceName}.`
        );
        return;
      }

      const atlasResourceName = game.resolveEmbeddedResource(
        resource.name,
        embeddedResourcesNames[0]
      );

      const inflight = this._loadingSpines.get(resource.name);
      if (inflight) {
        return inflight;
      }

      const loadingPromise: Promise<void> = this._load(
        resource,
        atlasResourceName,
        () => this._loadingSpines.get(resource.name) !== loadingPromise
      ).finally(() => {
        if (this._loadingSpines.get(resource.name) === loadingPromise) {
          this._loadingSpines.delete(resource.name);
        }
      });
      this._loadingSpines.set(resource.name, loadingPromise);
      return loadingPromise;
    }

    private async _load(
      resource: ResourceData,
      atlasResourceName: string,
      isCancelled: () => boolean
    ): Promise<void> {
      const skeletonUrl = this._resourceLoader.getFullUrl(resource.file);

      try {
        const [, response] = await Promise.all([
          this._spineAtlasManager.getOrLoad(atlasResourceName),
          fetch(skeletonUrl, {
            credentials: this._resourceLoader.checkIfCredentialsRequired(
              skeletonUrl
            )
              ? 'include'
              : 'same-origin',
          }),
        ]);
        if (isCancelled()) return;

        if (!response.ok) {
          throw new Error(
            `HTTP error while loading Spine skeleton '${resource.name}'. Status is ${response.status}.`
          );
        }

        const skeletonData: unknown = isBinarySkeletonResource(resource)
          ? new Uint8Array(await response.arrayBuffer())
          : await response.json();
        if (isCancelled()) return;

        const atlasAlias =
          this._spineAtlasManager.getAtlasAlias(atlasResourceName);
        if (!atlasAlias) {
          if (isCancelled()) return;
          throw new Error(
            `Atlas '${atlasResourceName}' was loaded but no alias is registered.`
          );
        }

        const skeletonAlias = `gdjs-spine:${++nextSpineSkeletonAliasId}:${resource.name}`;
        PIXI.Assets.cache.set(skeletonAlias, skeletonData);
        this._loadedSpines.set(resource.name, { skeletonAlias, atlasAlias });
      } catch (error) {
        if (isCancelled()) return;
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
      const aliases = this._loadedSpines.get(resourceName);
      if (!aliases) return null;
      if (!PIXI.Assets.cache.has(aliases.atlasAlias)) {
        evictCachedSpineData(aliases);
        this._loadedSpines.delete(resourceName);
        return null;
      }
      return aliases;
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

    /**
     * To be called when the game is disposed.
     */
    dispose(): void {
      for (const aliases of this._loadedSpines.values()) {
        evictCachedSpineData(aliases);
      }
      this._loadedSpines.clear();
      this._loadingSpines.clear();
    }

    unloadResource(resourceData: ResourceData): void {
      const aliases = this._loadedSpines.get(resourceData.name);
      if (aliases) {
        evictCachedSpineData(aliases);
        this._loadedSpines.delete(resourceData.name);
      }
      this._loadingSpines.delete(resourceData.name);
    }
  }
}
