/**
 * @jest-environment jsdom
 */
// @flow
// $FlowFixMe[cannot-resolve-module]
import fs from 'fs';
// $FlowFixMe[cannot-resolve-module]
import path from 'path';

/**
 * Integration tests of `piskel-main.js`, run with the real models, history and tools
 * of Piskel. Only the images are faked (as there is no canvas in the tests): an image is a
 * color, which fills a frame - except its last column, so that it can be cropped.
 */

let mockListeners: any = {};
let mockSavedOutput: any = null;
jest.mock('../../public/external/utils/parent-editor-interface.js', () => ({
  closeWindow: () => {},
  setTitle: () => {},
  onMessageFromParentEditor: (id, callback) => {
    mockListeners[id] = callback;
  },
  sendMessageToParentEditor: (id, payload) => {
    if (id === 'save-external-editor-output') mockSavedOutput = payload;
  },
}));

const piskelScriptsPath = path.join(
  // $FlowFixMe[cannot-resolve-name]
  __dirname,
  '../../public/external/piskel/piskel-editor/js'
);
const piskelScriptName = fs
  .readdirSync(piskelScriptsPath)
  .find(name => /^piskel-packaged-\d.*\.js$/.test(name));
const piskelScript = fs.readFileSync(
  path.join(piskelScriptsPath, piskelScriptName),
  'utf8'
);

const SIZE = 4;
const RED = 0xff0000ff;
const GREEN = 0xff00ff00;
const BLUE = 0xffff0000;
const WHITE = 0xffffffff;
const YELLOW = 0xff00ffff;
const colorNames = {
  [RED]: 'red',
  [GREEN]: 'green',
  [BLUE]: 'blue',
  [WHITE]: 'white',
  [YELLOW]: 'yellow',
};

const makeResource = (name: string, color: number) => ({
  name,
  localFilePath: `assets/${name}`,
  dataUrl: `data:image/png,${color}`,
});
const red = makeResource('red.png', RED);
const green = makeResource('green.png', GREEN);
const blue = makeResource('blue.png', BLUE);
const white = makeResource('white.png', WHITE);

class FakeImage {
  width: number = SIZE;
  height: number = SIZE;
  color = 0;
  onload = () => {};
  onerror = () => {};
  // $FlowFixMe[unsafe-getters-setters]
  set src(dataUrl: string) {
    const [, color, behavior] = dataUrl.split(',');
    this.color = Number(color);
    if (behavior === 'slow') setTimeout(() => this.onload(), 5);
    else
      Promise.resolve().then(() =>
        behavior === 'broken' ? this.onerror() : this.onload()
      );
  }
}

const fillFrame = (frame: any, color: number) => {
  for (let x = 0; x < SIZE - 1; x++)
    for (let y = 0; y < SIZE; y++) frame.setPixel(x, y, color);
};

const fakeImagesInPiskel = (pskl: any) => {
  pskl.service.ImportService.prototype.createPiskelFromImages_ = (
    images,
    name,
    width,
    height
  ) =>
    pskl.model.Piskel.fromLayers(
      [
        pskl.model.Layer.fromFrames(
          'Layer 1',
          images.map(image => {
            const frame = new pskl.model.Frame(width, height);
            fillFrame(frame, image.color);
            return frame;
          })
        ),
      ],
      12,
      new pskl.model.piskel.Descriptor(name, '')
    );
  pskl.utils.BlobUtils.dataToBlob = (dataUrl, type, callback) =>
    callback(dataUrl);
  pskl.utils.FileUtils.readImageFile = (dataUrl, callback) => {
    const image = new FakeImage();
    image.onload = () => callback(image);
    image.src = dataUrl;
  };
  pskl.utils.FrameUtils.addImageToFrame = (frame, image) =>
    fillFrame(frame, image.color);

  // Like the real ones, these only keep the pixels of the frames.
  const serialize = (piskel: any) =>
    JSON.stringify(
      piskel.getLayers().map(layer => ({
        name: layer.getName(),
        frames: layer.getFrames().map(frame => ({
          width: frame.getWidth(),
          height: frame.getHeight(),
          pixels: Array.from(frame.getPixels()),
        })),
      }))
    );
  const deserialize = (data: any, callback: any) =>
    callback(
      pskl.model.Piskel.fromLayers(
        (typeof data === 'string' ? JSON.parse(data) : data).map(
          ({ name, frames }) =>
            pskl.model.Layer.fromFrames(
              name,
              frames.map(({ width, height, pixels }) =>
                pskl.model.Frame.fromPixelGrid(pixels, width, height)
              )
            )
        ),
        12,
        new pskl.model.piskel.Descriptor('', '')
      )
    );
  pskl.utils.serialization.Serializer.serialize = serialize;
  pskl.utils.serialization.Deserializer.deserialize = deserialize;
  return { serialize, deserialize };
};

