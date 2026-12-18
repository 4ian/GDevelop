// @flow
import RenderedInstance from './RenderedInstance';
import PixiResourcesLoader from '../../ObjectsRendering/PixiResourcesLoader';
import ResourcesLoader from '../../ResourcesLoader';
import * as PIXI from 'pixi.js-legacy';
import {
  type Thumbnail,
  getThumbnailFromSprite,
  makeThumbnailFromUrl,
} from '../Thumbnail';
const gd: libGDevelop = global.gd;

/**
 * Renderer for gd.SpriteObject
 */
export default class RenderedSpriteInstance extends RenderedInstance {
  _renderedAnimation: number;
  _renderedDirection: number;
  _centerX: number;
  _centerY: number;
  _originX: number;
  _originY: number;
  _sprite: ?gdSprite = null;
  _shouldNotRotate: boolean = false;
  _preScale = 1;

  _currentSpritesheetResourceName: string = '';
  _currentSpritesheetFrameName: string = '';

  constructor(
    project: gdProject,
    instance: gdInitialInstance,
    associatedObjectConfiguration: gdObjectConfiguration,
    // $FlowFixMe[value-as-type]
    pixiContainer: PIXI.Container,
    pixiResourcesLoader: Class<PixiResourcesLoader>
  ) {
    super(
      project,
      instance,
      associatedObjectConfiguration,
      pixiContainer,
      pixiResourcesLoader
    );

    this._renderedAnimation = 0;
    this._renderedDirection = 0;
    this._centerX = 0;
    this._centerY = 0;
    this._originX = 0;
    this._originY = 0;

    //Setup the PIXI object:
    this._pixiObject = new PIXI.Sprite(
      this._pixiResourcesLoader.getInvalidPIXITexture()
    );
    this._pixiContainer.addChild(this._pixiObject);
    this.updatePIXITextureAndSprite();
  }

  onRemovedFromScene(): void {
    super.onRemovedFromScene();
    // Keep textures because they are shared by all sprites.
    this._pixiObject.destroy(false);
    // Avoid to use _pixiObject after destroy is called.
    // It can happen when onRemovedFromScene and update cross each other.
    this._pixiObject = null;
  }

  /**
   * Return a Thumbnail for the specified object.
   */
  static getThumbnail(
    project: gdProject,
    resourcesLoader: Class<ResourcesLoader>,
    objectConfiguration: gdObjectConfiguration
  ): Thumbnail {
    const spriteConfiguration = gd.asSpriteConfiguration(objectConfiguration);
    const animations = spriteConfiguration.getAnimations();

    if (
      animations.getAnimationsCount() > 0 &&
      animations.getAnimation(0).getDirectionsCount() > 0 &&
      animations
        .getAnimation(0)
        .getDirection(0)
        .getSpritesCount() > 0
    ) {
      const sprite = animations
        .getAnimation(0)
        .getDirection(0)
        .getSprite(0);
      return getThumbnailFromSprite(sprite, resourcesLoader, project);
    }

    return makeThumbnailFromUrl('res/unknown32.png');
  }

  updatePIXISprite(): void {
    // Avoid to use _pixiObject after destroy is called.
    // It can happen when onRemovedFromScene and update cross each other.
    if (!this._pixiObject) {
      return;
    }
    const objectTexture = this._pixiObject.texture;
    // In case the texture is not loaded yet, we don't want to crash.
    if (!objectTexture || !objectTexture.orig) return;

    this._pixiObject.anchor.x = this._centerX / objectTexture.orig.width;
    this._pixiObject.anchor.y = this._centerY / objectTexture.orig.height;
    this._pixiObject.rotation = this._shouldNotRotate
      ? 0
      : RenderedInstance.toRad(this._instance.getAngle());
    if (this._instance.hasCustomSize()) {
      this._pixiObject.scale.x =
        this.getCustomWidth() / objectTexture.orig.width;
      this._pixiObject.scale.y =
        this.getCustomHeight() / objectTexture.orig.height;
    } else {
      this._pixiObject.scale.x = this._preScale;
      this._pixiObject.scale.y = this._preScale;
    }
    this._pixiObject.position.x =
      this._instance.getX() +
      (this._centerX - this._originX) * Math.abs(this._pixiObject.scale.x);
    this._pixiObject.position.y =
      this._instance.getY() +
      (this._centerY - this._originY) * Math.abs(this._pixiObject.scale.y);

    // Do not hide completely an object so it can still be manipulated
    const alphaForDisplay = Math.max(this._instance.getOpacity() / 255, 0.5);
    this._pixiObject.alpha = alphaForDisplay;

    this._pixiObject.scale.x =
      Math.abs(this._pixiObject.scale.x) *
      (this._instance.isFlippedX() ? -1 : 1);
    this._pixiObject.scale.y =
      Math.abs(this._pixiObject.scale.y) *
      (this._instance.isFlippedY() ? -1 : 1);
  }

  updateSprite(): boolean {
    this._sprite = null;
    this._shouldNotRotate = false;

    const spriteConfiguration = gd.asSpriteConfiguration(
      this._associatedObjectConfiguration
    );
    this._preScale = spriteConfiguration.getPreScale();
    const animations = spriteConfiguration.getAnimations();
    if (animations.hasNoAnimations()) return false;

    this._renderedAnimation = this._instance.getRawDoubleProperty('animation');
    if (this._renderedAnimation >= animations.getAnimationsCount())
      this._renderedAnimation = 0;

    const animation = animations.getAnimation(this._renderedAnimation);
    if (animation.hasNoDirections()) return false;

    this._renderedDirection = 0;
    if (animation.useMultipleDirections()) {
      let normalizedAngle = Math.floor(this._instance.getAngle()) % 360;
      if (normalizedAngle < 0) normalizedAngle += 360;

      this._renderedDirection = Math.round(normalizedAngle / 45) % 8;
    }

    if (this._renderedDirection >= animation.getDirectionsCount())
      this._renderedDirection = 0;

    const direction = animation.getDirection(this._renderedDirection);

    if (direction.getSpritesCount() === 0) return false;

    this._shouldNotRotate = animation.useMultipleDirections();
    this._sprite = direction.getSprite(0);
    return true;
  }

