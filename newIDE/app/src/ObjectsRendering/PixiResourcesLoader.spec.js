/**
 * @jest-environment node
 */
// @flow
import * as PIXI from 'pixi.js-legacy';
import { Spine } from '@esotericsoftware/spine-pixi-v7';
import PixiResourcesLoader from './PixiResourcesLoader';
import ResourcesLoader from '../ResourcesLoader';

// $FlowFixMe[cannot-resolve-module]
const fs = require('fs');
// $FlowFixMe[cannot-resolve-module]
const path = require('path');

jest.mock('three/examples/jsm/loaders/GLTFLoader', () => ({
  GLTFLoader: function() {},
}));
jest.mock('three/examples/jsm/loaders/DRACOLoader', () => ({
  DRACOLoader: function() {},
}));
jest.mock('@esotericsoftware/spine-pixi-v7', () => {
  // $FlowFixMe[cannot-resolve-module]
  const fsModule = require('fs');
  // $FlowFixMe[cannot-resolve-module]
  const pathModule = require('path');
  class MockImage {
    src: string = '';
    crossOrigin: string = '';
    complete: boolean = true;
    width: number = 1024;
    height: number = 256;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    addEventListener() {}
    removeEventListener() {}
  }
  global.HTMLImageElement = MockImage;
  global.Image = MockImage;
  global.location = {
    protocol: 'http:',
    hostname: 'localhost',
    port: '80',
    origin: 'http://localhost',
  };
  global.document = {
    createElement: () => ({
      href: '',
      protocol: 'http:',
      hostname: 'localhost',
      port: '80',
      getContext: () => ({
        fillRect: () => {},
        getExtension: () => null,
      }),
    }),
    baseURI: 'http://localhost/',
  };
  global.PIXI = require('pixi.js-legacy');
  const spineDir = pathModule.resolve('../../Extensions/Spine/spine-pixi-v7');
  for (const file of [
    'A_spine-pixi-v7-pre.js',
    'B_spine-pixi-v7.js',
    'C_spine-pixi-v7-post.js',
  ]) {
    // eslint-disable-next-line no-new-func
    const fn = new Function(
      fsModule.readFileSync(pathModule.join(spineDir, file), 'utf8') +
        '\n;if (typeof spine !== "undefined") global.spine = spine;'
    );
    fn();
  }
  return global.spine;
});

const gd: libGDevelop = global.gd;

const spineboyAtlasContent = fs.readFileSync(
  path.resolve('../../GDJS/tests/games/capabilities/assets/spineboy.atlas'),
  'utf8'
);
const spineboyJsonContent = fs.readFileSync(
  path.resolve('../../GDJS/tests/games/capabilities/assets/spineboy.json'),
  'utf8'
);

const createTestTexture = (url: string) => {
  const img = new global.HTMLImageElement();
  img.src = url;
  const baseTexture = new PIXI.BaseTexture(img);
  baseTexture.cacheId = url;
  PIXI.BaseTexture.addToCache(baseTexture, url);
  const texture = new PIXI.Texture(baseTexture);
  PIXI.Texture.addToCache(texture, url);
  return texture;
};

