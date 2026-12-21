// @flow

export type RectangleToPack = {|
  id: string,
  width: number,
  height: number,
|};

export type PackedRectangle = {|
  id: string,
  x: number,
  y: number,
|};

export type PackedPage = {|
  width: number,
  height: number,
  placements: Array<PackedRectangle>,
|};

type SkylineSegment = {| x: number, y: number, width: number |};

type Placement = {| x: number, y: number, segmentIndex: number |};

/**
 * Find where a rectangle would be placed on the skyline: as low as possible,
 * then as far to the left as possible ("bottom-left" heuristic).
 */
const findBestPlacement = (
  skyline: Array<SkylineSegment>,
  pageWidth: number,
  rectangleWidth: number,
  rectangleHeight: number,
  maximumHeight: number
): ?Placement => {
  let bestPlacement: ?Placement = null;
  for (let segmentIndex = 0; segmentIndex < skyline.length; segmentIndex++) {
    const x = skyline[segmentIndex].x;
    if (x + rectangleWidth > pageWidth) break;

    // The rectangle rests on the highest segment it spans.
    let y = 0;
    let remainingWidth = rectangleWidth;
    for (
      let spannedIndex = segmentIndex;
      remainingWidth > 0 && spannedIndex < skyline.length;
      spannedIndex++
    ) {
      y = Math.max(y, skyline[spannedIndex].y);
      remainingWidth -= skyline[spannedIndex].width;
    }
    if (y + rectangleHeight > maximumHeight) continue;
    if (!bestPlacement || y < bestPlacement.y) {
      bestPlacement = { x, y, segmentIndex };
    }
  }
  return bestPlacement;
};

const addToSkyline = (
  skyline: Array<SkylineSegment>,
  placement: Placement,
  rectangleWidth: number,
  rectangleHeight: number
) => {
  const newSegment = {
    x: placement.x,
    y: placement.y + rectangleHeight,
    width: rectangleWidth,
  };
  skyline.splice(placement.segmentIndex, 0, newSegment);

  // Shorten or remove the segments now covered by the new one.
  const newSegmentEnd = newSegment.x + newSegment.width;
  let nextIndex = placement.segmentIndex + 1;
  while (nextIndex < skyline.length) {
    const segment = skyline[nextIndex];
    if (segment.x >= newSegmentEnd) break;
    const segmentEnd = segment.x + segment.width;
    if (segmentEnd <= newSegmentEnd) {
      skyline.splice(nextIndex, 1);
    } else {
      segment.width = segmentEnd - newSegmentEnd;
      segment.x = newSegmentEnd;
      break;
    }
  }

  // Merge the neighbor segments at the same height.
  for (let index = 0; index < skyline.length - 1; ) {
    if (skyline[index].y === skyline[index + 1].y) {
      skyline[index].width += skyline[index + 1].width;
      skyline.splice(index + 1, 1);
    } else {
      index++;
    }
  }
};

/**
 * Pack as many rectangles as possible in a page of the given width, in order.
 * The rectangles that don't fit are returned to be packed in another page.
 */
const packPage = (
  rectangles: Array<RectangleToPack>,
  pageWidth: number,
  maximumHeight: number
): {| page: PackedPage, remainingRectangles: Array<RectangleToPack> |} => {
  const skyline: Array<SkylineSegment> = [{ x: 0, y: 0, width: pageWidth }];
  const placements: Array<PackedRectangle> = [];
  const remainingRectangles: Array<RectangleToPack> = [];
  let usedWidth = 0;
  let usedHeight = 0;
  for (const rectangle of rectangles) {
    const placement = findBestPlacement(
      skyline,
      pageWidth,
      rectangle.width,
      rectangle.height,
      maximumHeight
    );
    if (!placement) {
      remainingRectangles.push(rectangle);
      continue;
    }
    addToSkyline(skyline, placement, rectangle.width, rectangle.height);
    placements.push({ id: rectangle.id, x: placement.x, y: placement.y });
    usedWidth = Math.max(usedWidth, placement.x + rectangle.width);
    usedHeight = Math.max(usedHeight, placement.y + rectangle.height);
  }
  return {
    page: { width: usedWidth, height: usedHeight, placements },
    remainingRectangles,
  };
};

/**
 * The widths tried for a page: from the narrowest possible one (the widest
 * rectangle, or the side of a square of the same area) to the maximum size.
 */
const getCandidatePageWidths = (
  rectangles: Array<RectangleToPack>,
  maximumSize: number
): Array<number> => {
  let totalArea = 0;
  let widestRectangleWidth = 0;
  for (const rectangle of rectangles) {
    totalArea += rectangle.width * rectangle.height;
    widestRectangleWidth = Math.max(widestRectangleWidth, rectangle.width);
  }
  const candidateWidths = [];
  let candidateWidth = Math.max(
    widestRectangleWidth,
    Math.ceil(Math.sqrt(totalArea))
  );
  while (candidateWidth < maximumSize) {
    candidateWidths.push(candidateWidth);
    candidateWidth = Math.ceil(candidateWidth * 1.1);
  }
  candidateWidths.push(maximumSize);
  return candidateWidths;
};

/**
 * Pack rectangles in as few pages as possible, each page being at most
 * `maximumSize` wide and high, using a skyline "bottom-left" packing.
 *
 * Rectangles larger than `maximumSize` can't be packed: they are returned in
 * `unpackedRectangleIds`.
 */
export const packRectangles = (
  rectangles: Array<RectangleToPack>,
  maximumSize: number
): {| pages: Array<PackedPage>, unpackedRectangleIds: Array<string> |} => {
  const unpackedRectangleIds = [];
  let remainingRectangles = rectangles
    .filter(rectangle => {
      const canBePacked =
        rectangle.width <= maximumSize && rectangle.height <= maximumSize;
      if (!canBePacked) unpackedRectangleIds.push(rectangle.id);
      return canBePacked;
    })
    // The tallest rectangles first, as they define the rows of the skyline.
    .sort(
      (first, second) =>
        second.height - first.height || second.width - first.width
    );

  const pages = [];
  while (remainingRectangles.length) {
    // Keep the page with the smallest area among the widths holding all the
    // remaining rectangles, or else the page holding the largest area.
    let bestResult = null;
    let bestResultScore = Infinity;
    for (const pageWidth of getCandidatePageWidths(
      remainingRectangles,
      maximumSize
    )) {
      const result = packPage(remainingRectangles, pageWidth, maximumSize);
      if (!result.page.placements.length) continue;
      const isComplete = result.remainingRectangles.length === 0;
      const score = isComplete
        ? result.page.width * result.page.height
        : Number.MAX_SAFE_INTEGER - result.page.placements.length;
      if (score < bestResultScore) {
        bestResult = result;
        bestResultScore = score;
      }
      if (isComplete) {
        // Wider pages are only kept if they are smaller, which is rare once
        // everything fits: stop at the first width making a near-square page.
        if (result.page.height <= result.page.width) break;
      }
    }
    if (!bestResult) break;
    pages.push(bestResult.page);
    remainingRectangles = bestResult.remainingRectangles;
  }
  return { pages, unpackedRectangleIds };
};
