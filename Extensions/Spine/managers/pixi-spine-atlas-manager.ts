/*
 * GDevelop JS Platform
 * Copyright 2013-present Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  const logger = new gdjs.Logger('Spine Atlas Manager');

  const atlasKinds: ResourceKind[] = ['atlas'];

  type SpineAtlasAsset = {
    textureAtlas: spine.TextureAtlas;
    alias: string;
  };

  /**
   * SpineAtlasManager loads `.atlas` files via the official `@esotericsoftware/spine-pixi-v7`
   * Pixi atlas loader, sharing texture pages with the engine's ImageManager.
   *
   * The loader is auto-registered by the `spine-pixi-v7` IIFE bundle. We simply prepare
   * the asset metadata (`data.images`) so that PIXI.Assets binds atlas pages to the
   * already-loaded base textures instead of fetching them again.
   *
   * @category Resources > Spine
   */
  export class SpineAtlasManager implements gdjs.ResourceManager {
    private _imageManager: ImageManager;
    private _resourceLoader: ResourceLoader;
    private _loadedSpineAtlases = new Map<string, SpineAtlasAsset>();
    private _loadingSpineAtlases = new Map<
      string,
      Promise<SpineAtlasAsset | null>
    >();
    private _unloadingSpineAtlases = new Map<string, Promise<void>>();
    private _loadGenerations = new Map<string, number>();
    private _disposeGeneration = 0;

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
      // The spine-pixi-v7 atlas loader parses the resource itself.
    }

    async loadResource(resourceName: string): Promise<void> {
      await this.getOrLoad(resourceName);
    }

    /**
     * Returns the loaded atlas, sharing any pending load for the same resource.
     */
    async getOrLoad(resourceName: string): Promise<spine.TextureAtlas | null> {
      const resource = this._getAtlasResource(resourceName);
      if (!resource) {
        throw new Error(`Unable to find atlas for resource '${resourceName}'.`);
      }

      const cachedAtlas = this._loadedSpineAtlases.get(resource.name);
      if (cachedAtlas) {
        return cachedAtlas.textureAtlas;
      }

      const inflight = this._loadingSpineAtlases.get(resource.name);
      if (inflight) {
        const result = await inflight;
        return result ? result.textureAtlas : null;
      }

      const generation = (this._loadGenerations.get(resource.name) || 0) + 1;
      this._loadGenerations.set(resource.name, generation);
      const disposeGeneration = this._disposeGeneration;

      // Capture the preceding unload before publishing this load, so a later
      // unload can wait for it without creating a circular dependency.
      const loadingPromise = Promise.resolve(
        this._unloadingSpineAtlases.get(resource.name)
      )
        .then(() => this._load(resource, generation, disposeGeneration))
        .then((atlas) => {
          if (
            atlas &&
            this._loadingSpineAtlases.get(resource.name) === loadingPromise &&
            this._loadGenerations.get(resource.name) === generation &&
            this._disposeGeneration === disposeGeneration
          ) {
            this._loadedSpineAtlases.set(resource.name, atlas);
          }
          return atlas;
        })
        .finally(() => {
          if (this._loadingSpineAtlases.get(resource.name) === loadingPromise) {
            this._loadingSpineAtlases.delete(resource.name);
          }
        });
      this._loadingSpineAtlases.set(resource.name, loadingPromise);
      const result = await loadingPromise;
      return result ? result.textureAtlas : null;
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

    private _buildIsolatedSrc(url: string, resourceName: string): string {
      if (url.startsWith('data:')) {
        return url;
      }
      const separator = url.includes('#') ? '&' : '#';
      return `${url}${separator}gd-resource=${encodeURIComponent(resourceName)}`;
    }

    private _getPreferCreateImageBitmap(): boolean | undefined {
      const loadTexturesParser = PIXI.Assets.loader.parsers.find(
        (parser) => parser.name === 'loadTextures'
      );
      return loadTexturesParser && loadTexturesParser.config
        ? loadTexturesParser.config.preferCreateImageBitmap
        : undefined;
    }

    private async _load(
      resource: ResourceData,
      generation: number,
      disposeGeneration: number
    ): Promise<SpineAtlasAsset | null> {
      const game = this._resourceLoader.getRuntimeGame();
      const embeddedResourcesNames = game.getEmbeddedResourcesNames(
        resource.name
      );

      if (!embeddedResourcesNames.length) {
        throw new Error(`${resource.name} does not have image metadata!`);
      }

      if (this._isSuperseded(resource.name, generation, disposeGeneration)) {
        return null;
      }

      const url = this._resourceLoader.getFullUrl(resource.file);
      const src = this._buildIsolatedSrc(url, resource.name);
      const alias = `${resource.name}::${url}`;

      const images: { [key: string]: PIXI.BaseTexture } = {};
      await Promise.all(
        embeddedResourcesNames.map(async (embeddedResourceName) => {
          const mappedResourceName = game.resolveEmbeddedResource(
            resource.name,
            embeddedResourceName
          );
          await this._imageManager.loadResource(mappedResourceName);
          if (
            this._isSuperseded(resource.name, generation, disposeGeneration)
          ) {
            return;
          }
          // The v7 atlas loader expects BaseTexture instances when sharing pages
          // with already-loaded textures.
          images[embeddedResourceName] =
            this._imageManager.getPIXITexture(mappedResourceName).baseTexture;
        })
      );

      if (this._isSuperseded(resource.name, generation, disposeGeneration)) {
        return null;
      }

      // If any page texture was destroyed concurrently (e.g. scene unload
      // destroyed ImageManager textures mid-load), abort cleanly instead of
      // passing a destroyed BaseTexture (resource === null) into SpineTexture.
      for (const embeddedResourceName of embeddedResourcesNames) {
        const baseTexture = images[embeddedResourceName];
        if (!baseTexture || baseTexture.destroyed || !baseTexture.resource) {
          return null;
        }
      }

      const oldPreferCreateImageBitmap = this._getPreferCreateImageBitmap();

      PIXI.Assets.setPreferences({
        preferWorkers: false,
        crossOrigin: this._resourceLoader.checkIfCredentialsRequired(url)
          ? 'use-credentials'
          : 'anonymous',
      });
      PIXI.Assets.add({
        alias,
        src,
        loadParser: 'spineTextureAtlasLoader',
        data: { images },
      });
      // Clear PIXI.Assets.resolver._resolverHash (https://github.com/pixijs/pixijs/issues/10069)
      // so resolve() picks up the newly registered data.images BaseTextures.
      PIXI.Assets.resolver.prefer();

      try {
        const textureAtlas = await PIXI.Assets.load<spine.TextureAtlas>(alias);
        if (this._isSuperseded(resource.name, generation, disposeGeneration)) {
          for (const page of textureAtlas.pages) {
            page.texture = null;
          }
          await PIXI.Assets.unload(alias).catch(() => {});
          PIXI.Assets.resolver.prefer();
          return null;
        }
        return { textureAtlas, alias };
      } catch (error) {
        if (oldPreferCreateImageBitmap !== undefined) {
          PIXI.Assets.setPreferences({
            preferCreateImageBitmap: oldPreferCreateImageBitmap,
          });
        }
        await PIXI.Assets.unload(alias).catch(() => {});
        PIXI.Assets.resolver.prefer();
        if (this._isSuperseded(resource.name, generation, disposeGeneration)) {
          return null;
        }
        throw error;
      }
    }

    /**
     * Check if the given atlas resource was loaded.
     * @param resourceName The name of the atlas resource.
     */
    isLoaded(resourceName: string): boolean {
      return !!this.getAtlasTexture(resourceName);
    }

    /**
     * Returns the alias used to register the atlas in PIXI.Assets,
     * or null if the resource is not loaded.
     */
    getAtlasAlias(resourceName: string): string | null {
      const resource = this._getAtlasResource(resourceName);
      if (!resource) return null;
      const atlas = this._loadedSpineAtlases.get(resource.name);
      return atlas ? atlas.alias : null;
    }

    /**
     * Returns the loaded TextureAtlas for the given resource, if available.
     */
    getAtlasTexture(resourceName: string): spine.TextureAtlas | null {
      const resource = this._getAtlasResource(resourceName);
      const atlas = resource && this._loadedSpineAtlases.get(resource.name);
      return atlas ? atlas.textureAtlas : null;
    }

    private _getAtlasResource(resourceName: string): ResourceData | null {
      const resource = this._resourceLoader.getResource(resourceName);
      return resource && this.getResourceKinds().includes(resource.kind)
        ? resource
        : null;
    }

    private _unloadAtlasAsset(loadedAtlas: SpineAtlasAsset): Promise<void> {
      // Page textures are borrowed from ImageManager, which owns disposal.
      for (const page of loadedAtlas.textureAtlas.pages) {
        page.texture = null;
      }
      return PIXI.Assets.unload(loadedAtlas.alias);
    }

    /**
     * To be called when the game is disposed.
     */
    dispose(): void {
      this._disposeGeneration++;

      const loadedAtlases = Array.from(this._loadedSpineAtlases.values());
      const loadingAtlases = Array.from(this._loadingSpineAtlases.values());

      this._loadedSpineAtlases.clear();
      this._loadingSpineAtlases.clear();
      this._unloadingSpineAtlases.clear();
      this._loadGenerations.clear();

      for (const loadedAtlas of loadedAtlases) {
        this._unloadAtlasAsset(loadedAtlas)
          .catch(() => {})
          .finally(() => {
            PIXI.Assets.resolver.prefer();
          });
      }
      for (const loadingPromise of loadingAtlases) {
        loadingPromise
          .then(
            (loadedAtlas) => {
              if (!loadedAtlas) return;
              return this._unloadAtlasAsset(loadedAtlas);
            },
            () => {}
          )
          .catch(() => {})
          .finally(() => {
            PIXI.Assets.resolver.prefer();
          });
      }
      if (loadedAtlases.length > 0 || loadingAtlases.length > 0) {
        PIXI.Assets.resolver.prefer();
      }
    }

    unloadResource(resourceData: ResourceData): Promise<void> {
      const resourceName = resourceData.name;
      this._loadGenerations.set(
        resourceName,
        (this._loadGenerations.get(resourceName) || 0) + 1
      );

      const atlas = this._loadedSpineAtlases.get(resourceName);
      const loading = this._loadingSpineAtlases.get(resourceName);
      if (!atlas && !loading) {
        return (
          this._unloadingSpineAtlases.get(resourceName) || Promise.resolve()
        );
      }

      this._loadedSpineAtlases.delete(resourceName);
      this._loadingSpineAtlases.delete(resourceName);

      const unloadPromise = (
        loading
          ? loading.then(
              (value) => value,
              () => null
            )
          : Promise.resolve(atlas)
      )
        .then(async (loadedAtlas) => {
          if (!loadedAtlas) return;
          await this._unloadAtlasAsset(loadedAtlas);
        })
        .catch((error) => {
          logger.error(
            `Error while unloading spine atlas resource ${resourceData.name}: ${error}`
          );
        })
        .finally(() => {
          PIXI.Assets.resolver.prefer();
          if (this._unloadingSpineAtlases.get(resourceName) === unloadPromise) {
            this._unloadingSpineAtlases.delete(resourceName);
          }
        });
      this._unloadingSpineAtlases.set(resourceName, unloadPromise);
      return unloadPromise;
    }
  }
}
