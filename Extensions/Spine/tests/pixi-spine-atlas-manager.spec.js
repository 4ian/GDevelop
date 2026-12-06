// @ts-check
describe('gdjs.SpineAtlasManager', () => {
  const assetsPath = '/base/GDJS/tests/games/capabilities/assets/';

  /** @returns {ResourceData[]} */
  const createSpineboyResources = () => [
    {
      kind: 'image',
      name: 'spineboy.png',
      metadata: '',
      file: assetsPath + 'spineboy.png',
      userAdded: true,
    },
    {
      kind: 'atlas',
      name: 'spineboy.atlas',
      metadata: JSON.stringify({
        embeddedResourcesMapping: { 'spineboy.png': 'spineboy.png' },
      }),
      file: assetsPath + 'spineboy.atlas',
      userAdded: true,
    },
    {
      kind: 'spine',
      name: 'spineboy.json',
      metadata: JSON.stringify({
        embeddedResourcesMapping: { 'spineboy.atlas': 'spineboy.atlas' },
      }),
      file: assetsPath + 'spineboy.json',
      userAdded: true,
    },
  ];

  /**
   * @param {string} name
   * @param {ResourceReference[]} usedResources
   * @returns {LayoutData}
   */
  const createSceneData = (name, usedResources) => ({
    r: 0,
    v: 0,
    b: 0,
    mangledName: name,
    name,
    objects: [],
    objectsGroups: [],
    layers: [],
    instances: [],
    behaviorsSharedData: [],
    stopSoundsOnStartup: false,
    title: '',
    renderer3DWorldScale: 100,
    variables: [],
    usedResources,
    uiSettings: {
      grid: false,
      gridType: 'rectangular',
      gridWidth: 10,
      gridHeight: 10,
      gridDepth: 10,
      gridOffsetX: 0,
      gridOffsetY: 0,
      gridOffsetZ: 0,
      gridColor: 0,
      gridAlpha: 1,
      snap: false,
      windowMask: false,
    },
  });

  /** @type {string[]} */
  const objectUrls = [];

  afterEach(() => {
    sinon.restore();
    objectUrls.splice(0).forEach((url) => URL.revokeObjectURL(url));
  });

  it('can instantiate a Spine object when resource URLs change at each call', async () => {
    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: {
        resources: createSpineboyResources(),
      },
    });
    // The in-game editor adds a different cache burst parameter to the URLs
    // at each call.
    runtimeGame.isInGameEdition = () => true;

    const spineManager = runtimeGame.getSpineManager();
    if (!spineManager) throw new Error('No Spine manager.');
    await spineManager.loadResource('spineboy.json');

    const aliases = spineManager.getSpineAliases('spineboy.json');
    if (!aliases) throw new Error('The Spine resource was not loaded.');
    const spineObject = spine.Spine.from({
      skeleton: aliases.skeletonAlias,
      atlas: aliases.atlasAlias,
      autoUpdate: false,
    });
    expect(spineObject.skeleton.data.bones.length).to.be.greaterThan(0);

    spineObject.destroy();
    runtimeGame.getResourceLoader().unloadAllResources();
  });

  it('can reload and instantiate a Spine object after unloading scene resources', async () => {
    const resources = createSpineboyResources();
    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
      layouts: [
        createSceneData(
          'Scene1',
          resources.map(({ name }) => ({ name }))
        ),
        createSceneData('Scene2', []),
      ],
    });

    const resourceLoader = runtimeGame.getResourceLoader();
    const spineManager = runtimeGame.getSpineManager();
    const spineAtlasManager = runtimeGame.getSpineAtlasManager();
    if (!spineManager || !spineAtlasManager) {
      throw new Error('No Spine managers.');
    }

    await resourceLoader.loadAndProcessSceneResources('Scene1');
    const firstAliases = spineManager.getSpineAliases('spineboy.json');
    if (!firstAliases) throw new Error('The Spine resource was not loaded.');

    const firstSpine = spine.Spine.from({
      skeleton: firstAliases.skeletonAlias,
      atlas: firstAliases.atlasAlias,
      autoUpdate: false,
    });
    expect(firstSpine.skeleton.data.bones.length).to.be.greaterThan(0);
    firstSpine.destroy();

    resourceLoader.unloadSceneResources({
      unloadedSceneName: 'Scene1',
      newSceneName: 'Scene2',
    });
    expect(spineManager.isSpineLoaded('spineboy.json')).to.be(false);
    expect(spineAtlasManager.isLoaded('spineboy.atlas')).to.be(false);
    expect(PIXI.Assets.cache.has(firstAliases.skeletonAlias)).to.be(false);
    expect(PIXI.Assets.cache.has(firstAliases.atlasAlias)).to.be(false);

    await resourceLoader.loadAndProcessSceneResources('Scene1');
    const secondAliases = spineManager.getSpineAliases('spineboy.json');
    if (!secondAliases) {
      throw new Error('The Spine resource was not reloaded.');
    }

    const reloadedAtlas = spineAtlasManager.getAtlasTexture('spineboy.atlas');
    if (!reloadedAtlas) throw new Error('The Spine atlas was not reloaded.');
    const reloadedTexture = reloadedAtlas.pages[0].texture;
    expect(reloadedTexture).to.be.ok();
    // @ts-ignore - SpineTexture exposes the underlying PIXI.Texture.
    expect(reloadedTexture.texture.baseTexture.destroyed).to.be(false);

    const secondSpine = spine.Spine.from({
      skeleton: secondAliases.skeletonAlias,
      atlas: secondAliases.atlasAlias,
      autoUpdate: false,
    });
    expect(secondSpine.skeleton.data.bones.length).to.be.greaterThan(0);

    secondSpine.destroy();
    resourceLoader.unloadAllResources();
  });

  it('does not destroy a shared image texture when unloading a Spine atlas', async () => {
    const resources = createSpineboyResources();
    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
      layouts: [
        createSceneData(
          'SpineAndSpriteScene',
          resources.map(({ name }) => ({ name }))
        ),
        createSceneData('SpriteOnlyScene', [{ name: 'spineboy.png' }]),
      ],
    });

    const resourceLoader = runtimeGame.getResourceLoader();
    const imageManager = runtimeGame.getImageManager();

    await resourceLoader.loadAndProcessSceneResources('SpineAndSpriteScene');
    const sharedTexture = imageManager.getPIXITexture('spineboy.png');
    expect(sharedTexture.destroyed).to.be(false);
    expect(sharedTexture.baseTexture.destroyed).to.be(false);

    resourceLoader.unloadSceneResources({
      unloadedSceneName: 'SpineAndSpriteScene',
      newSceneName: 'SpriteOnlyScene',
    });
    expect(sharedTexture.destroyed).to.be(false);
    expect(sharedTexture.baseTexture.destroyed).to.be(false);

    await resourceLoader.loadAndProcessSceneResources('SpineAndSpriteScene');
    const spineManager = runtimeGame.getSpineManager();
    const aliases =
      spineManager && spineManager.getSpineAliases('spineboy.json');
    if (!aliases) throw new Error('The Spine resource was not reloaded.');

    const spineObject = spine.Spine.from({
      skeleton: aliases.skeletonAlias,
      atlas: aliases.atlasAlias,
      autoUpdate: false,
    });
    expect(spineObject.skeleton.data.bones.length).to.be.greaterThan(0);

    spineObject.destroy();
    resourceLoader.unloadAllResources();
  });

  it('keeps independent Spine resources working when unloading one that shares the same files', async () => {
    /** @type {ResourceData[]} */
    const resources = [
      {
        kind: 'image',
        name: 'spineboy.png',
        metadata: '',
        file: assetsPath + 'spineboy.png',
        userAdded: true,
      },
      {
        kind: 'atlas',
        name: 'heroA.atlas',
        metadata: JSON.stringify({
          embeddedResourcesMapping: { 'spineboy.png': 'spineboy.png' },
        }),
        file: assetsPath + 'spineboy.atlas',
        userAdded: true,
      },
      {
        kind: 'spine',
        name: 'heroA.json',
        metadata: JSON.stringify({
          embeddedResourcesMapping: { 'spineboy.atlas': 'heroA.atlas' },
        }),
        file: assetsPath + 'spineboy.json',
        userAdded: true,
      },
      {
        kind: 'atlas',
        name: 'heroB.atlas',
        metadata: JSON.stringify({
          embeddedResourcesMapping: { 'spineboy.png': 'spineboy.png' },
        }),
        file: assetsPath + 'spineboy.atlas',
        userAdded: true,
      },
      {
        kind: 'spine',
        name: 'heroB.json',
        metadata: JSON.stringify({
          embeddedResourcesMapping: { 'spineboy.atlas': 'heroB.atlas' },
        }),
        file: assetsPath + 'spineboy.json',
        userAdded: true,
      },
    ];

    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
    });
    const spineManager = runtimeGame.getSpineManager();
    const spineAtlasManager = runtimeGame.getSpineAtlasManager();
    if (!spineManager || !spineAtlasManager) {
      throw new Error('No Spine managers.');
    }

    await Promise.all([
      spineManager.loadResource('heroA.json'),
      spineManager.loadResource('heroB.json'),
    ]);

    spineManager.unloadResource(resources[2]);
    spineAtlasManager.unloadResource(resources[1]);

    const aliasesB = spineManager.getSpineAliases('heroB.json');
    if (!aliasesB) throw new Error('heroB should remain loaded.');
    const spineB = spine.Spine.from({
      skeleton: aliasesB.skeletonAlias,
      atlas: aliasesB.atlasAlias,
      autoUpdate: false,
    });
    expect(spineB.skeleton.data.bones.length).to.be.greaterThan(0);

    spineB.destroy();
    runtimeGame.getResourceLoader().unloadAllResources();
  });

  it('ignores an in-flight load cancelled by unloadResource and allows immediate reload', async () => {
    const resources = createSpineboyResources();
    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
    });
    const spineManager = runtimeGame.getSpineManager();
    const spineAtlasManager = runtimeGame.getSpineAtlasManager();
    if (!spineManager || !spineAtlasManager) {
      throw new Error('No Spine managers.');
    }

    const realFetch = window.fetch.bind(window);
    /** @type {((response: Response) => void) | null} */
    let resolveBlockedAtlasFetch = null;
    let interceptFirstAtlasFetch = true;

    sinon.stub(window, 'fetch').callsFake((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (interceptFirstAtlasFetch && url.includes('spineboy.atlas')) {
        interceptFirstAtlasFetch = false;
        return new Promise((resolve) => {
          resolveBlockedAtlasFetch = resolve;
        });
      }
      return realFetch(input, init);
    });

    const cancelledLoad = spineManager.loadResource('spineboy.json');

    spineManager.unloadResource(resources[2]);
    spineAtlasManager.unloadResource(resources[1]);

    const reloadedPromise = spineManager.loadResource('spineboy.json');

    const realAtlasResponse = await realFetch(assetsPath + 'spineboy.atlas');
    if (resolveBlockedAtlasFetch) {
      const unblock = /** @type {(response: Response) => void} */ (
        resolveBlockedAtlasFetch
      );
      unblock(realAtlasResponse);
    }

    await Promise.all([cancelledLoad, reloadedPromise]);

    const aliases = spineManager.getSpineAliases('spineboy.json');
    if (!aliases) throw new Error('The reloaded Spine resource is missing.');
    const spineObject = spine.Spine.from({
      skeleton: aliases.skeletonAlias,
      atlas: aliases.atlasAlias,
      autoUpdate: false,
    });
    expect(spineObject.skeleton.data.bones.length).to.be.greaterThan(0);

    spineObject.destroy();
    runtimeGame.getResourceLoader().unloadAllResources();
  });

  it('loads binary .skel resources as Uint8Array and cleans up caches on dispose', async () => {
    const skelBytes = new Uint8Array([1, 2, 3, 4]);
    const skelUrl = URL.createObjectURL(new Blob([skelBytes]));
    objectUrls.push(skelUrl);

    const resources = createSpineboyResources();
    resources[2] = {
      kind: 'spine',
      name: 'spineboy.skel',
      metadata: JSON.stringify({
        embeddedResourcesMapping: { 'spineboy.atlas': 'spineboy.atlas' },
      }),
      file: skelUrl,
      userAdded: true,
    };

    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
    });
    const spineManager = runtimeGame.getSpineManager();
    const spineAtlasManager = runtimeGame.getSpineAtlasManager();
    if (!spineManager || !spineAtlasManager) {
      throw new Error('No Spine managers.');
    }

    await spineManager.loadResource('spineboy.skel');
    const aliases = spineManager.getSpineAliases('spineboy.skel');
    if (!aliases) throw new Error('The .skel resource was not loaded.');

    expect(PIXI.Assets.cache.get(aliases.skeletonAlias)).to.be.a(Uint8Array);
    expect(PIXI.Assets.cache.has(aliases.atlasAlias)).to.be(true);

    spineManager.dispose();
    spineAtlasManager.dispose();

    expect(PIXI.Assets.cache.has(aliases.skeletonAlias)).to.be(false);
    expect(PIXI.Assets.cache.has(aliases.atlasAlias)).to.be(false);
    runtimeGame.getResourceLoader().unloadAllResources();
  });
});