describe('PixiResourcesLoader (Spine resources)', () => {
  let originalFetch;
  let imageUrlVersion;
  const imageLoader = {
    name: 'testSpineImageLoader',
    test: (url: string) => url.includes('spineboy.png'),
    load: async (url: string) => createTestTexture(url),
    unload: (texture: any) => texture.destroy(true),
  };

  beforeEach(async () => {
    await PixiResourcesLoader.burstCache();
    PIXI.Assets.detections.length = 0;
    PIXI.Assets.reset();
    await PIXI.Assets.init({ skipDetections: true });
    PIXI.utils.clearTextureCache();
    PIXI.Assets.loader.parsers.unshift(imageLoader);

    originalFetch = PIXI.settings.ADAPTER.fetch;
    PIXI.settings.ADAPTER.fetch = jest.fn(async (url: string) => {
      if (url.includes('.atlas')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          text: async () => spineboyAtlasContent,
        };
      }
      if (url.includes('.json')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => JSON.parse(spineboyJsonContent),
          text: async () => spineboyJsonContent,
        };
      }
      throw new Error(`Unexpected fetch url: ${url}`);
    });

    imageUrlVersion = 1;
    jest
      .spyOn(ResourcesLoader, 'getResourceFullUrl')
      .mockImplementation((_project, resourceName) => {
        if (resourceName === 'spineboy.png') {
          return `file:///project/spineboy.png?v=${imageUrlVersion}`;
        }
        if (resourceName === 'spineboy.atlas') {
          return 'file:///project/spineboy.atlas';
        }
        if (resourceName === 'spineboy.json') {
          return 'file:///project/spineboy.json';
        }
        return `file:///project/${resourceName}`;
      });
  });

  afterEach(() => {
    PIXI.settings.ADAPTER.fetch = originalFetch;
    PIXI.Assets.loader.parsers.splice(
      PIXI.Assets.loader.parsers.indexOf(imageLoader),
      1
    );
    jest.restoreAllMocks();
  });

  const createProjectWithSpineResources = () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const resourcesManager = project.getResourcesManager();

    const imageResource = new gd.ImageResource();
    imageResource.setName('spineboy.png');
    imageResource.setFile('spineboy.png');
    resourcesManager.addResource(imageResource);
    imageResource.delete();

    const atlasResource = new gd.AtlasResource();
    atlasResource.setName('spineboy.atlas');
    atlasResource.setFile('spineboy.atlas');
    atlasResource.setMetadata(
      JSON.stringify({
        embeddedResourcesMapping: {
          'spineboy.png': 'spineboy.png',
        },
      })
    );
    resourcesManager.addResource(atlasResource);
    atlasResource.delete();

    const spineResource = new gd.SpineResource();
    spineResource.setName('spineboy.json');
    spineResource.setFile('spineboy.json');
    spineResource.setMetadata(
      JSON.stringify({
        embeddedResourcesMapping: {
          'spineboy.atlas': 'spineboy.atlas',
        },
      })
    );
    resourcesManager.addResource(spineResource);
    spineResource.delete();

    return project;
  };

  // AT-10: Public reloadResource() atlas reload preserves shared image; image
  // reload destroys old BaseTexture, runs loadTextures before
  // _reloadEmbedderResources, and re-binds atlas.
  it('reloads atlas and image resources via public reloadResource() in the right order without destroying shared textures', async () => {
    const project = createProjectWithSpineResources();
    try {
      await PixiResourcesLoader.loadTextures(project, ['spineboy.png']);
      const initialTexture = PixiResourcesLoader.getPIXITexture(
        project,
        'spineboy.png'
      );
      expect(initialTexture.destroyed).toBe(false);
      expect(initialTexture.baseTexture).not.toBe(null);
      const initialBaseTexture = initialTexture.baseTexture;

      // Load only the atlas (without loading spineData yet), then reload the atlas.
      const firstAtlasResult = await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      expect(firstAtlasResult.loadingError).toBe(null);
      const firstTextureAtlas = firstAtlasResult.textureAtlas;
      if (!firstTextureAtlas) {
        throw new Error('Expected the Spine atlas to be loaded.');
      }

      await PixiResourcesLoader.reloadResource(project, 'spineboy.atlas');

      expect(firstTextureAtlas.pages[0].texture).toBe(null);
      expect(initialTexture.destroyed).toBe(false);
      expect(initialTexture.baseTexture).not.toBe(null);

      // Verify loadTextures runs before _reloadEmbedderResources when reloading the image.
      const callOrder: Array<string> = [];
      const originalLoadTextures = PixiResourcesLoader.loadTextures;
      const originalReloadEmbedders =
        PixiResourcesLoader._reloadEmbedderResources;
      jest
        .spyOn(PixiResourcesLoader, 'loadTextures')
        .mockImplementation((proj, resourceNames) => {
          if (resourceNames && resourceNames.includes('spineboy.png')) {
            callOrder.push('loadTextures:spineboy.png');
          }
          return originalLoadTextures.call(
            PixiResourcesLoader,
            proj,
            resourceNames
          );
        });
      jest
        .spyOn(PixiResourcesLoader, '_reloadEmbedderResources')
        .mockImplementation((proj, name, kind) => {
          if (name === 'spineboy.png') {
            callOrder.push('_reloadEmbedderResources:spineboy.png');
          }
          return originalReloadEmbedders.call(
            PixiResourcesLoader,
            proj,
            name,
            kind
          );
        });

      imageUrlVersion++;
      await PixiResourcesLoader.reloadResource(project, 'spineboy.png');
      expect(callOrder).toEqual([
        'loadTextures:spineboy.png',
        '_reloadEmbedderResources:spineboy.png',
      ]);
      expect(initialTexture.destroyed).toBe(true);
      expect(initialBaseTexture.destroyed).toBe(true);

      const reloadedTexture = PixiResourcesLoader.getPIXITexture(
        project,
        'spineboy.png'
      );
      expect(reloadedTexture).not.toBe(initialTexture);
      expect(reloadedTexture.baseTexture).not.toBe(initialBaseTexture);
      expect(reloadedTexture.destroyed).toBe(false);
      expect(reloadedTexture.baseTexture).not.toBe(null);

      const secondAtlasResult = await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      expect(secondAtlasResult.loadingError).toBe(null);
      const reloadedAtlas = secondAtlasResult.textureAtlas;
      if (!reloadedAtlas || !reloadedAtlas.pages[0].texture) {
        throw new Error('Expected the reloaded Spine atlas texture.');
      }
      expect(reloadedAtlas.pages[0].texture.texture.baseTexture).toBe(
        reloadedTexture.baseTexture
      );
    } finally {
      project.delete();
    }
  });

  it('invalidates parsed skeleton data when reloading an atlas', async () => {
    const project = createProjectWithSpineResources();
    const createSpine = async () => {
      const { aliases } = await PixiResourcesLoader.getSpineData(
        project,
        'spineboy.json'
      );
      if (!aliases) throw new Error('Expected the Spine to be loaded.');
      return Spine.from({
        skeleton: aliases.skeletonAlias,
        atlas: aliases.atlasAlias,
        autoUpdate: false,
      });
    };
    try {
      await PixiResourcesLoader.loadTextures(project, ['spineboy.png']);
      const initialSpine = await createSpine();
      const initialSkeletonData = initialSpine.skeleton.data;
      initialSpine.destroy();

      await PixiResourcesLoader.reloadResource(project, 'spineboy.atlas');
      const reloadedSpine = await createSpine();
      expect(reloadedSpine.skeleton.data).not.toBe(initialSkeletonData);
      expect(
        PixiResourcesLoader.getPIXITexture(project, 'spineboy.png').destroyed
      ).toBe(false);
      reloadedSpine.destroy();
    } finally {
      project.delete();
    }
  });

  // AT-11: Public reloadResource() queue isolation on unload failure (B2).
  it('logs unload errors without aborting reloadResource or poisoning subsequent reloads', async () => {
    const project = createProjectWithSpineResources();
    try {
      await PixiResourcesLoader.loadTextures(project, ['spineboy.png']);
      await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      const error = new Error('Atlas unload failed');
      jest.spyOn(PIXI.Assets, 'unload').mockRejectedValueOnce(error);
      const errorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {});

      await expect(
        PixiResourcesLoader.reloadResource(project, 'spineboy.atlas')
      ).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(
        'Error while unloading Spine atlas "spineboy.atlas":',
        error
      );

      // Subsequent reload on another resource must not be blocked or rejected.
      imageUrlVersion++;
      await expect(
        PixiResourcesLoader.reloadResource(project, 'spineboy.png')
      ).resolves.toBeUndefined();
      const reloadedAtlasResult = await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      expect(reloadedAtlasResult.loadingError).toBe(null);
      expect(reloadedAtlasResult.textureAtlas).not.toBe(null);
    } finally {
      project.delete();
    }
  });

  // AT-12: burstCache() with valid + invalid (invalidTexture) Spine atlases (R1).
  it('burstCache() nulls atlas page textures before unloading so shared and invalid textures stay intact', async () => {
    const project = createProjectWithSpineResources();
    const resourcesManager = project.getResourcesManager();
    const missingAtlas = new gd.AtlasResource();
    missingAtlas.setName('missing-image.atlas');
    missingAtlas.setFile('missing-image.atlas');
    missingAtlas.setMetadata(
      JSON.stringify({
        embeddedResourcesMapping: {
          'spineboy.png': 'nonexistent.png',
        },
      })
    );
    resourcesManager.addResource(missingAtlas);
    missingAtlas.delete();

    try {
      await PixiResourcesLoader.loadTextures(project, ['spineboy.png']);
      const validTexture = PixiResourcesLoader.getPIXITexture(
        project,
        'spineboy.png'
      );
      const invalidTexture = PixiResourcesLoader.getInvalidPIXITexture();

      const validAtlasResult = await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      const invalidAtlasResult = await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'missing-image.atlas'
      );
      const validAtlas = validAtlasResult.textureAtlas;
      const invalidAtlas = invalidAtlasResult.textureAtlas;
      if (!validAtlas || !invalidAtlas) {
        throw new Error('Expected both atlases to load.');
      }

      await PixiResourcesLoader.burstCache();

      expect(validAtlas.pages[0].texture).toBe(null);
      expect(invalidAtlas.pages[0].texture).toBe(null);
      expect(invalidTexture.destroyed).toBe(false);
      expect(invalidTexture.baseTexture).not.toBe(null);
      // Valid texture is destroyed by PIXI.Assets.unload for the image resource itself,
      // but invalidTexture (singleton placeholder) must never be destroyed.
      expect(validTexture.destroyed).toBe(true);
    } finally {
      project.delete();
    }
  });

  // AT-13: Initial getPIXITexture() reload without pre-calling loadTextures (R5).
  it('destroys initial GPU BaseTexture when reloading an image loaded via synchronous getPIXITexture()', async () => {
    const project = createProjectWithSpineResources();
    try {
      // Load synchronously via getPIXITexture (not PIXI.Assets.load) so it is not in PIXI.Assets.cache.
      const initialTexture = PixiResourcesLoader.getPIXITexture(
        project,
        'spineboy.png'
      );
      const initialBaseTexture = initialTexture.baseTexture;
      expect(initialTexture.destroyed).toBe(false);
      expect(initialBaseTexture.destroyed).toBe(false);

      imageUrlVersion++;
      await PixiResourcesLoader.reloadResource(project, 'spineboy.png');

      expect(initialTexture.destroyed).toBe(true);
      expect(initialBaseTexture.destroyed).toBe(true);

      const reloadedTexture = PixiResourcesLoader.getPIXITexture(
        project,
        'spineboy.png'
      );
      expect(reloadedTexture).not.toBe(initialTexture);
      expect(reloadedTexture.destroyed).toBe(false);
      expect(reloadedTexture.baseTexture.destroyed).toBe(false);
    } finally {
      project.delete();
    }
  });

  // AT-14: Concurrent getSpineData / _getSpineTextureAtlas during reload &
  // reload after failed _getSpineTextureAtlas (R2).
  it('prevents concurrent callers from observing a nulled-page atlas during reload and recovers after failed atlas load', async () => {
    const project = createProjectWithSpineResources();
    try {
      await PixiResourcesLoader.loadTextures(project, ['spineboy.png']);
      const initialAtlasResult = await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      const initialAtlas = initialAtlasResult.textureAtlas;
      if (!initialAtlas) {
        throw new Error('Expected initial atlas to load.');
      }

      // Pause PIXI.Assets.unload so a concurrent _getSpineTextureAtlas runs mid-reload.
      let releaseUnload: () => void = () => {};
      const unloadStarted: Promise<void> = new Promise(resolve => {
        const originalUnload = PIXI.Assets.unload.bind(PIXI.Assets);
        jest
          .spyOn(PIXI.Assets, 'unload')
          .mockImplementationOnce(async (...args) => {
            resolve();
            await new Promise(r => {
              releaseUnload = r;
            });
            return originalUnload(...args);
          });
      });

      const reloadPromise = PixiResourcesLoader.reloadResource(
        project,
        'spineboy.atlas'
      );
      await unloadStarted;

      // Concurrent caller must NOT get the old nulled-page atlas.
      const concurrentPromise = PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      releaseUnload();
      await reloadPromise;

      const concurrentResult = await concurrentPromise;
      expect(concurrentResult.loadingError).toBe(null);
      const concurrentAtlas = concurrentResult.textureAtlas;
      if (!concurrentAtlas) {
        throw new Error('Expected concurrent atlas load to succeed.');
      }
      expect(concurrentAtlas).not.toBe(initialAtlas);
      expect(concurrentAtlas.pages[0].texture).not.toBe(null);

      // Now simulate a failed _getSpineTextureAtlas followed by reloadResource.
      await PixiResourcesLoader.burstCache();
      await PixiResourcesLoader.loadTextures(project, ['spineboy.png']);
      PIXI.settings.ADAPTER.fetch.mockRejectedValueOnce(
        new Error('Transient atlas fetch failure')
      );
      const failedResult = await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      expect(failedResult.loadingError).not.toBe(null);
      expect(failedResult.textureAtlas).toBe(null);

      await PixiResourcesLoader.reloadResource(project, 'spineboy.atlas');
      const recoveredResult = await PixiResourcesLoader._getSpineTextureAtlas(
        project,
        'spineboy.atlas'
      );
      expect(recoveredResult.loadingError).toBe(null);
      expect(recoveredResult.textureAtlas).not.toBe(null);
    } finally {
      project.delete();
    }
  });

  // AT-15: Image smoothing toggle reload (#9333) with unchanged URL.
  it('applies updated smoothing when reloading an image resource with an unchanged URL', async () => {
    const project = createProjectWithSpineResources();
    try {
      await PixiResourcesLoader.loadTextures(project, ['spineboy.png']);
      const initialTexture = PixiResourcesLoader.getPIXITexture(
        project,
        'spineboy.png'
      );
      expect(initialTexture.baseTexture.scaleMode).toBe(
        PIXI.SCALE_MODES.LINEAR
      );

      // Toggle smoothing off without changing imageUrlVersion (URL stays identical).
      const imageResource = gd.asImageResource(
        project.getResourcesManager().getResource('spineboy.png')
      );
      imageResource.setSmooth(false);

      await PixiResourcesLoader.reloadResource(project, 'spineboy.png');

      const reloadedTexture = PixiResourcesLoader.getPIXITexture(
        project,
        'spineboy.png'
      );
      expect(reloadedTexture.destroyed).toBe(false);
      expect(reloadedTexture.baseTexture.scaleMode).toBe(
        PIXI.SCALE_MODES.NEAREST
      );
    } finally {
      project.delete();
    }
  });
});