  updatePIXITextureAndSprite(): void {
    // Avoid to use _pixiObject after destroy is called.
    // It can happen when onRemovedFromScene and update cross each other.
    if (!this._pixiObject) {
      return;
    }
    this.updateSprite();
    const sprite = this._sprite;
    if (!sprite) {
      // No sprite is currently selected (e.g. the object has no animations yet).
      // If the current texture has been destroyed (should not happen, but extra safety),
      // swap it with the placeholder.
      if (
        !this._pixiObject.texture ||
        !this._pixiObject.texture.orig ||
        !this._pixiObject.texture.baseTexture
      ) {
        this._pixiObject.texture = this._pixiResourcesLoader.getInvalidPIXITexture();
      }
      return;
    }

    if (sprite.usesSpritesheetFrame()) {
      // Read the names now: the sprite may be deleted while the spritesheet loads.
      const spritesheetResourceName = sprite.getSpritesheetResourceName();
      const spritesheetFrameName = sprite.getSpritesheetFrameName();
      if (
        this._currentSpritesheetResourceName !== spritesheetResourceName ||
        this._currentSpritesheetFrameName !== spritesheetFrameName
      ) {
        this._currentSpritesheetResourceName = spritesheetResourceName;
        this._currentSpritesheetFrameName = spritesheetFrameName;
        (async () => {
          const texture = await this._pixiResourcesLoader.getSpritesheetFramePIXITexture(
            this._project,
            spritesheetResourceName,
            spritesheetFrameName
          );
          if (this._wasDestroyed) return;
          // Another frame may have been requested while this one was loading.
          if (
            this._currentSpritesheetResourceName !== spritesheetResourceName ||
            this._currentSpritesheetFrameName !== spritesheetFrameName
          ) {
            return;
          }

          this._pixiObject.texture = texture;
          this.updatePIXITextureAndSprite();
        })();
        return;
      }
    } else {
      this._currentSpritesheetResourceName = '';
      this._currentSpritesheetFrameName = '';
      const texture = this._pixiResourcesLoader.getPIXITexture(
        this._project,
        sprite.getImageName()
      );
      this._pixiObject.texture = texture;

      if (!texture.baseTexture || !texture.baseTexture.valid) {
        // Post pone texture update if texture is not loaded.
        texture.once('update', () => {
          if (this._wasDestroyed) return;
          this.updatePIXITextureAndSprite();
        });
        return;
      }
    }

    const origin = sprite.getOrigin();
    this._originX = origin.getX();
    this._originY = origin.getY();

    const texture = this._pixiObject.texture;
    if (!texture.baseTexture || !texture.baseTexture.valid) {
      return; // Should never happen.
    }

    if (sprite.isDefaultCenterPoint()) {
      this._centerX = texture.orig.width / 2;
      this._centerY = texture.orig.height / 2;
    } else {
      const center = sprite.getCenter();
      this._centerX = center.getX();
      this._centerY = center.getY();
    }

    this.updatePIXISprite();
  }

  update(): void {
    if (!this._pixiObject) return;
    const animation = this._instance.getRawDoubleProperty('animation');

    // Extra safety check.
    const currentTexture = this._pixiObject.texture;
    const isCurrentTextureDestroyed =
      !currentTexture || !currentTexture.orig || !currentTexture.baseTexture;
    if (isCurrentTextureDestroyed) {
      console.warn(
        'Current texture for a RenderedSpriteInstance is destroyed. This should never happen - verify how resources are (re)loaded.'
      );
    }

    if (this._renderedAnimation !== animation || isCurrentTextureDestroyed) {
      this.updatePIXITextureAndSprite();
    } else {
      this.updatePIXISprite();
    }
  }

  getOriginX(): number {
    if (!this._sprite || !this._pixiObject) return 0;

    return this._sprite.getOrigin().getX() * Math.abs(this._pixiObject.scale.x);
  }

  getOriginY(): number {
    if (!this._sprite || !this._pixiObject) return 0;

    return this._sprite.getOrigin().getY() * Math.abs(this._pixiObject.scale.y);
  }

  getDefaultWidth(): number {
    const objectTextureFrame = this._pixiObject.texture;
    // In case the texture is not loaded yet, we don't want to crash.
    if (!objectTextureFrame || !objectTextureFrame.orig) return 32;

    return Math.abs(objectTextureFrame.orig.width) * this._preScale;
  }

  getDefaultHeight(): number {
    const objectTextureFrame = this._pixiObject.texture;
    // In case the texture is not loaded yet, we don't want to crash.
    if (!objectTextureFrame || !objectTextureFrame.orig) return 32;

    return Math.abs(objectTextureFrame.orig.height) * this._preScale;
  }

  getCenterX(): number {
    if (!this._sprite || !this._pixiObject) return 0;
    return (
      this._centerX * Math.abs(this._pixiObject.scale.x) // This is equivalent to `this._animationFrame.center.x * Math.abs(this._scaleX)` in the runtime.
    );
  }

  getCenterY(): number {
    if (!this._sprite || !this._pixiObject) return 0;
    return (
      this._centerY * Math.abs(this._pixiObject.scale.y) // This is equivalent to `this._animationFrame.center.y * Math.abs(this._scaleY)` in the runtime.
    );
  }
}
