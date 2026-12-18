// @flow
import RenderedInstance from './RenderedInstance';
import PixiResourcesLoader from '../../ObjectsRendering/PixiResourcesLoader';
import ResourcesLoader from '../../ResourcesLoader';
import * as PIXI from 'pixi.js-legacy';
import { type Thumbnail, makeThumbnailFromUrl } from '../Thumbnail';
const gd: libGDevelop = global.gd;

/**
 * Renderer for gd.TiledSpriteObject
 */
export default class RenderedTiledSpriteInstance extends RenderedInstance {
  // $FlowFixMe[value-as-type]
  _texture: PIXI.Texture;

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

    //Setup the PIXI object:
    const tiledSprite = gd.asTiledSpriteConfiguration(
      associatedObjectConfiguration
    );
    this._texture = tiledSprite.getTexture();
    this._pixiObject = new PIXI.TilingSprite(
      PixiResourcesLoader.getPIXITexture(project, tiledSprite.getTexture()),
      tiledSprite.getWidth(),
      tiledSprite.getHeight()
    );
    this._pixiObject.anchor.x = 0.5;
    this._pixiObject.anchor.y = 0.5;
    this._pixiContainer.addChild(this._pixiObject);
  }

  onRemovedFromScene(): void {
    super.onRemovedFromScene();
    // Keep textures because they are shared by all sprites.
    this._pixiObject.destroy(false);
  }

  /**
   * Return a Thumbnail for the specified object.
   */
  static getThumbnail(
    project: gdProject,
    resourcesLoader: Class<ResourcesLoader>,
    objectConfiguration: gdObjectConfiguration
  ): Thumbnail {
    const tiledSprite = gd.asTiledSpriteConfiguration(objectConfiguration);

    return makeThumbnailFromUrl(
      ResourcesLoader.getResourceFullUrl(project, tiledSprite.getTexture(), {})
    );
  }

  update() {
    const tiledSprite = gd.asTiledSpriteConfiguration(
      this._associatedObjectConfiguration
    );
    if (this._instance.hasCustomSize()) {
      this._pixiObject.width = this.getCustomWidth();
      this._pixiObject.height = this.getCustomHeight();
    } else {
      this._pixiObject.width = tiledSprite.getWidth();
      this._pixiObject.height = tiledSprite.getHeight();
    }

    // Extra safety check.
    const currentTexture = this._pixiObject.texture;
    const isCurrentTextureDestroyed =
      !currentTexture || !currentTexture.orig || !currentTexture.baseTexture;
    if (isCurrentTextureDestroyed) {
      console.warn(
        'Current texture for a RenderedSpriteInstance is destroyed. This should never happen - verify how resources are (re)loaded.'
      );
    }

    if (
      this._texture !== tiledSprite.getTexture() ||
      isCurrentTextureDestroyed
    ) {
      this._texture = tiledSprite.getTexture();
      this._pixiObject.texture = PixiResourcesLoader.getPIXITexture(
        this._project,
        tiledSprite.getTexture()
      );
    }

    this._pixiObject.x = this._instance.getX() + this._pixiObject.width / 2;
    this._pixiObject.y = this._instance.getY() + this._pixiObject.height / 2;
    this._pixiObject.rotation = RenderedInstance.toRad(
      this._instance.getAngle()
    );

    // Do not hide completely an object so it can still be manipulated
    const alphaForDisplay = Math.max(this._instance.getOpacity() / 255, 0.5);
    this._pixiObject.alpha = alphaForDisplay;
  }

  getDefaultWidth(): any {
    const tiledSprite = gd.asTiledSpriteConfiguration(
      this._associatedObjectConfiguration
    );
    return tiledSprite.getWidth();
  }

  getDefaultHeight(): any {
    const tiledSprite = gd.asTiledSpriteConfiguration(
      this._associatedObjectConfiguration
    );
    return tiledSprite.getHeight();
  }
}
