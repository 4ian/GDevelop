// @flow
/**
 * Helpers to read and build the data of "spritesheet" resources.
 *
 * A spritesheet resource is either:
 * - a JSON file (PixiJS/TexturePacker format, or Aseprite export) listing
 *   the frames of an atlas image,
 * - or a grid slicing an image into frames of the same size. The grid is
 *   stored in the resource metadata: no file is needed.
 *
 * In both cases, the atlas image is an image resource referenced in the
 * `embeddedResourcesMapping` of the resource metadata.
 *
 * Keep the grid and JSON normalization logic in sync with
 * `GDJS/Runtime/pixi-renderers/pixi-spritesheet-manager.ts`.
 */

const gd: libGDevelop = global.gd;

/** Key of the atlas image in the embedded resources mapping of a grid spritesheet. */
export const spritesheetGridImageKey = 'image';

export type SpritesheetGrid = {|
  columns: number,
  rows: number,
  frameWidth: number,
  frameHeight: number,
  offsetX: number,
  offsetY: number,
  separationX: number,
  separationY: number,
|};

export type SpritesheetGridFrame = {|
  frameName: string,
  index: number,
  column: number,
  row: number,
  x: number,
  y: number,
  width: number,
  height: number,
|};

type AsepriteFrameTag = {
  name: string,
  from: number,
  to: number,
  direction?: string,
};

type PixiSpritesheetFrame = {
  frame: {| x: number, y: number, w: number, h: number |},
  rotated?: boolean,
  trimmed?: boolean,
  spriteSourceSize?: {| x: number, y: number, w?: number, h?: number |},
  sourceSize?: {| w: number, h: number |},
  duration?: number,
  filename?: string,
};

export type PixiSpritesheetData = {
  frames: { [frameName: string]: PixiSpritesheetFrame },
  animations?: { [animationName: string]: Array<string> },
  meta: {
    image?: string,
    scale?: string | number,
    frameTags?: Array<AsepriteFrameTag>,
  },
};

export type SpritesheetAnimation = {|
  name: string,
  frameNames: Array<string>,
  /** Time between frames, in seconds, if the spritesheet gives one. */
  timeBetweenFrames: ?number,
|};

export const getGridFrameName = (index: number): string => String(index);

const toInteger = (value: number, minimum: number): number =>
  Number.isFinite(value) ? Math.max(minimum, Math.floor(value)) : minimum;

/** Return a grid with every value made a valid integer. */
export const sanitizeGrid = (grid: SpritesheetGrid): SpritesheetGrid => ({
  columns: toInteger(grid.columns, 1),
  rows: toInteger(grid.rows, 1),
  frameWidth: toInteger(grid.frameWidth, 1),
  frameHeight: toInteger(grid.frameHeight, 1),
  offsetX: toInteger(grid.offsetX, 0),
  offsetY: toInteger(grid.offsetY, 0),
  separationX: toInteger(grid.separationX, 0),
  separationY: toInteger(grid.separationY, 0),
});

/**
 * Frames of the grid, row by row (left to right, then top to bottom),
 * like the frame index of Godot `Sprite2D`.
 */
export const getGridFrames = (
  grid: SpritesheetGrid
): Array<SpritesheetGridFrame> => {
  const {
    columns,
    rows,
    frameWidth,
    frameHeight,
    offsetX,
    offsetY,
    separationX,
    separationY,
  } = sanitizeGrid(grid);
  const frames = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const index = row * columns + column;
      frames.push({
        frameName: getGridFrameName(index),
        index,
        column,
        row,
        x: offsetX + column * (frameWidth + separationX),
        y: offsetY + row * (frameHeight + separationY),
        width: frameWidth,
        height: frameHeight,
      });
    }
  }
  return frames;
};

type GridSpacing = {|
  offsetX: number,
  offsetY: number,
  separationX: number,
  separationY: number,
|};