const waitForImages = () => new Promise(resolve => setTimeout(resolve, 10));

/**
 * Open Piskel with the given resources, like done by GDevelop.
 */
const openPiskel = async ({
  resources,
  externalEditorData,
}: {|
  resources: Array<any>,
  externalEditorData?: any,
|}) => {
  const body: any = document.body;
  body.innerHTML =
    '<div id="external-editor-header"></div><iframe></iframe><iframe id="piskel-frame"></iframe>';
  const [piskelIframe, editorFrame]: Array<any> = Array.from(
    document.querySelectorAll('iframe')
  );
  const piskelWindow = piskelIframe.contentWindow;
  piskelWindow.document.body.innerHTML = `
    <div class="new-piskel-desktop button button-primary"></div>
    <div class="piskel-name"></div>
    <div class="fake-piskelapp-header"></div>
    <div class="preview-list-wrapper"></div>`;
  piskelWindow.URL.createObjectURL = () => '';
  piskelWindow.Worker = class {};
  piskelWindow.eval(piskelScript);
  Object.defineProperty(editorFrame, 'contentWindow', { value: piskelWindow });
  Object.defineProperty(editorFrame, 'contentDocument', {
    value: piskelWindow.document,
  });

  // Start the parts of Piskel which are handling the frames.
  const { pskl } = piskelWindow;
  const { serialize, deserialize } = fakeImagesInPiskel(pskl);
  pskl.service.HistoryService.LOAD_STATE_INTERVAL = -1;
  const app = pskl.app;
  app.shortcutService = { registerShortcut: () => {} };
  app.savedStatusService = { onPiskelSaved: () => {} };
  app.selectionManager = {};
  app.piskelController = new pskl.controller.piskel.PublicPiskelController(
    new pskl.controller.piskel.PiskelController(
      pskl.model.Piskel.fromLayers(
        [
          pskl.model.Layer.fromFrames('Layer 1', [
            new pskl.model.Frame(SIZE, SIZE),
          ]),
        ],
        12,
        new pskl.model.piskel.Descriptor('', '')
      )
    )
  );
  app.piskelController.init();
  app.piskelController.renderFrameAt = frameIndex => {
    const colors = app.piskelController
      .getLayers()
      .map(layer => layer.getFrameAt(frameIndex).getPixel(1, 1))
      .filter(color => colorNames[color]);
    return {
      toDataURL: () => colorNames[colors[colors.length - 1]] || 'empty',
    };
  };
  app.historyService = new pskl.service.HistoryService(
    app.piskelController,
    app.shortcutService,
    { deserialize },
    { serialize }
  );
  app.historyService.init();

  mockListeners = {};
  mockSavedOutput = null;
  jest.isolateModules(() => {
    require('../../public/external/piskel/piskel-main.js');
  });
  mockListeners['open-external-editor-input']({
    resources,
    externalEditorData,
    name: 'My animation',
    singleFrame: false,
    fps: 5,
  });
  await waitForImages();

  return {
    controller: app.piskelController,
    undo: () => app.historyService.undo(),
    redo: () => app.historyService.redo(),
    draw: () => {
      const draw = (frame: any) => frame.setPixel(0, 0, WHITE);
      draw(app.piskelController.getCurrentFrame());
      piskelWindow.$.publish(piskelWindow.Events.PISKEL_SAVE_STATE, {
        type: pskl.service.HistoryService.REPLAY,
        scope: { replay: draw },
        replay: {},
      });
    },
    resize: () =>
      app.piskelController.setPiskel(
        pskl.utils.ResizeUtils.resizePiskel(app.piskelController.getPiskel(), {
          width: SIZE * 2,
          height: SIZE * 2,
          origin: 'TOPLEFT',
          resizeContent: false,
        }),
        { preserveState: true }
      ),
    crop: () => new pskl.tools.transform.Crop().applyTransformation({}),
    chooseToCreateNewResources: () => {
      const select: any = document.querySelector('select');
      select.value = 'new';
      select.dispatchEvent(new Event('change'));
    },
    save: () => {
      const saveButton: any = document.querySelector('button.primary');
      saveButton.click();
      return mockSavedOutput;
    },
  };
};

// Format the saved images as: "image -> overwritten resource (file), index in GDevelop".
const summarize = ({ resources }: any): Array<string> =>
  resources.map(
    ({ dataUrl, name, localFilePath, originalIndex }) =>
      `${dataUrl} -> ` +
      (name ? `${name} (${localFilePath})` : 'new resource') +
      (originalIndex === undefined ? '' : `, index ${originalIndex}`)
  );

