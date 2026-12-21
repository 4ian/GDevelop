// @flow
import ResourcesLoader from '../../ResourcesLoader';
import { checkIfCredentialsRequired } from '../../Utils/CrossOrigin';
import { mapFor } from '../../Utils/MapFor';
import { packRectangles } from './SpriteAtlasPacker';

const gd: libGDevelop = global.gd;

/** The maximum width and height of an atlas page, supported by most GPUs. */
const atlasPageMaximumSize = 4096;

/**
 * Pixels around each frame in an atlas page, to avoid the neighbor frames
 * bleeding when textures are smoothed.
 */
const frameBorder = 1;

/** Key of the atlas image in the embedded resources mapping of an atlas. */
export const spriteAtlasImageKey = 'image';

/** The frame of a sprite atlas, in the PixiJS/TexturePacker "hash" format. */
export type SpriteAtlasFrameData = {|
  frame: {| x: number, y: number, w: number, h: number |},
  rotated: false,
  trimmed: boolean,
  spriteSourceSize: {| x: number, y: number, w: number, h: number |},
  sourceSize: {| w: number, h: number |},
|};

export type SpriteAtlasPage = {|
  imageBlob: Blob,
  width: number,
  height: number,
  isSmooth: boolean,
  /** The frames of the page, keyed by the name of the image resource they replace. */
  frames: { [imageResourceName: string]: SpriteAtlasFrameData },
|};

export type SpriteObjectWithAtlas = {|
  /** Identifies the object in the project: see `forEachSpriteObject`. */
  objectKey: string,
  objectName: string,
  pages: Array<SpriteAtlasPage>,
|};

type TrimmedImage = {|
  image: HTMLImageElement,
  width: number,
  height: number,
  trimX: number,
  trimY: number,
  trimWidth: number,
  trimHeight: number,
|};

/**
 * Call the callback for each Sprite object of the project: global objects,
 * objects of the scenes and children of the custom objects (all variants).
 * Objects are given with a key identifying them, which is the same for a
 * copy of the project.
 */
export const forEachSpriteObject = (
  project: gdProject,
  callback: (objectKey: string, object: gdObject) => void
) => {
  const visitObjectsContainer = (
    containerKey: string,
    objectsContainer: gdObjectsContainer
  ) => {
    for (
      let objectIndex = 0;
      objectIndex < objectsContainer.getObjectsCount();
      objectIndex++
    ) {
      const object = objectsContainer.getObjectAt(objectIndex);
      if (object.getType() !== 'Sprite') continue;
      callback(`${containerKey}\u0000${object.getName()}`, object);
    }
  };

  visitObjectsContainer('global', project.getObjects());
  mapFor(0, project.getLayoutsCount(), layoutIndex => {
    const layout = project.getLayoutAt(layoutIndex);
    visitObjectsContainer(
      `layout\u0000${layout.getName()}`,
      layout.getObjects()
    );
  });
  mapFor(0, project.getEventsFunctionsExtensionsCount(), extensionIndex => {
    const extension = project.getEventsFunctionsExtensionAt(extensionIndex);
    const eventsBasedObjects = extension.getEventsBasedObjects();
    mapFor(0, eventsBasedObjects.getCount(), eventsBasedObjectIndex => {
      const eventsBasedObject = eventsBasedObjects.getAt(
        eventsBasedObjectIndex
      );
      const eventsBasedObjectKey = `object\u0000${extension.getName()}\u0000${eventsBasedObject.getName()}`;
      visitObjectsContainer(
        `${eventsBasedObjectKey}\u0000`,
        eventsBasedObject.getObjects()
      );
      const variants = eventsBasedObject.getVariants();
      mapFor(0, variants.getVariantsCount(), variantIndex => {
        const variant = variants.getVariantAt(variantIndex);
        visitObjectsContainer(
          `${eventsBasedObjectKey}\u0000${variant.getName()}`,
          variant.getObjects()
        );
      });
    });
  });
};

/** Call the callback for each frame of each direction of each animation. */
export const forEachSpriteFrame = (
  object: gdObject,
  callback: (sprite: gdSprite) => void
) => {
  const animations = gd
    .asSpriteConfiguration(object.getConfiguration())
    .getAnimations();
  mapFor(0, animations.getAnimationsCount(), animationIndex => {
    const animation = animations.getAnimation(animationIndex);
    mapFor(0, animation.getDirectionsCount(), directionIndex => {
      const direction = animation.getDirection(directionIndex);
      mapFor(0, direction.getSpritesCount(), spriteIndex => {
        callback(direction.getSprite(spriteIndex));
      });
    });
  });
};

const isVectorImageFile = (file: string): boolean =>
  /\.svg(\?.*)?$/i.test(file);

/**
 * The image resources displayed by the frames of an object which can be put
 * in an atlas, grouped by smoothing (an atlas is either smoothed or not).
 * Frames already reading a spritesheet are left as is, as well as vector
 * images (rasterized at their size by the game).
 */
