/*
 * GDevelop JS Platform
 * Copyright 2013-present Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */
namespace gdjs {
  const logger = new gdjs.Logger('PIXI Spritesheet manager');

  /**
   * The standard PixiJS/TexturePacker spritesheet JSON format.
   * This follows the format described at: https://pixijs.com/7.x/guides/components/sprite-sheets
   */
  export interface SpritesheetJsonData extends PIXI.ISpritesheetData {
    // Nothing new.
  }

  const spritesheetKinds: ResourceKind[] = ['spritesheet'];

  /**
   * Key of the atlas image in the embedded resources mapping of a spritesheet
   * defined by a grid.
   */
  const spritesheetGridImageKey = 'image';

  /**
   * A grid slicing an image into frames of the same size, stored in the
   * metadata of a spritesheet resource (which then has no file).
   * Frames are named by their index, row by row.
   */
  type SpritesheetGrid = {
    columns: integer;
    rows: integer;
    frameWidth: integer;
    frameHeight: integer;
    offsetX: integer;
    offsetY: integer;
    separationX: integer;
    separationY: integer;
  };

  const toInteger = (value: any, minimum: integer): integer =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(minimum, Math.floor(value))
      : minimum;

  const readResourceMetadata = (resource: ResourceData): any => {
    if (!resource.metadata) return null;
    try {
      return JSON.parse(resource.metadata);
    } catch (error) {
      return null;
    }
  };

  /**
   * The frames of a spritesheet stored in the metadata of its resource (which
   * then has no file), like the atlases of the Sprite objects generated when
   * a game is exported.
   */
  const readSpritesheetEmbeddedData = (
    resource: ResourceData
  ): SpritesheetJsonData | null => {
    const metadata = readResourceMetadata(resource);
    const spritesheetData = metadata && metadata.spritesheetData;
    return spritesheetData && typeof spritesheetData === 'object'
      ? normalizeSpritesheetJsonData(spritesheetData)
      : null;
  };

  const readSpritesheetGrid = (
    resource: ResourceData
  ): SpritesheetGrid | null => {
    const metadata = readResourceMetadata(resource);
    const grid = metadata && metadata.spritesheetGrid;
    if (!grid || typeof grid !== 'object') return null;
    return {
      columns: toInteger(grid.columns, 1),
      rows: toInteger(grid.rows, 1),
      frameWidth: toInteger(grid.frameWidth, 1),
      frameHeight: toInteger(grid.frameHeight, 1),
      offsetX: toInteger(grid.offsetX, 0),
      offsetY: toInteger(grid.offsetY, 0),
      separationX: toInteger(grid.separationX, 0),
      separationY: toInteger(grid.separationY, 0),
    };
  };

  /**
   * Keep in sync with `makePixiSpritesheetDataFromGrid` in the editor
   * (`newIDE/app/src/ObjectEditor/Editors/Spritesheet/SpritesheetData.js`).
   */
  const makeSpritesheetDataFromGrid = (
    grid: SpritesheetGrid,
    imageWidth: float,
    imageHeight: float
  ): SpritesheetJsonData => {
    const frames: PIXI.utils.Dict<PIXI.ISpritesheetFrameData> = {};
    for (let row = 0; row < grid.rows; row++) {
      for (let column = 0; column < grid.columns; column++) {
        const index = row * grid.columns + column;
        const x = grid.offsetX + column * (grid.frameWidth + grid.separationX);
        const y = grid.offsetY + row * (grid.frameHeight + grid.separationY);
        // A frame cut by the edge of the image keeps the size of the other
        // frames: its part outside of the image is transparent ("trimmed").
        const w = Math.min(grid.frameWidth, imageWidth - x);
        const h = Math.min(grid.frameHeight, imageHeight - y);
        if (w <= 0 || h <= 0) continue;
        frames[String(index)] = {
          frame: { x, y, w, h },
          sourceSize: { w: grid.frameWidth, h: grid.frameHeight },
          spriteSourceSize: { x: 0, y: 0, w, h },
          trimmed: w < grid.frameWidth || h < grid.frameHeight,
        };
      }
    }
    return { frames, meta: { image: spritesheetGridImageKey, scale: '1' } };
  };

  const toNumber = (value: any): float =>
    typeof value === 'number' && Number.isFinite(value) ? value : 0;

