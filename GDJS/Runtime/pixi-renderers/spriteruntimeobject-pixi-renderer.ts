namespace gdjs {
  export interface PixiImageManager {
    _pixiAnimationFrameTextureManager: PixiAnimationFrameTextureManager;
  }
  /**
   * The renderer for a gdjs.SpriteRuntimeObject using PixiJS.
   * @category Renderers > Sprite
   */
  export class SpriteRuntimeObjectPixiRenderer {
    _object: gdjs.SpriteRuntimeObject;
    _spriteDirty: boolean = true;
    _textureDirty: boolean = true;
    _sprite: PIXI.Sprite;
    _cachedWidth: float = 0;
    _cachedHeight: float = 0;

    /**
     * @param runtimeObject The object
     * @param instanceContainer The scene
     */
    constructor(
      runtimeObject: gdjs.SpriteRuntimeObject,
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {
      this._object = runtimeObject;
      const imageManager = instanceContainer.getGame().getImageManager();
      this._sprite = new PIXI.Sprite(imageManager.getInvalidPIXITexture());
      const layer = instanceContainer.getLayer('');
      if (layer) {
        layer
          .getRenderer()
          .addRendererObject(this._sprite, runtimeObject.getZOrder());
      }
    }

    reinitialize(
      runtimeObject: gdjs.SpriteRuntimeObject,
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {
      this._object = runtimeObject;
      this._spriteDirty = true;
      this._textureDirty = true;
      this._sprite.tint = 0xffffff;
      const layer = instanceContainer.getLayer('');
      if (layer) {
        layer
          .getRenderer()
          .addRendererObject(this._sprite, runtimeObject.getZOrder());
      }
    }

    getRendererObject() {
      return this._sprite;
    }

    /**
     * Update the internal PIXI.Sprite position, angle...
     */
    _updatePIXISprite() {
      const animationFrame = this._object._animator.getCurrentFrame();
      if (
        animationFrame === null &&
        !this._object.getInstanceContainer().getGame().isInGameEdition()
      ) {
        // Sprites without any animation are hidden at runtime.
        this._sprite.visible = false;
        this._sprite.alpha = 0;
        this._cachedWidth = 0;
        this._cachedHeight = 0;
        this._spriteDirty = false;
        return;
      }
      let centerX = 0;
      let centerY = 0;
      let originX = 0;
      let originY = 0;
      if (animationFrame) {
        centerX = animationFrame.center.x;
        centerY = animationFrame.center.y;
        originX = animationFrame.origin.x;
        originY = animationFrame.origin.y;
      } else {
        centerX = this._sprite.texture.orig.width / 2;
        centerY = this._sprite.texture.orig.height / 2;
        originX = 0;
        originY = 0;
      }
      const scaleX = this._object._scaleX * this._object._preScale;
      const scaleY = this._object._scaleY * this._object._preScale;
      this._sprite.anchor.x = centerX / this._sprite.texture.orig.width;
      this._sprite.anchor.y = centerY / this._sprite.texture.orig.height;
      this._sprite.position.x =
        this._object.x + (centerX - originX) * Math.abs(scaleX);
      this._sprite.position.y =
        this._object.y + (centerY - originY) * Math.abs(scaleY);
      this._sprite.rotation = gdjs.toRad(this._object.angle);
      this._sprite.visible = !this._object.hidden;
      this._sprite.blendMode = this._object._blendMode;
      this._sprite.alpha = this._object.opacity / 255;
      this._sprite.scale.x = scaleX;
      this._sprite.scale.y = scaleY;
      this._cachedWidth = Math.abs(this._sprite.width);
      this._cachedHeight = Math.abs(this._sprite.height);

      this._spriteDirty = false;
    }

    /**
     * Call this to make sure the sprite is ready to be rendered.
     */
    ensureUpToDate() {
      if (this._spriteDirty) {
        this._updatePIXISprite();
      }
    }

    /**
     * Update the internal texture of the PIXI sprite.
     */
    updateFrame(animationFrame: gdjs.SpriteAnimationFrame<PIXI.Texture>): void {
      this._spriteDirty = true;
      this._sprite.texture = animationFrame.texture;
    }

    update(): void {
      this._spriteDirty = true;
    }

    updateX(): void {
      const animationFrame =
        this._object._animator.getCurrentFrame() as SpriteAnimationFrame<PIXI.Texture> | null;
      const originToCenter = animationFrame
        ? animationFrame.center.x - animationFrame.origin.x
        : this.getUnscaledWidth() / 2;
      this._sprite.position.x =
        this._object.x +
        originToCenter *
          Math.abs(this._object._scaleX * this._object._preScale);
    }

    updateY(): void {
      const animationFrame =
        this._object._animator.getCurrentFrame() as SpriteAnimationFrame<PIXI.Texture> | null;
      const originToCenter = animationFrame
        ? animationFrame.center.y - animationFrame.origin.y
        : this.getUnscaledHeight() / 2;
      this._sprite.position.y =
        this._object.y +
        originToCenter *
          Math.abs(this._object._scaleY * this._object._preScale);
    }

    updateAngle(): void {
      this._sprite.rotation = gdjs.toRad(this._object.angle);
    }

    updateOpacity(): void {
      this._sprite.alpha = this._object.opacity / 255;
    }

    updateVisibility(): void {
      this._sprite.visible = !this._object.hidden;
    }

    setColor(rgbOrHexColor: string): void {
      this._sprite.tint = gdjs.rgbOrHexStringToNumber(rgbOrHexColor);
    }

    getColor() {
      const rgb = new PIXI.Color(this._sprite.tint).toRgbArray();
      return (
        Math.round(rgb[0] * 255) +
        ';' +
        Math.round(rgb[1] * 255) +
        ';' +
        Math.round(rgb[2] * 255)
      );
    }

    getWidth(): float {
      if (this._spriteDirty) {
        this._updatePIXISprite();
      }
      return this._cachedWidth;
    }

    getHeight(): float {
      if (this._spriteDirty) {
        this._updatePIXISprite();
      }
      return this._cachedHeight;
    }

    getUnscaledWidth(): float {
      return this._sprite.texture.orig.width;
    }

    getUnscaledHeight(): float {
      return this._sprite.texture.orig.height;
    }

    static getAnimationFrameTextureManager(
      imageManager: gdjs.PixiImageManager,
      spritesheetManager: gdjs.PixiSpritesheetManager
    ): PixiAnimationFrameTextureManager {
      if (!imageManager._pixiAnimationFrameTextureManager) {
        imageManager._pixiAnimationFrameTextureManager =
          new PixiAnimationFrameTextureManager(
            imageManager,
            spritesheetManager
          );
      }
      return imageManager._pixiAnimationFrameTextureManager;
    }
  }

  /**
   * @category Renderers > Sprite
   */
  class PixiAnimationFrameTextureManager
    implements gdjs.AnimationFrameTextureManager<PIXI.Texture>
  {
    private _imageManager: gdjs.PixiImageManager;
    private _spritesheetManager: gdjs.PixiSpritesheetManager;

    constructor(
      imageManager: gdjs.PixiImageManager,
      spritesheetManager: gdjs.PixiSpritesheetManager
    ) {
      this._imageManager = imageManager;
      this._spritesheetManager = spritesheetManager;
    }

    getAnimationFrameTexture(imageName: string) {
      return this._imageManager.getPIXITexture(imageName);
    }

    /**
     * Get a texture from a spritesheet frame.
     * @param spritesheetResourceName The spritesheet resource name.
     * @param frameName The frame name within the spritesheet.
     * @returns The texture for the specified frame.
     */
    getAnimationFrameTextureFromSpritesheet(
      spritesheetResourceName: string,
      frameName: string
    ): PIXI.Texture {
      return this._spritesheetManager.getSpritesheetFramePixiTexture(
        spritesheetResourceName,
        frameName
      );
    }

    getAnimationFrameWidth(pixiTexture: PIXI.Texture) {
      return pixiTexture.orig.width;
    }

    getAnimationFrameHeight(pixiTexture: PIXI.Texture) {
      return pixiTexture.orig.height;
    }
  }

  // Register the class to let the engine use it.
  /**
   * @category Renderers > Sprite
   */
  export const SpriteRuntimeObjectRenderer = SpriteRuntimeObjectPixiRenderer;
  /**
   * @category Renderers > Sprite
   */
  export type SpriteRuntimeObjectRenderer = SpriteRuntimeObjectPixiRenderer;
}
