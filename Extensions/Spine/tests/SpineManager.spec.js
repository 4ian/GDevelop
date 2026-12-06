// @ts-check
describe('gdjs.SpineManager & gdjs.SpineAtlasManager', () => {
  const createDeferred = () => {
    let resolve = () => {};
    /** @type {Promise<void>} */
    const promise = new Promise((resolvePromise) => {
      resolve = resolvePromise;
    });
    return { promise, resolve };
  };

  const createSpineResources = () => [
    {
      kind: /** @type {ResourceKind} */ ('atlas'),
      name: 'spineboy.atlas',
      file: 'base/GDJS/tests/games/capabilities/assets/spineboy.atlas',
      metadata: JSON.stringify({
        embeddedResourcesMapping: {
          'spineboy.png': 'spineboy.png',
        },
      }),
      userAdded: true,
    },
    {
      kind: /** @type {ResourceKind} */ ('spine'),
      name: 'spineboy.json',
      file: 'base/GDJS/tests/games/capabilities/assets/spineboy.json',
      metadata: JSON.stringify({
        embeddedResourcesMapping: {
          'spineboy.atlas': 'spineboy.atlas',
        },
      }),
      userAdded: true,
    },
    {
      kind: /** @type {ResourceKind} */ ('image'),
      name: 'spineboy.png',
      file: 'base/GDJS/tests/games/capabilities/assets/spineboy.png',
      metadata: '',
      smoothed: true,
      userAdded: true,
    },
  ];

  /**
   * @param {{ name: string, usedResources: Array<{ name: string }> }} params
   * @returns {LayoutData}
   */
  const createSceneData = ({ name, usedResources }) => ({
    r: 0,
    v: 0,
    b: 0,
    mangledName: name,
    name,
    objects: [],
    objectsGroups: [],
    layers: [
      {
        name: '',
        visibility: true,
        effects: [],
        cameras: [],
        ambientLightColorR: 0,
        ambientLightColorG: 0,
        ambientLightColorB: 0,
        isLightingLayer: false,
        followBaseLayerCamera: true,
      },
    ],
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

  /**
   * @param {{ resources?: ResourceData[], nextSceneResources?: Array<{ name: string }> }} [settings]
   */
  const createTestContext = ({
    resources = createSpineResources(),
    nextSceneResources = [],
  } = {}) => {
    const runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources },
      layouts: [
        createSceneData({
          name: 'Scene1',
          usedResources: resources.map(({ name }) => ({ name })),
        }),
        createSceneData({
          name: 'Scene2',
          usedResources: nextSceneResources,
        }),
      ],
    });
    const resourceLoader = runtimeGame.getResourceLoader();
    const spineManager = resourceLoader.getSpineManager();
    const atlasManager = resourceLoader.getSpineAtlasManager();
    if (!spineManager || !atlasManager) {
      throw new Error('Spine managers should be registered.');
    }
    const unloadSpineResources = () =>
      Promise.all(
        resources.map((resource) =>
          resource.kind === 'spine'
            ? spineManager.unloadResource(resource)
            : resource.kind === 'atlas'
              ? atlasManager.unloadResource(resource)
              : Promise.resolve()
        )
      );
    return {
      resources,
      runtimeGame,
      resourceLoader,
      imageManager: runtimeGame.getImageManager(),
      spineManager,
      atlasManager,
      unloadSpineResources,
      cleanup: async () => {
        await unloadSpineResources();
        resourceLoader.unloadAllResources();
      },
    };
  };

  it('awaits imageManager.loadResource instead of calling getOrLoadPIXITexture when loading an atlas', async () => {
    const { imageManager, atlasManager, cleanup } = createTestContext();

    let getOrLoadCalled = false;
    const originalGetOrLoad =
      imageManager.getOrLoadPIXITexture.bind(imageManager);
    imageManager.getOrLoadPIXITexture = (resourceName) => {
      getOrLoadCalled = true;
      return originalGetOrLoad(resourceName);
    };

    try {
      await atlasManager.loadResource('spineboy.atlas');
      expect(getOrLoadCalled).to.be(false);
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(true);
      const texture = imageManager.getPIXITexture('spineboy.png');
      expect(texture).not.to.be(imageManager.getInvalidPIXITexture());
      expect(texture.valid).to.be(true);
    } finally {
      imageManager.getOrLoadPIXITexture = originalGetOrLoad;
      await cleanup();
    }
  });

  it('reloads Spine resources after scene unload without throwing on destroyed BaseTexture', async () => {
    const {
      resourceLoader,
      spineManager,
      atlasManager,
      unloadSpineResources,
      cleanup,
    } = createTestContext();

    try {
      // First load of Scene1
      await resourceLoader.loadAndProcessSceneResources('Scene1');
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(true);
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(true);
      const initialAliases = spineManager.getSpineAliases('spineboy.json');
      if (!initialAliases) {
        throw new Error('Expected spine aliases to be available.');
      }
      const initialSpine = spine.Spine.from({
        skeleton: initialAliases.skeletonAlias,
        atlas: initialAliases.atlasAlias,
        autoUpdate: false,
      });
      const initialSkeletonData = initialSpine.skeleton.data;
      initialSpine.destroy();

      // Unload Scene1 when switching to Scene2
      resourceLoader.unloadSceneResources({
        unloadedSceneName: 'Scene1',
        newSceneName: 'Scene2',
      });
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(false);
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(false);

      await unloadSpineResources();

      await resourceLoader.loadAndProcessSceneResources('Scene1');
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(true);
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(true);

      const aliases = spineManager.getSpineAliases('spineboy.json');
      if (!aliases) {
        throw new Error('Expected spine aliases to be available.');
      }
      const spineObject = spine.Spine.from({
        skeleton: aliases.skeletonAlias,
        atlas: aliases.atlasAlias,
        autoUpdate: false,
      });
      expect(spineObject).to.be.a(spine.Spine);
      expect(spineObject.skeleton.data).not.to.be(initialSkeletonData);
      spineObject.destroy();
    } finally {
      await cleanup();
    }
  });

  it('does not destroy PixiImageManager texture when unloading an atlas whose image is shared with another scene', async () => {
    const {
      resourceLoader,
      imageManager,
      spineManager,
      unloadSpineResources,
      cleanup,
    } = createTestContext({
      nextSceneResources: [{ name: 'spineboy.png' }],
    });

    try {
      await resourceLoader.loadAndProcessSceneResources('Scene1');
      await resourceLoader.loadAndProcessSceneResources('Scene2');

      const sharedTextureBeforeUnload =
        imageManager.getPIXITexture('spineboy.png');
      expect(sharedTextureBeforeUnload).not.to.be(
        imageManager.getInvalidPIXITexture()
      );
      expect(sharedTextureBeforeUnload.destroyed).to.be(false);

      // Unload Scene1 while Scene2 still uses spineboy.png
      resourceLoader.unloadSceneResources({
        unloadedSceneName: 'Scene1',
        newSceneName: 'Scene2',
      });

      await unloadSpineResources();

      const sharedTextureAfterUnload =
        imageManager.getPIXITexture('spineboy.png');
      expect(sharedTextureAfterUnload).to.be(sharedTextureBeforeUnload);
      expect(sharedTextureAfterUnload.destroyed).to.be(false);
      expect(sharedTextureAfterUnload.baseTexture).not.to.be(null);

      await resourceLoader.loadAndProcessSceneResources('Scene1');
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(true);
    } finally {
      await cleanup();
    }
  });

  it('clears _loadingSpineAtlases when loading fails so subsequent retries succeed', async () => {
    const { atlasManager, cleanup } = createTestContext();

    const originalAssetsLoad = PIXI.Assets.load.bind(PIXI.Assets);
    let shouldFailNextLoad = true;
    PIXI.Assets.load = /** @type {any} */ (
      async (...args) => {
        if (shouldFailNextLoad) {
          shouldFailNextLoad = false;
          throw new Error('Simulated transient network failure');
        }
        return originalAssetsLoad(...args);
      }
    );

    try {
      let firstError = null;
      try {
        await atlasManager.getOrLoad('spineboy.atlas');
      } catch (err) {
        firstError = err;
      }
      expect(firstError).not.to.be(null);
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(false);

      // Retry should not return the cached rejected promise
      const atlas = await atlasManager.getOrLoad('spineboy.atlas');
      expect(atlas).to.be.ok();
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(true);
    } finally {
      PIXI.Assets.load = originalAssetsLoad;
      await cleanup();
    }
  });

  it('handles immediate synchronous reload right after unload without async unload race', async () => {
    const { resourceLoader, spineManager, cleanup } = createTestContext();

    try {
      await resourceLoader.loadAndProcessSceneResources('Scene1');

      // Unload and immediately reload in the same tick (before PIXI.Assets.unload microtask finishes)
      resourceLoader.unloadSceneResources({
        unloadedSceneName: 'Scene1',
        newSceneName: 'Scene2',
      });
      await resourceLoader.loadAndProcessSceneResources('Scene1');

      const aliases = spineManager.getSpineAliases('spineboy.json');
      if (!aliases) {
        throw new Error('Expected spine aliases to be available.');
      }
      const spineObject = spine.Spine.from({
        skeleton: aliases.skeletonAlias,
        atlas: aliases.atlasAlias,
        autoUpdate: false,
      });
      expect(spineObject).to.be.a(spine.Spine);
      spineObject.destroy();
    } finally {
      await cleanup();
    }
  });

  for (const loadingStage of ['image', 'atlas']) {
    for (const reloadCount of [0, 1, 2]) {
      it(`unloads an atlas during ${loadingStage} loading with ${reloadCount} queued reloads without destroying its shared image`, async () => {
        const { resources, imageManager, atlasManager, cleanup } =
          createTestContext();
        await imageManager.loadResource('spineboy.png');
        const sharedTexture = imageManager.getPIXITexture('spineboy.png');
        const started = createDeferred();
        const gate = createDeferred();
        const originalImageLoad = imageManager.loadResource.bind(imageManager);
        const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
          PIXI.settings.ADAPTER
        );
        const stub =
          loadingStage === 'image'
            ? sinon
                .stub(imageManager, 'loadResource')
                .callsFake(async (name) => {
                  started.resolve();
                  await gate.promise;
                  return originalImageLoad(name);
                })
            : sinon
                .stub(PIXI.settings.ADAPTER, 'fetch')
                .callsFake(async (...args) => {
                  if (String(args[0]).includes('spineboy.atlas')) {
                    started.resolve();
                    await gate.promise;
                  }
                  return originalFetch(...args);
                });

        try {
          const loading = atlasManager.getOrLoad('spineboy.atlas');
          await started.promise;
          const unloading = atlasManager.unloadResource(resources[0]);
          let reloading = null;
          const pendingOperations = [loading, unloading];
          for (let index = 0; index < reloadCount; index++) {
            reloading = atlasManager.getOrLoad('spineboy.atlas');
            pendingOperations.push(reloading);
            if (index < reloadCount - 1) {
              pendingOperations.push(atlasManager.unloadResource(resources[0]));
            }
          }
          gate.resolve();
          const initialAtlas = await loading;
          await Promise.all(pendingOperations);

          if (!reloading) {
            expect(atlasManager.isLoaded('spineboy.atlas')).to.be(false);
            expect(atlasManager.getAtlasAlias('spineboy.atlas')).to.be(null);
          }
          const reloadedAtlas = await (reloading ||
            atlasManager.getOrLoad('spineboy.atlas'));
          if (!reloadedAtlas) {
            throw new Error('Expected the reloaded atlas.');
          }
          expect(reloadedAtlas).not.to.be(initialAtlas);
          expect(atlasManager.getAtlasTexture('spineboy.atlas')).to.be(
            reloadedAtlas
          );
          const reloadedAlias = atlasManager.getAtlasAlias('spineboy.atlas');
          if (!reloadedAlias) {
            throw new Error('Expected the reloaded atlas alias.');
          }
          expect(PIXI.Assets.get(reloadedAlias)).to.be(reloadedAtlas);
          expect(sharedTexture.destroyed).to.be(false);
          const atlasTexture = reloadedAtlas.pages[0].texture;
          if (!(atlasTexture instanceof spine.SpineTexture)) {
            throw new Error('Expected the reloaded atlas page texture.');
          }
          expect(atlasTexture.texture).to.be(sharedTexture);
        } finally {
          gate.resolve();
          stub.restore();
          await cleanup();
        }
      });
    }
  }

  for (const loadingStage of ['atlas', 'json']) {
    it(`unloads a skeleton during ${loadingStage} fetching without repopulating its cache`, async () => {
      const { resources, spineManager, cleanup } = createTestContext();
      const started = createDeferred();
      const gate = createDeferred();
      const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
        PIXI.settings.ADAPTER
      );
      const fetchStub = sinon
        .stub(PIXI.settings.ADAPTER, 'fetch')
        .callsFake(async (...args) => {
          if (String(args[0]).includes(`spineboy.${loadingStage}`)) {
            started.resolve();
            await gate.promise;
          }
          return originalFetch(...args);
        });

      try {
        const loading = spineManager.loadResource('spineboy.json');
        await started.promise;
        const unloading = spineManager.unloadResource(resources[1]);
        gate.resolve();
        await loading;
        await unloading;
        expect(spineManager.isSpineLoaded('spineboy.json')).to.be(false);
        expect(spineManager.getSpineAliases('spineboy.json')).to.be(null);

        await spineManager.loadResource('spineboy.json');
        expect(spineManager.isSpineLoaded('spineboy.json')).to.be(true);
      } finally {
        gate.resolve();
        fetchStub.restore();
        await cleanup();
      }
    });
  }

  it('cleans up a failed in-flight atlas load during unload and allows a retry', async () => {
    const { resources, atlasManager, cleanup } = createTestContext();
    const started = createDeferred();
    const gate = createDeferred();
    const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
      PIXI.settings.ADAPTER
    );
    const fetchStub = sinon
      .stub(PIXI.settings.ADAPTER, 'fetch')
      .callsFake(async (...args) => {
        if (String(args[0]).includes('spineboy.atlas')) {
          started.resolve();
          await gate.promise;
          throw new Error('Atlas fetch failed');
        }
        return originalFetch(...args);
      });
    const errorSpy = sinon.spy(gdjs.Logger.prototype, 'error');

    try {
      const loading = atlasManager.getOrLoad('spineboy.atlas');
      await started.promise;
      const unloading = atlasManager.unloadResource(resources[0]);
      gate.resolve();
      const result = await loading;
      await unloading;
      // Superseded mid-fetch failure returns null cleanly without throwing into ResourceLoader retries.
      expect(result).to.be(null);
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(false);

      fetchStub.callsFake(originalFetch);
      await atlasManager.getOrLoad('spineboy.atlas');
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(true);
    } finally {
      gate.resolve();
      fetchStub.restore();
      errorSpy.restore();
      await cleanup();
    }
  });

  // AT-6 (spine): Failed in-flight spine skeleton load during unloadResource + retry (R6).
  it('cleans up a failed in-flight spine load during unload without unhandled rejection and allows a retry', async () => {
    const { resources, spineManager, cleanup } = createTestContext();
    const started = createDeferred();
    const gate = createDeferred();
    const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
      PIXI.settings.ADAPTER
    );
    const fetchStub = sinon
      .stub(PIXI.settings.ADAPTER, 'fetch')
      .callsFake(async (...args) => {
        if (String(args[0]).includes('spineboy.json')) {
          started.resolve();
          await gate.promise;
          throw new Error('Skeleton fetch failed');
        }
        return originalFetch(...args);
      });

    try {
      const loading = spineManager.loadResource('spineboy.json');
      await started.promise;
      const unloading = spineManager.unloadResource(resources[1]);
      gate.resolve();
      await Promise.all([loading, unloading]);
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(false);

      fetchStub.callsFake(originalFetch);
      await spineManager.loadResource('spineboy.json');
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(true);
    } finally {
      gate.resolve();
      fetchStub.restore();
      await cleanup();
    }
  });

  // AT-5 (B4a & B4b) & AT-9 (#9380): Per-resource-name isolation and in-game editor cache tokens.
  for (const kind of ['spine', 'atlas']) {
    it(`isolates duplicate ${kind} resources sharing resource.file across scenes when one is unloaded (B4a)`, async () => {
      const resources = createSpineResources();
      const resource = resources[kind === 'spine' ? 1 : 0];
      const duplicate = { ...resource, name: `duplicate-${resource.name}` };
      resources.push(duplicate);
      const { spineManager, atlasManager, cleanup } = createTestContext({
        resources,
      });
      const manager = kind === 'spine' ? spineManager : atlasManager;

      try {
        await Promise.all([
          manager.loadResource(resource.name),
          manager.loadResource(duplicate.name),
        ]);
        if (kind === 'spine') {
          expect(spineManager.isSpineLoaded(resource.name)).to.be(true);
          expect(spineManager.isSpineLoaded(duplicate.name)).to.be(true);
          const aliasesA = spineManager.getSpineAliases(resource.name);
          const aliasesB = spineManager.getSpineAliases(duplicate.name);
          if (!aliasesA || !aliasesB) {
            throw new Error('Expected both spine aliases to be loaded.');
          }
          expect(aliasesA.skeletonAlias).not.to.be(aliasesB.skeletonAlias);

          // Unload only the first resource; the duplicate must stay loaded and usable.
          await spineManager.unloadResource(resource);
          expect(spineManager.isSpineLoaded(resource.name)).to.be(false);
          expect(spineManager.isSpineLoaded(duplicate.name)).to.be(true);

          const spineObject = spine.Spine.from({
            skeleton: aliasesB.skeletonAlias,
            atlas: aliasesB.atlasAlias,
            autoUpdate: false,
          });
          expect(spineObject).to.be.a(spine.Spine);
          spineObject.destroy();
        } else {
          expect(atlasManager.isLoaded(resource.name)).to.be(true);
          expect(atlasManager.isLoaded(duplicate.name)).to.be(true);
          expect(atlasManager.getAtlasAlias(resource.name)).not.to.be(
            atlasManager.getAtlasAlias(duplicate.name)
          );

          await atlasManager.unloadResource(resource);
          expect(atlasManager.isLoaded(resource.name)).to.be(false);
          expect(atlasManager.isLoaded(duplicate.name)).to.be(true);
          expect(atlasManager.getAtlasTexture(duplicate.name)).to.be.ok();
        }
      } finally {
        await cleanup();
      }
    });

    it(`retries a failed shared ${kind} load through the other resource name`, async () => {
      const resources = createSpineResources();
      const resource = resources[kind === 'spine' ? 1 : 0];
      const duplicate = { ...resource, name: `duplicate-${resource.name}` };
      resources.push(duplicate);
      const { spineManager, atlasManager, cleanup } = createTestContext({
        resources,
      });
      const manager = kind === 'spine' ? spineManager : atlasManager;
      const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
        PIXI.settings.ADAPTER
      );
      const fetchStub = sinon
        .stub(PIXI.settings.ADAPTER, 'fetch')
        .callsFake(async (...args) => {
          if (String(args[0]).includes(resource.file)) {
            throw new Error('Transient fetch failure');
          }
          return originalFetch(...args);
        });

      try {
        await Promise.all(
          [resource, duplicate].map(({ name }) =>
            manager.loadResource(name).then(
              () => {
                throw new Error('Expected the shared load to fail.');
              },
              (error) => {
                expect(String(error)).to.contain('Transient fetch failure');
              }
            )
          )
        );
        fetchStub.callsFake(originalFetch);
        await manager.loadResource(duplicate.name);
        expect(
          kind === 'spine'
            ? spineManager.isSpineLoaded(duplicate.name)
            : atlasManager.isLoaded(duplicate.name)
        ).to.be(true);
      } finally {
        fetchStub.restore();
        await cleanup();
      }
    });

    // AT-9: In-game editor changing ?cache= URLs (#9380).
    it(`unloads the registered ${kind} URL when the in-game editor cache token changes`, async () => {
      const { resources, runtimeGame, spineManager, atlasManager, cleanup } =
        createTestContext();
      const resource = resources[kind === 'spine' ? 1 : 0];
      const manager = kind === 'spine' ? spineManager : atlasManager;
      const editorStub = sinon
        .stub(runtimeGame, 'isInGameEdition')
        .returns(true);
      const dateStub = sinon.stub(Date, 'now').returns(100);
      let initialAlias = '';

      try {
        await manager.loadResource(resource.name);
        initialAlias =
          kind === 'spine'
            ? (
                spineManager.getSpineAliases(resource.name) || {
                  skeletonAlias: '',
                }
              ).skeletonAlias
            : atlasManager.getAtlasAlias(resource.name) || '';
        expect(initialAlias).not.to.be('');
        expect(PIXI.Assets.cache.has(initialAlias)).to.be(true);
        dateStub.returns(200);
        await manager.unloadResource(resource);
        expect(PIXI.Assets.cache.has(initialAlias)).to.be(false);

        await spineManager.loadResource('spineboy.json');
        dateStub.returns(300);
        const aliases = spineManager.getSpineAliases('spineboy.json');
        if (!aliases) throw new Error('Expected the reloaded Spine aliases.');
        expect(atlasManager.getAtlasAlias('spineboy.atlas')).to.be(
          aliases.atlasAlias
        );
        const spineObject = spine.Spine.from({
          skeleton: aliases.skeletonAlias,
          atlas: aliases.atlasAlias,
          autoUpdate: false,
        });
        expect(spineObject).to.be.a(spine.Spine);
        spineObject.destroy();
      } finally {
        dateStub.returns(100);
        await cleanup();
        if (initialAlias && PIXI.Assets.cache.has(initialAlias)) {
          await PIXI.Assets.unload(initialAlias);
        }
        dateStub.restore();
        editorStub.restore();
      }
    });
  }

  // AT-5 (B4b): Duplicate atlas resources sharing resource.file with distinct embeddedResourcesMapping.
  it('supports duplicate atlas resources sharing resource.file with distinct embeddedResourcesMapping (B4b)', async () => {
    const resources = createSpineResources();
    resources.push(
      {
        kind: /** @type {ResourceKind} */ ('image'),
        name: 'spineboy-alt.png',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.png?alt=1',
        metadata: '',
        smoothed: true,
        userAdded: true,
      },
      {
        kind: /** @type {ResourceKind} */ ('atlas'),
        name: 'spineboy-alt.atlas',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.atlas',
        metadata: JSON.stringify({
          embeddedResourcesMapping: {
            'spineboy.png': 'spineboy-alt.png',
          },
        }),
        userAdded: true,
      }
    );
    const { imageManager, atlasManager, cleanup } = createTestContext({
      resources,
    });

    try {
      await Promise.all([
        atlasManager.loadResource('spineboy.atlas'),
        atlasManager.loadResource('spineboy-alt.atlas'),
      ]);

      const atlasA = atlasManager.getAtlasTexture('spineboy.atlas');
      const atlasB = atlasManager.getAtlasTexture('spineboy-alt.atlas');
      if (!atlasA || !atlasB) {
        throw new Error('Expected both atlases to load.');
      }
      expect(atlasA).not.to.be(atlasB);
      const texA = atlasA.pages[0].texture;
      const texB = atlasB.pages[0].texture;
      if (
        !(texA instanceof spine.SpineTexture) ||
        !(texB instanceof spine.SpineTexture)
      ) {
        throw new Error('Expected SpineTexture on both atlas pages.');
      }
      expect(texA.texture).to.be(imageManager.getPIXITexture('spineboy.png'));
      expect(texB.texture).to.be(
        imageManager.getPIXITexture('spineboy-alt.png')
      );
      expect(texA.texture).not.to.be(texB.texture);
    } finally {
      await cleanup();
    }
  });

  // AT-3: Mid-load scene unload (B3 — Subcase A .atlas fetch & Subcase B 2-page .atlas Promise.all)
  // via real resourceLoader.unloadSceneResources.
  it('handles mid-load scene unload during .atlas fetch without 3x retry resurrection or leaving preferCreateImageBitmap false (B3 Subcase A)', async () => {
    const { resourceLoader, atlasManager, spineManager, cleanup } =
      createTestContext();
    const started = createDeferred();
    const gate = createDeferred();
    const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
      PIXI.settings.ADAPTER
    );
    let atlasFetchCount = 0;
    const fetchStub = sinon
      .stub(PIXI.settings.ADAPTER, 'fetch')
      .callsFake(async (...args) => {
        if (String(args[0]).includes('spineboy.atlas')) {
          atlasFetchCount++;
          if (atlasFetchCount === 1) {
            started.resolve();
            await gate.promise;
            throw new Error('Aborted mid-load fetch');
          }
        }
        return originalFetch(...args);
      });

    try {
      const loadPromise = resourceLoader.loadAndProcessSceneResources('Scene1');
      await started.promise;

      resourceLoader.unloadSceneResources({
        unloadedSceneName: 'Scene1',
        newSceneName: 'Scene2',
      });
      gate.resolve();
      await loadPromise;

      // No 3x retry resurrection: only the 1 initial fetch occurred.
      expect(atlasFetchCount).to.be(1);
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(false);
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(false);
      expect(
        PIXI.loadTextures.config &&
          PIXI.loadTextures.config.preferCreateImageBitmap
      ).to.be(true);

      // Subsequent reload succeeds cleanly.
      resourceLoader.unloadAllResources();
      await resourceLoader.loadAndProcessSceneResources('Scene1');
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(true);
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(true);
    } finally {
      gate.resolve();
      fetchStub.restore();
      await cleanup();
    }
  });

  it('handles mid-load scene unload during 2-page atlas Promise.all without throwing on destroyed BaseTexture or leaving preferCreateImageBitmap false (B3 Subcase B)', async () => {
    const twoPageResources = [
      {
        kind: /** @type {ResourceKind} */ ('atlas'),
        name: 'two-page.atlas',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.atlas?twopage=1',
        metadata: JSON.stringify({
          embeddedResourcesMapping: {
            'page1.png': 'page1.png',
            'page2.png': 'page2.png',
          },
        }),
        userAdded: true,
      },
      {
        kind: /** @type {ResourceKind} */ ('image'),
        name: 'page1.png',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.png?p=1',
        metadata: '',
        smoothed: true,
        userAdded: true,
      },
      {
        kind: /** @type {ResourceKind} */ ('image'),
        name: 'page2.png',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.png?p=2',
        metadata: '',
        smoothed: true,
        userAdded: true,
      },
    ];
    const { resourceLoader, imageManager, atlasManager, cleanup } =
      createTestContext({ resources: twoPageResources });
    const started = createDeferred();
    const gate = createDeferred();
    const originalImageLoad = imageManager.loadResource.bind(imageManager);
    let page2LoadCalls = 0;
    const imageLoadStub = sinon
      .stub(imageManager, 'loadResource')
      .callsFake(async (resourceName) => {
        if (resourceName === 'page2.png') {
          page2LoadCalls++;
          if (page2LoadCalls === 1) {
            started.resolve();
            await gate.promise;
          }
        }
        return originalImageLoad(resourceName);
      });

    try {
      const loadPromise = resourceLoader.loadAndProcessSceneResources('Scene1');
      await started.promise;

      // Unload Scene1 while page2.png is still loading (page1.png BaseTexture is destroyed synchronously).
      resourceLoader.unloadSceneResources({
        unloadedSceneName: 'Scene1',
        newSceneName: 'Scene2',
      });
      gate.resolve();
      await loadPromise;

      expect(atlasManager.isLoaded('two-page.atlas')).to.be(false);
      expect(
        PIXI.loadTextures.config &&
          PIXI.loadTextures.config.preferCreateImageBitmap
      ).to.be(true);

      // Subsequent reload must succeed cleanly.
      resourceLoader.unloadAllResources();
      await resourceLoader.loadAndProcessSceneResources('Scene1');
      expect(atlasManager.isLoaded('two-page.atlas')).to.be(true);
      const reloadedAtlas = atlasManager.getAtlasTexture('two-page.atlas');
      expect(reloadedAtlas).to.be.ok();
    } finally {
      gate.resolve();
      imageLoadStub.restore();
      await cleanup();
    }
  });

  // AT-4: Simultaneous atlas + spine unload mid-atlas-fetch (R6).
  it('does not log spurious missing-alias errors on simultaneous atlas + spine unload mid-atlas-fetch (R6)', async () => {
    const { resourceLoader, spineManager, atlasManager, cleanup } =
      createTestContext();
    const started = createDeferred();
    const gate = createDeferred();
    const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
      PIXI.settings.ADAPTER
    );
    const fetchStub = sinon
      .stub(PIXI.settings.ADAPTER, 'fetch')
      .callsFake(async (...args) => {
        if (String(args[0]).includes('spineboy.atlas')) {
          started.resolve();
          await gate.promise;
        }
        return originalFetch(...args);
      });
    const errorSpy = sinon.spy(gdjs.Logger.prototype, 'error');

    try {
      const loading = spineManager.loadResource('spineboy.json');
      await started.promise;

      resourceLoader.unloadSceneResources({
        unloadedSceneName: 'Scene1',
        newSceneName: 'Scene2',
      });
      gate.resolve();
      await loading;

      expect(
        errorSpy.calledWithMatch('was loaded but no alias is registered')
      ).to.be(false);
      expect(atlasManager.isLoaded('spineboy.atlas')).to.be(false);
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(false);

      // Subsequent reload succeeds.
      await resourceLoader.loadAndProcessSceneResources('Scene1');
      expect(spineManager.isSpineLoaded('spineboy.json')).to.be(true);
    } finally {
      gate.resolve();
      fetchStub.restore();
      errorSpy.restore();
      await cleanup();
    }
  });

  // AT-7: RuntimeGame.dispose() (resourcesUnloading: 'never' and mid-load) -> second RuntimeGame (R3).
  it('unloads tracked Spine PIXI.Assets and skeletonCache on RuntimeGame.dispose() so a second RuntimeGame loads cleanly (R3)', async () => {
    const ctx1 = createTestContext();
    const ctx2 = createTestContext();
    try {
      await ctx1.resourceLoader.loadAndProcessSceneResources('Scene1');
      const aliases1 = ctx1.spineManager.getSpineAliases('spineboy.json');
      if (!aliases1) throw new Error('Expected aliases from first game.');
      const spine1 = spine.Spine.from({
        skeleton: aliases1.skeletonAlias,
        atlas: aliases1.atlasAlias,
        autoUpdate: false,
      });
      const skeletonCacheKey = Object.keys(spine.Spine.skeletonCache).find(
        (k) => k.startsWith(`${aliases1.skeletonAlias}-`)
      );
      expect(skeletonCacheKey).to.be.ok();
      spine1.destroy();

      ctx1.runtimeGame.dispose(true);
      expect(ctx1.atlasManager.isLoaded('spineboy.atlas')).to.be(false);
      expect(ctx1.spineManager.isSpineLoaded('spineboy.json')).to.be(false);
      if (skeletonCacheKey) {
        expect(spine.Spine.skeletonCache[skeletonCacheKey]).to.be(undefined);
      }

      // Second RuntimeGame loads and instantiates cleanly.
      await ctx2.resourceLoader.loadAndProcessSceneResources('Scene1');
      const aliases2 = ctx2.spineManager.getSpineAliases('spineboy.json');
      if (!aliases2) throw new Error('Expected aliases from second game.');
      const spine2 = spine.Spine.from({
        skeleton: aliases2.skeletonAlias,
        atlas: aliases2.atlasAlias,
        autoUpdate: false,
      });
      expect(spine2).to.be.a(spine.Spine);
      spine2.destroy();
    } finally {
      await ctx2.cleanup();
      ctx2.runtimeGame.dispose(true);
    }
  });

  it('handles RuntimeGame.dispose() mid-load cleanly without leaving stale assets (R3)', async () => {
    const ctx = createTestContext();
    const started = createDeferred();
    const gate = createDeferred();
    const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
      PIXI.settings.ADAPTER
    );
    const fetchStub = sinon
      .stub(PIXI.settings.ADAPTER, 'fetch')
      .callsFake(async (...args) => {
        if (String(args[0]).includes('spineboy.atlas')) {
          started.resolve();
          await gate.promise;
        }
        return originalFetch(...args);
      });

    try {
      const loading = ctx.resourceLoader.loadAndProcessSceneResources('Scene1');
      await started.promise;
      ctx.runtimeGame.dispose(true);
      gate.resolve();
      await loading;

      expect(ctx.atlasManager.isLoaded('spineboy.atlas')).to.be(false);
      expect(ctx.spineManager.isSpineLoaded('spineboy.json')).to.be(false);
    } finally {
      gate.resolve();
      fetchStub.restore();
    }
  });

  // AT-8: Multi-page .atlas (2+ .pngs, one shared & one exclusive) & binary .skel unload/reload.
  it('unloads multi-page atlas preserving shared page texture while destroying exclusive page texture (AT-8)', async () => {
    const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
      PIXI.settings.ADAPTER
    );
    const twoPageAtlasText = [
      '',
      'shared.png',
      'size: 1024, 256',
      'filter: Linear, Linear',
      'pma: true',
      'head',
      '  bounds: 0, 0, 64, 64',
      '',
      'exclusive.png',
      'size: 1024, 256',
      'filter: Linear, Linear',
      'pma: true',
      'torso',
      '  bounds: 0, 0, 64, 64',
    ].join('\n');

    const fetchStub = sinon
      .stub(PIXI.settings.ADAPTER, 'fetch')
      .callsFake(async (...args) => {
        if (String(args[0]).includes('multipage.atlas')) {
          return /** @type {any} */ ({
            ok: true,
            status: 200,
            statusText: 'OK',
            text: async () => twoPageAtlasText,
          });
        }
        return originalFetch(...args);
      });

    const resources = [
      {
        kind: /** @type {ResourceKind} */ ('atlas'),
        name: 'multipage.atlas',
        file: 'base/GDJS/tests/games/capabilities/assets/multipage.atlas',
        metadata: JSON.stringify({
          embeddedResourcesMapping: {
            'shared.png': 'shared.png',
            'exclusive.png': 'exclusive.png',
          },
        }),
        userAdded: true,
      },
      {
        kind: /** @type {ResourceKind} */ ('image'),
        name: 'shared.png',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.png?shared=1',
        metadata: '',
        smoothed: true,
        userAdded: true,
      },
      {
        kind: /** @type {ResourceKind} */ ('image'),
        name: 'exclusive.png',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.png?excl=1',
        metadata: '',
        smoothed: true,
        userAdded: true,
      },
    ];
    const {
      resourceLoader,
      imageManager,
      atlasManager,
      unloadSpineResources,
      cleanup,
    } = createTestContext({
      resources,
      nextSceneResources: [{ name: 'shared.png' }],
    });

    try {
      await resourceLoader.loadAndProcessSceneResources('Scene1');
      await resourceLoader.loadAndProcessSceneResources('Scene2');

      const sharedTex = imageManager.getPIXITexture('shared.png');
      const exclusiveTex = imageManager.getPIXITexture('exclusive.png');
      expect(sharedTex.destroyed).to.be(false);
      expect(exclusiveTex.destroyed).to.be(false);

      resourceLoader.unloadSceneResources({
        unloadedSceneName: 'Scene1',
        newSceneName: 'Scene2',
      });
      await unloadSpineResources();

      expect(sharedTex.destroyed).to.be(false);
      expect(sharedTex.baseTexture).not.to.be(null);
      expect(exclusiveTex.destroyed).to.be(true);

      await resourceLoader.loadAndProcessSceneResources('Scene1');
      const reloadedAtlas = atlasManager.getAtlasTexture('multipage.atlas');
      if (!reloadedAtlas) {
        throw new Error('Expected multipage atlas to reload.');
      }
      expect(reloadedAtlas.pages.length).to.be(2);
      expect(reloadedAtlas.pages[0].texture).to.be.ok();
      expect(reloadedAtlas.pages[1].texture).to.be.ok();
    } finally {
      fetchStub.restore();
      await cleanup();
    }
  });

  it('loads, unloads, and reloads binary .skel Spine resources cleanly (AT-8)', async () => {
    const originalFetch = PIXI.settings.ADAPTER.fetch.bind(
      PIXI.settings.ADAPTER
    );
    const fakeSkelBytes = new Uint8Array([0x53, 0x50, 0x49, 0x4e]);
    const fetchStub = sinon
      .stub(PIXI.settings.ADAPTER, 'fetch')
      .callsFake(async (...args) => {
        if (String(args[0]).includes('spineboy.skel')) {
          return /** @type {any} */ ({
            ok: true,
            status: 200,
            statusText: 'OK',
            arrayBuffer: async () => fakeSkelBytes.buffer.slice(0),
          });
        }
        return originalFetch(...args);
      });

    const resources = [
      {
        kind: /** @type {ResourceKind} */ ('atlas'),
        name: 'spineboy.atlas',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.atlas',
        metadata: JSON.stringify({
          embeddedResourcesMapping: { 'spineboy.png': 'spineboy.png' },
        }),
        userAdded: true,
      },
      {
        kind: /** @type {ResourceKind} */ ('spine'),
        name: 'spineboy.skel',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.skel',
        metadata: JSON.stringify({
          embeddedResourcesMapping: { 'spineboy.atlas': 'spineboy.atlas' },
        }),
        userAdded: true,
      },
      {
        kind: /** @type {ResourceKind} */ ('image'),
        name: 'spineboy.png',
        file: 'base/GDJS/tests/games/capabilities/assets/spineboy.png',
        metadata: '',
        smoothed: true,
        userAdded: true,
      },
    ];
    const { resourceLoader, spineManager, unloadSpineResources, cleanup } =
      createTestContext({ resources });

    try {
      await resourceLoader.loadAndProcessSceneResources('Scene1');
      expect(spineManager.isSpineLoaded('spineboy.skel')).to.be(true);
      const aliases = spineManager.getSpineAliases('spineboy.skel');
      if (!aliases) throw new Error('Expected binary .skel aliases.');
      const loadedData = PIXI.Assets.get(aliases.skeletonAlias);
      expect(loadedData).to.be.a(Uint8Array);

      resourceLoader.unloadSceneResources({
        unloadedSceneName: 'Scene1',
        newSceneName: 'Scene2',
      });
      await unloadSpineResources();
      expect(spineManager.isSpineLoaded('spineboy.skel')).to.be(false);
      expect(PIXI.Assets.cache.has(aliases.skeletonAlias)).to.be(false);

      await resourceLoader.loadAndProcessSceneResources('Scene1');
      expect(spineManager.isSpineLoaded('spineboy.skel')).to.be(true);
      const reloadedAliases = spineManager.getSpineAliases('spineboy.skel');
      if (!reloadedAliases) {
        throw new Error('Expected reloaded binary .skel aliases.');
      }
      expect(PIXI.Assets.get(reloadedAliases.skeletonAlias)).to.be.a(
        Uint8Array
      );
    } finally {
      fetchStub.restore();
      await cleanup();
    }
  });

  // AT-1 & AT-2 (gameplay test): Headless Multi-Scene WebGL Gameplay Tests via gdjs.gameplayTests.runGameplayTest.
  describe('Headless Multi-Scene WebGL Gameplay Tests (AT-1 & AT-2)', () => {
    /** @type {Array<gdjs.RuntimeGame>} */
    let gameplayGames = [];
    /** @type {Array<HTMLElement>} */
    let gameplayContainers = [];

    afterEach(() => {
      for (const game of gameplayGames) game.dispose(true);
      for (const container of gameplayContainers) container.remove();
      gameplayGames = [];
      gameplayContainers = [];
    });

    /**
     * @param {string} dataUrl
     * @returns {Promise<number>} count of non-black, non-transparent pixels
     */
    const countRenderedPixels = (dataUrl) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('No 2d context'));
          ctx.drawImage(img, 0, 0);
          const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          let nonBackground = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (
              data[i + 3] > 0 &&
              (data[i] > 5 || data[i + 1] > 5 || data[i + 2] > 5)
            ) {
              nonBackground++;
            }
          }
          resolve(nonBackground);
        };
        img.onerror = reject;
        img.src = dataUrl;
      });

    /**
     * @param {{ scene2HasSharedSprite: boolean }} options
     */
    const makeSpineGameplayGame = ({ scene2HasSharedSprite }) => {
      const resources = createSpineResources();
      const spineObjectData = /** @type {any} */ ({
        name: 'SpineBoy',
        type: 'SpineObject::SpineObject',
        variables: [],
        behaviors: [],
        effects: [],
        content: {
          opacity: 255,
          scale: 0.5,
          timeScale: 1,
          spineResourceName: 'spineboy.json',
          skinName: '',
          animations: [{ name: 'walk', source: 'walk', loop: true }],
        },
      });
      const spineInstanceData = {
        name: 'SpineBoy',
        persistentUuid: 'spineboy-1',
        x: 400,
        y: 500,
        z: 0,
        angle: 0,
        rotationX: 0,
        rotationY: 0,
        layer: '',
        zOrder: 1,
        customSize: false,
        width: 0,
        height: 0,
        locked: false,
        numberProperties: [],
        stringProperties: [],
        initialVariables: [],
      };
      const scene1 = {
        ...createSceneData({
          name: 'Scene1',
          usedResources: resources.map(({ name }) => ({ name })),
        }),
        resourcesUnloading: /** @type {'at-scene-exit'} */ ('at-scene-exit'),
        objects: [spineObjectData],
        instances: [spineInstanceData],
      };
      const spriteObjectData = /** @type {any} */ ({
        name: 'SharedSprite',
        type: 'Sprite',
        variables: [],
        behaviors: [],
        effects: [],
        updateIfNotVisible: false,
        animations: [
          {
            name: 'idle',
            useMultipleDirections: false,
            directions: [
              {
                looping: false,
                timeBetweenFrames: 1,
                sprites: [
                  {
                    hasCustomCollisionMask: false,
                    image: 'spineboy.png',
                    points: [],
                    originPoint: { name: 'origine', x: 0, y: 0 },
                    centerPoint: {
                      name: 'centre',
                      automatic: true,
                      x: 0,
                      y: 0,
                    },
                    customCollisionMask: [],
                  },
                ],
              },
            ],
          },
        ],
      });
      const scene2 = {
        ...createSceneData({
          name: 'Scene2',
          usedResources: scene2HasSharedSprite
            ? [{ name: 'spineboy.png' }]
            : [],
        }),
        resourcesUnloading: /** @type {'at-scene-exit'} */ ('at-scene-exit'),
        objects: scene2HasSharedSprite ? [spriteObjectData] : [],
        instances: scene2HasSharedSprite
          ? [
              {
                ...spineInstanceData,
                name: 'SharedSprite',
                persistentUuid: 'shared-sprite-1',
                x: 50,
                y: 50,
              },
            ]
          : [],
      };

      const runtimeGame = gdjs.getPixiRuntimeGame({
        resources: { resources },
        layouts: [scene1, scene2],
      });
      const container = document.createElement('div');
      document.body.appendChild(container);
      runtimeGame.getRenderer().createStandardCanvas(container);
      gameplayGames.push(runtimeGame);
      gameplayContainers.push(container);
      return runtimeGame;
    };

    it('AT-1: renders real SpineObject::SpineObject across Scene1 -> Scene2 -> Scene1 x3 with at-scene-exit unloading', async () => {
      const errorSpy = sinon.spy(gdjs.Logger.prototype, 'error');
      const runtimeGame = makeSpineGameplayGame({
        scene2HasSharedSprite: false,
      });

      try {
        const result = await gdjs.gameplayTests.runGameplayTest(runtimeGame, {
          testName: 'AT-1 Spine multi-scene unload/reload',
          timeoutMs: 20000,
          source: `
            harness.setRenderingMode('everyFrame');
            let prevBaseTexture = null;
            for (let visit = 1; visit <= 3; visit++) {
              await harness.goToScene('Scene1');
              await harness.stepFrames(2);

              const spineObj = harness.getRuntimeObject('SpineBoy');
              const rendererObj = spineObj.getRendererObject();
              harness.assert(
                rendererObj instanceof spine.Spine,
                'Visit ' + visit + ': expected spine.Spine renderer object, got ' + (rendererObj && rendererObj.constructor && rendererObj.constructor.name)
              );
              harness.assert(
                spineObj.getWidth() > 0,
                'Visit ' + visit + ': expected Spine width > 0, got ' + spineObj.getWidth()
              );

              const imgManager = harness.getRuntimeGame().getImageManager();
              const tex = imgManager.getPIXITexture('spineboy.png');
              harness.assert(
                tex && tex.baseTexture && tex.baseTexture.valid && tex.baseTexture.resource !== null,
                'Visit ' + visit + ': expected valid BaseTexture with non-null resource'
              );
              if (visit > 1 && prevBaseTexture) {
                harness.assert(
                  prevBaseTexture.destroyed === true,
                  'Visit ' + visit + ': expected previous visit BaseTexture to be destroyed on exit'
                );
              }
              prevBaseTexture = tex.baseTexture;

              await harness.takeScreenshot('Visit-' + visit);

              if (visit < 3) {
                await harness.goToScene('Scene2');
                await harness.stepFrames(2);
                harness.assert(
                  prevBaseTexture.destroyed === true,
                  'After Scene1 exit on visit ' + visit + ': expected BaseTexture.destroyed === true'
                );
              }
            }
          `,
        });

        expect(result.errors).to.eql([]);
        expect(result.status).to.be('passed');
        expect(result.screenshots.length).to.be(3);
        for (const shot of result.screenshots) {
          const pixels = await countRenderedPixels(
            'data:image/jpeg;base64,' + shot.jpegBase64
          );
          expect(pixels).to.be.greaterThan(0);
        }
        const unexpectedErrors = errorSpy
          .getCalls()
          .map((call) => call.args.map(String).join(' '))
          .filter(
            (msg) =>
              !msg.includes('FirebaseError') &&
              !msg.includes('Your API key is invalid')
          );
        expect(unexpectedErrors).to.eql([]);
      } finally {
        errorSpy.restore();
      }
    });

    it('AT-2 (gameplay): keeps shared spineboy.png alive when Scene2 has a Sprite using it, and re-renders SpineObject on return', async () => {
      const errorSpy = sinon.spy(gdjs.Logger.prototype, 'error');
      const runtimeGame = makeSpineGameplayGame({
        scene2HasSharedSprite: true,
      });

      try {
        const result = await gdjs.gameplayTests.runGameplayTest(runtimeGame, {
          testName: 'AT-2 Spine shared image across scenes',
          timeoutMs: 20000,
          source: `
            harness.setRenderingMode('everyFrame');
            await harness.goToScene('Scene1');
            await harness.stepFrames(2);
            const initialTex = harness.getRuntimeGame().getImageManager().getPIXITexture('spineboy.png');
            const initialBaseTexture = initialTex.baseTexture;
            await harness.takeScreenshot('Scene1-First');

            await harness.goToScene('Scene2');
            await harness.stepFrames(2);
            harness.assert(
              initialBaseTexture.destroyed === false,
              'Expected shared spineboy.png BaseTexture to remain alive in Scene2'
            );
            const spriteObj = harness.getRuntimeObject('SharedSprite');
            harness.assert(spriteObj.getWidth() > 0, 'Expected SharedSprite in Scene2 to have width > 0');

            await harness.goToScene('Scene1');
            await harness.stepFrames(2);
            const spineObj = harness.getRuntimeObject('SpineBoy');
            harness.assert(
              spineObj.getRendererObject() instanceof spine.Spine,
              'Expected SpineObject on return to Scene1 to be spine.Spine'
            );
            harness.assert(spineObj.getWidth() > 0, 'Expected SpineObject width > 0 on return');
            await harness.takeScreenshot('Scene1-Return');
          `,
        });

        expect(result.errors).to.eql([]);
        expect(result.status).to.be('passed');
        for (const shot of result.screenshots) {
          const pixels = await countRenderedPixels(
            'data:image/jpeg;base64,' + shot.jpegBase64
          );
          expect(pixels).to.be.greaterThan(0);
        }
        const unexpectedErrors = errorSpy
          .getCalls()
          .map((call) => call.args.map(String).join(' '))
          .filter(
            (msg) =>
              !msg.includes('FirebaseError') &&
              !msg.includes('Your API key is invalid')
          );
        expect(unexpectedErrors).to.eql([]);
      } finally {
        errorSpy.restore();
      }
    });
  });
});