const getAtlasableImagesBySmoothing = (
  project: gdProject,
  object: gdObject
): Map<boolean, Array<string>> => {
  const resourcesManager = project.getResourcesManager();
  const imageResourceNames = new Set<string>();
  forEachSpriteFrame(object, sprite => {
    if (sprite.usesSpritesheetFrame()) return;
    const imageResourceName = sprite.getImageName();
    if (!imageResourceName || !resourcesManager.hasResource(imageResourceName))
      return;
    const resource = resourcesManager.getResource(imageResourceName);
    if (resource.getKind() !== 'image' || isVectorImageFile(resource.getFile()))
      return;
    imageResourceNames.add(imageResourceName);
  });

  const imagesBySmoothing = new Map<boolean, Array<string>>();
  for (const imageResourceName of imageResourceNames) {
    const isSmooth = gd
      .asImageResource(resourcesManager.getResource(imageResourceName))
      .isSmooth();
    const images = imagesBySmoothing.get(isSmooth) || [];
    images.push(imageResourceName);
    imagesBySmoothing.set(isSmooth, images);
  }
  // A single image is already a single file: no need for an atlas.
  for (const [isSmooth, images] of imagesBySmoothing) {
    if (images.length < 2) imagesBySmoothing.delete(isSmooth);
  }
  return imagesBySmoothing;
};

const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      image.crossOrigin = checkIfCredentialsRequired(url)
        ? 'use-credentials'
        : 'anonymous';
    }
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', () =>
      reject(new Error(`Unable to load the image "${url}".`))
    );
    image.src = url;
  });

/**
 * Load an image and find the rectangle around its visible pixels, as the
 * transparent borders are not stored in the atlas.
 */
const loadTrimmedImage = async (
  project: gdProject,
  imageResourceName: string
): Promise<TrimmedImage> => {
  const image = await loadImage(
    ResourcesLoader.getResourceFullUrl(project, imageResourceName, {})
  );
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) {
    throw new Error(`The image "${imageResourceName}" is empty.`);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to get a 2D context.');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;

  let minimumX = width;
  let minimumY = height;
  let maximumX = -1;
  let maximumY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] === 0) continue;
      if (x < minimumX) minimumX = x;
      if (x > maximumX) maximumX = x;
      if (y < minimumY) minimumY = y;
      if (y > maximumY) maximumY = y;
    }
  }
  if (maximumX < 0) {
    // A fully transparent image is stored as a single transparent pixel.
    return {
      image,
      width,
      height,
      trimX: 0,
      trimY: 0,
      trimWidth: 1,
      trimHeight: 1,
    };
  }
  return {
    image,
    width,
    height,
    trimX: minimumX,
    trimY: minimumY,
    trimWidth: maximumX - minimumX + 1,
    trimHeight: maximumY - minimumY + 1,
  };
};

/**
 * Draw the visible part of an image in an atlas page, surrounded by its
 * border. Where the visible part touches the edge of the image, the border
 * repeats the edge pixels, like the GPU does for an image on its own
 * ("clamp to edge"). Elsewhere, it stays transparent, like the trimmed pixels.
 */
const drawTrimmedImage = (
  context: CanvasRenderingContext2D,
  trimmedImage: TrimmedImage,
  borderX: number,
  borderY: number
) => {
  const { image, trimX, trimY, trimWidth, trimHeight } = trimmedImage;
  const contentX = borderX + frameBorder;
  const contentY = borderY + frameBorder;
  context.drawImage(
    image,
    trimX,
    trimY,
    trimWidth,
    trimHeight,
    contentX,
    contentY,
    trimWidth,
    trimHeight
  );

  const touchesLeft = trimX === 0;
  const touchesTop = trimY === 0;
  const touchesRight = trimX + trimWidth === trimmedImage.width;
  const touchesBottom = trimY + trimHeight === trimmedImage.height;
  const lastSourceX = trimX + trimWidth - 1;
  const lastSourceY = trimY + trimHeight - 1;
  const rightBorderX = contentX + trimWidth;
  const bottomBorderY = contentY + trimHeight;
  const copyPixels = (
    sourceX: number,
    sourceY: number,
    width: number,
    height: number,
    destinationX: number,
    destinationY: number
  ) =>
    context.drawImage(
      image,
      sourceX,
      sourceY,
      width,
      height,
      destinationX,
      destinationY,
      width,
      height
    );

  if (touchesLeft) copyPixels(trimX, trimY, 1, trimHeight, borderX, contentY);
  if (touchesRight)
    copyPixels(lastSourceX, trimY, 1, trimHeight, rightBorderX, contentY);
  if (touchesTop) copyPixels(trimX, trimY, trimWidth, 1, contentX, borderY);
  if (touchesBottom)
    copyPixels(trimX, lastSourceY, trimWidth, 1, contentX, bottomBorderY);
  if (touchesLeft && touchesTop)
    copyPixels(trimX, trimY, 1, 1, borderX, borderY);
  if (touchesRight && touchesTop)
    copyPixels(lastSourceX, trimY, 1, 1, rightBorderX, borderY);
  if (touchesLeft && touchesBottom)
    copyPixels(trimX, lastSourceY, 1, 1, borderX, bottomBorderY);
  if (touchesRight && touchesBottom)
    copyPixels(lastSourceX, lastSourceY, 1, 1, rightBorderX, bottomBorderY);
};

const canvasToPngBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Unable to encode an atlas page as PNG.'));
    }, 'image/png');
  });

const makeAtlasPages = async (
  imageResourceNames: Array<string>,
  trimmedImages: Map<string, TrimmedImage>,
  isSmooth: boolean
): Promise<Array<SpriteAtlasPage>> => {
  const { pages } = packRectangles(
    imageResourceNames.map(imageResourceName => {
      const trimmedImage = trimmedImages.get(imageResourceName);
      if (!trimmedImage) throw new Error('Missing loaded image.');
      return {
        id: imageResourceName,
        width: trimmedImage.trimWidth + 2 * frameBorder,
        height: trimmedImage.trimHeight + 2 * frameBorder,
      };
    }),
    atlasPageMaximumSize
  );

  const atlasPages = [];
  for (const page of pages) {
    // A page holding one image is no better than the image on its own.
    if (page.placements.length < 2) continue;

    const canvas = document.createElement('canvas');
    canvas.width = page.width;
    canvas.height = page.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to get a 2D context.');
    // Pixels are copied as is, never interpolated.
    context.imageSmoothingEnabled = false;

    const frames = {};
    for (const placement of page.placements) {
      const trimmedImage = trimmedImages.get(placement.id);
      if (!trimmedImage) throw new Error('Missing loaded image.');
      drawTrimmedImage(context, trimmedImage, placement.x, placement.y);
      frames[placement.id] = {
        frame: {
          x: placement.x + frameBorder,
          y: placement.y + frameBorder,
          w: trimmedImage.trimWidth,
          h: trimmedImage.trimHeight,
        },
        rotated: false,
        trimmed:
          trimmedImage.trimWidth !== trimmedImage.width ||
          trimmedImage.trimHeight !== trimmedImage.height,
        spriteSourceSize: {
          x: trimmedImage.trimX,
          y: trimmedImage.trimY,
          w: trimmedImage.trimWidth,
          h: trimmedImage.trimHeight,
        },
        sourceSize: { w: trimmedImage.width, h: trimmedImage.height },
      };
    }

    atlasPages.push({
      imageBlob: await canvasToPngBlob(canvas),
      width: page.width,
      height: page.height,
      isSmooth,
      frames,
    });
    // Release the memory of the canvas without waiting for the garbage collector.
    canvas.width = 0;
    canvas.height = 0;
  }
  return atlasPages;
};

/**
 * Generate the atlases of the Sprite objects of the project: for each object,
 * the images of its frames are packed in one image (or more if they don't fit
 * in one, or if some are smoothed and others not).
 *
 * The project is not modified. An object whose images can't be loaded is left
 * without atlas, so that the game still displays it from its images.
 */
export const generateSpriteAtlases = async (
  project: gdProject,
  onProgress: (count: number, total: number) => void
): Promise<Array<SpriteObjectWithAtlas>> => {
  const objectsToPack: Array<{|
    objectKey: string,
    objectName: string,
    imagesBySmoothing: Map<boolean, Array<string>>,
  |}> = [];
  forEachSpriteObject(project, (objectKey, object) => {
    const imagesBySmoothing = getAtlasableImagesBySmoothing(project, object);
    if (imagesBySmoothing.size) {
      objectsToPack.push({
        objectKey,
        objectName: object.getName(),
        imagesBySmoothing,
      });
    }
  });

  const spriteObjectsWithAtlas = [];
  for (let objectIndex = 0; objectIndex < objectsToPack.length; objectIndex++) {
    onProgress(objectIndex, objectsToPack.length);
    const { objectKey, objectName, imagesBySmoothing } = objectsToPack[
      objectIndex
    ];
    try {
      const trimmedImages = new Map<string, TrimmedImage>();
      const pages = [];
      for (const [isSmooth, imageResourceNames] of imagesBySmoothing) {
        for (const imageResourceName of imageResourceNames) {
          trimmedImages.set(
            imageResourceName,
            await loadTrimmedImage(project, imageResourceName)
          );
        }
        pages.push(
          ...(await makeAtlasPages(imageResourceNames, trimmedImages, isSmooth))
        );
      }
      if (pages.length) {
        spriteObjectsWithAtlas.push({ objectKey, objectName, pages });
      }
    } catch (error) {
      console.warn(
        `The atlas of the object "${objectName}" can't be generated: its images are exported separately.`,
        error
      );
    }
  }
  onProgress(objectsToPack.length, objectsToPack.length);
  return spriteObjectsWithAtlas;
};
