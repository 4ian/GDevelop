/// <reference path="../Leaderboards/sha256.d.ts" />
namespace gdjs {
  const logger = new gdjs.Logger('Online data');

  /** @category Other extensions > Online Data */
  export namespace onlineData {
    /* ---------- Shared items ---------- */

    type SharedItem = {
      id: string;
      name: string;
      playerId: string;
      playerName: string;
      likesCount: number;
      createdAt: number;
      updatedAt: number;
      /** Only when a single item is asked. */
      value?: any;
    };

    const maximumListedItemsCount = 200;
    const maximumItemsPerPage = 50;
    /** How long the browser can keep an item without asking it again. */
    const sharedItemCacheDurationInMs = 5 * 60 * 1000;
    let lastSharedItemChangeAt = 0;

    /** What the player just did must be visible. */
    const shouldSkipSharedItemsCache = () =>
      Date.now() - lastSharedItemChangeAt < sharedItemCacheDurationInMs;

    const getSharedItemPath = (itemId: string): string => {
      if (!itemId) throw new gdjs.onlineData.OnlineDataError('missing-item-id');
      return `public-shared-item/${encodeURIComponent(itemId)}`;
    };

    const changeSharedItem = async <T>(
      runtimeScene: gdjs.RuntimeScene,
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      body?: object
    ): Promise<T> => {
      const { data } = await gdjs.onlineData.fetchOnlineData<T>(
        runtimeScene.getGame(),
        {
          method,
          path,
          body,
          asPlayer: true,
        }
      );
      lastSharedItemChangeAt = Date.now();
      return data;
    };