  /** A frame in the PixiJS format, from its position in the image and its trimming. */
  const makePixiFrame = (
    frame: { x: float; y: float; w: float; h: float },
    sourceSize: { w: float; h: float },
    trimOffset: { x: float; y: float },
    rotated: boolean
  ): PIXI.ISpritesheetFrameData => ({
    frame,
    rotated,
    trimmed: sourceSize.w !== frame.w || sourceSize.h !== frame.h,
    spriteSourceSize: {
      x: trimOffset.x,
      y: trimOffset.y,
      w: frame.w,
      h: frame.h,
    },
    sourceSize,
  });

  /**
   * Read the frames (in the PixiJS format) and the meta of a spritesheet JSON
   * file: PixiJS/TexturePacker/Aseprite (`frames`), TexturePacker "Phaser 3"
   * (`textures[].frames`), TexturePacker "Godot" (`textures[].sprites`) and
   * Unity sprite sheets (`sheets[].sprites`). Only the first image is used.
   * Keep in sync with `readSpritesheetFramesAndMeta` in the editor.
   */
  const readSpritesheetFramesAndMeta = (
    data: any
  ): { frames: any; meta: any } | null => {
    if (data.frames) {
      return {
        frames: data.frames,
        meta: data.meta && typeof data.meta === 'object' ? data.meta : {},
      };
    }

    const texture = Array.isArray(data.textures) ? data.textures[0] : null;
    if (texture && typeof texture === 'object') {
      const meta = {
        ...(data.meta && typeof data.meta === 'object' ? data.meta : {}),
        image: texture.image,
        size: texture.size,
        scale: texture.scale || '1',
      };
      if (texture.frames) return { frames: texture.frames, meta };
      if (Array.isArray(texture.sprites)) {
        const frames: PIXI.utils.Dict<PIXI.ISpritesheetFrameData> = {};
        texture.sprites.forEach((sprite: any, index: integer) => {
          if (!sprite || !sprite.region) return;
          const region = sprite.region;
          const margin = sprite.margin || {};
          const frame = {
            x: toNumber(region.x),
            y: toNumber(region.y),
            w: toNumber(region.w),
            h: toNumber(region.h),
          };
          frames[
            typeof sprite.filename === 'string'
              ? sprite.filename
              : String(index)
          ] = makePixiFrame(
            frame,
            {
              w: frame.w + toNumber(margin.w),
              h: frame.h + toNumber(margin.h),
            },
            { x: toNumber(margin.x), y: toNumber(margin.y) },
            false
          );
        });
        return { frames, meta };
      }
    }

    const sheet = Array.isArray(data.sheets) ? data.sheets[0] : null;
    if (sheet && typeof sheet === 'object' && Array.isArray(sheet.sprites)) {
      const frames: PIXI.utils.Dict<PIXI.ISpritesheetFrameData> = {};
      sheet.sprites.forEach((sprite: any, index: integer) => {
        if (!sprite || !sprite.rect) return;
        const rect = sprite.rect;
        const originalSize = sprite.originalSize || {};
        const trimmedRect = sprite.trimmedRect || {};
        const frame = {
          x: toNumber(rect.x),
          y: toNumber(rect.y),
          w: toNumber(rect.width),
          h: toNumber(rect.height),
        };
        frames[typeof sprite.name === 'string' ? sprite.name : String(index)] =
          makePixiFrame(
            frame,
            {
              w: toNumber(originalSize.width) || frame.w,
              h: toNumber(originalSize.height) || frame.h,
            },
            { x: toNumber(trimmedRect.x), y: toNumber(trimmedRect.y) },
            !!sprite.rotated
          );
      });
      const size = sheet.size || {};
      return {
        frames,
        meta: {
          image: sheet.image,
          size: { w: toNumber(size.width), h: toNumber(size.height) },
          scale: '1',
        },
      };
    }

    return null;
  };

  /**
   * Convert the frames of the other formats, and key the frames of "Array"
   * exports by their file name.
   * Keep in sync with `normalizeSpritesheetJsonData` in the editor.
   */
  const normalizeSpritesheetJsonData = (data: any): SpritesheetJsonData => {
    if (!data || typeof data !== 'object') return data;
    const framesAndMeta = readSpritesheetFramesAndMeta(data);
    if (!framesAndMeta) return data;
    const frames: PIXI.utils.Dict<PIXI.ISpritesheetFrameData> = {};
    if (Array.isArray(framesAndMeta.frames)) {
      framesAndMeta.frames.forEach((frame: any, index: integer) => {
        frames[
          frame && typeof frame.filename === 'string'
            ? frame.filename
            : String(index)
        ] = frame;
      });
    } else {
      Object.assign(frames, framesAndMeta.frames);
    }
    return { ...data, frames, meta: framesAndMeta.meta };
  };