/** Build a grid from the number of frames on each axis (frame size deduced from the image size). */
export const makeGridFromFrameCounts = ({
  imageWidth,
  imageHeight,
  columns,
  rows,
  ...spacing
}: {|
  imageWidth: number,
  imageHeight: number,
  columns: number,
  rows: number,
  ...GridSpacing,
|}): SpritesheetGrid => {
  const columnsCount = toInteger(columns, 1);
  const rowsCount = toInteger(rows, 1);
  const { offsetX, offsetY, separationX, separationY } = sanitizeGrid({
    columns: 1,
    rows: 1,
    frameWidth: 1,
    frameHeight: 1,
    ...spacing,
  });
  return {
    columns: columnsCount,
    rows: rowsCount,
    frameWidth: toInteger(
      (imageWidth - offsetX - separationX * (columnsCount - 1)) / columnsCount,
      1
    ),
    frameHeight: toInteger(
      (imageHeight - offsetY - separationY * (rowsCount - 1)) / rowsCount,
      1
    ),
    offsetX,
    offsetY,
    separationX,
    separationY,
  };
};

/**
 * The number of frames fitting on an axis of the image. A last frame cut by
 * the edge of the image is counted if at least half of it is in the image
 * (sheets are often a few pixels too small).
 */
const countFramesOnAxis = (
  imageSize: number,
  offset: number,
  frameSize: number,
  separation: number
): number => {
  const availableSize = imageSize - offset;
  // The last frame has no separation after it.
  const completeFramesCount = Math.floor(
    (availableSize + separation) / (frameSize + separation)
  );
  const remainingSize =
    availableSize - completeFramesCount * (frameSize + separation);
  return Math.max(
    1,
    completeFramesCount + (remainingSize >= frameSize / 2 ? 1 : 0)
  );
};

/** Build a grid from the size of a frame (number of frames deduced from the image size). */
export const makeGridFromFrameSize = ({
  imageWidth,
  imageHeight,
  frameWidth,
  frameHeight,
  ...spacing
}: {|
  imageWidth: number,
  imageHeight: number,
  frameWidth: number,
  frameHeight: number,
  ...GridSpacing,
|}): SpritesheetGrid => {
  const width = toInteger(frameWidth, 1);
  const height = toInteger(frameHeight, 1);
  const { offsetX, offsetY, separationX, separationY } = sanitizeGrid({
    columns: 1,
    rows: 1,
    frameWidth: 1,
    frameHeight: 1,
    ...spacing,
  });
  return {
    columns: countFramesOnAxis(imageWidth, offsetX, width, separationX),
    rows: countFramesOnAxis(imageHeight, offsetY, height, separationY),
    frameWidth: width,
    frameHeight: height,
    offsetX,
    offsetY,
    separationX,
    separationY,
  };
};

/** Smallest frame size read from a file name given as a single number (like "hero_32.png"). */
const MIN_FRAME_SIZE_FROM_SINGLE_NUMBER = 8;

/**
 * Read the frame size from the name of an image, like "cat 16x16.png",
 * "hero_32X48.png" or "tiles-32.png" (square frames). A single number
 * smaller than 8 (like in "list2") is not a frame size.
 */
export const getFrameSizeFromImageName = (
  imageName: string,
  imageWidth: number,
  imageHeight: number
): ?{| frameWidth: number, frameHeight: number |} => {
  // Ignore the folders (an imported file is named by its path) and the
  // extension, which can contain numbers (like "assets/2024/" or ".mp4").
  const fileName = imageName.split(/[\\/]/).pop() || '';
  const baseName = fileName.replace(/\.[^.]*$/, '');

  const sizeMatch = baseName.match(/(\d+)\s*[x×]\s*(\d+)/i);
  if (sizeMatch) {
    const frameWidth = parseInt(sizeMatch[1], 10);
    const frameHeight = parseInt(sizeMatch[2], 10);
    if (
      frameWidth > 0 &&
      frameHeight > 0 &&
      frameWidth <= imageWidth &&
      frameHeight <= imageHeight
    ) {
      return { frameWidth, frameHeight };
    }
  }

  const numbers = (baseName.match(/\d+/g) || []).map(number =>
    parseInt(number, 10)
  );
  const canBeFrameSize = number =>
    number >= MIN_FRAME_SIZE_FROM_SINGLE_NUMBER &&
    number <= Math.min(imageWidth, imageHeight);
  // Prefer a number dividing the image, then any number that can be a frame
  // size (the sheet can be a few pixels too small, or have a margin).
  const squareFrameSize =
    numbers.find(
      number =>
        canBeFrameSize(number) &&
        imageWidth % number === 0 &&
        imageHeight % number === 0
    ) || numbers.find(canBeFrameSize);
  return squareFrameSize
    ? { frameWidth: squareFrameSize, frameHeight: squareFrameSize }
    : null;
};