const redOverwritten = 'red -> red.png (assets/red.png), index 0';
const greenOverwritten = 'green -> green.png (assets/green.png), index 1';
const blueOverwritten = 'blue -> blue.png (assets/blue.png), index 2';
const allOverwritten = [redOverwritten, greenOverwritten, blueOverwritten];

describe('Piskel external editor', () => {
  const originalImage = window.Image;
  beforeAll(() => {
    window.Image = FakeImage;
  });
  afterAll(() => {
    window.Image = originalImage;
  });

  describe('images without layers', () => {
    let piskel: any;
    beforeEach(async () => {
      piskel = await openPiskel({ resources: [red, green, blue] });
    });

    it('overwrites the resources', () => {
      piskel.draw();
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('creates new resources when asked by the user', () => {
      piskel.chooseToCreateNewResources();
      expect(summarize(piskel.save())).toEqual([
        'red -> new resource, index 0',
        'green -> new resource, index 1',
        'blue -> new resource, index 2',
      ]);
    });

    it('follows frames which are added, duplicated, moved and removed', () => {
      piskel.controller.removeFrameAt(1);
      piskel.controller.moveFrame(0, 1);
      piskel.controller.addFrameAt(2);
      piskel.controller.duplicateFrameAt(0);
      const output = summarize(piskel.save());
      // Only one of the duplicated frames overwrites the resource.
      expect(output.slice(0, 2).sort()).toEqual([
        blueOverwritten,
        'blue -> new resource',
      ]);
      expect(output.slice(2)).toEqual([
        redOverwritten,
        'empty -> new resource',
      ]);
    });

    it('overwrites the resources after a resize', () => {
      piskel.resize();
      expect(piskel.controller.getWidth()).toBe(SIZE * 2);
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('overwrites the resources after a crop, undone and redone', () => {
      piskel.crop();
      expect(piskel.controller.getWidth()).toBe(SIZE - 1);
      piskel.undo();
      expect(piskel.controller.getWidth()).toBe(SIZE);
      piskel.redo();
      expect(piskel.controller.getWidth()).toBe(SIZE - 1);
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('overwrites the resources after an undo and a redo', () => {
      piskel.draw();
      piskel.undo();
      expect(summarize(piskel.save())).toEqual(allOverwritten);
      piskel.redo();
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('overwrites the resources after a resize is undone', () => {
      piskel.resize();
      piskel.draw();
      piskel.undo();
      piskel.undo();
      expect(piskel.controller.getWidth()).toBe(SIZE);
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('does not mix up frames which were moved or removed before an undo', () => {
      piskel.controller.moveFrame(0, 2);
      piskel.controller.removeFrameAt(0);
      piskel.draw();
      piskel.undo();
      expect(summarize(piskel.save())).toEqual([
        blueOverwritten,
        redOverwritten,
      ]);
    });

    it('can not undo the loading of the images', () => {
      piskel.undo();
      piskel.undo();
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('overwrites the resources after layers are merged', () => {
      piskel.controller.createLayer('Layer 2');
      piskel.controller.mergeDownLayerAt(1);
      expect(piskel.controller.getLayers()).toHaveLength(1);
      expect(summarize(piskel.save())).toEqual(allOverwritten);
      piskel.draw();
      piskel.undo();
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('overwrites the resources after the original layer is moved', () => {
      piskel.controller.createLayer('Layer 2');
      piskel.controller.moveLayerDown();
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('overwrites the resources after the original layer is removed', () => {
      piskel.controller.createLayer('Layer 2');
      piskel.controller.setCurrentLayerIndex(0);
      piskel.controller.removeCurrentLayer();
      expect(summarize(piskel.save())).toEqual([
        'empty -> red.png (assets/red.png), index 0',
        'empty -> green.png (assets/green.png), index 1',
        'empty -> blue.png (assets/blue.png), index 2',
      ]);
    });
  });

  describe('images loaded out of order or not loaded', () => {
    it('overwrites the right resources when an image is slow to load', async () => {
      const slowRed = { ...red, dataUrl: `${red.dataUrl},slow` };
      const piskel = await openPiskel({ resources: [slowRed, green, blue] });
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('overwrites the right resources when an image can not be loaded', async () => {
      const consoleError = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      const brokenRed = { ...red, dataUrl: `${red.dataUrl},broken` };
      const piskel = await openPiskel({ resources: [brokenRed, green, blue] });
      consoleError.mockRestore();
      expect(summarize(piskel.save())).toEqual([
        greenOverwritten,
        blueOverwritten,
      ]);
    });
  });

  describe('images with layers', () => {
    const reopenLayeredImages = async (resources: Array<any>) => {
      const piskel = await openPiskel({ resources: [red, green, blue] });
      piskel.controller.createLayer('Layer 2');
      const { externalEditorData } = piskel.save();
      expect(externalEditorData.resourceNames).toEqual([
        'red.png',
        'green.png',
        'blue.png',
      ]);
      const reopenedPiskel = await openPiskel({
        resources,
        externalEditorData,
      });
      expect(reopenedPiskel.controller.getLayers()).toHaveLength(2);
      return reopenedPiskel;
    };

    it('overwrites the resources after a resize and an undo', async () => {
      const piskel = await reopenLayeredImages([red, green, blue]);
      piskel.resize();
      piskel.draw();
      piskel.undo();
      expect(summarize(piskel.save())).toEqual(allOverwritten);
    });

    it('uses the index of the frames in GDevelop when they were moved', async () => {
      const piskel = await reopenLayeredImages([blue, red, green]);
      expect(summarize(piskel.save())).toEqual([
        'blue -> blue.png (assets/blue.png), index 0',
        'red -> red.png (assets/red.png), index 1',
        'green -> green.png (assets/green.png), index 2',
      ]);
    });

    it('uses the index of the frames in GDevelop when one was removed', async () => {
      const piskel = await reopenLayeredImages([green, blue]);
      expect(summarize(piskel.save())).toEqual([
        'green -> green.png (assets/green.png), index 0',
        'blue -> blue.png (assets/blue.png), index 1',
      ]);
    });

    it('uses the index of the frames in GDevelop when one was inserted', async () => {
      const piskel = await reopenLayeredImages([red, white, green, blue]);
      const expectedOutput = [
        'red -> red.png (assets/red.png), index 0',
        'white -> white.png (assets/white.png), index 1',
        'green -> green.png (assets/green.png), index 2',
        'blue -> blue.png (assets/blue.png), index 3',
      ];
      expect(summarize(piskel.save())).toEqual(expectedOutput);
      piskel.draw();
      piskel.undo();
      expect(summarize(piskel.save())).toEqual(expectedOutput);
    });

    it('imports frames in the right order when an image is slow to load', async () => {
      const slowWhite = { ...white, dataUrl: `${white.dataUrl},slow` };
      const yellow = makeResource('yellow.png', YELLOW);
      const piskel = await reopenLayeredImages([slowWhite, yellow, red]);
      expect(summarize(piskel.save())).toEqual([
        'white -> white.png (assets/white.png), index 0',
        'yellow -> yellow.png (assets/yellow.png), index 1',
        'red -> red.png (assets/red.png), index 2',
      ]);
    });

    it('imports a frame duplicated in GDevelop', async () => {
      const piskel = await reopenLayeredImages([red, red, green, blue]);
      expect(summarize(piskel.save())).toEqual([
        redOverwritten,
        'red -> new resource, index 1',
        'green -> green.png (assets/green.png), index 2',
        'blue -> blue.png (assets/blue.png), index 3',
      ]);
    });

    describe('when an image is used by several frames', () => {
      const shared = makeResource('shared.png', RED);
      // Saved by a previous version of GDevelop, where a name could be repeated.
      const reopenWithSharedImage = async (resources: Array<any>) => {
        const piskel = await openPiskel({ resources: [red, green, blue] });
        piskel.controller.createLayer('Layer 2');
        const { externalEditorData } = piskel.save();
        return openPiskel({
          resources,
          externalEditorData: {
            ...externalEditorData,
            resourceNames: ['shared.png', 'shared.png', 'blue.png'],
          },
        });
      };

      it('keeps a different index for each frame', async () => {
        const piskel = await reopenWithSharedImage([shared, shared, blue]);
        expect(summarize(piskel.save())).toEqual([
          'red -> shared.png (assets/shared.png), index 0',
          'green -> new resource, index 1',
          blueOverwritten,
        ]);
      });

      it('uses the index of the frames in GDevelop when they were moved', async () => {
        const piskel = await reopenWithSharedImage([shared, blue, shared]);
        expect(summarize(piskel.save())).toEqual([
          'red -> shared.png (assets/shared.png), index 0',
          'blue -> blue.png (assets/blue.png), index 1',
          'green -> new resource, index 2',
        ]);
      });

      it('removes the frame which was removed in GDevelop', async () => {
        const piskel = await reopenWithSharedImage([shared, blue]);
        expect(summarize(piskel.save())).toEqual([
          'red -> shared.png (assets/shared.png), index 0',
          'blue -> blue.png (assets/blue.png), index 1',
        ]);
      });
    });

    it('overwrites the new resource when all the frames were replaced', async () => {
      const piskel = await reopenLayeredImages([white]);
      expect(summarize(piskel.save())).toContain(
        'white -> white.png (assets/white.png), index 0'
      );
    });
  });
});