    /** Action to publish the content of a variable, for all the players. */
    export const publishSharedItem = (
      runtimeScene: gdjs.RuntimeScene,
      collection: string,
      name: string,
      valueVariable: gdjs.Variable,
      itemIdVariable: gdjs.Variable
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('publish the shared item', async () => {
        const sharedItem = await changeSharedItem<SharedItem>(
          runtimeScene,
          'POST',
          'public-shared-item',
          { collection, name, value: valueVariable.toJSObject() }
        );
        itemIdVariable.setString(sharedItem.id);
      });

    /** Action to list the items of a collection, without their content. */
    export const listSharedItems = (
      runtimeScene: gdjs.RuntimeScene,
      collection: string,
      sort: string,
      count: number,
      isOnlyForPlayer: boolean,
      resultVariable: gdjs.Variable
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('list the shared items', async () => {
        const playerId = gdjs.playerAuthentication.getUserId();
        if (isOnlyForPlayer && !playerId)
          throw new gdjs.onlineData.OnlineDataError('not-logged-in');
        const itemsCount = Math.min(
          Math.max(1, Math.floor(count) || 1),
          maximumListedItemsCount
        );

        const sharedItems: SharedItem[] = [];
        let searchParams: Record<string, string> | null = {
          collection,
          sort,
          perPage: Math.min(itemsCount, maximumItemsPerPage).toString(),
        };
        if (isOnlyForPlayer) searchParams.playerId = playerId;
        while (searchParams && sharedItems.length < itemsCount) {
          const page = await gdjs.onlineData.fetchOnlineData<SharedItem[]>(
            runtimeScene.getGame(),
            {
              method: 'GET',
              path: 'public-shared-item',
              searchParams,
              asPlayer: false,
              shouldSkipCache: shouldSkipSharedItemsCache(),
            }
          );
          sharedItems.push(...page.data);
          searchParams = null;
          if (page.data.length && page.nextPageSearchParams) {
            searchParams = {};
            page.nextPageSearchParams.forEach((value, name) => {
              searchParams![name] = value;
            });
          }
        }
        resultVariable.fromJSObject(sharedItems.slice(0, itemsCount));
      });

    /** Action to get the content of an item in a variable. */
    export const loadSharedItem = (
      runtimeScene: gdjs.RuntimeScene,
      itemId: string,
      valueVariable: gdjs.Variable
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('load the shared item', async () => {
        const { data } = await gdjs.onlineData.fetchOnlineData<SharedItem>(
          runtimeScene.getGame(),
          {
            method: 'GET',
            path: getSharedItemPath(itemId),
            asPlayer: false,
            shouldSkipCache: shouldSkipSharedItemsCache(),
          }
        );
        valueVariable.fromJSObject(data.value);
      });

    /** Action to replace the content of an item published by the player. */
    export const updateSharedItem = (
      runtimeScene: gdjs.RuntimeScene,
      itemId: string,
      name: string,
      valueVariable: gdjs.Variable
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('update the shared item', () =>
        changeSharedItem(runtimeScene, 'PATCH', getSharedItemPath(itemId), {
          ...(name ? { name } : {}),
          value: valueVariable.toJSObject(),
        })
      );

    /** Action to delete an item published by the player. */
    export const deleteSharedItem = (
      runtimeScene: gdjs.RuntimeScene,
      itemId: string
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('delete the shared item', () =>
        changeSharedItem(runtimeScene, 'DELETE', getSharedItemPath(itemId))
      );

    /** Action to like an item. Doing it again changes nothing. */
    export const likeSharedItem = (
      runtimeScene: gdjs.RuntimeScene,
      itemId: string
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('like the shared item', () =>
        changeSharedItem(
          runtimeScene,
          'PUT',
          `${getSharedItemPath(itemId)}/like`
        )
      );

    /** Action to remove the like of the player on an item. */
    export const unlikeSharedItem = (
      runtimeScene: gdjs.RuntimeScene,
      itemId: string
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest(
        'remove the like of the shared item',
        () =>
          changeSharedItem(
            runtimeScene,
            'DELETE',
            `${getSharedItemPath(itemId)}/like`
          )
      );

    /** Action to report an inappropriate item. */
    export const reportSharedItem = (
      runtimeScene: gdjs.RuntimeScene,
      itemId: string
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('report the shared item', () =>
        changeSharedItem(
          runtimeScene,
          'POST',
          `${getSharedItemPath(itemId)}/report`
        )
      );

    /* ---------- Shared counters ---------- */

    type SharedCounter = { name: string; value: number };

    type PendingIncrement = {
      amount: number;
      /** The server accepts at least this amount, if the action is well used. */
      largestSingleAmount: number;
    };

    const incrementsGroupingDurationInMs = 10 * 1000;
    const countersCacheDurationInMs = 60 * 1000;

    const counterValues = new Map<string, number>();
    const pendingIncrements = new Map<string, PendingIncrement>();
    /** When the increments are grouped, they can be too large for the server. */
    const maximumGroupedAmounts = new Map<string, number>();
    let sendIncrementsTimeoutId: NodeJS.Timeout | null = null;
    let lastCountersRequestAt = 0;
    let isSendingIncrementsWhenHidden = false;

    const addPendingIncrement = (
      name: string,
      { amount, largestSingleAmount }: PendingIncrement
    ) => {
      const pendingIncrement = pendingIncrements.get(name);
      pendingIncrements.set(name, {
        amount: amount + (pendingIncrement ? pendingIncrement.amount : 0),
        largestSingleAmount: Math.max(
          largestSingleAmount,
          pendingIncrement ? pendingIncrement.largestSingleAmount : 0
        ),
      });
    };

    const scheduleIncrements = (runtimeGame: gdjs.RuntimeGame) => {
      if (sendIncrementsTimeoutId) return;
      sendIncrementsTimeoutId = setTimeout(
        () => sendPendingIncrements(runtimeGame, { keepalive: false }),
        incrementsGroupingDurationInMs
      );
    };

    const sendPendingIncrements = (
      runtimeGame: gdjs.RuntimeGame,
      { keepalive }: { keepalive: boolean }
    ) => {
      if (sendIncrementsTimeoutId) clearTimeout(sendIncrementsTimeoutId);
      sendIncrementsTimeoutId = null;

      const increments = [...pendingIncrements];
      pendingIncrements.clear();
      for (const [name, increment] of increments) {
        const amount = Math.min(
          increment.amount,
          maximumGroupedAmounts.get(name) || Infinity
        );
        const remainingAmount = increment.amount - amount;
        if (remainingAmount > 0) {
          addPendingIncrement(name, { ...increment, amount: remainingAmount });
          scheduleIncrements(runtimeGame);
        }
        // Until the answer is received, the players must see what they added.
        counterValues.set(name, (counterValues.get(name) || 0) + amount);
        gdjs.onlineData
          .fetchOnlineData<SharedCounter>(runtimeGame, {
            method: 'POST',
            path: `public-shared-counter/${encodeURIComponent(name)}/increment`,
            body: { amount },
            asPlayer: false,
            keepalive,
          })
          .then(
            ({ data }) => {
              counterValues.set(name, data.value);
            },
            (error: gdjs.onlineData.OnlineDataError) => {
              counterValues.set(name, (counterValues.get(name) || 0) - amount);
              const isTooLargeBecauseGrouped =
                error.code === 'shared-counter/amount-too-large' &&
                amount > increment.largestSingleAmount;
              if (isTooLargeBecauseGrouped) {
                maximumGroupedAmounts.set(
                  name,
                  Math.max(
                    increment.largestSingleAmount,
                    Math.floor(amount / 2)
                  )
                );
              }
              const shouldTryAgain =
                isTooLargeBecauseGrouped ||
                error.status === 0 ||
                error.status === 429 ||
                error.status >= 500;
              if (shouldTryAgain) {
                addPendingIncrement(name, { ...increment, amount });
                scheduleIncrements(runtimeGame);
              } else {
                logger.error(
                  `Unable to add ${amount} to the shared counter "${name}":`,
                  error
                );
              }
            }
          );
      }
    };

    /**
     * Action to add an amount to a counter shared by all the players. The
     * additions are sent together every 10 seconds.
     */
    export const addToSharedCounter = (
      runtimeScene: gdjs.RuntimeScene,
      name: string,
      amount: number
    ) => {
      const roundedAmount = Math.round(amount);
      if (!name || !(roundedAmount >= 1)) {
        logger.warn(
          `Ignored the addition of ${amount} to the shared counter "${name}": the amount must be at least 1, and the counter must have a name.`
        );
        return;
      }
      const runtimeGame = runtimeScene.getGame();
      if (!isSendingIncrementsWhenHidden) {
        isSendingIncrementsWhenHidden = true;
        gdjs.onlineData.onGameHidden(() =>
          sendPendingIncrements(runtimeGame, { keepalive: true })
        );
      }
      addPendingIncrement(name, {
        amount: roundedAmount,
        largestSingleAmount: roundedAmount,
      });
      scheduleIncrements(runtimeGame);
    };

    const fetchCounters = async (
      runtimeGame: gdjs.RuntimeGame,
      { shouldSkipCache }: { shouldSkipCache: boolean }
    ) => {
      lastCountersRequestAt = Date.now();
      const { data } = await gdjs.onlineData.fetchOnlineData<SharedCounter[]>(
        runtimeGame,
        {
          method: 'GET',
          path: 'public-shared-counter',
          asPlayer: false,
          shouldSkipCache,
        }
      );
      for (const { name, value } of data) counterValues.set(name, value);
    };

    /** Action to get the last values of the counters. */
    export const refreshSharedCounters = (
      runtimeScene: gdjs.RuntimeScene
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('refresh the shared counters', () =>
        fetchCounters(runtimeScene.getGame(), { shouldSkipCache: true })
      );

    /**
     * Expression to get the value of a counter, which is refreshed in the
     * background. It's 0 until it's known.
     */
    export const getSharedCounterValue = (
      runtimeScene: gdjs.RuntimeScene,
      name: string
    ): number => {
      if (Date.now() - lastCountersRequestAt > countersCacheDurationInMs) {
        fetchCounters(runtimeScene.getGame(), { shouldSkipCache: false }).catch(
          (error) => logger.warn('Unable to get the shared counters:', error)
        );
      }
      const pendingIncrement = pendingIncrements.get(name);
      return (
        (counterValues.get(name) || 0) +
        (pendingIncrement ? pendingIncrement.amount : 0)
      );
    };

    /* ---------- Periods (the same as the server, in UTC) ---------- */

    type Period = 'day' | 'week' | 'month';

    const dayInMs = 24 * 3600 * 1000;

    const parsePeriod = (period: string): Period => {
      if (period === 'day' || period === 'week' || period === 'month')
        return period;
      logger.warn(
        `Unknown period "${period}": it must be "day", "week" or "month". "day" is used.`
      );
      return 'day';
    };

    /**
     * @param offset 0 for the period containing the time, 1 for the next one, -1
     * for the previous one.
     */
    const getPeriodStart = (
      period: Period,
      time: number,
      offset: number = 0
    ): number => {
      const date = new Date(time);
      const year = date.getUTCFullYear();
      const month = date.getUTCMonth();
      if (period === 'month') return Date.UTC(year, month + offset, 1);

      const day = date.getUTCDate();
      if (period === 'day') return Date.UTC(year, month, day + offset);
      const daysSinceMonday = (date.getUTCDay() + 6) % 7;
      return Date.UTC(year, month, day - daysSinceMonday + 7 * offset);
    };

    /* ---------- Challenges ---------- */

    type Challenge = {
      id: string;
      period: Period;
      startDatetime: string;
      endDatetime: string;
      seed: number;
    };

    const challengesRequestPeriodInMs = 60 * 1000;
    const currentChallenges = new Map<string, Challenge>();
    /** The server is only needed for the players with a wrong clock. */
    let isDeviceClockWrong = false;
    let lastChallengesRequestAt = 0;

    /** Like "2027-W01": the year is the one of the Thursday of the week. */
    const getIsoWeek = (weekStart: number): string => {
      const thursday = weekStart + 3 * dayInMs;
      const year = new Date(thursday).getUTCFullYear();
      const week =
        Math.floor((thursday - Date.UTC(year, 0, 1)) / (7 * dayInMs)) + 1;
      return `${year}-W${week.toString().padStart(2, '0')}`;
    };

    /** Compute the same challenge as the server, to play offline. */
    const computeChallenge = (period: Period, time: number): Challenge => {
      const periodStart = getPeriodStart(period, time);
      const date = new Date(periodStart).toISOString();
      const id =
        period === 'day'
          ? `day-${date.slice(0, 10)}`
          : period === 'week'
            ? `week-${getIsoWeek(periodStart)}`
            : `month-${date.slice(0, 7)}`;

      const sha = new jsSHA('SHA-256', 'TEXT', { encoding: 'UTF8' });
      sha.update(`${gdjs.projectData.properties.projectUuid}#${id}`);
      const hash = parseInt(sha.getHash('HEX').slice(0, 8), 16);
      return {
        id,
        period,
        startDatetime: date,
        endDatetime: new Date(getPeriodStart(period, time, 1)).toISOString(),
        seed: (hash % 0x7fffffff) + 1,
      };
    };

    const isCurrentChallenge = (challenge: Challenge): boolean => {
      const now = Date.now();
      return (
        now >= Date.parse(challenge.startDatetime) &&
        now < Date.parse(challenge.endDatetime)
      );
    };

    const fetchChallenges = async (runtimeGame: gdjs.RuntimeGame) => {
      lastChallengesRequestAt = Date.now();
      try {
        const { data } = await gdjs.onlineData.fetchOnlineData<Challenge[]>(
          runtimeGame,
          {
            method: 'GET',
            path: 'challenge',
            asPlayer: false,
          }
        );
        isDeviceClockWrong = !data.every(isCurrentChallenge);
        for (const challenge of data)
          currentChallenges.set(challenge.period, challenge);
      } catch (error) {
        logger.info(
          'Unable to verify the current challenges, the clock of the device is used.'
        );
      }
    };

    const getCurrentChallenge = (
      runtimeScene: gdjs.RuntimeScene,
      periodName: string
    ): Challenge => {
      const period = parsePeriod(periodName);
      const challenge = currentChallenges.get(period);
      if (challenge && isCurrentChallenge(challenge)) return challenge;

      if (Date.now() - lastChallengesRequestAt > challengesRequestPeriodInMs)
        fetchChallenges(runtimeScene.getGame());
      if (challenge && isDeviceClockWrong) return challenge;

      const computedChallenge = computeChallenge(period, Date.now());
      currentChallenges.set(period, computedChallenge);
      return computedChallenge;
    };

    /** Expression to get a number which is the same for all the players during a period. */
    export const getChallengeSeed = (
      runtimeScene: gdjs.RuntimeScene,
      period: string
    ): number => getCurrentChallenge(runtimeScene, period).seed;

    /** Expression to get the identifier of the current period. */
    export const getChallengeId = (
      runtimeScene: gdjs.RuntimeScene,
      period: string
    ): string => getCurrentChallenge(runtimeScene, period).id;

    /** Expression to get the time before the next period. */
    export const getChallengeRemainingSeconds = (
      runtimeScene: gdjs.RuntimeScene,
      period: string
    ): number =>
      Math.max(
        0,
        Math.ceil(
          (Date.parse(getCurrentChallenge(runtimeScene, period).endDatetime) -
            Date.now()) /
            1000
        )
      );

    /* ---------- Streaks ---------- */

    type PlayerStreak = {
      name: string;
      period: Period;
      count: number;
      longestCount: number;
      lastPeriodStartDate: string;
    };

    const streaks = new Map<string, PlayerStreak>();
    /** The player for whom the streaks are known, or being loaded. */
    let streaksPlayerId = '';

    /** Action to count the visit of the player in a streak, once by period. */
    export const countStreak = (
      runtimeScene: gdjs.RuntimeScene,
      name: string,
      period: string
    ): gdjs.PromiseTask =>
      gdjs.onlineData.runActionRequest('count the streak', async () => {
        loadStreaksIfNeeded(runtimeScene.getGame());
        const playerId = streaksPlayerId;
        const { data } = await gdjs.onlineData.fetchOnlineData<PlayerStreak>(
          runtimeScene.getGame(),
          {
            method: 'PUT',
            path: `player-streak/${encodeURIComponent(name)}`,
            body: { period: parsePeriod(period) },
            asPlayer: true,
          }
        );
        if (playerId === streaksPlayerId) streaks.set(name, data);
      });

    const loadStreaksIfNeeded = (runtimeGame: gdjs.RuntimeGame) => {
      const player = gdjs.onlineData.getPlayerWithExpiringToken();
      const playerId = player ? player.playerId : '';
      if (playerId === streaksPlayerId) return;
      streaksPlayerId = playerId;
      streaks.clear();
      if (!playerId) return;

      gdjs.onlineData
        .fetchOnlineData<PlayerStreak[]>(runtimeGame, {
          method: 'GET',
          path: 'player-streak',
          asPlayer: true,
        })
        .then(
          ({ data }) => {
            if (playerId !== streaksPlayerId) return;
            for (const streak of data) {
              // The ones already there were counted in the meantime.
              if (!streaks.has(streak.name)) streaks.set(streak.name, streak);
            }
          },
          (error) => logger.warn('Unable to get the streaks:', error)
        );
    };

    /**
     * Expression to get the current length of a streak: 0 if it's not known yet
     * or if the player missed a period.
     */
    export const getStreakCount = (
      runtimeScene: gdjs.RuntimeScene,
      name: string
    ): number => {
      loadStreaksIfNeeded(runtimeScene.getGame());
      const streak = streaks.get(name);
      if (!streak) return 0;
      const previousPeriodStart = getPeriodStart(streak.period, Date.now(), -1);
      return Date.parse(streak.lastPeriodStartDate) >= previousPeriodStart
        ? streak.count
        : 0;
    };

    /** Expression to get the longest length of a streak. */
    export const getLongestStreakCount = (
      runtimeScene: gdjs.RuntimeScene,
      name: string
    ): number => {
      loadStreaksIfNeeded(runtimeScene.getGame());
      const streak = streaks.get(name);
      return streak ? streak.longestCount : 0;
    };
  }
}