  /**
   * PixiSpritesheetManager loads and manages spritesheet JSON files and their associated
   * PIXI.Spritesheet objects. A spritesheet contains frame definitions that reference
   * regions within a texture atlas image.
   *
   * The spritesheet JSON format follows the standard PixiJS/TexturePacker format with:
   * - "frames": Object mapping frame names to their coordinates/dimensions in the atlas
   * - "meta": Object containing the texture atlas image reference and optional metadata
   *
   * A spritesheet can also be a grid slicing an image, stored in the resource metadata.
   * @category Resources > Images/Textures
   */
  export class PixiSpritesheetManager implements gdjs.ResourceManager {
    private _imageManager: gdjs.PixiImageManager;
    private _resourceLoader: gdjs.ResourceLoader;

    /**
     * Parsed spritesheet data (the raw JSON) for each spritesheet resource.
     */
    private _loadedSpritesheetData =
      new gdjs.ResourceCache<SpritesheetJsonData>();

    /**
     * PIXI.Spritesheet objects that have been created and parsed.
     */
    private _loadedPixiSpritesheets =
      new gdjs.ResourceCache<PIXI.Spritesheet>();

    /**
     * Promises for spritesheets that are currently being loaded.
     */
    private _loadingSpritesheets = new gdjs.ResourceCache<
      Promise<PIXI.Spritesheet>
    >();

    /**
     * @param resourceLoader The resources loader of the game.
     * @param imageManager The image manager of the game.
     */
    constructor(
      resourceLoader: gdjs.ResourceLoader,
      imageManager: gdjs.PixiImageManager
    ) {
      this._resourceLoader = resourceLoader;
      this._imageManager = imageManager;
    }

    getResourceKinds(): ResourceKind[] {
      return spritesheetKinds;
    }

    async processResource(resourceName: string): Promise<void> {
      // Do nothing because spritesheets are parsed during loading.
    }

    async loadResource(resourceName: string): Promise<void> {
      await this.getOrLoad(resourceName);
    }

    /**
     * Get the spritesheet resource data for the given resource name.
     */
    private _getSpritesheetResource(resourceName: string): ResourceData | null {
      const resource = this._resourceLoader.getResource(resourceName);
      return resource && this.getResourceKinds().includes(resource.kind)
        ? resource
        : null;
    }

    /**
     * Returns the PIXI.Spritesheet for the given resource if already loaded,
     * or loads it if not yet available.
     *
     * @param resourceName The name of the spritesheet resource.
     * @returns A promise that resolves to the PIXI.Spritesheet.
     */
    getOrLoad(resourceName: string): Promise<PIXI.Spritesheet> {
      const resource = this._getSpritesheetResource(resourceName);

      if (!resource) {
        return Promise.reject(
          `Unable to find spritesheet resource '${resourceName}'.`
        );
      }

      // Check if already loaded
      const loadedSpritesheet = this._loadedPixiSpritesheets.get(resource);
      if (loadedSpritesheet) {
        return Promise.resolve(loadedSpritesheet);
      }

      // Check if loading is in progress
      let loadingPromise = this._loadingSpritesheets.get(resource);
      if (loadingPromise) {
        return loadingPromise;
      }

      // Start loading
      loadingPromise = this._loadSpritesheet(resource);
      this._loadingSpritesheets.set(resource, loadingPromise);

      return loadingPromise;
    }

