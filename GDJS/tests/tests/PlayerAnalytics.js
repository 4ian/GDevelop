// @ts-check

/**
 * Tests for gdjs.PlayerAnalytics.
 */
describe('gdjs.PlayerAnalytics', () => {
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
    const playerAnalytics = game.getPlayerAnalytics();
    playerAnalytics.resume();

    return {
      game,
      playerAnalytics,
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
      getPlayerJourneySummary: () => {
        const playerJourneySummary = playerAnalytics.getPlayerJourneySummary();
        if (!playerJourneySummary)
          throw new Error('There should be a summary.');
        return JSON.parse(JSON.stringify(playerJourneySummary));
      },
      getLastStepName: () => {
        const playerJourneySummary = playerAnalytics.getPlayerJourneySummary();
        return (
          playerJourneySummary &&
          playerJourneySummary.steps[playerJourneySummary.lastStepIndex].name
        );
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
    expect(createGame().playerAnalytics.getPlayerJourneySummary()).to.be(null);
  });

  it('follows the scenes, their restarts and the time spent', () => {
    const { startScene, getPlayerJourneySummary } = createGame();
    startScene('Menu');
    clock.tick(5000);
    startScene('Game');
    clock.tick(20000);
    startScene('Game');
    clock.tick(10000);
    startScene('Game over');
    clock.tick(2500);

    expect(getPlayerJourneySummary()).to.eql({
      lastStepIndex: 2,
      hasPlayerInput: false,
      path: '0 1 1 2',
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
    const { startScene, sceneStack, getPlayerJourneySummary, getLastStepName } =
      createGame();
    startScene('Game');
    clock.tick(5000);
    sceneStack.push('Pause');
    clock.tick(3000);
    expect(getLastStepName()).to.be('Pause');
    sceneStack.pop();
    clock.tick(4000);

    const { steps, path } = getPlayerJourneySummary();
    expect(getLastStepName()).to.be('Game');
    expect(path).to.be('0 1 0');
    expect(steps[0].playedDuration).to.be(9);
    expect(steps[0].reachedCount).to.be(1);
    expect(steps[1].playedDuration).to.be(3);
  });

  it('does not count the time when the game is hidden', () => {
    const { startScene, playerAnalytics, getPlayerJourneySummary } =
      createGame();
    startScene('Game');
    clock.tick(5000);
    playerAnalytics.pause();
    clock.tick(60000);
    playerAnalytics.resume();
    clock.tick(1000);
    expect(getPlayerJourneySummary().steps[0].playedDuration).to.be(6);
  });

  describe('Levels made with external layouts', () => {
    const externalLayoutNames = [
      'Level 1',
      'Level 2',
      'Touch controls',
      'Shared UI',
    ];

    it('uses the numbered layout created with the scene as the step', () => {
      const { startScene, getPlayerJourneySummary, getLastStepName } =
        createGame({
          externalLayoutNames,
        });
      startScene('Game', (scene) => {
        createLayout(scene, 'Shared UI');
        createLayout(scene, 'Level 1');
        createLayout(scene, 'Touch controls');
      });
      clock.tick(5000);
      startScene('Game', (scene) => createLayout(scene, 'Level 2'));

      const { steps } = getPlayerJourneySummary();
      expect(steps.map(({ name }) => name)).to.eql(['Level 1', 'Level 2']);
      expect(steps[0].playedDuration).to.be(5);
      expect(getLastStepName()).to.be('Level 2');
    });

    it('ignores the interfaces and the layouts created during the game', () => {
      const { startScene, getPlayerJourneySummary } = createGame({
        externalLayoutNames,
      });
      const scene = startScene('Game', (scene) =>
        createLayout(scene, 'Touch controls')
      );
      clock.tick(5000);
      createLayout(scene, 'Level 2');
      expect(getPlayerJourneySummary().steps.map(({ name }) => name)).to.eql([
        'Game',
      ]);
    });

    it('ignores random levels made of several numbered layouts', () => {
      const { startScene, getPlayerJourneySummary } = createGame({
        externalLayoutNames,
      });
      startScene('Game', (scene) => {
        createLayout(scene, 'Level 2');
        createLayout(scene, 'Level 1');
        createLayout(scene, 'Level 2');
      });
      expect(getPlayerJourneySummary().steps.map(({ name }) => name)).to.eql([
        'Game',
      ]);
    });
  });

  describe('Steps marked by events', () => {
    const {
      markStepAsReached,
      markStepAsCompleted,
      markStepAsFailed,
      recordEvent,
      recordEventWithValue,
    } = gdjs.evtTools.playerAnalytics;

    it('names the scene when marked as it starts, or is added to it later', () => {
      const { startScene, getPlayerJourneySummary, getLastStepName } =
        createGame();
      const scene = startScene('Game', (scene) =>
        markStepAsReached(scene, 'Level 1')
      );
      clock.tick(5000);
      markStepAsReached(scene, 'Boss');
      clock.tick(2000);

      const { steps } = getPlayerJourneySummary();
      expect(steps.map(({ name }) => name)).to.eql(['Level 1', 'Boss']);
      expect(steps[1].firstReachedTime).to.be(5);
      expect(getLastStepName()).to.be('Boss');
    });

    it('counts the attempts, and what was completed or failed', () => {
      const { startScene, getPlayerJourneySummary } = createGame();
      const scene = startScene('Game', (scene) =>
        markStepAsReached(scene, 'Level 1')
      );
      clock.tick(5000);
      markStepAsFailed(scene, 'Level 1');
      clock.tick(1000);
      markStepAsReached(scene, 'Level 1');
      clock.tick(5000);
      markStepAsCompleted(scene, 'Level 1');

      expect(getPlayerJourneySummary().steps).to.eql([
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

    it('tells that a step was completed after being failed, without being restarted', () => {
      const { startScene, getPlayerJourneySummary } = createGame();
      const scene = startScene('Game', (scene) =>
        markStepAsReached(scene, 'Level 1')
      );
      markStepAsFailed(scene, 'Level 1');
      clock.tick(1000);
      markStepAsFailed(scene, 'Level 1');
      markStepAsCompleted(scene, 'Level 1');

      const { path, lastStepOutcome } = getPlayerJourneySummary();
      expect(path).to.be('0 0f 0c');
      expect(lastStepOutcome).to.be('completed');
    });

    it('can fail a step from another scene, without going back to it', () => {
      const { startScene, getPlayerJourneySummary, getLastStepName } =
        createGame();
      startScene('Game', (scene) => markStepAsReached(scene, 'Level 1'));
      clock.tick(5000);
      startScene('Game over', (scene) => markStepAsFailed(scene, 'Level 1'));

      const { steps } = getPlayerJourneySummary();
      expect(getLastStepName()).to.be('Game over');
      expect(steps[0].isFailed).to.be(true);
    });

    it('supports events marking steps at each frame', () => {
      const { startScene, getPlayerJourneySummary } = createGame();
      const scene = startScene('Game');
      for (let i = 0; i < 600; i++) {
        markStepAsReached(scene, 'Level 1');
        markStepAsFailed(scene, 'Level 1');
        markStepAsCompleted(scene, 'Level 1');
        clock.tick(16);
      }
      expect(getPlayerJourneySummary().steps[1].reachedCount).to.be(1);
      expect(getPlayerJourneySummary().path).to.be('0 1 1f 1c');
    });

    it('follows a game which is not linear, like a racing game', () => {
      const { startScene, getPlayerJourneySummary } = createGame({
        sceneNames: ['Menu', 'Race'],
      });
      const race = (/** @type {string} */ track, /** @type {string} */ car) => {
        const menu = startScene('Menu');
        clock.tick(5000);
        recordEvent(menu, car, 'Car');
        markStepAsCompleted(menu, 'Menu');
        const scene = startScene('Race', (scene) =>
          markStepAsReached(scene, track, 'Track')
        );
        clock.tick(60000);
        return scene;
      };
      const desert = race('Desert', 'Red car');
      recordEventWithValue(desert, 'Lap time', 58.12345);
      markStepAsCompleted(desert, 'Desert', 'Track');
      const city = race('City', 'Red car');
      markStepAsFailed(city, 'City', 'Track');
      race('Desert', 'Blue car');

      const { steps, events, path, lastStepIndex, lastStepOutcome } =
        getPlayerJourneySummary();
      expect(
        steps.map(({ name, group, reachedCount, isCompleted, isFailed }) => [
          name,
          group,
          reachedCount,
          isCompleted,
          isFailed,
        ])
      ).to.eql([
        ['Menu', undefined, 3, true, undefined],
        ['Desert', 'Track', 2, true, undefined],
        ['City', 'Track', 1, undefined, true],
      ]);
      expect(events).to.eql([
        { name: 'Red car', group: 'Car', firstTime: 5, count: 2 },
        { name: 'Lap time', firstTime: 65, count: 1, lastValue: 58.123 },
        { name: 'Blue car', group: 'Car', firstTime: 135, count: 1 },
      ]);
      expect(path).to.be('0 e0 0c 1 e1 1c 0 e0 0c 2 2f 0 e2 0c 1');
      // The last race was left before its end.
      expect(lastStepIndex).to.be(1);
      expect(lastStepOutcome).to.be(undefined);
    });

    it('tells if the last step was completed or failed', () => {
      const { startScene, getPlayerJourneySummary } = createGame();
      const scene = startScene('Game');
      clock.tick(5000);
      markStepAsFailed(scene, 'Game');
      expect(getPlayerJourneySummary().lastStepOutcome).to.be('failed');
      markStepAsCompleted(scene, 'Game');
      expect(getPlayerJourneySummary().lastStepOutcome).to.be('completed');
      markStepAsReached(scene, 'Game');
      expect(getPlayerJourneySummary().lastStepOutcome).to.be(undefined);
    });

    it('distinguishes the steps with the same name in different groups', () => {
      const { startScene, getPlayerJourneySummary } = createGame();
      const scene = startScene('Game');
      markStepAsReached(scene, 'Easy', 'Desert');
      markStepAsReached(scene, 'Easy', 'City');
      expect(getPlayerJourneySummary().steps).to.have.length(3);
    });

    it('bounds the events and the path', () => {
      const { startScene, getPlayerJourneySummary } = createGame();
      const scene = startScene('Game');
      for (let i = 0; i < 1000; i++) recordEvent(scene, 'Coin');
      expect(getPlayerJourneySummary().path).to.be('0 e0');
      for (let i = 0; i < 1000; i++) recordEvent(scene, `Event ${i}`);
      recordEventWithValue(scene, 'Score', NaN);

      const { events, path } = getPlayerJourneySummary();
      expect(events).to.have.length(50);
      expect(events[0]).to.eql({ name: 'Coin', firstTime: 0, count: 1000 });
      expect(events[49]).to.eql({ name: 'other', firstTime: 0, count: 953 });
      expect(path.split(' ').length).to.be.lessThan(101);
    });

    it('bounds the names and the number of steps', () => {
      const { startScene, getPlayerJourneySummary, getLastStepName } =
        createGame();
      const scene = startScene('Game');
      markStepAsReached(scene, '');
      markStepAsReached(scene, '  \n ');
      markStepAsReached(scene, ` a\u0000b\n c ${'x'.repeat(10000)}`);
      markStepAsReached(scene, 'other');
      for (let i = 0; i < 1000; i++) {
        clock.tick(1000);
        markStepAsReached(scene, `Step ${i}`);
      }

      const { steps } = getPlayerJourneySummary();
      expect(steps).to.have.length(49);
      expect(steps[1].name).to.be(`a b c ${'x'.repeat(44)}`);
      expect(getLastStepName()).to.be('other');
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
          requests.push({
            url,
            body: JSON.parse(String(init && init.body)),
            keepalive: !!init && init.keepalive,
          });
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
      const platformInfo = createdGame.game.getPlatformInfo();
      createdGame.game.getPlatformInfo = () => ({
        ...platformInfo,
        ...settings.platform,
      });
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
      expect(hits[0].body.journey.path).to.be('0');

      clock.tick(1000);
      game.sendSessionHit();
      expect(hits).to.have.length(1);
      startScene('Game');
      game.sendSessionHit();
      expect(hits).to.have.length(2);
      expect(hits[1].body.journey.path).to.be('0 1');
    });

    it('sends a hit when Cordova pauses the app, before it can be killed', async () => {
      const gameId = 'fake-paused-game-id';
      const { startScene } = await startMeasuredGame({
        propertiesOverrides: { projectUuid: gameId },
      });
      // The games of the other tests also receive the events of the document.
      const getGameHits = () =>
        hits.filter((/** @type {any} */ { body }) => body.gameId === gameId);
      startScene('Menu');
      clock.tick(8000);
      document.dispatchEvent(new Event('pause'));
      expect(getGameHits()).to.have.length(1);
      expect(getGameHits()[0].body.duration).to.be(8);
      expect(getGameHits()[0].body.journey.path).to.be('0');

      clock.tick(60000);
      document.dispatchEvent(new Event('resume'));
      clock.tick(7000);
      document.dispatchEvent(new Event('pause'));
      expect(getGameHits()).to.have.length(2);
      expect(getGameHits()[1].body.duration).to.be(15);
    });

    it('sends a hit before the tab can be closed on iOS', async () => {
      const gameId = 'fake-blurred-game-id';
      const { startScene } = await startMeasuredGame({
        propertiesOverrides: { projectUuid: gameId },
        platform: { hasTouch: true },
      });
      startScene('Menu');
      window.dispatchEvent(new Event('blur'));
      expect(
        hits.filter((/** @type {any} */ { body }) => body.gameId === gameId)
      ).to.have.length(1);
    });

    it('sends the hits of an app with requests surviving to the app', async () => {
      const { game, startScene } = await startMeasuredGame({
        platform: { isCordova: true },
      });
      startScene('Menu');
      requests = [];
      game.sendSessionHit();

      expect(hits).to.have.length(0);
      expect(requests).to.have.length(1);
      expect(requests[0].url).to.be(
        'https://api.gdevelop-app.com/analytics/session-hit'
      );
      expect(requests[0].keepalive).to.be(true);
      expect(requests[0].body.journey.path).to.be('0');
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
      const { game, startScene, playerAnalytics } = await startMeasuredGame({
        propertiesOverrides: { areMetricsEnabled: false },
      });
      startScene('Menu');
      playerAnalytics.onPlayerInput();
      clock.tick(60000);
      startScene('Game');
      clock.tick(10000);
      game.enableMetrics(true);
      await waitForSession();
      clock.tick(6000);
      game.sendSessionHit();

      expect(hits).to.have.length(1);
      expect(hits[0].body.journey).to.eql({
        lastStepIndex: 0,
        hasPlayerInput: false,
        path: '0',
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