/**
 * Guess a grid for an image: the frame size written in its name if any,
 * otherwise square frames using the image height (the usual layout of a
 * single-row strip), otherwise a single frame.
 */
export const guessGridForImage = (
  imageWidth: number,
  imageHeight: number,
  imageName?: string
): SpritesheetGrid => {
  const frameSizeFromName = imageName
    ? getFrameSizeFromImageName(imageName, imageWidth, imageHeight)
    : null;
  if (frameSizeFromName) {
    return makeGridFromFrameSize({
      imageWidth,
      imageHeight,
      ...frameSizeFromName,
      offsetX: 0,
      offsetY: 0,
      separationX: 0,
      separationY: 0,
    });
  }

  const isHorizontalStrip =
    imageHeight > 0 &&
    imageWidth > imageHeight &&
    imageWidth % imageHeight === 0;
  return makeGridFromFrameCounts({
    imageWidth,
    imageHeight,
    columns: isHorizontalStrip ? imageWidth / imageHeight : 1,
    rows: 1,
    offsetX: 0,
    offsetY: 0,
    separationX: 0,
    separationY: 0,
  });
};

/**
 * The frames of the grid in the format of `PIXI.Spritesheet`. A frame cut by
 * the edge of the image (given its size) keeps the size of the other frames:
 * its part outside of the image is transparent (it's "trimmed").
 */
export const makePixiSpritesheetDataFromGrid = (
  grid: SpritesheetGrid,
  imageName: string,
  imageSize?: ?{| width: number, height: number |}
): PixiSpritesheetData => {
  const frames = {};
  for (const gridFrame of getGridFrames(grid)) {
    const width = imageSize
      ? Math.min(gridFrame.width, imageSize.width - gridFrame.x)
      : gridFrame.width;
    const height = imageSize
      ? Math.min(gridFrame.height, imageSize.height - gridFrame.y)
      : gridFrame.height;
    // A frame entirely outside of the image can't be displayed.
    if (width <= 0 || height <= 0) continue;
    frames[gridFrame.frameName] = {
      frame: { x: gridFrame.x, y: gridFrame.y, w: width, h: height },
      sourceSize: { w: gridFrame.width, h: gridFrame.height },
      spriteSourceSize: { x: 0, y: 0, w: width, h: height },
      trimmed: width < gridFrame.width || height < gridFrame.height,
    };
  }
  return { frames, meta: { image: imageName, scale: '1' } };
};

const getFrameNamesInOrder = (
  frames: { [frameName: string]: PixiSpritesheetFrame } | Array<any>
): Array<string> =>
  Array.isArray(frames)
    ? frames.map((frame, index) =>
        frame && typeof frame.filename === 'string'
          ? frame.filename
          : String(index)
      )
    : Object.keys(frames);

const toNumber = (value: any): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

