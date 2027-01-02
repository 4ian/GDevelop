// @ts-check

describe('gdjs.playerAuthentication', () => {
  const delay = () => new Promise((resolve) => setTimeout(resolve, 0));

  describe('preview in the GDevelop mobile app', () => {
    const originalFetch = window.fetch;
    const originalWebSocket = window.WebSocket;
    const originalProjectData = gdjs.projectData;
    /** @type {any} */
    let webSocket = null;
    /** @type {gdjs.RuntimeScene} */
    let runtimeScene;
    /** @type {string[]} */
    let openedUrls = [];
    let closeCount = 0;
    /** @type {HTMLDivElement} */
    let domElementContainer;

    beforeEach(() => {
      openedUrls = [];
      closeCount = 0;
      webSocket = null;

      /** @type {any} */
      const anyWindow = window;
      anyWindow.fetch = () => Promise.resolve({ status: 200 });
      anyWindow.WebSocket = function (url) {
        /** @type {any} */
        const fakeWebSocket = this;
        fakeWebSocket.url = url;
        fakeWebSocket.sentMessages = [];
        fakeWebSocket.send = (message) =>
          fakeWebSocket.sentMessages.push(JSON.parse(message));
        fakeWebSocket.close = () => {
          if (fakeWebSocket.onclose) fakeWebSocket.onclose();
        };
        webSocket = fakeWebSocket;
      };

      const projectData = gdjs.createProjectData({
        propertiesOverrides: { projectUuid: 'fake-game-id' },
      });
      gdjs.projectData = projectData;
      const runtimeGame = new gdjs.RuntimeGame(projectData, {
        isPreview: true,
        allowAuthenticationUsingIframeForPreview: true,
      });
      domElementContainer = document.createElement('div');
      runtimeGame.getRenderer().getDomElementContainer = () =>
        domElementContainer;
      /** @type {any} */
      const debuggerClient = {
        sendOpenPlayerAuthenticationWindow: (url) => openedUrls.push(url),
        sendClosePlayerAuthenticationWindow: () => closeCount++,
      };
      runtimeGame._debuggerClient = debuggerClient;
      runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    });

    afterEach(() => {
      gdjs.playerAuthentication.logout(runtimeScene);
      window.fetch = originalFetch;
      window.WebSocket = originalWebSocket;
      gdjs.projectData = originalProjectData;
    });

    it('asks the editor to open the authentication window, and logs in the player from the websocket', async () => {
      const task =
        gdjs.playerAuthentication.openAuthenticationWindow(runtimeScene);
      await delay();

      expect(webSocket.url).to.be(
        'wss://api-ws.gdevelop.io/play?gameId=fake-game-id&connectionType=login'
      );
      webSocket.onopen();
      expect(webSocket.sentMessages).to.eql([{ action: 'getConnectionId' }]);
      expect(openedUrls).to.eql([]);

      webSocket.onmessage({
        data: JSON.stringify({
          type: 'connectionId',
          data: { connectionId: 'fake-connection-id' },
        }),
      });
      expect(openedUrls).to.eql([
        'https://gd.games/auth?gameId=fake-game-id&connectionId=fake-connection-id&allowLoginProviders=true&disableGuestLogin=false',
      ]);
      expect(closeCount).to.be(0);
      expect(gdjs.playerAuthentication.isAuthenticated()).to.be(false);

      webSocket.onmessage({
        data: JSON.stringify({
          type: 'authenticationResult',
          data: {
            userId: 'fake-user-id',
            username: 'fake-username',
            token: 'fake-token',
          },
        }),
      });
      await delay();

      expect(closeCount).to.be(1);
      expect(gdjs.playerAuthentication.isAuthenticated()).to.be(true);
      expect(gdjs.playerAuthentication.getUsername()).to.be('fake-username');
      expect(gdjs.playerAuthentication.getUserToken()).to.be('fake-token');
      expect(task.update()).to.be(true);
    });

    it('does not open the authentication window if the login is dismissed while the game is checked', async () => {
      /** @type {any} */
      const anyWindow = window;
      let resolveFetch = (response) => {};
      anyWindow.fetch = () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        });

      const task =
        gdjs.playerAuthentication.openAuthenticationWindow(runtimeScene);
      const closeImage = domElementContainer.querySelector(
        '#authentication-frame-container img'
      );
      if (!closeImage) throw new Error('Close button not found.');
      closeImage.dispatchEvent(new Event('click', { bubbles: true }));
      resolveFetch({ status: 200 });
      await delay();

      expect(webSocket).to.be(null);
      expect(openedUrls).to.eql([]);
      expect(task.update()).to.be(true);
    });

    it('does not let a touch on the banner be followed by a click', async () => {
      gdjs.playerAuthentication.displayAuthenticationBanner(runtimeScene);
      const loginText = domElementContainer.querySelector('#changeAccountText');
      if (!loginText) throw new Error('Banner text not found.');

      const touchStartEvent = new Event('touchstart', {
        bubbles: true,
        cancelable: true,
      });
      loginText.dispatchEvent(touchStartEvent);
      await delay();

      expect(touchStartEvent.defaultPrevented).to.be(true);
      expect(gdjs.playerAuthentication.isAuthenticationWindowOpen()).to.be(
        true
      );
    });

    it('asks the editor to close the authentication window when the player dismisses the login', async () => {
      gdjs.playerAuthentication.openAuthenticationWindow(runtimeScene);
      await delay();
      webSocket.onopen();
      webSocket.onmessage({
        data: JSON.stringify({
          type: 'connectionId',
          data: { connectionId: 'fake-connection-id' },
        }),
      });
      expect(openedUrls.length).to.be(1);

      gdjs.playerAuthentication.removeAuthenticationContainer(runtimeScene);
      gdjs.playerAuthentication.logout(runtimeScene);

      expect(closeCount).to.be(1);
      expect(gdjs.playerAuthentication.isAuthenticated()).to.be(false);
    });
  });
  describe('desktop and web games', () => {
    const originalFetch = window.fetch;
    const originalWebSocket = window.WebSocket;
    const originalOpen = window.open;
    const originalProjectData = gdjs.projectData;
    /** @type {any} */
    let webSocket = null;
    /** @type {gdjs.RuntimeGame} */
    let runtimeGame;
    /** @type {gdjs.RuntimeScene} */
    let runtimeScene;
    /** @type {HTMLDivElement} */
    let domElementContainer;

    beforeEach(() => {
      webSocket = null;

      /** @type {any} */
      const anyWindow = window;
      anyWindow.fetch = () => Promise.resolve({ status: 200 });
      anyWindow.WebSocket = function (url) {
        /** @type {any} */
        const fakeWebSocket = this;
        fakeWebSocket.send = () => {};
        fakeWebSocket.close = () => {
          if (fakeWebSocket.onclose) fakeWebSocket.onclose();
        };
        webSocket = fakeWebSocket;
      };

      const projectData = gdjs.createProjectData({
        propertiesOverrides: { projectUuid: 'fake-game-id' },
      });
      gdjs.projectData = projectData;
      runtimeGame = new gdjs.RuntimeGame(projectData, { isPreview: true });
      domElementContainer = document.createElement('div');
      runtimeGame.getRenderer().getDomElementContainer = () =>
        domElementContainer;
      runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    });

    afterEach(() => {
      gdjs.playerAuthentication.logout(runtimeScene);
      window.fetch = originalFetch;
      window.WebSocket = originalWebSocket;
      window.open = originalOpen;
      gdjs.projectData = originalProjectData;
    });

    const getDialogText = () => {
      const texts = domElementContainer.querySelector(
        '#authentication-container-texts'
      );
      return texts ? texts.textContent : null;
    };

    it('opens the system browser and logs in the player from the websocket on desktop', async () => {
      /** @type {string[]} */
      const openedUrls = [];
      /** @type {any} */
      const electron = {
        shell: { openExternal: (url) => openedUrls.push(url) },
      };
      runtimeGame.getRenderer().getElectron = () => electron;

      const task =
        gdjs.playerAuthentication.openAuthenticationWindow(runtimeScene);
      await delay();
      webSocket.onopen();
      webSocket.onmessage({
        data: JSON.stringify({
          type: 'connectionId',
          data: { connectionId: 'fake-connection-id' },
        }),
      });

      expect(openedUrls).to.eql([
        'https://gd.games/auth?gameId=fake-game-id&connectionId=fake-connection-id&allowLoginProviders=true&disableGuestLogin=false',
      ]);
      expect(getDialogText()).to.contain('Logging in...');
      expect(getDialogText()).to.contain('Try again');

      webSocket.onmessage({
        data: JSON.stringify({
          type: 'authenticationResult',
          data: {
            userId: 'fake-user-id',
            username: 'fake-username',
            token: 'fake-token',
          },
        }),
      });
      await delay();

      expect(gdjs.playerAuthentication.getUsername()).to.be('fake-username');
      expect(getDialogText()).to.be(null);
      expect(task.update()).to.be(true);
    });

    it('opens a window and logs in the player from its message on the web', async () => {
      /** @type {string[]} */
      const openedUrls = [];
      let closedWindowsCount = 0;
      /** @type {any} */
      const anyWindow = window;
      anyWindow.open = (url) => {
        openedUrls.push(url);
        return { close: () => closedWindowsCount++ };
      };

      const task =
        gdjs.playerAuthentication.openAuthenticationWindow(runtimeScene);
      await delay();

      expect(webSocket).to.be(null);
      expect(openedUrls).to.eql([
        'https://gd.games/auth?gameId=fake-game-id&allowLoginProviders=true&disableGuestLogin=false',
      ]);
      expect(getDialogText()).to.contain('Logging in...');
      expect(getDialogText()).to.contain('Try again');

      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://gd.games',
          data: {
            id: 'authenticationResult',
            body: {
              userId: 'fake-user-id',
              username: 'fake-username',
              token: 'fake-token',
            },
          },
        })
      );
      await delay();

      expect(gdjs.playerAuthentication.getUsername()).to.be('fake-username');
      expect(closedWindowsCount).to.be(1);
      expect(getDialogText()).to.be(null);
      expect(task.update()).to.be(true);
    });

    it('closes the dialog and does not log in when dismissed on the web', async () => {
      /** @type {any} */
      const anyWindow = window;
      anyWindow.open = () => ({ close: () => {} });

      const task =
        gdjs.playerAuthentication.openAuthenticationWindow(runtimeScene);
      await delay();
      const closeImage = domElementContainer.querySelector(
        '#authentication-frame-container img'
      );
      if (!closeImage) throw new Error('Close button not found.');
      closeImage.dispatchEvent(new Event('click', { bubbles: true }));
      await delay();

      expect(getDialogText()).to.be(null);
      expect(gdjs.playerAuthentication.isAuthenticated()).to.be(false);
      expect(task.update()).to.be(true);
    });
  });

  describe('game on gd.games', () => {
    const originalProjectData = gdjs.projectData;
    const localStorageKey = 'fake-game-id_authenticatedUser';
    /** @type {gdjs.RuntimeScene} */
    let runtimeScene;

    beforeEach(() => {
      const projectData = gdjs.createProjectData({
        propertiesOverrides: { projectUuid: 'fake-game-id' },
      });
      gdjs.projectData = projectData;
      const runtimeGame = new gdjs.RuntimeGame(projectData);
      const domElementContainer = document.createElement('div');
      runtimeGame.getRenderer().getDomElementContainer = () =>
        domElementContainer;
      runtimeScene = new gdjs.RuntimeScene(runtimeGame);
      // The tests run in an iframe, like the games on gd.games.
      Object.defineProperty(document, 'referrer', {
        get: () => 'https://gd.games/',
        configurable: true,
      });
    });

    afterEach(() => {
      gdjs.playerAuthentication.logout(runtimeScene);
      // @ts-ignore - Restore the getter of the prototype.
      delete document.referrer;
      localStorage.removeItem(localStorageKey);
      gdjs.projectData = originalProjectData;
    });

    it('logs in the player without storing the login, readable by the other games', () => {
      gdjs.playerAuthentication.login({
        runtimeScene,
        userId: 'fake-user-id',
        username: 'fake-username',
        userToken: 'fake-token',
      });

      expect(gdjs.playerAuthentication.getUserToken()).to.be('fake-token');
      expect(localStorage.getItem(localStorageKey)).to.be(null);
    });
  });
});
