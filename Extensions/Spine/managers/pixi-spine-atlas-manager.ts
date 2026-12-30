/*
 * GDevelop JS Platform
 * Copyright 2013-present Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  const atlasKinds: ResourceKind[] = ['atlas'];
  let nextSpineAtlasAliasId = 0;

  type SpinePixiBaseTexture = Parameters<typeof spine.SpineTexture.from>[0];

  /**
   * SpineAtlasManager loads `.atlas` files and binds their texture pages to
   * textures managed by the game's ImageManager.
   *
   * Loaded atlases are registered in `PIXI.Assets.cache` under unique aliases
   * so `spine.Spine.from(...)` can read them without going through
   * `PIXI.Assets`' global URL resolver or disposing shared textures on unload.
   *
   * @category Resources > Spine
   */
  export class SpineAtlasManager implements gdjs.ResourceManager {
    private _imageManager: ImageManager;
    private _resourceLoader: ResourceLoader;
    private _loadedSpineAtlases = new Map<
      string,
      { atlas: spine.TextureAtlas; alias: string }
    >();
    private _loadingSpineAtlases = new Map<
      string,
      Promise<spine.TextureAtlas | null>
    >();

    /**
     * @param resourceLoader The resources loader of the game.
     * @param imageManager The image manager of the game.
     */
    constructor(
      resourceLoader: gdjs.ResourceLoader,
      imageManager: ImageManager
    ) {
      this._resourceLoader = resourceLoader;
      this._imageManager = imageManager;
    }

    getResourceKinds(): ResourceKind[] {
      return atlasKinds;
    }

    async processResource(_resourceName: string): Promise<void> {
      // Nothing to do: the atlas is parsed during loadResource.
    }

    async loadResource(resourceName: string): Promise<void> {
      await this._loadOrGet(resourceName);
    }

    /**
     * Returns a cached promise resolving to the loaded atlas, loading it if needed.
     */
    async getOrLoad(resourceName: string): Promise<spine.TextureAtlas> {
      const atlas = await this._loadOrGet(resourceName);
      if (!atlas) {
        throw new Error(
          `Atlas '${resourceName}' was unloaded before finishing loading.`
        );
      }
      return atlas;
    }

    private _loadOrGet(
      resourceName: string
    ): Promise<spine.TextureAtlas | null> {
      const cached = this._loadedSpineAtlases.get(resourceName);
      if (cached) {
        return Promise.resolve(cached.atlas);
      }

      const inflight = this._loadingSpineAtlases.get(resourceName);
      if (inflight) {
        return inflight;
      }

      const resource = this._getAtlasResource(resourceName);
      if (!resource) {
        return Promise.reject(
          new Error(`Unable to find atlas for resource '${resourceName}'.`)
        );
      }

      const loadingPromise: Promise<spine.TextureAtlas | null> = this._load(
        resource,
        () => this._loadingSpineAtlases.get(resource.name) !== loadingPromise
      ).finally(() => {
        if (this._loadingSpineAtlases.get(resource.name) === loadingPromise) {
          this._loadingSpineAtlases.delete(resource.name);
        }
      });
      this._loadingSpineAtlases.set(resource.name, loadingPromise);
      return loadingPromise;
    }

    private async _load(
      resource: ResourceData,
      isCancelled: () => boolean
    ): Promise<spine.TextureAtlas | null> {
      const game = this._resourceLoader.getRuntimeGame();
      const embeddedResourcesNames = game.getEmbeddedResourcesNames(
        resource.name
      );

      if (!embeddedResourcesNames.length) {
        throw new Error(`${resource.name} does not have image metadata!`);
      }

      const imageResourceNames = new Set(
        embeddedResourcesNames.map((embeddedResourceName) =>
          game.resolveEmbeddedResource(resource.name, embeddedResourceName)
        )
      );
      const url = this._resourceLoader.getFullUrl(resource.file);

      try {
        const [response] = await Promise.all([
          fetch(url, {
            credentials: this._resourceLoader.checkIfCredentialsRequired(url)
              ? 'include'
              : 'same-origin',
          }),
          ...Array.from(imageResourceNames, (imageResourceName) =>
            this._imageManager.loadResource(imageResourceName)
          ),
        ]);
        if (isCancelled()) return null;

        if (!response.ok) {
          throw new Error(
            `HTTP error while loading Spine atlas '${resource.name}'. Status is ${response.status}.`
          );
        }
        const atlasText = await response.text();
        if (isCancelled()) return null;

        const atlas = new spine.TextureAtlas(atlasText);
        const pageResourceNames = atlas.pages.map((page) =>
          game.resolveEmbeddedResource(resource.name, page.name)
        );
        const unpreloadedNames = pageResourceNames.filter(
          (name) => !imageResourceNames.has(name)
        );
        if (unpreloadedNames.length > 0) {
          await Promise.all(
            Array.from(new Set(unpreloadedNames), (name) =>
              this._imageManager.loadResource(name)
            )
          );
          if (isCancelled()) return null;
        }

        for (let i = 0; i < atlas.pages.length; i++) {
          const pixiTexture = this._imageManager.getPIXITexture(
            pageResourceNames[i]
          );
          atlas.pages[i].setTexture(
            spine.SpineTexture.from(
              pixiTexture.baseTexture as unknown as SpinePixiBaseTexture
            )
          );
        }

        const alias = `gdjs-spine-atlas:${++nextSpineAtlasAliasId}:${resource.name}`;
        PIXI.Assets.cache.set(alias, atlas);
        this._loadedSpineAtlases.set(resource.name, { atlas, alias });
        return atlas;
      } catch (error) {
        if (isCancelled()) return null;
        throw error;
      }
    }

    /**
     * Check if the given atlas resource was loaded.
     * @param resourceName The name of the atlas resource.
     */
    isLoaded(resourceName: string): boolean {
      return this._loadedSpineAtlases.has(resourceName);
    }

    /**
     * Returns the alias used to register the atlas in PIXI.Assets,
     * or null if the resource is not loaded.
     */
    getAtlasAlias(resourceName: string): string | null {
      return this._loadedSpineAtlases.get(resourceName)?.alias || null;
    }

    /**
     * Returns the loaded TextureAtlas for the given resource, if available.
     */
    getAtlasTexture(resourceName: string): spine.TextureAtlas | null {
      return this._loadedSpineAtlases.get(resourceName)?.atlas || null;
    }

    private _getAtlasResource(resourceName: string): ResourceData | null {
      const resource = this._resourceLoader.getResource(resourceName);
      return resource && this.getResourceKinds().includes(resource.kind)
        ? resource
        : null;
    }

    /**
     * To be called when the game is disposed.
     */
    dispose(): void {
      for (const { alias } of this._loadedSpineAtlases.values()) {
        PIXI.Assets.cache.remove(alias);
      }
      this._loadedSpineAtlases.clear();
      this._loadingSpineAtlases.clear();
    }

    unloadResource(resourceData: ResourceData): void {
      const loaded = this._loadedSpineAtlases.get(resourceData.name);
      if (loaded) {
        // Remove only the cache alias without calling atlas.dispose(), as page
        // textures are owned and destroyed by ImageManager.
        PIXI.Assets.cache.remove(loaded.alias);
        this._loadedSpineAtlases.delete(resourceData.name);
      }
      this._loadingSpineAtlases.delete(resourceData.name);
    }
  }
}