    /**
     * Load and parse a spritesheet resource.
     */
    private async _loadSpritesheet(
      resource: ResourceData
    ): Promise<PIXI.Spritesheet> {
      try {
        let jsonData: SpritesheetJsonData;
        // A grid slicing an image, or the frames of an atlas, can be stored
        // in the resource metadata, without file.
        const spritesheetGrid = readSpritesheetGrid(resource);
        const embeddedSpritesheetData = readSpritesheetEmbeddedData(resource);
        if (embeddedSpritesheetData) {
          jsonData = embeddedSpritesheetData;
        } else if (spritesheetGrid) {
          // The frames are built once the size of the image is known (below).
          jsonData = {
            frames: {},
            meta: { image: spritesheetGridImageKey, scale: '1' },
          };
        } else {
          const url = this._resourceLoader.getFullUrl(resource.file);
          const response = await fetch(url, {
            credentials: this._resourceLoader.checkIfCredentialsRequired(
              resource.file
            )
              ? 'include'
              : 'same-origin',
          });

          if (!response.ok) {
            throw new Error(
              `Failed to load spritesheet JSON: ${response.status} ${response.statusText}`
            );
          }

          jsonData = normalizeSpritesheetJsonData(await response.json());
        }
        this._loadedSpritesheetData.set(resource, jsonData);

        // Get the base texture from the image referenced in the spritesheet
        if (!jsonData.meta || !jsonData.meta.image) {
          throw new Error(
            `Spritesheet JSON is missing the 'meta.image' field: ${resource.name}`
          );
        }

        const game = this._resourceLoader.getRuntimeGame();
        const imageResourceName = game.resolveEmbeddedResource(
          resource.name,
          jsonData.meta.image
        );

        // Ensure the image is loaded
        await this._imageManager.loadResource(imageResourceName);
        const baseTexture =
          this._imageManager.getPIXITexture(imageResourceName);

        if (!baseTexture || !baseTexture.valid) {
          throw new Error(
            `Failed to load atlas texture '${imageResourceName}' for spritesheet '${resource.name}'.`
          );
        }

        if (spritesheetGrid && !embeddedSpritesheetData) {
          // Frames cut by the edge of the image must be clamped to it.
          jsonData = makeSpritesheetDataFromGrid(
            spritesheetGrid,
            baseTexture.baseTexture.realWidth,
            baseTexture.baseTexture.realHeight
          );
          this._loadedSpritesheetData.set(resource, jsonData);
        }

        // Create the PIXI.Spritesheet and parse it to generate frame `PIXI.Texture`s.
        const spritesheet = new PIXI.Spritesheet(
          baseTexture.baseTexture,
          jsonData
        );
        await spritesheet.parse();

        this._loadedPixiSpritesheets.set(resource, spritesheet);
        return spritesheet;
      } catch (error) {
        logger.error(`Error loading spritesheet '${resource.name}':`, error);
        throw error;
      }
    }

    /**
     * Check if the given spritesheet resource is loaded.
     * @param resourceName The name of the spritesheet resource.
     * @returns true if the spritesheet is loaded, false otherwise.
     */
    isLoaded(resourceName: string): boolean {
      return !!this._loadedPixiSpritesheets.getFromName(resourceName);
    }

    /**
     * Get a specific frame texture from a loaded spritesheet.
     * @param resourceName The name of the spritesheet resource.
     * @param frameName The name of the frame within the spritesheet.
     * @returns The PIXI.Texture for the frame, or the invalid texture if not found.
     */
    getSpritesheetFramePixiTexture(
      resourceName: string,
      frameName: string
    ): PIXI.Texture {
      const spritesheet =
        this._loadedPixiSpritesheets.getFromName(resourceName);

      if (!spritesheet) {
        logger.warn(
          `Spritesheet '${resourceName}' is not loaded. Returning invalid texture.`
        );
        return this._imageManager.getInvalidPIXITexture();
      }

      const texture = spritesheet.textures[frameName];

      if (!texture) {
        logger.warn(
          `Frame '${frameName}' not found in spritesheet '${resourceName}'. Returning invalid texture.`
        );
        return this._imageManager.getInvalidPIXITexture();
      }

      return texture;
    }

    // Additional getters:

    /**
     * Get the PIXI.Spritesheet for the given resource that is already loaded.
     * If the resource is not loaded, null will be returned.
     * @param resourceName The name of the spritesheet resource.
     * @returns The PIXI.Spritesheet if loaded, null otherwise.
     */
    getPixiSpritesheet(resourceName: string): PIXI.Spritesheet | null {
      return this._loadedPixiSpritesheets.getFromName(resourceName);
    }

    /**
     * Get the parsed JSON data for a loaded spritesheet.
     * @param resourceName The name of the spritesheet resource.
     * @returns The spritesheet JSON data, or null if not loaded.
     */
    getSpritesheetData(resourceName: string): SpritesheetJsonData | null {
      return this._loadedSpritesheetData.getFromName(resourceName);
    }

    /**
     * To be called when the game is disposed.
     * Clear all loaded spritesheets (both the JSON data and the associated PIXI.Spritesheet objects).
     */
    dispose(): void {
      for (const spritesheet of this._loadedPixiSpritesheets.getAllValues()) {
        spritesheet.destroy(false); // Don't destroy base texture (image manager handles that)
      }
      this._loadedPixiSpritesheets.clear();
      this._loadedSpritesheetData.clear();
      this._loadingSpritesheets.clear();
    }

    unloadResource(resourceData: ResourceData): void {
      const spritesheet = this._loadedPixiSpritesheets.getFromName(
        resourceData.name
      );
      if (spritesheet) {
        spritesheet.destroy(false); // Don't destroy base texture (image manager handles that)
        this._loadedPixiSpritesheets.delete(resourceData);
      }

      this._loadedSpritesheetData.delete(resourceData);
      this._loadingSpritesheets.delete(resourceData);
    }
  }
}
