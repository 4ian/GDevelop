// @ts-check

/**
 * Tests for gdjs.PlayerJourney.
 */
describe('gdjs.PlayerJourney', () => {
  /** @type {sinon.SinonFakeTimers} */
  let clock;
  beforeEach(() => {
    clock = sinon.useFakeTimers({
      now: 1000000,
      toFake: ['Date', 'setTimeout', 'clearTimeout'],
    });
  });
  afterEach(() => {
    clock.restore();
  });

  /** @param {string} name */
  const createSceneData = (name) => ({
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
    usedResources: [],
    uiSettings: {
      grid: false,
      /** @type {"rectangular" | "isometric"} */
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

  /** @param {string} name */
  const createExternalLayoutData = (name) => ({
    name,
    associatedLayout: 'Game',
    instances: [],
    editionSettings: createSceneData(name).uiSettings,
  });

  /**
   * @param {{sceneNames?: string[], externalLayoutNames?: string[], options?: any, propertiesOverrides?: any}} [settings]
   */
  const createGame = ({
    sceneNames,
    externalLayoutNames,
    options,
    propertiesOverrides,
  } = {}) => {
    const projectData = gdjs.createProjectData({
      layouts: (sceneNames || ['Menu', 'Game', 'Pause', 'Game over']).map(
        createSceneData
      ),
      propertiesOverrides,
    });
    // @ts-ignore - The editor settings of the layouts are not used by the game.
    projectData.externalLayouts = (externalLayoutNames || []).map(
      createExternalLayoutData
    );
    const game = new gdjs.RuntimeGame(projectData, options);
    game.areSceneAssetsReady = () => true;
    const sceneStack = game.getSceneStack();
    const journey = game.getPlayerJourney();
    journey.resume();

    return {
      game,
      journey,
      sceneStack,
      /**
       * Play the first frame of a new scene, where events can do something.
       * @param {string} sceneName
       * @param {(scene: gdjs.RuntimeScene) => void} [doInFirstFrame]
       */
      startScene: (sceneName, doInFirstFrame) => {
        const scene = sceneStack.replace({ sceneName, clear: true });
        if (!scene) throw new Error('The scene should be started.');
        if (doInFirstFrame) doInFirstFrame(scene);
        // From now on, it's not the first frame anymore.
        scene.getTimeManager().update(16, 20);
        scene.getTimeManager().update(16, 20);
        return scene;
      },
      getSummary: () => {
        const summary = journey.getSummary();
        if (!summary) throw new Error('There should be a summary.');
        return JSON.parse(JSON.stringify(summary));
      },
    };
  };

  /**
   * @param {gdjs.RuntimeScene} scene
   * @param {string} name
   */
  const createLayout = (scene, name) =>
    gdjs.evtTools.runtimeScene.createObjectsFromExternalLayout(
      scene,
      name,
      0,
      0,
      0
    );

  it('has nothing to say before the first scene', () => {
    expect(createGame().journey.getSummary()).to.be(null);
  });

  it('follows the scenes, their restarts and the time spent', () => {
    const { startScene, getSummary } = createGame();
    startScene('Menu');
    clock.tick(5000);
    startScene('Game');
    clock.tick(20000);
    startScene('Game');
    clock.tick(10000);
    startScene('Game over');
    clock.tick(2500);

    expect(getSummary()).to.eql({
      lastStepName: 'Game over',
      hasPlayerInput: false,
      steps: [
        {
          name: 'Menu',
          firstReachedTime: 0,
          playedDuration: 5,
          reachedCount: 1,
        },
        {
          name: 'Game',
          firstReachedTime: 5,
          playedDuration: 30,
          reachedCount: 2,
        },
        {
          name: 'Game over',
          firstReachedTime: 35,
          playedDuration: 2.5,
          reachedCount: 1,
        },
      ],
    });
  });

  it('does not count a paused scene as a new attempt', () => {
    const { startScene, sceneStack, getSummary } = createGame();
    startScene('Game');
    clock.tick(5000);
    sceneStack.push('Pause');
    clock.tick(3000);
    expect(getSummary().lastStepName).to.be('Pause');
    sceneStack.pop();
    clock.tick(4000);

    const { lastStepName, steps } = getSummary();
    expect(lastStepName).to.be('Game');
    expect(steps[0].playedDuration).to.be(9);
    expect(steps[0].reachedCount).to.be(1);
    expect(steps[1].playedDuration).to.be(3);
  });

  it('does not count the time when the game is hidden', () => {
    const { startScene, journey, getSummary } = createGame();
    startScene('Game');
    clock.tick(5000);
    journey.pause();
    clock.tick(60000);
    journey.resume();
    clock.tick(1000);
    expect(getSummary().steps[0].playedDuration).to.be(6);
  });

  describe('Levels made with external layouts', () => {
    const externalLayoutNames = [
      'Level 1',
      'Level 2',
      'Touch controls',
      'Shared UI',
    ];

    it('uses the numbered layout created with the scene as the step', () => {
      const { startScene, getSummary } = createGame({ externalLayoutNames });
      startScene('Game', (scene) => {
        createLayout(scene, 'Shared UI');
        createLayout(scene, 'Level 1');
        createLayout(scene, 'Touch controls');
      });
      clock.tick(5000);
      startScene('Game', (scene) => createLayout(scene, 'Level 2'));

      const { lastStepName, steps } = getSummary();
      expect(steps.map(({ name }) => name)).to.eql(['Level 1', 'Level 2']);
      expect(steps[0].playedDuration).to.be(5);
      expect(lastStepName).to.be('Level 2');
    });

    it('ignores the interfaces and the layouts created during the game', () => {
      const { startScene, getSummary } = createGame({ externalLayoutNames });
      const scene = startScene('Game', (scene) =>
        createLayout(scene, 'Touch controls')
      );
      clock.tick(5000);
      createLayout(scene, 'Level 2');
      expect(getSummary().steps.map(({ name }) => name)).to.eql(['Game']);
    });

    it('ignores random levels made of several numbered layouts', () => {
      const { startScene, getSummary } = createGame({ externalLayoutNames });
      startScene('Game', (scene) => {
        createLayout(scene, 'Level 2');
        createLayout(scene, 'Level 1');
        createLayout(scene, 'Level 2');
      });
      expect(getSummary().steps.map(({ name }) => name)).to.eql(['Game']);
    });
  });

  describe('Steps marked by events', () => {
    const { markStepAsReached, markStepAsCompleted, markStepAsFailed } =
      gdjs.evtTools.playerJourney;

    it('names the scene when marked as it starts, or is added to it later', () => {
      const { startScene, getSummary } = createGame();
      const scene = startScene('Game', (scene) =>
        markStepAsReached(scene, 'Level 1')
      );
      clock.tick(5000);
      markStepAsReached(scene, 'Boss');
      clock.tick(2000);

      const { lastStepName, steps } = getSummary();
      expect(steps.map(({ name }) => name)).to.eql(['Level 1', 'Boss']);
      expect(steps[1].firstReachedTime).to.be(5);
      expect(lastStepName).to.be('Boss');
    });

    it('counts the attempts, and what was completed or failed', () => {
      const { startScene, getSummary } = createGame();
      const scene = startScene('Game', (scene) =>
        markStepAsReached(scene, 'Level 1')
      );
      clock.tick(5000);
      markStepAsFailed(scene, 'Level 1');
      clock.tick(1000);
      markStepAsReached(scene, 'Level 1');
      clock.tick(5000);
      markStepAsCompleted(scene, 'Level 1');

      expect(getSummary().steps).to.eql([
        {
          name: 'Level 1',
          firstReachedTime: 0,
          playedDuration: 11,
          reachedCount: 2,
          isCompleted: true,
          isFailed: true,
        },
      ]);
    });

    it('can fail a step from another scene, without going back to it', () => {
      const { startScene, getSummary } = createGame();
      startScene('Game', (scene) => markStepAsReached(scene, 'Level 1'));
      clock.tick(5000);
      startScene('Game over', (scene) => markStepAsFailed(scene, 'Level 1'));

      const { lastStepName, steps } = getSummary();
      expect(lastStepName).to.be('Game over');
      expect(steps[0].isFailed).to.be(true);
    });

    it('supports events marking steps at each frame', () => {
      const { startScene, getSummary } = createGame();
      const scene = startScene('Game');
      for (let i = 0; i < 600; i++) {
        markStepAsReached(scene, 'Level 1');
        markStepAsFailed(scene, 'Level 1');
        markStepAsCompleted(scene, 'Level 1');
        clock.tick(16);
      }
      expect(getSummary().steps[1].reachedCount).to.be(1);
    });

    it('bounds the names and the number of steps', () => {
      const { startScene, getSummary } = createGame();
      const scene = startScene('Game');
      markStepAsReached(scene, '');
      markStepAsReached(scene, '  \n ');
      markStepAsReached(scene, ` a\u0000b\n c ${'x'.repeat(10000)}`);
      markStepAsReached(scene, 'other');
      for (let i = 0; i < 1000; i++) {
        clock.tick(1000);
        markStepAsReached(scene, `Step ${i}`);
      }

      const { lastStepName, steps } = getSummary();
      expect(steps).to.have.length(49);
      expect(steps[1].name).to.be(`a b c ${'x'.repeat(44)}`);
      expect(lastStepName).to.be('other');
      const playedDuration = steps.reduce(
        (total, step) => total + step.playedDuration,
        0
      );
      expect(Math.round(playedDuration)).to.be(1000);
    });
  });

  describe('Session hits', () => {
    /** @type {any[]} */
    let requests;
    /** @type {any} */
    let hits;
    /** @type {sinon.SinonStub[]} */
    let stubs;
    beforeEach(() => {
      requests = [];
      hits = [];
      stubs = [
        sinon.stub(window, 'fetch').callsFake(async (url, init) => {
          requests.push({ url, body: JSON.parse(String(init && init.body)) });
          return new Response('fake-session-id');
        }),
        sinon.stub(navigator, 'sendBeacon').callsFake((url, body) => {
          hits.push({ url, body: JSON.parse(String(body)) });
          return true;
        }),
      ];
    });
    afterEach(() => {
      stubs.forEach((stub) => stub.restore());
    });
    // The answer to the creation of the session is read in several steps.
    const waitForSession = async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
      await new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = resolve;
        channel.port2.postMessage(null);
      });
      for (let i = 0; i < 20; i++) await Promise.resolve();
    };
    const startMeasuredGame = async (/** @type {any} */ settings = {}) => {
      const createdGame = createGame({
        ...settings,
        propertiesOverrides: {
          projectUuid: 'fake-game-id',
          ...settings.propertiesOverrides,
        },
      });
      createdGame.game._firstSceneStartTime = Date.now();
      createdGame.game._setupSessionMetrics();
      await waitForSession();
      return createdGame;
    };

    it('sends the journey as soon as there is something new', async () => {
      const { game, startScene } = await startMeasuredGame();
      startScene('Menu');
      clock.tick(2000);
      game.sendSessionHit();
      game.sendSessionHit();
      expect(hits).to.have.length(1);
      expect(hits[0].body.duration).to.be(2);
      expect(hits[0].body.journey.lastStepName).to.be('Menu');

      clock.tick(1000);
      game.sendSessionHit();
      expect(hits).to.have.length(1);
      startScene('Game');
      game.sendSessionHit();
      expect(hits).to.have.length(2);
      expect(hits[1].body.journey.lastStepName).to.be('Game');
    });

    it('sends only 3 hits by itself, even in a long session', async () => {
      const { startScene } = await startMeasuredGame();
      startScene('Menu');
      clock.tick(29000);
      expect(hits).to.have.length(0);
      clock.tick(5 * 60 * 60 * 1000);
      expect(hits.map(({ body }) => body.duration)).to.eql([30, 180, 600]);
    });

    it('uses the development APIs only when asked', async () => {
      await startMeasuredGame();
      await startMeasuredGame({ options: { environment: 'dev' } });
      expect(requests.map(({ url }) => url)).to.eql([
        'https://api.gdevelop-app.com/analytics/session',
        'https://api-dev.gdevelop.io/analytics/session',
      ]);
    });

    it('sends nothing in previews or when metrics are disabled', async () => {
      await startMeasuredGame({ options: { isPreview: true } });
      await startMeasuredGame({
        propertiesOverrides: { areMetricsEnabled: false },
      });
      expect(requests).to.have.length(0);
    });

    it('only sends what was done after the metrics are accepted', async () => {
      const { game, startScene, journey } = await startMeasuredGame({
        propertiesOverrides: { areMetricsEnabled: false },
      });
      startScene('Menu');
      journey.onPlayerInput();
      clock.tick(60000);
      startScene('Game');
      clock.tick(10000);
      game.enableMetrics(true);
      await waitForSession();
      clock.tick(6000);
      game.sendSessionHit();

      expect(hits).to.have.length(1);
      expect(hits[0].body.journey).to.eql({
        lastStepName: 'Game',
        hasPlayerInput: false,
        steps: [
          {
            name: 'Game',
            firstReachedTime: 0,
            playedDuration: 6,
            reachedCount: 1,
          },
        ],
      });
    });
  });
});