/** A frame in the PixiJS format, from its position in the image and its trimming. */
const makePixiFrame = (
  frame: {| x: number, y: number, w: number, h: number |},
  sourceSize: {| w: number, h: number |},
  trimOffset: {| x: number, y: number |},
  rotated: boolean
) => ({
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
 * file, exported by the main tools:
 * - PixiJS, TexturePacker "JSON (Hash)" and "JSON (Array)", Aseprite, Free
 *   Texture Packer...: `frames` and `meta`.
 * - TexturePacker "Phaser 3": `textures[].frames`.
 * - TexturePacker "Godot" (.tpsheet): `textures[].sprites`, with `region`
 *   and `margin` (the trimmed borders).
 * - Unity sprite sheets (ToolBuddy Texture Packer): `sheets[].sprites`, with
 *   `rect` (measured from the top of the image, like the other formats).
 * Only the first image of a sheet made of several images is used.
 * Keep in sync with `readSpritesheetFramesAndMeta` in the game engine.
 */
const readSpritesheetFramesAndMeta = (
  data: Object
): ?{| frames: any, meta: Object, animations: ?Object |} => {
  if (data.frames) {
    return {
      frames: data.frames,
      meta: data.meta && typeof data.meta === 'object' ? data.meta : {},
      animations: data.animations,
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
    if (texture.frames)
      return { frames: texture.frames, meta, animations: null };
    if (Array.isArray(texture.sprites)) {
      const frames = {};
      texture.sprites.forEach((sprite, index) => {
        if (!sprite || !sprite.region) return;
        const { region } = sprite;
        const margin = sprite.margin || {};
        const frame = {
          x: toNumber(region.x),
          y: toNumber(region.y),
          w: toNumber(region.w),
          h: toNumber(region.h),
        };
        frames[
          typeof sprite.filename === 'string' ? sprite.filename : String(index)
        ] = makePixiFrame(
          frame,
          { w: frame.w + toNumber(margin.w), h: frame.h + toNumber(margin.h) },
          { x: toNumber(margin.x), y: toNumber(margin.y) },
          false
        );
      });
      return { frames, meta, animations: null };
    }
  }

  const sheet = Array.isArray(data.sheets) ? data.sheets[0] : null;
  if (sheet && typeof sheet === 'object' && Array.isArray(sheet.sprites)) {
    const frames = {};
    sheet.sprites.forEach((sprite, index) => {
      if (!sprite || !sprite.rect) return;
      const { rect } = sprite;
      const originalSize = sprite.originalSize || {};
      const trimmedRect = sprite.trimmedRect || {};
      const frame = {
        x: toNumber(rect.x),
        y: toNumber(rect.y),
        w: toNumber(rect.width),
        h: toNumber(rect.height),
      };
      frames[
        typeof sprite.name === 'string' ? sprite.name : String(index)
      ] = makePixiFrame(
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
      animations: null,
    };
  }

  return null;
};

/**
 * Turn the content of a spritesheet JSON file into the format expected by
 * `PIXI.Spritesheet`:
 * - The frames of the other formats (Phaser, Godot, Unity) are converted.
 * - Aseprite "Array" exports list frames in an array: they are turned into
 *   an object, keyed by their file name.
 * - Aseprite tags (`meta.frameTags`) are turned into `animations`.
 */
export const normalizeSpritesheetJsonData = (
  data: any
): ?PixiSpritesheetData => {
  if (!data || typeof data !== 'object') return null;
  const framesAndMeta = readSpritesheetFramesAndMeta(data);
  if (!framesAndMeta) return null;
  const { meta } = framesAndMeta;

  const frameNames = getFrameNamesInOrder(framesAndMeta.frames);
  const frames = {};
  if (Array.isArray(framesAndMeta.frames)) {
    framesAndMeta.frames.forEach((frame, index) => {
      frames[frameNames[index]] = frame;
    });
  } else {
    Object.assign(frames, framesAndMeta.frames);
  }

  const animations = { ...(framesAndMeta.animations || {}) };
  const frameTags: Array<AsepriteFrameTag> = Array.isArray(meta.frameTags)
    ? meta.frameTags
    : [];
  for (const frameTag of frameTags) {
    if (!frameTag || typeof frameTag.name !== 'string') continue;
    if (animations[frameTag.name]) continue;
    const tagFrameNames = frameNames.slice(frameTag.from, frameTag.to + 1);
    if (!tagFrameNames.length) continue;
    animations[frameTag.name] = applyAsepriteDirection(
      tagFrameNames,
      frameTag.direction
    );
  }

  return { ...data, frames, meta, animations };
};

const applyAsepriteDirection = (
  frameNames: Array<string>,
  direction: ?string
): Array<string> => {
  const reversedFrameNames = [...frameNames].reverse();
  switch (direction) {
    case 'reverse':
      return reversedFrameNames;
    case 'pingpong':
      // Don't repeat the frames at both ends.
      return [...frameNames, ...reversedFrameNames.slice(1, -1)];
    case 'pingpong_reverse':
      return [...reversedFrameNames, ...frameNames.slice(1, -1)];
    default:
      return frameNames;
  }
};

/**
 * List the animations of a spritesheet, with the time between frames
 * deduced from the frame durations, when available (Aseprite).
 */
export const getSpritesheetAnimations = (
  data: ?PixiSpritesheetData
): Array<SpritesheetAnimation> => {
  if (!data || !data.animations) return [];
  const { frames } = data;
  return Object.keys(data.animations).map(animationName => {
    const frameNames = (data.animations || {})[animationName] || [];
    const durations = frameNames
      .map(frameName =>
        frames[frameName] ? frames[frameName].duration : undefined
      )
      .filter(duration => typeof duration === 'number' && duration > 0);
    const averageDurationInMilliseconds = durations.length
      ? durations.reduce((sum, duration) => sum + duration, 0) /
        durations.length
      : null;
    return {
      name: animationName,
      frameNames,
      timeBetweenFrames:
        averageDurationInMilliseconds !== null
          ? averageDurationInMilliseconds / 1000
          : null,
    };
  });
};

// Resource metadata:

const readResourceMetadata = (resource: gdResource): Object => {
  const metadata = resource.getMetadata();
  if (!metadata) return {};
  try {
    const parsedMetadata = JSON.parse(metadata);
    return parsedMetadata && typeof parsedMetadata === 'object'
      ? parsedMetadata
      : {};
  } catch (error) {
    console.error(
      `Unable to parse the metadata of resource "${resource.getName()}":`,
      error
    );
    return {};
  }
};

/**
 * The frames of a spritesheet stored in the metadata of its resource (which
 * then has no file), like the atlases of the Sprite objects generated when a
 * game is exported.
 * Keep in sync with `readSpritesheetEmbeddedData` in the game engine
 * (`GDJS/Runtime/pixi-renderers/pixi-spritesheet-manager.ts`).
 */
export const readSpritesheetEmbeddedData = (resource: gdResource): ?Object => {
  const { spritesheetData } = readResourceMetadata(resource);
  return spritesheetData && typeof spritesheetData === 'object'
    ? normalizeSpritesheetJsonData(spritesheetData)
    : null;
};

export const readSpritesheetGrid = (resource: gdResource): ?SpritesheetGrid => {
  const { spritesheetGrid } = readResourceMetadata(resource);
  if (!spritesheetGrid || typeof spritesheetGrid !== 'object') return null;
  return sanitizeGrid({
    columns: spritesheetGrid.columns,
    rows: spritesheetGrid.rows,
    frameWidth: spritesheetGrid.frameWidth,
    frameHeight: spritesheetGrid.frameHeight,
    offsetX: spritesheetGrid.offsetX || 0,
    offsetY: spritesheetGrid.offsetY || 0,
    separationX: spritesheetGrid.separationX || 0,
    separationY: spritesheetGrid.separationY || 0,
  });
};

/** The name of the atlas image resource of a grid spritesheet. */
export const readSpritesheetGridImageResourceName = (
  resource: gdResource
): ?string => {
  const { embeddedResourcesMapping } = readResourceMetadata(resource);
  if (!embeddedResourcesMapping) return null;
  const imageResourceName = embeddedResourcesMapping[spritesheetGridImageKey];
  return typeof imageResourceName === 'string' ? imageResourceName : null;
};

export const areGridsEqual = (
  grid: SpritesheetGrid,
  otherGrid: SpritesheetGrid
) =>
  grid.columns === otherGrid.columns &&
  grid.rows === otherGrid.rows &&
  grid.frameWidth === otherGrid.frameWidth &&
  grid.frameHeight === otherGrid.frameHeight &&
  grid.offsetX === otherGrid.offsetX &&
  grid.offsetY === otherGrid.offsetY &&
  grid.separationX === otherGrid.separationX &&
  grid.separationY === otherGrid.separationY;

/**
 * Return the name of a grid spritesheet resource slicing the image with this
 * grid, creating it if none exists yet.
 *
 * An existing resource is never changed: the sprites using it would
 * otherwise display other parts of the image.
 */
/** The name of the grid spritesheet resource slicing the image with this grid, if any. */
export const findGridSpritesheetResourceName = (
  project: gdProject,
  imageResourceName: string,
  grid: SpritesheetGrid
): ?string => {
  const resourcesManager = project.getResourcesManager();
  const sanitizedGrid = sanitizeGrid(grid);
  const resourceNames = resourcesManager.getAllResourceNames().toJSArray();
  for (const resourceName of resourceNames) {
    const resource = resourcesManager.getResource(resourceName);
    if (resource.getKind() !== 'spritesheet') continue;
    const existingGrid = readSpritesheetGrid(resource);
    if (
      existingGrid &&
      readSpritesheetGridImageResourceName(resource) === imageResourceName &&
      areGridsEqual(existingGrid, sanitizedGrid)
    ) {
      return resourceName;
    }
  }
  return null;
};

/**
 * The frames of the grid used by the animations (all directions) of an
 * object, read from the names of the frames (their index in the grid).
 */
export const getUsedGridFrameIndexes = (
  animations: gdSpriteAnimationList,
  spritesheetResourceName: string
): Set<number> => {
  const usedFrameIndexes = new Set<number>();
  for (
    let animationIndex = 0;
    animationIndex < animations.getAnimationsCount();
    animationIndex++
  ) {
    const animation = animations.getAnimation(animationIndex);
    for (
      let directionIndex = 0;
      directionIndex < animation.getDirectionsCount();
      directionIndex++
    ) {
      const direction = animation.getDirection(directionIndex);
      for (
        let spriteIndex = 0;
        spriteIndex < direction.getSpritesCount();
        spriteIndex++
      ) {
        const sprite = direction.getSprite(spriteIndex);
        if (
          sprite.usesSpritesheetFrame() &&
          sprite.getSpritesheetResourceName() === spritesheetResourceName
        ) {
          const frameIndex = parseInt(sprite.getSpritesheetFrameName(), 10);
          if (Number.isFinite(frameIndex)) usedFrameIndexes.add(frameIndex);
        }
      }
    }
  }
  return usedFrameIndexes;
};

/**
 * The frames of each row of the grid, without the empty ones: most sheets
 * have an animation per row.
 */
export const getNonEmptyGridRows = (
  grid: SpritesheetGrid,
  emptyFrameIndexes: Set<number>
): Array<Array<number>> => {
  const { columns, rows } = sanitizeGrid(grid);
  const nonEmptyRows = [];
  for (let row = 0; row < rows; row++) {
    const rowFrameIndexes = [];
    for (let column = 0; column < columns; column++) {
      const frameIndex = row * columns + column;
      if (!emptyFrameIndexes.has(frameIndex)) rowFrameIndexes.push(frameIndex);
    }
    if (rowFrameIndexes.length) nonEmptyRows.push(rowFrameIndexes);
  }
  return nonEmptyRows;
};

export const getOrCreateGridSpritesheetResource = (
  project: gdProject,
  imageResourceName: string,
  grid: SpritesheetGrid
): {| resourceName: string, isNew: boolean |} => {
  const resourcesManager = project.getResourcesManager();
  const sanitizedGrid = sanitizeGrid(grid);
  const existingResourceName = findGridSpritesheetResourceName(
    project,
    imageResourceName,
    grid
  );
  if (existingResourceName)
    return { resourceName: existingResourceName, isNew: false };

  const baseName = `${imageResourceName} (${sanitizedGrid.columns}x${
    sanitizedGrid.rows
  })`;
  let resourceName = baseName;
  for (let suffix = 2; resourcesManager.hasResource(resourceName); suffix++) {
    resourceName = `${baseName} ${suffix}`;
  }

  const resource = new gd.SpritesheetResource();
  resource.setName(resourceName);
  resource.setFile('');
  resource.setMetadata(
    JSON.stringify({
      embeddedResourcesMapping: {
        [spritesheetGridImageKey]: imageResourceName,
      },
      spritesheetGrid: sanitizedGrid,
    })
  );
  resourcesManager.addResource(resource);
  resource.delete();
  return { resourceName, isNew: true };
};

/**
 * The name of the atlas image resource of a spritesheet (grid or JSON file).
 */
export const getSpritesheetImageResourceName = (
  project: gdProject,
  spritesheetResourceName: string
): ?string => {
  const resourcesManager = project.getResourcesManager();
  if (!resourcesManager.hasResource(spritesheetResourceName)) return null;
  const { embeddedResourcesMapping } = readResourceMetadata(
    resourcesManager.getResource(spritesheetResourceName)
  );
  if (!embeddedResourcesMapping) return null;
  const imageResourceNames: Array<string> = Object.keys(
    embeddedResourcesMapping
  )
    .map(key => embeddedResourcesMapping[key])
    .filter(
      resourceName =>
        typeof resourceName === 'string' &&
        resourcesManager.hasResource(resourceName) &&
        resourcesManager.getResource(resourceName).getKind() === 'image'
    );
  return imageResourceNames.length ? imageResourceNames[0] : null;
};

/** Whether the frames of a spritesheet are displayed smoothed, like its image. */
export const isSpritesheetResourceSmooth = (
  project: gdProject,
  spritesheetResourceName: string
): boolean => {
  const imageResourceName = getSpritesheetImageResourceName(
    project,
    spritesheetResourceName
  );
  if (!imageResourceName) return false;
  const resource = project.getResourcesManager().getResource(imageResourceName);
  return gd.asImageResource(resource).isSmooth();
};

export type DirectionGridSource = {|
  imageResourceName: string,
  grid: SpritesheetGrid,
  /** The frames of the direction, in order. */
  frameNames: Array<string>,
|};

/**
 * If all the frames of a direction come from the same grid spritesheet,
 * return the image and the grid, so that the frames can be edited from it.
 */
export const getDirectionGridSource = (
  project: gdProject,
  direction: gdDirection
): ?DirectionGridSource => {
  const spritesCount = direction.getSpritesCount();
  if (!spritesCount) return null;
  const frameNames = [];
  let spritesheetResourceName = null;
  for (let index = 0; index < spritesCount; index++) {
    const sprite = direction.getSprite(index);
    if (!sprite.usesSpritesheetFrame()) return null;
    const spriteSpritesheetResourceName = sprite.getSpritesheetResourceName();
    if (
      spritesheetResourceName !== null &&
      spritesheetResourceName !== spriteSpritesheetResourceName
    )
      return null;
    spritesheetResourceName = spriteSpritesheetResourceName;
    frameNames.push(sprite.getSpritesheetFrameName());
  }
  const resourcesManager = project.getResourcesManager();
  if (
    !spritesheetResourceName ||
    !resourcesManager.hasResource(spritesheetResourceName)
  )
    return null;
  const resource = resourcesManager.getResource(spritesheetResourceName);
  const grid = readSpritesheetGrid(resource);
  const imageResourceName = readSpritesheetGridImageResourceName(resource);
  if (
    !grid ||
    !imageResourceName ||
    !resourcesManager.hasResource(imageResourceName)
  )
    return null;
  return { imageResourceName, grid, frameNames };
};

/** An image and the grid to slice it. */
export type SpritesheetSheet = {|
  imageResourceName: string,
  grid: SpritesheetGrid,
|};

/** The grid spritesheet giving the most frames to the animations, with its image. */
export const findAnimationsGridSheet = (
  project: gdProject,
  animations: gdSpriteAnimationList
): ?SpritesheetSheet => {
  const framesCountBySpritesheetResourceName = new Map<string, number>();
  for (
    let animationIndex = 0;
    animationIndex < animations.getAnimationsCount();
    animationIndex++
  ) {
    const animation = animations.getAnimation(animationIndex);
    for (
      let directionIndex = 0;
      directionIndex < animation.getDirectionsCount();
      directionIndex++
    ) {
      const direction = animation.getDirection(directionIndex);
      for (
        let spriteIndex = 0;
        spriteIndex < direction.getSpritesCount();
        spriteIndex++
      ) {
        const sprite = direction.getSprite(spriteIndex);
        if (!sprite.usesSpritesheetFrame()) continue;
        const spritesheetResourceName = sprite.getSpritesheetResourceName();
        framesCountBySpritesheetResourceName.set(
          spritesheetResourceName,
          (framesCountBySpritesheetResourceName.get(spritesheetResourceName) ||
            0) + 1
        );
      }
    }
  }
  const resourcesManager = project.getResourcesManager();
  let mostUsedSheet: ?SpritesheetSheet = null;
  let mostUsedFramesCount = 0;
  framesCountBySpritesheetResourceName.forEach(
    (framesCount, spritesheetResourceName) => {
      if (
        framesCount <= mostUsedFramesCount ||
        !resourcesManager.hasResource(spritesheetResourceName)
      )
        return;
      // Only a sheet sliced with a grid (not a spritesheet file) can be edited.
      const resource = resourcesManager.getResource(spritesheetResourceName);
      const grid = readSpritesheetGrid(resource);
      const imageResourceName = readSpritesheetGridImageResourceName(resource);
      if (
        !grid ||
        !imageResourceName ||
        !resourcesManager.hasResource(imageResourceName)
      )
        return;
      mostUsedSheet = { imageResourceName, grid };
      mostUsedFramesCount = framesCount;
    }
  );
  return mostUsedSheet;
};
