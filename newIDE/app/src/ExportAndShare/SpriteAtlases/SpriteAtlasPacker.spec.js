// @flow
import { packRectangles, type RectangleToPack } from './SpriteAtlasPacker';

const checkPages = (
  rectangles: Array<RectangleToPack>,
  maximumSize: number
) => {
  const { pages, unpackedRectangleIds } = packRectangles(
    rectangles,
    maximumSize
  );
  const rectanglesById = new Map(
    rectangles.map(rectangle => [rectangle.id, rectangle])
  );
  const packedIds = [];
  for (const page of pages) {
    expect(page.width).toBeLessThanOrEqual(maximumSize);
    expect(page.height).toBeLessThanOrEqual(maximumSize);
    const placedRectangles = page.placements.map(placement => {
      const rectangle = rectanglesById.get(placement.id);
      if (!rectangle) throw new Error('Unknown rectangle.');
      packedIds.push(placement.id);
      return { ...placement, width: rectangle.width, height: rectangle.height };
    });
    for (const placed of placedRectangles) {
      expect(placed.x).toBeGreaterThanOrEqual(0);
      expect(placed.y).toBeGreaterThanOrEqual(0);
      expect(placed.x + placed.width).toBeLessThanOrEqual(page.width);
      expect(placed.y + placed.height).toBeLessThanOrEqual(page.height);
      for (const other of placedRectangles) {
        if (other === placed) continue;
        const overlaps =
          placed.x < other.x + other.width &&
          other.x < placed.x + placed.width &&
          placed.y < other.y + other.height &&
          other.y < placed.y + placed.height;
        expect(overlaps).toBe(false);
      }
    }
  }
  // Each rectangle is either in exactly one page, or reported as unpacked.
  expect([...packedIds, ...unpackedRectangleIds].sort()).toEqual(
    rectangles.map(rectangle => rectangle.id).sort()
  );
  return { pages, unpackedRectangleIds };
};

describe('SpriteAtlasPacker', () => {
  it('packs frames of various sizes in a single compact page', () => {
    const rectangles = [];
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let index = 0; index < 120; index++) {
      rectangles.push({
        id: `frame${index}`,
        width: 4 + Math.floor(random() * 120),
        height: 4 + Math.floor(random() * 120),
      });
    }
    const { pages, unpackedRectangleIds } = checkPages(rectangles, 4096);

    expect(pages).toHaveLength(1);
    expect(unpackedRectangleIds).toEqual([]);
    const totalArea = rectangles.reduce(
      (area, rectangle) => area + rectangle.width * rectangle.height,
      0
    );
    // The page wastes less than half of its area.
    expect(pages[0].width * pages[0].height).toBeLessThan(totalArea * 2);
  });

  it('uses several pages when the frames do not fit in one', () => {
    const rectangles = [];
    for (let index = 0; index < 10; index++) {
      rectangles.push({ id: `frame${index}`, width: 60, height: 60 });
    }
    const { pages } = checkPages(rectangles, 128);

    // 4 frames of 60x60 fit in a 128x128 page.
    expect(pages.map(page => page.placements.length)).toEqual([4, 4, 2]);
  });

  it('reports the frames larger than a page', () => {
    const { unpackedRectangleIds } = checkPages(
      [
        { id: 'small', width: 10, height: 10 },
        { id: 'tooWide', width: 200, height: 10 },
        { id: 'tooHigh', width: 10, height: 200 },
      ],
      128
    );

    expect(unpackedRectangleIds.sort()).toEqual(['tooHigh', 'tooWide']);
  });
});
