// @flow

/**
 * Add (or remove) a frame to the ordered selection. The selection order is
 * the order in which frames will be added to the animation.
 */
export const toggleFrameIndex = (
  selectedFrameIndexes: Array<number>,
  frameIndex: number,
  shouldBeSelected: boolean
): Array<number> => {
  const isSelected = selectedFrameIndexes.includes(frameIndex);
  if (shouldBeSelected === isSelected) return selectedFrameIndexes;
  return shouldBeSelected
    ? [...selectedFrameIndexes, frameIndex]
    : selectedFrameIndexes.filter(index => index !== frameIndex);
};

/**
 * The frames from `fromIndex` (excluded, as it was already handled by the
 * previous click) to `toIndex` (included), in this direction.
 */
export const getFrameIndexesInRange = (
  fromIndex: number,
  toIndex: number
): Array<number> => {
  const frameIndexes = [];
  const step = toIndex >= fromIndex ? 1 : -1;
  for (let index = fromIndex + step; index !== toIndex + step; index += step) {
    frameIndexes.push(index);
  }
  return frameIndexes;
};

/**
 * Find the frames having only fully transparent pixels.
 */
export const findEmptyFrameIndexes = (
  imagePixels: ImageData,
  frames: $ReadOnlyArray<{
    +index: number,
    +x: number,
    +y: number,
    +width: number,
    +height: number,
  }>
): Set<number> => {
  const emptyFrameIndexes = new Set<number>();
  const { data, width: imageWidth, height: imageHeight } = imagePixels;
  for (const frame of frames) {
    const right = Math.min(frame.x + frame.width, imageWidth);
    const bottom = Math.min(frame.y + frame.height, imageHeight);
    let isEmpty = true;
    for (let y = frame.y; y < bottom && isEmpty; y++) {
      for (let x = frame.x; x < right; x++) {
        // The alpha channel is the 4th component of each pixel.
        if (data[(y * imageWidth + x) * 4 + 3] !== 0) {
          isEmpty = false;
          break;
        }
      }
    }
    if (isEmpty) emptyFrameIndexes.add(frame.index);
  }
  return emptyFrameIndexes;
};
