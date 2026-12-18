// @flow
import {
  getGridFrames,
  makePixiSpritesheetDataFromGrid,
  makeGridFromFrameCounts,
  makeGridFromFrameSize,
  guessGridForImage,
  normalizeSpritesheetJsonData,
  getSpritesheetAnimations,
  getOrCreateGridSpritesheetResource,
  readSpritesheetGrid,
  readSpritesheetGridImageResourceName,
} from './SpritesheetData';

const gd: libGDevelop = global.gd;

const spacing = { offsetX: 2, offsetY: 1, separationX: 3, separationY: 4 };

describe('SpritesheetData', () => {
  it('places the frames of a grid row by row, with offset and separation', () => {
    const frames = getGridFrames({
      columns: 2,
      rows: 2,
      frameWidth: 10,
      frameHeight: 20,
      ...spacing,
    });

    expect(frames.map(({ frameName, x, y }) => [frameName, x, y])).toEqual([
      ['0', 2, 1],
      ['1', 15, 1],
      ['2', 2, 25],
      ['3', 15, 25],
    ]);
  });

  it('finds the same grid from the frame counts or from the frame size', () => {
    // 3 frames of 10 pixels separated by 3 pixels, after an offset of 2 pixels.
    const imageWidth = 2 + 10 * 3 + 3 * 2;
    // 2 frames of 20 pixels separated by 4 pixels, after an offset of 1 pixel.
    const imageHeight = 1 + 20 * 2 + 4;

    const gridFromCounts = makeGridFromFrameCounts({
      imageWidth,
      imageHeight,
      columns: 3,
      rows: 2,
      ...spacing,
    });
    const gridFromSize = makeGridFromFrameSize({
      imageWidth,
      imageHeight,
      frameWidth: 10,
      frameHeight: 20,
      ...spacing,
    });

    expect(gridFromCounts).toEqual(gridFromSize);
    expect(gridFromCounts).toMatchObject({
      columns: 3,
      rows: 2,
      frameWidth: 10,
      frameHeight: 20,
    });
  });

  it('reads the frame size written in the name of an image', () => {
    // A size like "16x16" is used, and the other numbers ("list2") ignored.
    expect(
      guessGridForImage(432, 1696, 'cat 16x16 animation list2.png')
    ).toMatchObject({
      columns: 27,
      rows: 106,
      frameWidth: 16,
      frameHeight: 16,
    });
    // A single number is a size only if it divides the image.
    expect(guessGridForImage(128, 64, 'hero_32.png')).toMatchObject({
      columns: 4,
      rows: 2,
      frameWidth: 32,
    });
    // A number is used even if it doesn't divide the image: a last row cut
    // by the edge of the image is counted if half of it is in the image.
    expect(guessGridForImage(432, 1696, 'cat 32.png')).toMatchObject({
      columns: 14,
      rows: 53,
      frameWidth: 32,
      frameHeight: 32,
    });
    expect(guessGridForImage(352, 1696, 'cat44.png')).toMatchObject({
      columns: 8,
      rows: 39,
      frameWidth: 44,
      frameHeight: 44,
    });
    // The folders of an imported file are ignored.
    expect(
      guessGridForImage(128, 64, 'assets/sheets 64/hero 32x32.png')
    ).toMatchObject({ columns: 4, rows: 2, frameWidth: 32 });
    expect(guessGridForImage(128, 64, 'assets/64/hero.png')).toMatchObject({
      columns: 2,
      rows: 1,
      frameWidth: 64,
    });
    expect(guessGridForImage(128, 64, 'hero_2.png')).toMatchObject({
      columns: 2,
      rows: 1,
      frameWidth: 64,
    });
  });

  it('clamps the frames cut by the edge of the image, keeping their size', () => {
    // A last row 6 pixels too small (32 + 26 pixels high).
    const spritesheetData = makePixiSpritesheetDataFromGrid(
      makeGridFromFrameSize({
        imageWidth: 64,
        imageHeight: 58,
        frameWidth: 32,
        frameHeight: 32,
        offsetX: 0,
        offsetY: 0,
        separationX: 0,
        separationY: 0,
      }),
      'image',
      { width: 64, height: 58 }
    );

    expect(Object.keys(spritesheetData.frames)).toEqual(['0', '1', '2', '3']);
    expect(spritesheetData.frames['2']).toEqual({
      frame: { x: 0, y: 32, w: 32, h: 26 },
      sourceSize: { w: 32, h: 32 },
      spriteSourceSize: { x: 0, y: 0, w: 32, h: 26 },
      trimmed: true,
    });
  });

  it('reads the frames and tags of an Aseprite "Array" export', () => {
    const makeFrame = (filename: string, duration: number) => ({
      filename,
      frame: { x: 0, y: 0, w: 8, h: 8 },
      duration,
    });
    const spritesheetData = normalizeSpritesheetJsonData({
      frames: [
        makeFrame('hero 0', 100),
        makeFrame('hero 1', 100),
        makeFrame('hero 2', 300),
        makeFrame('hero 3', 100),
      ],
      meta: {
        image: 'hero.png',
        frameTags: [
          { name: 'Idle', from: 0, to: 1, direction: 'reverse' },
          { name: 'Swing', from: 1, to: 3, direction: 'pingpong' },
        ],
      },
    });

    expect(Object.keys(spritesheetData ? spritesheetData.frames : {})).toEqual([
      'hero 0',
      'hero 1',
      'hero 2',
      'hero 3',
    ]);
    expect(getSpritesheetAnimations(spritesheetData)).toEqual([
      {
        name: 'Idle',
        frameNames: ['hero 1', 'hero 0'],
        timeBetweenFrames: 0.1,
      },
      {
        // The frames at both ends are not repeated when going back.
        name: 'Swing',
        frameNames: ['hero 1', 'hero 2', 'hero 3', 'hero 2'],
        timeBetweenFrames: 0.2,
      },
    ]);
  });

  it('reuses the grid spritesheet of an image only when the grid is the same', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const grid = {
      columns: 4,
      rows: 2,
      frameWidth: 32,
      frameHeight: 32,
      offsetX: 0,
      offsetY: 0,
      separationX: 0,
      separationY: 0,
    };

    const firstResult = getOrCreateGridSpritesheetResource(
      project,
      'hero.png',
      grid
    );
    const sameGridResult = getOrCreateGridSpritesheetResource(
      project,
      'hero.png',
      { ...grid }
    );
    const otherGridResult = getOrCreateGridSpritesheetResource(
      project,
      'hero.png',
      { ...grid, separationX: 1 }
    );

    expect(firstResult).toEqual({
      resourceName: 'hero.png (4x2)',
      isNew: true,
    });
    expect(sameGridResult).toEqual({
      resourceName: 'hero.png (4x2)',
      isNew: false,
    });
    expect(otherGridResult).toEqual({
      resourceName: 'hero.png (4x2) 2',
      isNew: true,
    });

    const resource = project
      .getResourcesManager()
      .getResource(firstResult.resourceName);
    expect(resource.getKind()).toBe('spritesheet');
    // No file: the grid is stored in the metadata.
    expect(resource.useFile()).toBe(false);
    expect(readSpritesheetGrid(resource)).toEqual(grid);
    expect(readSpritesheetGridImageResourceName(resource)).toBe('hero.png');

    project.delete();
  });
});
