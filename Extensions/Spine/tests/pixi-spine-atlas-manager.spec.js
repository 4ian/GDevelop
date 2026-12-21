// @ts-check
describe('gdjs.SpineAtlasManager', () => {
  const assetsPath = '/base/GDJS/tests/games/capabilities/assets/';

  /**
   * @param {{
   *   atlasName?: string,
   *   skeletonName?: string,
   *   skeletonFile?: string,
   * }=} options
   * @returns {ResourceData[]}
   */
  const createSpineboyResources = ({
    atlasName = 'spineboy.atlas',
    skeletonName = 'spineboy.json',
    skeletonFile = assetsPath + 'spineboy.json',
  } = {}) => [
    {
      kind: 'image',
      name: 'spineboy.png',
      metadata: '',
      file: assetsPath + 'spineboy.png',
      userAdded: true,
    },
    {
      kind: 'atlas',
      name: atlasName,
      metadata: JSON.stringify({
        embeddedResourcesMapping: { 'spineboy.png': 'spineboy.png' },
      }),
      file: assetsPath + 'spineboy.atlas',
      userAdded: true,
    },
    {
      kind: 'spine',
      name: skeletonName,
      metadata: JSON.stringify({
        embeddedResourcesMapping: { 'spineboy.atlas': atlasName },
      }),
      file: skeletonFile,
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

  /** @param {gdjs.RuntimeGame} runtimeGame */
  const getManagers = (runtimeGame) => {
    const spineManager = runtimeGame.getSpineManager();
    const spineAtlasManager = runtimeGame.getSpineAtlasManager();
    if (!spineManager || !spineAtlasManager) {
      throw new Error('No Spine managers.');
    }
    return {
      resourceLoader: runtimeGame.getResourceLoader(),
      imageManager: runtimeGame.getImageManager(),
      spineManager,
      spineAtlasManager,
    };
  };

  /**
   * @param {gdjs.SpineManager} spineManager
   * @param {string} resourceName
   * @returns {gdjs.SpineAssetAliases}
   */
  const expectCanInstantiateSpine = (spineManager, resourceName) => {
    const aliases = spineManager.getSpineAliases(resourceName);
    if (!aliases) {
      throw new Error(`The Spine resource '${resourceName}' was not loaded.`);
    }
    const spineObject = spine.Spine.from({
      skeleton: aliases.skeletonAlias,
      atlas: aliases.atlasAlias,
      autoUpdate: false,
    });
    expect(spineObject.skeleton.data.bones.length).to.be.greaterThan(0);
    spineObject.destroy();
    return aliases;
  };

  /** @type {string[]} */
  const objectUrls = [];

  afterEach(() => {
    sinon.restore();
    objectUrls.splice(0).forEach((url) => URL.revokeObjectURL(url));
  });

  it('can instantiate a Spine object when resource URLs change at each call', async () => {
    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources: createSpineboyResources() },
    });
    // The in-game editor adds a different cache burst parameter to the URLs
    // at each call.
    runtimeGame.isInGameEdition = () => true;

    const { resourceLoader, spineManager } = getManagers(runtimeGame);
    await spineManager.loadResource('spineboy.json');

    expectCanInstantiateSpine(spineManager, 'spineboy.json');
    resourceLoader.unloadAllResources();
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

    const { resourceLoader, spineManager, spineAtlasManager } =
      getManagers(runtimeGame);

    await resourceLoader.loadAndProcessSceneResources('Scene1');
    const firstAliases = expectCanInstantiateSpine(
      spineManager,
      'spineboy.json'
    );

    resourceLoader.unloadSceneResources({
      unloadedSceneName: 'Scene1',
      newSceneName: 'Scene2',
    });
    expect(spineManager.isSpineLoaded('spineboy.json')).to.be(false);
    expect(spineAtlasManager.isLoaded('spineboy.atlas')).to.be(false);
    expect(PIXI.Assets.cache.has(firstAliases.skeletonAlias)).to.be(false);
    expect(PIXI.Assets.cache.has(firstAliases.atlasAlias)).to.be(false);

    await resourceLoader.loadAndProcessSceneResources('Scene1');
    const reloadedAtlas = spineAtlasManager.getAtlasTexture('spineboy.atlas');
    if (!reloadedAtlas) throw new Error('The Spine atlas was not reloaded.');
    const reloadedTexture = reloadedAtlas.pages[0].texture;
    expect(reloadedTexture).to.be.ok();
    // @ts-ignore - SpineTexture exposes the underlying PIXI.Texture.
    expect(reloadedTexture.texture.baseTexture.destroyed).to.be(false);

    expectCanInstantiateSpine(spineManager, 'spineboy.json');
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

    const { resourceLoader, imageManager, spineManager } =
      getManagers(runtimeGame);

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
    expectCanInstantiateSpine(spineManager, 'spineboy.json');
    resourceLoader.unloadAllResources();
  });

  it('keeps independent Spine resources working when unloading one that shares the same files', async () => {
    const heroAResources = createSpineboyResources({
      atlasName: 'heroA.atlas',
      skeletonName: 'heroA.json',
    });
    const heroBResources = createSpineboyResources({
      atlasName: 'heroB.atlas',
      skeletonName: 'heroB.json',
    });
    const resources = [
      heroAResources[0],
      ...heroAResources.slice(1),
      ...heroBResources.slice(1),
    ];

    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
    });
    const { resourceLoader, spineManager, spineAtlasManager } =
      getManagers(runtimeGame);

    await Promise.all([
      spineManager.loadResource('heroA.json'),
      spineManager.loadResource('heroB.json'),
    ]);

    spineManager.unloadResource(heroAResources[2]);
    spineAtlasManager.unloadResource(heroAResources[1]);

    expectCanInstantiateSpine(spineManager, 'heroB.json');
    resourceLoader.unloadAllResources();
  });

  it('ignores an in-flight load cancelled by unloadResource and allows immediate reload', async () => {
    const resources = createSpineboyResources();
    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
    });
    const { resourceLoader, spineManager, spineAtlasManager } =
      getManagers(runtimeGame);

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

    expectCanInstantiateSpine(spineManager, 'spineboy.json');
    resourceLoader.unloadAllResources();
  });

  it('loads binary .skel resources as Uint8Array and cleans up caches on dispose', async () => {
    const skelBytes = new Uint8Array([1, 2, 3, 4]);
    const skelUrl = URL.createObjectURL(new Blob([skelBytes]));
    objectUrls.push(skelUrl);

    const resources = createSpineboyResources({
      skeletonName: 'spineboy.skel',
      skeletonFile: skelUrl,
    });

    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
    });
    const { resourceLoader, spineManager, spineAtlasManager } =
      getManagers(runtimeGame);

    await spineManager.loadResource('spineboy.skel');
    const aliases = spineManager.getSpineAliases('spineboy.skel');
    if (!aliases) throw new Error('The .skel resource was not loaded.');

    expect(PIXI.Assets.cache.get(aliases.skeletonAlias)).to.be.a(Uint8Array);
    expect(PIXI.Assets.cache.has(aliases.atlasAlias)).to.be(true);

    spineManager.dispose();
    spineAtlasManager.dispose();

    expect(PIXI.Assets.cache.has(aliases.skeletonAlias)).to.be(false);
    expect(PIXI.Assets.cache.has(aliases.atlasAlias)).to.be(false);
    resourceLoader.unloadAllResources();
  });
});
