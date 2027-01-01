// @ts-check

describe('gdjs.onlineData (cloud saves)', function () {
  this.timeout(15000);

  const gameId = 'cloud-saves-test-game';
  const playerId = 'fake-player-id';
  const storage = gdjs.evtTools.storage;
  const originalFetch = window.fetch;
  const originalProjectData = gdjs.projectData;

  /** @param {number} ageInDays */
  const makeToken = (ageInDays = 0, isExpiring = true) => {
    const issuedAt = Math.floor(Date.now() / 1000) - ageInDays * 24 * 3600;
    return `header.${btoa(
      JSON.stringify({
        sub: gameId,
        aud: playerId,
        iat: issuedAt,
        ...(isExpiring ? { exp: issuedAt + 30 * 24 * 3600 } : {}),
      })
    )}.signature`;
  };

  /** @typedef {{ kind: string, name: string, revision: number, updatedAt: number, deviceName: string, deviceRevisions: Record<string, number>, value: any }} CloudSave */
  /** @type {Map<string, CloudSave>} */
  let cloud;
  /** @type {{ method: string, path: string, url: URL, options: any, body: any }[]} */
  let requests;
  /** @type {(request: {method: string, path: string}) => null | 'offline' | 'lost-answer' | { status: number, body?: any } | Promise<any>} */
  let interceptRequest;
  /** @type {HTMLDivElement} */
  let domElementContainer;

  /** @param {number} status @param {any} body */
  const makeResponse = (status, body) =>
    new Response(JSON.stringify(body), { status });

  /** A server with the same rules as the real one. */
  const fakeFetch = async (urlString, options = {}) => {
    const url = new URL(urlString);
    const path = url.pathname.replace(`/play/game/${gameId}/`, '');
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    requests.push({ method, path, url, options, body });

    const intercepted = await interceptRequest({ method, path });
    if (intercepted === 'offline') throw new TypeError('Failed to fetch');
    if (intercepted && intercepted !== 'lost-answer')
      return makeResponse(intercepted.status, intercepted.body);

    if (path === 'player-save') {
      return makeResponse(
        200,
        [...cloud.values()].map(({ value, ...playerSave }) => playerSave)
      );
    }
    const saveId = decodeURIComponent(path.replace('player-save/', ''));
    const cloudSave = cloud.get(saveId);
    if (method === 'GET')
      return cloudSave ? makeResponse(200, cloudSave) : makeResponse(404, {});
    if (method === 'DELETE') {
      cloud.delete(saveId);
      return makeResponse(200, {});
    }
    if (cloudSave && cloudSave.revision !== body.baseRevision) {
      return makeResponse(409, {
        code: 'player-save/newer-revision',
        playerSave: cloudSave,
      });
    }
    setCloudSave(saveId, body.value, body.deviceName, body.deviceId);
    if (intercepted === 'lost-answer') throw new TypeError('Failed to fetch');
    return makeResponse(200, { ...cloud.get(saveId), value: undefined });
  };

  const setCloudSave = (
    saveId,
    value,
    deviceName = 'Other device',
    deviceId = 'other-device-id'
  ) => {
    const cloudSave = cloud.get(saveId);
    const [kind, name] = saveId.split(':');
    // Revisions only grow: they don't start at 1 and are not consecutive.
    const revision = cloudSave
      ? cloudSave.revision + 7
      : Math.floor(Date.now() / 1000);
    cloud.set(saveId, {
      kind,
      name,
      revision,
      updatedAt: Date.now(),
      deviceName,
      deviceRevisions: {
        ...(cloudSave ? cloudSave.deviceRevisions : {}),
        [deviceId]: revision,
      },
      value,
    });
  };
  const getCloudRevision = () => {
    const cloudSave = cloud.get('storage:storage');
    return cloudSave ? cloudSave.revision : 0;
  };

  const makeStorageValue = (coins) => ({ Save: { Coins: { value: coins } } });
  const getCloudStorage = () => {
    const cloudSave = cloud.get('storage:storage');
    return cloudSave ? cloudSave.value : null;
  };
  const writeCoins = (coins, storageName = 'Save') =>
    storage.writeNumberInJSONFile(storageName, 'Coins', coins);
  const readCoins = (storageName = 'Save') => {
    const variable = new gdjs.Variable();
    storage.readNumberFromJSONFile(storageName, 'Coins', null, variable);
    return variable.getAsNumber();
  };
  const getRequests = (method) =>
    requests.filter((request) => request.method === method);

  const makeScene = (name) => ({
    layers: [],
    r: 0,
    v: 0,
    b: 0,
    mangledName: name,
    name,
    stopSoundsOnStartup: false,
    title: '',
    renderer3DWorldScale: 100,
    behaviorsSharedData: [],
    objects: [],
    instances: [],
    variables: [],
    usedResources: [],
    resourcesPreloading: 'at-startup',
    uiSettings: {},
  });

  const makeGame = ({ properties = {}, options = {} } = {}) => {
    const projectData = gdjs.createProjectData({
      layouts: /** @type {any} */ ([makeScene('Menu'), makeScene('Level')]),
      propertiesOverrides: {
        projectUuid: gameId,
        areMetricsEnabled: false,
        areCloudSavesEnabled: true,
        ...properties,
      },
    });
    projectData.firstLayout = 'Menu';
    projectData.variables = /** @type {any} */ ([
      { name: 'Coins', type: 'number', value: 0 },
    ]);
    gdjs.projectData = projectData;
    const runtimeGame = new gdjs.RuntimeGame(projectData, options);
    runtimeGame.getRenderer().getDomElementContainer = () =>
      domElementContainer;
    return runtimeGame;
  };

  const stepGame = (runtimeGame) => {
    const scene = runtimeGame.getSceneStack().getCurrentScene();
    if (!scene) throw new Error('No scene');
    scene.renderAndStep(16);
  };

  const getSceneName = (runtimeGame) => {
    const scene = runtimeGame.getSceneStack().getCurrentScene();
    return scene ? scene.getName() : null;
  };
  const goToLevel = async (runtimeGame) => {
    runtimeGame.getSceneStack().replace('Level');
    await waitUntil(() => getSceneName(runtimeGame) === 'Level');
  };

  /** Load the game and display its first scene. */
  const startGame = async (settings) => {
    const runtimeGame = makeGame(settings);
    await runtimeGame.loadFirstAssetsAndStartBackgroundLoading('Menu');
    runtimeGame.getSceneStack().push('Menu');
    return runtimeGame;
  };

  const logIn = (userToken = makeToken(), userId = playerId) =>
    gdjs.playerAuthentication.login({
      runtimeScene: new gdjs.RuntimeScene(makeGame()),
      userId,
      username: 'Player',
      userToken,
    });
  const logOut = () =>
    gdjs.playerAuthentication.logout(new gdjs.RuntimeScene(makeGame()));

  const synchronize = () => gdjs.onlineData.synchronizeCloudSaves().promise;
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitUntil = async (isDone) => {
    const startTime = Date.now();
    while (!isDone()) {
      if (Date.now() - startTime > 5000) throw new Error('Waited too long.');
      await delay(5);
    }
  };
  const getDialog = () =>
    /** @type {HTMLElement | null} */ (
      domElementContainer.querySelector('[role=dialog]')
    );
  /** @param {'device' | 'cloud'} choice */
  const chooseInDialog = async (choice) => {
    await waitUntil(getDialog);
    // Inputs are ignored at first.
    await delay(750);
    const button = domElementContainer.querySelector(
      `#cloud-save-dialog-${choice}-button`
    );
    if (!button) throw new Error('No button');
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await waitUntil(() => !getDialog());
  };

  /** The device and the cloud have the same save, with 1 coin. */
  const startSynchronizedGame = async (settings) => {
    writeCoins(1);
    const runtimeGame = await startGame(settings);
    await synchronize();
    expect(getCloudStorage()).to.eql(makeStorageValue(1));
    requests = [];
    return runtimeGame;
  };

  const clearDevice = async () => {
    for (const name of ['Save', 'Settings', 'Other', 'Big']) {
      storage.unloadJSONFile(name);
    }
    for (const key of Object.keys(localStorage)) {
      if (key.includes(gameId) || key === 'GDJS_Save')
        localStorage.removeItem(key);
    }
    for (const { name } of await gdjs.saveState.getStoredSaves()) {
      await gdjs.indexedDb.deleteFromIndexedDB(
        gdjs.saveState.getIndexedDbDatabaseName(),
        gdjs.saveState.getIndexedDbObjectStore(),
        gdjs.saveState.getIndexedDbStorageKey(name)
      );
    }
  };

  beforeEach(async () => {
    cloud = new Map();
    requests = [];
    interceptRequest = () => null;
    domElementContainer = document.createElement('div');
    document.body.appendChild(domElementContainer);
    window.fetch = /** @type {any} */ (fakeFetch);
    makeGame();
    await clearDevice();
    logIn();
  });

  afterEach(async () => {
    interceptRequest = () => 'offline';
    gdjs.onlineData.enableAutomaticRestart(true);
    // Stop the synchronization of the game.
    const runtimeGame = await startGame({
      properties: { areCloudSavesEnabled: false },
    });
    // Reset the conditions which are true during one frame.
    stepGame(runtimeGame);
    logOut();
    makeGame();
    await clearDevice();
    domElementContainer.remove();
    window.fetch = originalFetch;
    gdjs.projectData = originalProjectData;
  });

  describe('when the game starts', () => {
    it('does nothing if cloud saves are not enabled', async () => {
      writeCoins(1);
      await startGame({ properties: { areCloudSavesEnabled: false } });

      expect(requests).to.eql([]);
      expect(gdjs.onlineData.areCloudSavesSynchronized()).to.be(false);
    });

    it('does nothing if the player is not logged in', async () => {
      logOut();
      writeCoins(1);
      await startGame();

      expect(requests).to.eql([]);
      expect(readCoins()).to.be(1);
      expect(gdjs.onlineData.areCloudSavesSynchronized()).to.be(false);
    });

    it('sends the save of the device if there is none in the cloud', async () => {
      writeCoins(12);
      await startGame();
      await synchronize();

      expect(getCloudStorage()).to.eql(makeStorageValue(12));
      expect(getRequests('PUT').length).to.be(1);
      const { url, options, body } = getRequests('PUT')[0];
      expect(url.origin + url.pathname).to.be(
        `https://api.gdevelop.io/play/game/${gameId}/player-save/storage%3Astorage`
      );
      expect(url.searchParams.get('playerId')).to.be(playerId);
      expect(url.searchParams.get('isPreview')).to.be(null);
      expect(options.headers.Authorization).to.contain('player-game-token ');
      expect(body.baseRevision).to.be(0);
      expect(body.deviceName.length).to.be.within(1, 50);
      expect(gdjs.onlineData.areCloudSavesSynchronized()).to.be(true);
    });

    it('sends nothing if there is nothing to save', async () => {
      // Reading a storage creates it.
      readCoins();
      await startGame();
      await synchronize();

      expect(getRequests('PUT')).to.eql([]);
      expect(gdjs.onlineData.areCloudSavesSynchronized()).to.be(true);
    });

    it('does nothing if neither the device nor the cloud changed', async () => {
      await startSynchronizedGame();
      await startGame();
      await synchronize();

      expect(requests.map(({ method, path }) => [method, path])).to.eql([
        ['GET', 'player-save'],
        ['GET', 'player-save'],
      ]);
    });

    it('takes the save of the cloud on a new device, before the first scene', async () => {
      setCloudSave('storage:storage', makeStorageValue(7));
      const runtimeGame = await startGame();

      expect(readCoins()).to.be(7);
      expect(getDialog()).to.be(null);
      expect(gdjs.onlineData.isCloudSaveJustLoaded()).to.be(true);
      stepGame(runtimeGame);
      expect(gdjs.onlineData.isCloudSaveJustLoaded()).to.be(false);
    });

    it('takes the save of the cloud if only the cloud changed', async () => {
      await startSynchronizedGame();
      setCloudSave('storage:storage', makeStorageValue(2));
      await startGame();

      expect(readCoins()).to.be(2);
      expect(getDialog()).to.be(null);
      expect(getRequests('PUT')).to.eql([]);
    });

    it('sends the save of the device if only the device changed', async () => {
      await startSynchronizedGame();
      // The game was closed before sending it.
      writeCoins(3);
      const revision = getCloudRevision();
      await startGame();
      await synchronize();

      expect(getCloudStorage()).to.eql(makeStorageValue(3));
      expect(getRequests('PUT')[0].body.baseRevision).to.be(revision);
    });

    it('asks nothing if the device and the cloud are the same', async () => {
      writeCoins(5);
      setCloudSave('storage:storage', makeStorageValue(5));
      await startGame();

      expect(getDialog()).to.be(null);
      await synchronize();
      expect(getRequests('PUT')).to.eql([]);
    });

    it('asks the player if both changed, and can continue from the cloud', async () => {
      await startSynchronizedGame();
      writeCoins(3);
      setCloudSave('storage:storage', makeStorageValue(2), 'Android (Chrome)');

      let hasStarted = false;
      const startPromise = startGame().then((runtimeGame) => {
        hasStarted = true;
        return runtimeGame;
      });
      await waitUntil(getDialog);
      // The time to choose is not limited.
      await delay(3200);
      expect(hasStarted).to.be(false);
      const dialog = getDialog();
      if (!dialog) throw new Error('No dialog');
      expect(dialog.textContent).to.contain('Continue from this device');
      expect(dialog.textContent).to.contain('Continue from the cloud');
      expect(dialog.textContent).to.contain('Android (Chrome)');
      expect(dialog.getAttribute('aria-modal')).to.be('true');

      await chooseInDialog('cloud');
      await startPromise;
      expect(readCoins()).to.be(2);
      await synchronize();
      expect(getRequests('PUT')).to.eql([]);
      expect(getCloudStorage()).to.eql(makeStorageValue(2));
    });

    it('asks the player if both changed, and can continue from the device', async () => {
      await startSynchronizedGame();
      writeCoins(3);
      setCloudSave('storage:storage', makeStorageValue(2));

      const revision = getCloudRevision();

      const startPromise = startGame();
      await chooseInDialog('device');
      await startPromise;
      await synchronize();
      expect(readCoins()).to.be(3);
      expect(getCloudStorage()).to.eql(makeStorageValue(3));
      expect(getRequests('PUT')[0].body.baseRevision).to.be(revision);
    });

    it('never deletes the save of the device if it is missing in the cloud', async () => {
      await startSynchronizedGame();
      cloud.clear();
      await startGame();
      await synchronize();

      expect(readCoins()).to.be(1);
      expect(getCloudStorage()).to.eql(makeStorageValue(1));
    });

    it('asks the player if the data was stored without the id of the game', async () => {
      localStorage.setItem(
        'GDJS_Save',
        JSON.stringify({ Coins: { value: 9 } })
      );
      setCloudSave('storage:storage', makeStorageValue(2));

      const startPromise = startGame();
      await chooseInDialog('device');
      await startPromise;
      await synchronize();
      expect(getCloudStorage()).to.eql(makeStorageValue(9));
    });

    it('asks another player instead of replacing their cloud save', async () => {
      await startSynchronizedGame();
      logIn(makeToken(), 'other-player-id');

      const startPromise = startGame();
      setCloudSave('storage:storage', makeStorageValue(50));
      await chooseInDialog('cloud');
      await startPromise;
      expect(readCoins()).to.be(50);
    });
  });

  describe('network', () => {
    it('starts offline, and sends the save once online', async () => {
      interceptRequest = () => 'offline';
      writeCoins(4);
      const startTime = Date.now();
      await startGame();

      expect(Date.now() - startTime).to.be.lessThan(1500);
      expect(readCoins()).to.be(4);
      expect(gdjs.onlineData.hasLastCloudSavesSynchronizationFailed()).to.be(
        true
      );
      expect(gdjs.onlineData.areCloudSavesSynchronized()).to.be(false);

      interceptRequest = () => null;
      window.dispatchEvent(new Event('online'));
      await waitUntil(() => getCloudStorage());
      await waitUntil(gdjs.onlineData.areCloudSavesSynchronized);
      expect(gdjs.onlineData.hasLastCloudSavesSynchronizationFailed()).to.be(
        false
      );
    });

    it('does not restart a game started offline if only the cloud changed', async () => {
      await startSynchronizedGame();
      interceptRequest = () => 'offline';
      setCloudSave('storage:storage', makeStorageValue(2));
      await startGame();
      interceptRequest = () => null;
      window.dispatchEvent(new Event('online'));
      await delay(1300);

      expect(requests.length).to.be.greaterThan(2);
      expect(readCoins()).to.be(1);
      await startGame();
      expect(readCoins()).to.be(2);
    });

    it('starts after 3 seconds with a slow network, then restarts with the cloud save', async () => {
      setCloudSave('storage:storage', makeStorageValue(8));
      interceptRequest = async () => {
        await delay(1800);
        return null;
      };
      const startTime = Date.now();
      const runtimeGame = await startGame();
      expect(Date.now() - startTime).to.be.within(2900, 3500);
      expect(readCoins()).to.be(0);
      runtimeGame.getVariables().get('Coins').setNumber(100);
      await goToLevel(runtimeGame);

      await waitUntil(gdjs.onlineData.isCloudSaveJustLoaded);
      expect(readCoins()).to.be(8);
      expect(getSceneName(runtimeGame)).to.be('Menu');
      expect(runtimeGame.getVariables().get('Coins').getAsNumber()).to.be(0);
    });

    describe('after a send without answer', () => {
      /** Send the coins, without receiving the answer. */
      const sendWithoutAnswer = async (coins, { isAccepted }) => {
        writeCoins(coins);
        interceptRequest = ({ method }) =>
          method !== 'PUT' ? null : isAccepted ? 'lost-answer' : 'offline';
        // Like when the game is closed.
        window.dispatchEvent(new Event('pagehide'));
        await delay(30);
        interceptRequest = () => null;
      };

      it('continues from it', async () => {
        await startSynchronizedGame();
        await sendWithoutAnswer(2, { isAccepted: true });
        expect(getCloudStorage()).to.eql(makeStorageValue(2));

        writeCoins(3);
        await startGame();
        await synchronize();
        expect(getDialog()).to.be(null);
        expect(getCloudStorage()).to.eql(makeStorageValue(3));
      });

      it('takes the cloud save of a device which continued from it', async () => {
        await startSynchronizedGame();
        await sendWithoutAnswer(2, { isAccepted: true });
        for (let coins = 3; coins < 6; coins++)
          setCloudSave('storage:storage', makeStorageValue(coins));
        await startGame();
        expect(getDialog()).to.be(null);
        expect(readCoins()).to.be(5);
      });

      it('does so for the first send of a device', async () => {
        await startGame();
        await synchronize();
        await sendWithoutAnswer(2, { isAccepted: true });
        setCloudSave('storage:storage', makeStorageValue(3));
        await startGame();
        expect(getDialog()).to.be(null);
        expect(readCoins()).to.be(3);
      });

      it('asks the player if it was not accepted', async () => {
        await startSynchronizedGame();
        await sendWithoutAnswer(2, { isAccepted: false });
        setCloudSave('storage:storage', makeStorageValue(3));
        const startPromise = startGame();
        await chooseInDialog('device');
        await startPromise;
        expect(readCoins()).to.be(2);
      });

      it('asks the player if the device changed again after it', async () => {
        await startSynchronizedGame();
        await sendWithoutAnswer(2, { isAccepted: true });
        writeCoins(10);
        setCloudSave('storage:storage', makeStorageValue(3));
        const startPromise = startGame();
        await chooseInDialog('device');
        await startPromise;
        await synchronize();
        expect(getCloudStorage()).to.eql(makeStorageValue(10));
      });

      it('knows which one was accepted after two answers lost in a row', async () => {
        // The last one was accepted.
        await startSynchronizedGame();
        await sendWithoutAnswer(2, { isAccepted: false });
        await sendWithoutAnswer(3, { isAccepted: true });
        setCloudSave('storage:storage', makeStorageValue(4));
        await startGame();
        expect(getDialog()).to.be(null);
        expect(readCoins()).to.be(4);

        // The first one was accepted: what was done after it is only here.
        await sendWithoutAnswer(5, { isAccepted: true });
        await sendWithoutAnswer(6, { isAccepted: false });
        setCloudSave('storage:storage', makeStorageValue(7));
        const startPromise = startGame();
        await chooseInDialog('cloud');
        await startPromise;
        expect(readCoins()).to.be(7);
      });
    });
  });

  describe('while playing', () => {
    /** @type {sinon.SinonFakeTimers | null} */
    let clock = null;
    afterEach(() => {
      if (clock) clock.restore();
      clock = null;
    });
    /** Promises and requests are not driven by the fake clock. */
    const letRequestsFinish = async () => {
      for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve(null);
          channel.port2.postMessage(null);
        });
      }
    };

    it('sends the changes 10 seconds after the last one, at most every 30 seconds', async () => {
      await startSynchronizedGame();
      clock = sinon.useFakeTimers({
        now: Date.now() + 60 * 1000,
        toFake: ['setTimeout', 'clearTimeout', 'Date'],
      });
      writeCoins(2);
      clock.tick(8000);
      // Only reading is not a change.
      readCoins();
      writeCoins(3);
      clock.tick(9900);
      await letRequestsFinish();
      expect(getRequests('PUT').length).to.be(0);
      clock.tick(200);
      await letRequestsFinish();
      expect(getRequests('PUT').length).to.be(1);
      expect(getCloudStorage()).to.eql(makeStorageValue(3));

      // A game saving all the time.
      for (let coins = 4; coins < 4 + 29; coins++) {
        writeCoins(coins);
        clock.tick(1000);
      }
      await letRequestsFinish();
      expect(getRequests('PUT').length).to.be(1);
      writeCoins(100);
      clock.tick(1100);
      await letRequestsFinish();
      expect(getRequests('PUT').length).to.be(2);
      expect(getCloudStorage()).to.eql(makeStorageValue(100));
    });

    it('asks the player if the cloud changed, pausing the game, and restarts it with the cloud save', async () => {
      const runtimeGame = await startSynchronizedGame();
      await goToLevel(runtimeGame);
      runtimeGame.getVariables().get('Coins').setNumber(3);
      // An object loaded in memory must not replace the cloud save later.
      storage.loadJSONFileFromStorage('Save');
      writeCoins(3);
      storage.unloadJSONFile('Save');
      storage.loadJSONFileFromStorage('Save');
      const revision = getCloudRevision();
      setCloudSave('storage:storage', makeStorageValue(2));
      interceptRequest = ({ method, path }) =>
        // Like if the cloud changed just after the list was sent: this is only
        // known with the conflict (409) of the write.
        method === 'GET' && path === 'player-save'
          ? {
              status: 200,
              body: [{ kind: 'storage', name: 'storage', revision }],
            }
          : null;
      synchronize();
      await waitUntil(getDialog);
      expect(runtimeGame.isPaused()).to.be(true);
      await chooseInDialog('cloud');
      await waitUntil(gdjs.onlineData.isCloudSaveJustLoaded);

      expect(runtimeGame.isPaused()).to.be(false);
      expect(getSceneName(runtimeGame)).to.be('Menu');
      expect(runtimeGame.getVariables().get('Coins').getAsNumber()).to.be(0);
      expect(readCoins()).to.be(2);
      storage.unloadJSONFile('Save');
      expect(readCoins()).to.be(2);
      expect(getCloudStorage()).to.eql(makeStorageValue(2));
    });

    it('does not restart if the player continues from the device, or if disabled', async () => {
      const runtimeGame = await startSynchronizedGame();
      await goToLevel(runtimeGame);
      const level = runtimeGame.getSceneStack().getCurrentScene();
      writeCoins(3);
      setCloudSave('storage:storage', makeStorageValue(2));
      let synchronizedPromise = synchronize();
      await chooseInDialog('device');
      await synchronizedPromise;
      expect(runtimeGame.getSceneStack().getCurrentScene()).to.be(level);
      expect(getCloudStorage()).to.eql(makeStorageValue(3));

      gdjs.onlineData.enableAutomaticRestart(false);
      writeCoins(4);
      setCloudSave('storage:storage', makeStorageValue(20));
      synchronizedPromise = synchronize();
      await chooseInDialog('cloud');
      await synchronizedPromise;
      expect(runtimeGame.getSceneStack().getCurrentScene()).to.be(level);
      expect(gdjs.onlineData.isCloudSaveJustLoaded()).to.be(true);
      expect(readCoins()).to.be(20);
    });

    it('ignores the inputs just after the dialog appears, and keeps the focus in it', async () => {
      await startSynchronizedGame();
      writeCoins(3);
      setCloudSave('storage:storage', makeStorageValue(2));
      const synchronizedPromise = synchronize();
      await waitUntil(getDialog);
      const cloudButton = /** @type {HTMLButtonElement} */ (
        domElementContainer.querySelector('#cloud-save-dialog-cloud-button')
      );
      const deviceButton = /** @type {HTMLButtonElement} */ (
        domElementContainer.querySelector('#cloud-save-dialog-device-button')
      );
      cloudButton.click();
      expect(getDialog()).not.to.be(null);

      const dialog = /** @type {HTMLElement} */ (getDialog());
      expect(document.activeElement).to.be(dialog);
      const pressTab = () =>
        /** @type {HTMLElement} */ (document.activeElement).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })
        );
      pressTab();
      expect(document.activeElement).to.be(deviceButton);
      pressTab();
      expect(document.activeElement).to.be(cloudButton);
      pressTab();
      expect(document.activeElement).to.be(deviceButton);

      await chooseInDialog('device');
      await synchronizedPromise;
    });

    it('synchronizes when the player logs in', async () => {
      logOut();
      setCloudSave('storage:storage', makeStorageValue(6));
      await startGame();
      expect(requests).to.eql([]);
      logIn();
      await waitUntil(gdjs.onlineData.isCloudSaveJustLoaded);
      expect(readCoins()).to.be(6);
    });

    it('sends the changes at once when the game is hidden, if they are small enough', async () => {
      await startSynchronizedGame();
      writeCoins(2);
      window.dispatchEvent(new Event('pagehide'));
      // Several events are received.
      window.dispatchEvent(new Event('pagehide'));
      // Cordova event.
      document.dispatchEvent(new Event('pause'));
      expect(getRequests('PUT').length).to.be(1);
      expect(getRequests('PUT')[0].options.keepalive).to.be(true);
      await waitUntil(() => getCloudStorage().Save.Coins.value === 2);
      await delay(20);

      storage.writeStringInJSONFile('Big', 'Text', 'é'.repeat(31 * 1024));
      window.dispatchEvent(new Event('pagehide'));
      expect(getRequests('PUT').length).to.be(2);
      expect(getRequests('PUT')[1].options.keepalive).to.be(false);
      await delay(20);
      expect(Object.keys(getCloudStorage())).to.eql(['Big', 'Save']);
    });
  });

  it('sends all the storages in one save, without the ones kept on the device', async () => {
    writeCoins(1);
    writeCoins(2, 'Other');
    writeCoins(3, 'Settings');
    const properties = { deviceOnlyStorageNames: 'Graphics, Settings' };
    await startGame({ properties });
    await synchronize();
    expect(getRequests('PUT').length).to.be(1);
    expect(getCloudStorage()).to.eql({
      Other: { Coins: { value: 2 } },
      Save: { Coins: { value: 1 } },
    });

    // A storage removed on another device, and settings sent by an old version.
    setCloudSave('storage:storage', {
      ...makeStorageValue(5),
      Settings: { Coins: { value: 50 } },
    });
    await startGame({ properties });
    expect(readCoins()).to.be(5);
    expect(readCoins('Other')).to.be(0);
    expect(readCoins('Settings')).to.be(3);
  });

  it('does not synchronize the storages shared with other games', async () => {
    writeCoins(1);
    setCloudSave('storage:storage', makeStorageValue(5));
    await startGame({ properties: { isStorageSharedWithOtherGames: true } });
    await synchronize();
    expect(getRequests('PUT')).to.eql([]);
    expect(readCoins()).to.be(1);
    localStorage.removeItem('GDJS_Save');
  });

  it('uses another data space and the development environment for previews', async () => {
    writeCoins(1);
    await startGame({
      options: {
        isPreview: true,
        environment: 'dev',
        playerId,
        playerToken: makeToken(),
      },
    });
    await synchronize();
    expect(requests.length).to.be.greaterThan(1);
    for (const { url } of requests) {
      expect(url.origin).to.be('https://api-dev.gdevelop.io');
      expect(url.searchParams.get('isPreview')).to.be('true');
    }
  });

  describe('refused requests', () => {
    for (const { status, code } of [
      { status: 400, code: 'player-save/too-large' },
      { status: 403, code: 'player-save/too-many' },
      { status: 403, code: 'player-save/storage-full' },
    ]) {
      it(`stops sending a save after ${code}`, async () => {
        interceptRequest = ({ method }) =>
          method === 'PUT' ? { status, body: { code } } : null;
        writeCoins(1);
        await startGame();
        await synchronize();
        expect(getRequests('PUT').length).to.be(1);
        expect(gdjs.onlineData.isCloudSavesLimitReached()).to.be(true);
        expect(gdjs.onlineData.areCloudSavesSynchronized()).to.be(false);

        writeCoins(2);
        await synchronize();
        window.dispatchEvent(new Event('pagehide'));
        expect(getRequests('PUT').length).to.be(1);
        expect(readCoins()).to.be(2);
      });
    }

    it('logs out the player if the token is revoked, and the game continues', async () => {
      interceptRequest = () => ({
        status: 401,
        body: { code: 'player-token/revoked' },
      });
      writeCoins(1);
      await startGame();
      expect(gdjs.playerAuthentication.isAuthenticated()).to.be(false);
      expect(readCoins()).to.be(1);
    });

    it('logs out the player if the token is expired, even if the answer can not be read', async () => {
      logIn(makeToken(31));
      interceptRequest = () => 'offline';
      writeCoins(1);
      await startGame();
      expect(gdjs.playerAuthentication.isAuthenticated()).to.be(false);
      expect(readCoins()).to.be(1);
    });

    it('sends nothing with a token which does not expire', async () => {
      logIn(makeToken(0, false));
      writeCoins(1);
      await startGame();
      expect(requests).to.eql([]);
      expect(gdjs.playerAuthentication.isAuthenticated()).to.be(true);
      expect(gdjs.onlineData.areCloudSavesSynchronized()).to.be(false);
    });
  });

  describe('Save States', () => {
    const saveGame = (runtimeGame, name) =>
      gdjs.saveState.createGameSaveStateInStorage(
        runtimeGame.getSceneStack().getCurrentScene(),
        name,
        ''
      ).promise;
    const getSaveTimes = async () =>
      (await gdjs.saveState.getStoredSaves()).map(({ name, storedSave }) => [
        name,
        storedSave.metadata.updatedAt,
      ]);

    it('sends each slot, and its deletion', async () => {
      const runtimeGame = await startGame();
      await saveGame(runtimeGame, 'Slot 1');
      await saveGame(runtimeGame, 'Slot 2');
      await synchronize();
      expect([...cloud.keys()].sort()).to.eql([
        'save-state:Slot 1',
        'save-state:Slot 2',
      ]);
      expect(cloud.get('save-state:Slot 1')?.value.metadata.name).to.be(
        'Slot 1'
      );

      const scene = runtimeGame.getSceneStack().getCurrentScene();
      if (!scene) throw new Error('No scene');
      await gdjs.saveState.deleteSaveFromStorage(scene, 'Slot 1').promise;
      await synchronize();
      expect([...cloud.keys()]).to.eql(['save-state:Slot 2']);
      await startGame();
      expect((await getSaveTimes()).length).to.be(1);
    });

    it('takes the slots of the cloud, and asks once for all the saves changed on both sides', async () => {
      const runtimeGame = await startGame();
      await saveGame(runtimeGame, 'Slot 1');
      await saveGame(runtimeGame, 'Slot 2');
      writeCoins(1);
      await synchronize();
      const makeNewerValue = (name) => {
        const value = JSON.parse(
          JSON.stringify(cloud.get(`save-state:${name}`)?.value)
        );
        value.metadata.updatedAt = 42;
        return value;
      };
      setCloudSave('save-state:Slot 1', makeNewerValue('Slot 1'));
      setCloudSave('save-state:Slot 2', makeNewerValue('Slot 2'));
      await saveGame(runtimeGame, 'Slot 2');
      setCloudSave('storage:storage', makeStorageValue(2), 'Last device');
      writeCoins(3);

      const startPromise = startGame();
      await waitUntil(getDialog);
      expect(getDialog()?.textContent).to.contain('Last device');
      await chooseInDialog('cloud');
      await startPromise;
      expect(readCoins()).to.be(2);
      expect(await getSaveTimes()).to.eql([
        ['Slot 1', 42],
        ['Slot 2', 42],
      ]);
    });

    it('asks once if several saves are refused as the cloud changed', async () => {
      const runtimeGame = await startGame();
      await saveGame(runtimeGame, 'Slot 1');
      writeCoins(1);
      await synchronize();
      const playerSaves = [...cloud.values()].map((cloudSave) => ({
        ...cloudSave,
        value: undefined,
      }));
      setCloudSave('save-state:Slot 1', {
        ...cloud.get('save-state:Slot 1')?.value,
        formatVersion: 1,
        metadata: { name: 'Slot 1', savedAt: 1, updatedAt: 1 },
      });
      setCloudSave('storage:storage', makeStorageValue(2));
      await saveGame(runtimeGame, 'Slot 1');
      writeCoins(3);
      // The cloud changed just after the list was sent.
      interceptRequest = ({ path }) =>
        path === 'player-save' ? { status: 200, body: playerSaves } : null;
      const synchronizedPromise = synchronize();
      await chooseInDialog('device');
      await synchronizedPromise;
      expect(getCloudStorage()).to.eql(makeStorageValue(3));
      expect(
        cloud.get('save-state:Slot 1')?.value.metadata.updatedAt
      ).to.be.greaterThan(1);
      expect(gdjs.onlineData.areCloudSavesSynchronized()).to.be(true);
    });

    it('sends a slot at once when the game is hidden', async () => {
      const runtimeGame = await startGame();
      await synchronize();
      await saveGame(runtimeGame, 'Slot 1');
      requests = [];
      window.dispatchEvent(new Event('pagehide'));
      expect(requests.map(({ path }) => path)).to.eql([
        'player-save/save-state%3ASlot%201',
      ]);
      await waitUntil(() => cloud.size === 1);
    });
  });
});
