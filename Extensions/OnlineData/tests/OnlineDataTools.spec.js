// @ts-check

describe('gdjs.onlineData (shared items, counters, challenges, streaks)', () => {
  const originalFetch = window.fetch;
  const originalProjectData = gdjs.projectData;
  /** @type {sinon.SinonFakeTimers} */
  let clock;
  /** @type {gdjs.RuntimeScene} */
  let runtimeScene;
  /** @type {{ method: string, path: string, url: URL, options: any, body: any }[]} */
  let requests;
  /** @type {(request: {method: string, path: string, url: URL, body: any}) => { status?: number, body?: any, headers?: any } | 'offline'} */
  let answer;
  let gamesCount = 0;
  // What is known of the counters, streaks and challenges is kept by the page.
  let now = Date.parse('2027-01-01T12:00:00Z');

  const makeToken = () =>
    `header.${btoa(
      JSON.stringify({ iat: Date.now() / 1000, exp: Date.now() / 1000 + 3600 })
    )}.signature`;
  const logIn = (userId = 'fake-player-id') =>
    gdjs.playerAuthentication.login({
      runtimeScene,
      userId,
      username: 'Player',
      userToken: makeToken(),
    });

  const startGame = (options) => {
    const projectData = gdjs.createProjectData({
      propertiesOverrides: { projectUuid: `online-data-game-${++gamesCount}` },
    });
    gdjs.projectData = projectData;
    const runtimeGame = new gdjs.RuntimeGame(projectData, options);
    const domElementContainer = document.createElement('div');
    runtimeGame.getRenderer().getDomElementContainer = () =>
      domElementContainer;
    runtimeScene = new gdjs.RuntimeScene(runtimeGame);
  };

  /** Promises are not driven by the fake clock. */
  const letRequestsFinish = async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve(null);
        channel.port2.postMessage(null);
      });
    }
  };

  beforeEach(() => {
    // Nothing known during a test is still recent in the next one.
    now += 2 * 3600 * 1000;
    clock = sinon.useFakeTimers({
      now,
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    });
    requests = [];
    answer = () => ({ body: {} });
    window.fetch = /** @type {any} */ (
      async (urlString, options) => {
        const url = new URL(urlString);
        const request = {
          method: options.method,
          path: decodeURIComponent(url.pathname.split('/').slice(4).join('/')),
          url,
          options,
          body: options.body ? JSON.parse(options.body) : null,
        };
        requests.push(request);
        const response = answer(request);
        if (response === 'offline') throw new TypeError('Failed to fetch');
        return new Response(JSON.stringify(response.body), {
          status: response.status || 200,
          headers: response.headers,
        });
      }
    );
    startGame();
    logIn();
  });

  afterEach(() => {
    gdjs.playerAuthentication.logout(runtimeScene);
    clock.restore();
    window.fetch = originalFetch;
    gdjs.projectData = originalProjectData;
  });

  describe('shared items', () => {
    it('publishes the content of a variable', async () => {
      answer = () => ({ status: 201, body: { id: 'item-1' } });
      const valueVariable = new gdjs.Variable();
      valueVariable.fromJSObject({ blocks: [1, 2], title: 'Hello' });
      const itemIdVariable = new gdjs.Variable();
      const task = gdjs.onlineData.publishSharedItem(
        runtimeScene,
        'Levels',
        'My level',
        valueVariable,
        itemIdVariable
      );
      // The variable can change before the end of the action.
      valueVariable.fromJSObject({});
      await task.promise;

      expect(task.update()).to.be(true);
      expect(itemIdVariable.getAsString()).to.be('item-1');
      expect(requests.length).to.be(1);
      expect(requests[0].method).to.be('POST');
      expect(requests[0].path).to.be('public-shared-item');
      expect(requests[0].url.searchParams.get('playerId')).to.be(
        'fake-player-id'
      );
      expect(requests[0].url.searchParams.get('isPreview')).to.be(null);
      expect(requests[0].body).to.eql({
        collection: 'Levels',
        name: 'My level',
        value: { blocks: [1, 2], title: 'Hello' },
      });
      expect(gdjs.onlineData.hasLastRequestFailed()).to.be(false);
      expect(gdjs.onlineData.getLastRequestErrorCode()).to.be('');
    });

    it('gives the code of an error, until the next request', async () => {
      answer = () => ({
        status: 403,
        body: { code: 'shared-item/collection-closed' },
      });
      const publish = () =>
        gdjs.onlineData.publishSharedItem(
          runtimeScene,
          'Levels',
          'My level',
          new gdjs.Variable(),
          new gdjs.Variable()
        ).promise;
      await publish();
      expect(gdjs.onlineData.hasLastRequestFailed()).to.be(true);
      expect(gdjs.onlineData.getLastRequestErrorCode()).to.be(
        'shared-item/collection-closed'
      );

      for (const [status, code] of /** @type {[number, string][]} */ ([
        [403, 'shared-item/login-required'],
        [403, 'shared-item/too-many-collections'],
        [400, 'shared-item/inappropriate-name'],
      ])) {
        answer = () => ({ status, body: { code } });
        await publish();
        expect(gdjs.onlineData.getLastRequestErrorCode()).to.be(code);
      }

      answer = () => 'offline';
      await publish();
      expect(gdjs.onlineData.getLastRequestErrorCode()).to.be('network-error');

      answer = () => ({ body: { id: 'item-1' } });
      await publish();
      expect(gdjs.onlineData.hasLastRequestFailed()).to.be(false);

      gdjs.playerAuthentication.logout(runtimeScene);
      requests = [];
      await publish();
      expect(requests).to.eql([]);
      expect(gdjs.onlineData.getLastRequestErrorCode()).to.be('not-logged-in');

      const variable = new gdjs.Variable();
      await gdjs.onlineData.loadSharedItem(runtimeScene, '', variable).promise;
      expect(gdjs.onlineData.getLastRequestErrorCode()).to.be(
        'missing-item-id'
      );
    });

    it('lists the items, following the pages', async () => {
      const makeItems = (firstIndex, count) =>
        Array.from({ length: count }, (_, index) => ({
          id: `item-${firstIndex + index}`,
          name: `Item ${firstIndex + index}`,
        }));
      answer = ({ url }) =>
        url.searchParams.get('after')
          ? { body: makeItems(50, 50) }
          : {
              body: makeItems(0, 50),
              headers: {
                link: `<${url.pathname}?collection=Levels&sort=most-liked&perPage=50&after=${encodeURIComponent('{"id":"item-49"}')}>; rel="next"`,
              },
            };
      const variable = new gdjs.Variable();
      await gdjs.onlineData.listSharedItems(
        runtimeScene,
        'Levels',
        'most-liked',
        70,
        false,
        variable
      ).promise;

      expect(requests.length).to.be(2);
      expect(requests[0].url.searchParams.get('playerId')).to.be(null);
      expect(requests[0].url.searchParams.get('sort')).to.be('most-liked');
      expect(requests[0].url.searchParams.get('perPage')).to.be('50');
      expect(requests[1].url.searchParams.get('after')).to.be(
        '{"id":"item-49"}'
      );
      expect(variable.getType()).to.be('array');
      expect(variable.getChildrenCount()).to.be(70);
      expect(variable.getChild('69').getChild('id').getAsString()).to.be(
        'item-69'
      );

      requests = [];
      answer = () => ({ body: [] });
      await gdjs.onlineData.listSharedItems(
        runtimeScene,
        'Levels',
        'most-recent',
        10,
        true,
        variable
      ).promise;
      expect(requests[0].url.searchParams.get('playerId')).to.be(
        'fake-player-id'
      );
      expect(variable.getChildrenCount()).to.be(0);
    });

    it('loads, updates, deletes, likes and reports an item', async () => {
      answer = ({ method }) => ({
        body: method === 'GET' ? { id: 'item-1', value: { blocks: [3] } } : {},
      });
      const variable = new gdjs.Variable();
      await gdjs.onlineData.loadSharedItem(runtimeScene, 'item-1', variable)
        .promise;
      expect(variable.toJSObject()).to.eql({ blocks: [3] });
      expect(requests[0].options.cache).to.be('default');

      const { onlineData } = gdjs;
      await onlineData.updateSharedItem(runtimeScene, 'item-1', '', variable)
        .promise;
      await onlineData.likeSharedItem(runtimeScene, 'item-1').promise;
      await onlineData.unlikeSharedItem(runtimeScene, 'item-1').promise;
      await onlineData.reportSharedItem(runtimeScene, 'item-1').promise;
      await onlineData.deleteSharedItem(runtimeScene, 'item-1').promise;
      // What was just changed must not come from the cache of the browser.
      await onlineData.loadSharedItem(runtimeScene, 'item-1', variable).promise;

      expect(
        requests.slice(1).map(({ method, path }) => [method, path])
      ).to.eql([
        ['PATCH', 'public-shared-item/item-1'],
        ['PUT', 'public-shared-item/item-1/like'],
        ['DELETE', 'public-shared-item/item-1/like'],
        ['POST', 'public-shared-item/item-1/report'],
        ['DELETE', 'public-shared-item/item-1'],
        ['GET', 'public-shared-item/item-1'],
      ]);
      expect(requests[1].body).to.eql({ value: { blocks: [3] } });
      expect(requests[6].options.cache).to.be('no-cache');
    });
  });

  describe('shared counters', () => {
    const add = (name, amount) =>
      gdjs.onlineData.addToSharedCounter(runtimeScene, name, amount);
    const getValue = (name) =>
      gdjs.onlineData.getSharedCounterValue(runtimeScene, name);

    it('groups the additions during 10 seconds by counter', async () => {
      answer = ({ method }) => ({
        body:
          method === 'GET'
            ? [{ name: 'Group kills', value: 1000 }]
            : { name: 'Group kills', value: 1010 },
      });
      expect(getValue('Group kills')).to.be(0);
      await letRequestsFinish();
      expect(getValue('Group kills')).to.be(1000);
      add('Group kills', 1);
      add('Group kills', 2);
      add('Group wins', 1);
      add('Group kills', 0);
      add('Group kills', -5);
      expect(getValue('Group kills')).to.be(1003);
      clock.tick(9900);
      expect(requests.length).to.be(1);
      clock.tick(200);
      expect(
        requests.slice(1).map(({ path, body }) => [path.split('/')[1], body])
      ).to.eql([
        ['Group kills', { amount: 3 }],
        ['Group wins', { amount: 1 }],
      ]);
      expect(getValue('Group kills')).to.be(1003);
      await letRequestsFinish();
      expect(getValue('Group kills')).to.be(1010);

      // Refreshed every minute.
      clock.tick(49000);
      getValue('Group kills');
      expect(requests.length).to.be(3);
      clock.tick(2000);
      getValue('Group kills');
      getValue('Group kills');
      expect(requests.length).to.be(4);
    });

    it('sends the additions at once when the game is hidden', async () => {
      add('Hidden kills', 2);
      window.dispatchEvent(new Event('pagehide'));
      expect(requests.length).to.be(1);
      expect(requests[0].options.keepalive).to.be(true);
      clock.tick(20000);
      expect(requests.length).to.be(1);
    });

    it('splits the additions if they are too large once grouped, and sends them again when offline', async () => {
      const acceptedAmounts = [];
      answer = ({ body }) => {
        if (body.amount > 10) {
          return {
            status: 400,
            body: { code: 'shared-counter/amount-too-large' },
          };
        }
        acceptedAmounts.push(body.amount);
        return { body: { name: 'Coins', value: 0 } };
      };
      for (let i = 0; i < 5; i++) add('Split coins', 7);
      for (let i = 0; i < 10; i++) {
        clock.tick(10100);
        await letRequestsFinish();
      }
      expect(acceptedAmounts.reduce((sum, amount) => sum + amount, 0)).to.be(
        35
      );

      const acceptAnswer = answer;
      answer = () => 'offline';
      add('Split coins', 5);
      clock.tick(10100);
      await letRequestsFinish();
      answer = acceptAnswer;
      clock.tick(10100);
      await letRequestsFinish();
      expect(acceptedAmounts[acceptedAmounts.length - 1]).to.be(5);

      // A single addition which is too large is not sent again.
      requests = [];
      add('Split coins', 100);
      for (let i = 0; i < 20; i++) {
        clock.tick(10100);
        await letRequestsFinish();
      }
      expect(requests.length).to.be.lessThan(15);
    });

    it('waits for the last values', async () => {
      answer = () => ({ body: [{ name: 'Refreshed', value: 12 }] });
      await gdjs.onlineData.refreshSharedCounters(runtimeScene).promise;
      expect(requests[0].options.cache).to.be('no-cache');
      expect(getValue('Refreshed')).to.be(12);
      expect(requests.length).to.be(1);
    });
  });

  describe('challenges', () => {
    const getId = (period) =>
      gdjs.onlineData.getChallengeId(runtimeScene, period);
    const getSeed = (period) =>
      gdjs.onlineData.getChallengeSeed(runtimeScene, period);
    const getRemainingSeconds = (period) =>
      gdjs.onlineData.getChallengeRemainingSeconds(runtimeScene, period);
    /** Tests each use later dates, as the last request is not done again too soon. */
    const goTo = (date) => {
      clock.restore();
      now = Date.parse(date);
      clock = sinon.useFakeTimers({
        now,
        toFake: ['setTimeout', 'clearTimeout', 'Date'],
      });
    };

    it('computes offline the same challenges as the server', async () => {
      answer = () => 'offline';
      goTo('2027-03-01T23:59:30Z');
      gdjs.projectData.properties.projectUuid =
        'b6f1a0d2-1b1a-4c57-9a33-6ac0c1b6c111';
      expect(getId('day')).to.be('day-2027-03-01');
      expect(getId('week')).to.be('week-2027-W09');
      expect(getId('month')).to.be('month-2027-03');
      // The values of the service, for this game.
      expect(getSeed('day')).to.be(1147312156);
      expect(getSeed('week')).to.be(1066270787);
      expect(getSeed('month')).to.be(1207691390);
      expect(getRemainingSeconds('day')).to.be(30);
      clock.tick(29000);
      expect(getRemainingSeconds('day')).to.be(1);
      clock.tick(1000);
      expect(getId('day')).to.be('day-2027-03-02');
      expect(getRemainingSeconds('day')).to.be(24 * 3600);
      await letRequestsFinish();

      // The first days of January can be in the last week of the former year.
      goTo('2028-01-01T10:00:00Z');
      expect(getId('week')).to.be('week-2027-W52');
      goTo('2029-01-01T10:00:00Z');
      expect(getId('week')).to.be('week-2029-W01');
      await letRequestsFinish();
    });

    it('uses the challenge of the server if the clock of the device is wrong', async () => {
      goTo('2029-05-10T10:00:00Z');
      answer = () => ({
        body: [
          {
            id: 'day-2029-05-08',
            period: 'day',
            startDatetime: '2029-05-08T00:00:00.000Z',
            endDatetime: '2029-05-09T00:00:00.000Z',
            seed: 1234,
          },
        ],
      });
      expect(getId('day')).to.be('day-2029-05-10');
      await letRequestsFinish();
      expect(requests.length).to.be(1);
      expect(getId('day')).to.be('day-2029-05-08');
      expect(getSeed('day')).to.be(1234);
      expect(getRemainingSeconds('day')).to.be(0);
    });
  });

  describe('streaks', () => {
    const getCount = () =>
      gdjs.onlineData.getStreakCount(runtimeScene, 'Visits');

    it('counts a visit, and is 0 once a period is missed', async () => {
      const today = new Date(now).toISOString().slice(0, 10);
      answer = ({ method }) => ({
        body:
          method === 'GET'
            ? []
            : {
                name: 'Visits',
                period: 'day',
                count: 3,
                longestCount: 8,
                lastPeriodStartDate: today,
              },
      });
      expect(getCount()).to.be(0);
      await letRequestsFinish();
      await gdjs.onlineData.countStreak(runtimeScene, 'Visits', 'day').promise;
      const request = requests[requests.length - 1];
      expect(request.method).to.be('PUT');
      expect(request.path).to.contain('player-streak/Visits');
      expect(request.body).to.eql({ period: 'day' });
      expect(getCount()).to.be(3);
      expect(
        gdjs.onlineData.getLongestStreakCount(runtimeScene, 'Visits')
      ).to.be(8);

      clock.tick(24 * 3600 * 1000);
      expect(getCount()).to.be(3);
      clock.tick(24 * 3600 * 1000);
      expect(getCount()).to.be(0);
      now += 48 * 3600 * 1000;

      // Not mixed with the ones of another player.
      logIn('other-player-id');
      expect(getCount()).to.be(0);
      expect(
        gdjs.onlineData.getLongestStreakCount(runtimeScene, 'Visits')
      ).to.be(0);
    });
  });

  it('uses another data space in previews', async () => {
    startGame({ isPreview: true, environment: 'dev' });
    await gdjs.onlineData.refreshSharedCounters(runtimeScene).promise;
    expect(requests[0].url.origin).to.be('https://api-dev.gdevelop.io');
    expect(requests[0].url.searchParams.get('isPreview')).to.be('true');
  });
});
