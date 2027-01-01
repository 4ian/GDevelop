namespace gdjs {
  const logger = new gdjs.Logger('Cloud saves');

  /** @category Other extensions > Online Data */
  export namespace onlineData {
    /** What the server knows of a save. */
    type PlayerSave = {
      kind: 'storage' | 'save-state';
      name: string;
      /** Only grows: nothing else can be deduced from it. */
      revision: number;
      updatedAt: number;
      deviceName: string;
      /** The last revision accepted from each device. */
      deviceRevisions?: { [deviceId: string]: number };
      /** Only when a single save is asked, or in case of a conflict. */
      value?: any;
    };

    /** A save as it was the last time it was the same on the device and in the cloud. */
    type SynchronizedSave = {
      /** 0 if it was never the same. */
      revision: number;
      digest: string;
      /**
       * What was sent without receiving an answer, for example because the game
       * was closed. It may have been accepted.
       */
      unansweredSends?: { digest: string; deviceId: string }[];
      /** True when the save was deleted on the device, but not yet in the cloud. */
      isDeleted?: boolean;
    };

    type SynchronizationState = {
      playerId: string;
      /**
       * Replaced when something else is sent before knowing if the last send was
       * accepted, to know later which one was.
       */
      deviceId: string;
      /** The last time a storage changed on this device. */
      storageChangedAt: number | null;
      saves: { [saveId: string]: SynchronizedSave };
    };

    type DeviceSave = {
      value: any;
      digest: string;
      changedAt: number | null;
    };

    const storageSaveId = 'storage:storage';
    const saveStateIdPrefix = 'save-state:';

    const maximumLoadingDurationInMs = 3000;
    /** gd.games does not answer when the player is not logged in. */
    const maximumLoginWaitInMs = 1500;
    const delayAfterLastChangeInMs = 10 * 1000;
    const minimumDelayBetweenSendsInMs = 30 * 1000;
    const maximumRetryDelayInMs = 5 * 60 * 1000;
    /** Browsers refuse more than 64 KB for all the requests continuing after the page is closed. */
    const maximumKeepaliveSizeInBytes = 60 * 1024;

    let isAutomaticRestartEnabled = true;
    let hasCloudSaveJustBeenLoaded = false;

    gdjs.registerRuntimeScenePostEventsCallback(() => {
      hasCloudSaveJustBeenLoaded = false;
    });

    type Decision =
      | { action: 'send'; saveId: string }
      | {
          action: 'load';
          saveId: string;
          cloudSave: PlayerSave;
          /**
           * What was on the device (empty if nothing) when it was decided to
           * replace it. Null if the player chose to replace it.
           */
          deviceDigest: string | null;
        }
      | {
          action: 'ask';
          saveId: string;
          cloudSave: PlayerSave;
          cloudDigest: string;
          deviceSave: DeviceSave;
        };
    type LoadDecision = Extract<Decision, { action: 'load' }>;
    type AskDecision = Extract<Decision, { action: 'ask' }>;

    const sleep = (durationInMs: number): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, durationInMs));

    /** Short text which is different if the content is different (cyrb53 hash). */
    const computeDigest = (json: string): string => {
      let h1 = 0xdeadbeef;
      let h2 = 0x41c6ce57;
      for (let i = 0; i < json.length; i++) {
        const charCode = json.charCodeAt(i);
        h1 = Math.imul(h1 ^ charCode, 2654435761);
        h2 = Math.imul(h2 ^ charCode, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
      h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
      h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      const hash = 4294967296 * (2097151 & h2) + (h1 >>> 0);
      return `${hash.toString(36)}-${json.length}`;
    };

    /** The name shown to the player when they choose between two devices. */
    const getDeviceName = (): string => {
      const userAgent = navigator.userAgent;
      const findName = (names: [RegExp, string][], defaultName: string) =>
        (names.find(([regExp]) => regExp.test(userAgent)) || [
          null,
          defaultName,
        ])[1];

      const systemName = findName(
        [
          [/iPhone/, 'iPhone'],
          [/iPad/, 'iPad'],
          [/Android/, 'Android'],
          [/CrOS/, 'Chromebook'],
          [/Windows/, 'Windows'],
          // iPads have the same user agent as Macs.
          [/Macintosh/, navigator.maxTouchPoints > 1 ? 'iPad' : 'Mac'],
          [/Linux/, 'Linux'],
        ],
        'Unknown device'
      );
      const isApp =
        // @ts-ignore
        typeof cordova !== 'undefined' || /Electron/.test(userAgent);
      const appName = isApp
        ? 'app'
        : findName(
            [
              [/Edg/, 'Edge'],
              [/OPR/, 'Opera'],
              [/SamsungBrowser/, 'Samsung Internet'],
              [/Firefox|FxiOS/, 'Firefox'],
              [/Chrome|CriOS/, 'Chrome'],
              [/Safari/, 'Safari'],
            ],
            'browser'
          );
      return `${systemName} (${appName})`;
    };

    /**
     * Keep what the game saves on the device (storages and Save States) the same
     * as in the cloud, for a player who is logged in.
     *
     * The device is the reference while playing: the game never waits for the
     * network to save.
     */
    class CloudSavesSynchronizer {
      private _runtimeGame: gdjs.RuntimeGame;
      private _stateKey: string;
      private _stopListeningToGameHidden: () => void;

      /** True while the loading screen waits for the cloud saves. */
      private _isLoadingGame = true;
      private _choicePromise: Promise<unknown> | null = null;
      private _resolveLogin: (() => void) | null = null;
      private _synchronizedPlayerId: string | null = null;

      /** Synchronizations are done one after the other. */
      private _queue: Promise<void> = Promise.resolve();
      private _timeoutId: NodeJS.Timeout | null = null;
      private _firstChangeAt = 0;
      private _lastSendAt = 0;
      private _retryDelayInMs = minimumDelayBetweenSendsInMs;

      private _hasStorageChanged = false;
      private _storageChangedAt: number | null = null;
      /** Null for the deleted ones. */
      private _changedSaveStates = new Map<string, StoredSave | null>();

      /** The saves refused by the server, not sent again until the game is restarted. */
      private _refusedSaveIds = new Set<string>();
      private _areRequestsRefused = false;
      private _areSaveStatesAvailable = !!gdjs.saveState;
      private _isStopped = false;
      hasLastSynchronizationFailed = false;

      constructor(runtimeGame: gdjs.RuntimeGame) {
        this._runtimeGame = runtimeGame;
        this._stateKey = `${gdjs.projectData.properties.projectUuid}_cloudSaves${runtimeGame.isPreview() ? '_preview' : ''}`;

        gdjs.evtTools.storage.setStoredObjectChangedCallback(
          this._onStorageChanged
        );
        if (gdjs.saveState) {
          gdjs.saveState.setStoredSaveChangedCallback(
            this._onStoredSaveChanged
          );
        }
        gdjs.playerAuthentication.setUserChangedCallback(this._onUserChanged);
        this._stopListeningToGameHidden = gdjs.onlineData.onGameHidden(
          this._onGameHidden
        );
        window.addEventListener('online', this._onOnline);
      }

      stop() {
        this._isStopped = true;
        gdjs.evtTools.storage.setStoredObjectChangedCallback(null);
        if (gdjs.saveState) gdjs.saveState.setStoredSaveChangedCallback(null);
        gdjs.playerAuthentication.setUserChangedCallback(null);
        this._stopListeningToGameHidden();
        window.removeEventListener('online', this._onOnline);
        if (this._timeoutId) clearTimeout(this._timeoutId);
      }

      hasReachedLimit(): boolean {
        return this._refusedSaveIds.size > 0;
      }

      isSynchronized(): boolean {
        return (
          this._synchronizedPlayerId !== null &&
          this._synchronizedPlayerId ===
            gdjs.playerAuthentication.getUserId() &&
          !this.hasLastSynchronizationFailed &&
          !this._hasStorageChanged &&
          this._changedSaveStates.size === 0 &&
          this._refusedSaveIds.size === 0
        );
      }

      /**
       * Synchronize while the loading screen is displayed.
       * @returns a promise resolved when the game can start.
       */
      async loadGame(): Promise<void> {
        const startTime = Date.now();
        gdjs.playerAuthentication.startAutomaticAuthentication(
          this._runtimeGame
        );
        if (gdjs.playerAuthentication.isWaitingForAutomaticAuthentication()) {
          await Promise.race([
            new Promise<void>((resolve) => {
              this._resolveLogin = resolve;
            }),
            sleep(maximumLoginWaitInMs),
          ]);
          this._resolveLogin = null;
        }

        if (gdjs.playerAuthentication.isAuthenticated()) {
          let areCloudSavesLoaded = false;
          const cloudSavesLoadedPromise = new Promise<void>((resolve) => {
            this.synchronize({
              canReplaceRunningGame: true,
              onCloudSavesLoaded: () => {
                areCloudSavesLoaded = true;
                resolve();
              },
            });
          });
          await Promise.race([
            cloudSavesLoadedPromise,
            sleep(maximumLoadingDurationInMs - (Date.now() - startTime)),
          ]);
          // The time taken by the player to choose is not limited.
          while (!areCloudSavesLoaded && this._choicePromise) {
            await this._choicePromise;
            await Promise.race([
              cloudSavesLoadedPromise,
              sleep(maximumLoadingDurationInMs),
            ]);
          }
        }
        this._isLoadingGame = false;
      }

      /**
       * Compare all the saves of the device with the ones of the cloud.
       *
       * @param canReplaceRunningGame False to not restart a game in which
       * nothing was saved since the cloud changed: this will be done the next
       * time the game starts.
       * @param onCloudSavesLoaded Called when the saves of the device will not
       * be replaced anymore, even in case of failure.
       */
      synchronize({
        canReplaceRunningGame,
        onCloudSavesLoaded,
      }: {
        canReplaceRunningGame: boolean;
        onCloudSavesLoaded?: () => void;
      }): Promise<void> {
        return this._enqueue(async () => {
          const player = gdjs.onlineData.getPlayerWithExpiringToken();
          if (!player) {
            if (gdjs.playerAuthentication.isAuthenticated()) {
              logger.warn(
                'The player must log in again to use cloud saves: their login was made by an older version of the game.'
              );
            }
            throw new gdjs.onlineData.OnlineDataError('not-logged-in');
          }

          this._forgetChanges();
          let cloudSaves: PlayerSave[];
          try {
            cloudSaves = await this._fetch<PlayerSave[]>('GET', 'player-save');
          } catch (error) {
            if (this._isRefusal(error)) {
              this._areRequestsRefused = true;
              logger.warn(
                `Cloud saves are not available for this game (${error.code}).`
              );
            }
            throw error;
          }
          const cloudSavesById = new Map<string, PlayerSave>();
          for (const cloudSave of cloudSaves) {
            cloudSavesById.set(
              `${cloudSave.kind}:${cloudSave.name}`,
              cloudSave
            );
          }

          const saveIds = new Set<string>([
            ...(await this._getDeviceSaveIds()),
            ...cloudSavesById.keys(),
            ...Object.keys(this._getState(player.playerId).saves),
          ]);
          const decisions: Decision[] = [];
          for (const saveId of saveIds) {
            if (!this._isHandled(saveId)) continue;
            const decision = await this._decide(
              saveId,
              cloudSavesById.get(saveId) || null
            );
            if (decision) decisions.push(decision);
          }
          await this._applyDecisions(decisions, {
            canReplaceRunningGame,
            onCloudSavesLoaded,
          });
          this._synchronizedPlayerId = player.playerId;
        }).then(onCloudSavesLoaded);
      }

      /** Send the saves which changed since the last time. */
      private _synchronizeChanges(): Promise<void> {
        if (!gdjs.playerAuthentication.isAuthenticated()) {
          this._forgetChanges();
          return Promise.resolve();
        }
        if (
          this._synchronizedPlayerId !== gdjs.playerAuthentication.getUserId()
        ) {
          return this.synchronize({ canReplaceRunningGame: false });
        }
        return this._enqueue(async () => {
          const saveIds = this._getChangedSaveIds();
          this._forgetChanges();
          await this._applyDecisions(
            saveIds.map((saveId) => ({ action: 'send', saveId })),
            { canReplaceRunningGame: false }
          );
        });
      }

      private _enqueue(synchronization: () => Promise<void>): Promise<void> {
        this._queue = this._queue.then(async () => {
          if (this._areRequestsRefused || this._isStopped) return;
          try {
            await synchronization();
            this.hasLastSynchronizationFailed = false;
            this._retryDelayInMs = minimumDelayBetweenSendsInMs;
          } catch (error) {
            this.hasLastSynchronizationFailed = true;
            if (!gdjs.playerAuthentication.isAuthenticated()) return;
            logger.warn('Unable to synchronize the cloud saves:', error);
            if (
              this._areRequestsRefused ||
              !gdjs.onlineData.getPlayerWithExpiringToken()
            )
              return;

            // All the saves are compared again.
            this._synchronizedPlayerId = null;
            this._schedule(this._retryDelayInMs);
            this._retryDelayInMs = Math.min(
              this._retryDelayInMs * 2,
              maximumRetryDelayInMs
            );
          }
        });
        return this._queue;
      }

      private _schedule(delayInMs: number) {
        if (this._timeoutId) clearTimeout(this._timeoutId);
        this._timeoutId = setTimeout(() => {
          this._timeoutId = null;
          this._synchronizeChanges();
        }, delayInMs);
      }

      private _scheduleAfterChange() {
        // After a failure, wait for the next try.
        if (this.hasLastSynchronizationFailed && this._timeoutId) return;
        const now = Date.now();
        if (!this._firstChangeAt) this._firstChangeAt = now;
        this._schedule(
          Math.max(
            // Don't wait forever for a game saving continuously.
            Math.min(
              now + delayAfterLastChangeInMs,
              this._firstChangeAt + minimumDelayBetweenSendsInMs
            ),
            this._lastSendAt + minimumDelayBetweenSendsInMs
          ) - now
        );
      }

      private _onStorageChanged = () => {
        this._hasStorageChanged = true;
        this._storageChangedAt = Date.now();
        this._scheduleAfterChange();
      };

      private _onStoredSaveChanged = (
        name: string,
        storedSave: StoredSave | null
      ) => {
        this._changedSaveStates.set(name, storedSave);
        if (!storedSave) {
          const saveId = saveStateIdPrefix + name;
          const synchronizedSave = this._getSynchronizedSave(saveId);
          if (synchronizedSave) {
            this._setSynchronizedSave(saveId, {
              ...synchronizedSave,
              isDeleted: true,
            });
          }
        }
        this._scheduleAfterChange();
      };

      private _onUserChanged = () => {
        this._synchronizedPlayerId = null;
        this._refusedSaveIds.clear();
        if (!gdjs.playerAuthentication.isAuthenticated()) return;
        if (this._resolveLogin) this._resolveLogin();
        else if (!this._isLoadingGame)
          this.synchronize({ canReplaceRunningGame: true });
      };

      private _onOnline = () => {
        if (this.hasLastSynchronizationFailed) this._schedule(1000);
      };

      /** Send what changed without waiting, as the game can be closed. */
      private _onGameHidden = () => {
        if (
          !gdjs.onlineData.getPlayerWithExpiringToken() ||
          this._areRequestsRefused
        )
          return;

        let remainingKeepaliveSize = maximumKeepaliveSizeInBytes;
        for (const saveId of new Set([
          // It can also have changed before a failed synchronization.
          storageSaveId,
          ...this._getChangedSaveIds(),
        ])) {
          if (!this._isHandled(saveId)) continue;
          const deviceSave =
            saveId === storageSaveId
              ? this._readStorageSave()
              : this._makeSaveStateDeviceSave(
                  this._changedSaveStates.get(
                    saveId.substring(saveStateIdPrefix.length)
                  ) || null
                );
          const synchronizedSave = this._getSynchronizedSave(saveId);
          if (!deviceSave || this._isUnchanged(deviceSave, synchronizedSave))
            continue;
          if (
            synchronizedSave &&
            synchronizedSave.unansweredSends &&
            synchronizedSave.unansweredSends.some(
              ({ digest }) => digest === deviceSave.digest
            )
          ) {
            // Already being sent: several events are received when a game is closed.
            continue;
          }

          const size = new TextEncoder().encode(
            JSON.stringify(deviceSave.value)
          ).length;
          const keepalive = size < remainingKeepaliveSize;
          if (keepalive) remainingKeepaliveSize -= size;
          this._putSave(
            saveId,
            deviceSave,
            synchronizedSave ? synchronizedSave.revision : 0,
            { keepalive }
          ).catch(() => {
            // It will be sent again with the next synchronization.
          });
        }
        this._storeStorageChangeDate();
      };

      private _getChangedSaveIds(): string[] {
        return [
          ...(this._hasStorageChanged ? [storageSaveId] : []),
          ...[...this._changedSaveStates.keys()].map(
            (name) => saveStateIdPrefix + name
          ),
        ];
      }

      private _forgetChanges() {
        this._storeStorageChangeDate();
        this._hasStorageChanged = false;
        this._changedSaveStates.clear();
        this._firstChangeAt = 0;
        if (this._timeoutId) clearTimeout(this._timeoutId);
        this._timeoutId = null;
      }

      private _isHandled(saveId: string): boolean {
        return (
          !this._refusedSaveIds.has(saveId) &&
          (saveId === storageSaveId
            ? !gdjs.projectData.properties.isStorageSharedWithOtherGames
            : saveId.startsWith(saveStateIdPrefix) &&
              this._areSaveStatesAvailable)
        );
      }

      /**
       * Ask the player what can't be decided automatically, then replace the
       * saves of the device, and finally send the others.
       */
      private async _applyDecisions(
        decisions: Decision[],
        {
          canReplaceRunningGame,
          onCloudSavesLoaded,
        }: {
          canReplaceRunningGame: boolean;
          onCloudSavesLoaded?: () => void;
        }
      ) {
        while (decisions.length) {
          const conflicts = decisions.filter(
            (decision): decision is AskDecision => decision.action === 'ask'
          );
          const choice = conflicts.length
            ? await this._askChoice(conflicts)
            : null;

          const loadDecisions: LoadDecision[] = [];
          const saveIdsToSend: string[] = [];
          for (const decision of decisions) {
            const { saveId } = decision;
            if (decision.action === 'send') {
              saveIdsToSend.push(saveId);
            } else if (decision.action === 'load') {
              if (this._isLoadingGame || canReplaceRunningGame)
                loadDecisions.push(decision);
            } else if (choice === 'cloud') {
              loadDecisions.push({
                action: 'load',
                saveId,
                cloudSave: decision.cloudSave,
                deviceDigest: null,
              });
            } else if (choice === 'device') {
              this._setSynchronizedSave(saveId, {
                revision: decision.cloudSave.revision,
                digest: decision.cloudDigest,
              });
              saveIdsToSend.push(saveId);
            }
          }
          await this._loadCloudSaves(loadDecisions);
          if (onCloudSavesLoaded) onCloudSavesLoaded();

          decisions = [];
          for (const saveId of saveIdsToSend) {
            const decision = await this._sendSave(saveId);
            if (decision) decisions.push(decision);
          }
        }
      }

      /**
       * Choose what to do with a save of the cloud (null if there is none, and
       * with its value if it's already known).
       */
      private async _decide(
        saveId: string,
        cloudSave: PlayerSave | null
      ): Promise<Decision | null> {
        let synchronizedSave = this._getSynchronizedSave(saveId);
        let deviceSave = await this._readDeviceSave(saveId);

        if (!cloudSave) {
          // Nothing tells if it was deleted on purpose or if it expired (in
          // previews): a save is never deleted from the device.
          this._setSynchronizedSave(saveId, null);
          return deviceSave ? { action: 'send', saveId } : null;
        }
        if (
          synchronizedSave &&
          synchronizedSave.revision === cloudSave.revision
        ) {
          if (synchronizedSave.isDeleted && !deviceSave)
            return { action: 'send', saveId };
          if (deviceSave) {
            return this._isUnchanged(deviceSave, synchronizedSave)
              ? null
              : { action: 'send', saveId };
          }
        }

        if (cloudSave.value === undefined) {
          cloudSave = await this._fetch<PlayerSave>(
            'GET',
            `player-save/${encodeURIComponent(saveId)}`
          );
          // The game can save while the request is done.
          deviceSave = await this._readDeviceSave(saveId);
        }
        if (saveId === storageSaveId && !synchronizedSave) {
          this._importSharedStorages(cloudSave.value);
          deviceSave = this._readStorageSave();
        }
        const cloudDigest = this._computeValueDigest(saveId, cloudSave.value);

        if (!deviceSave) {
          return { action: 'load', saveId, cloudSave, deviceDigest: '' };
        }
        if (cloudDigest === deviceSave.digest) {
          this._setSynchronizedSave(saveId, {
            revision: cloudSave.revision,
            digest: cloudDigest,
          });
          return null;
        }
        const acceptedSend = this._findAcceptedSend(
          synchronizedSave,
          cloudSave
        );
        if (acceptedSend) {
          synchronizedSave = acceptedSend;
          this._setSynchronizedSave(saveId, acceptedSend);
          if (acceptedSend.revision === cloudSave.revision)
            return { action: 'send', saveId };
        }
        return this._isUnchanged(deviceSave, synchronizedSave)
          ? {
              action: 'load',
              saveId,
              cloudSave,
              deviceDigest: deviceSave.digest,
            }
          : { action: 'ask', saveId, cloudSave, cloudDigest, deviceSave };
      }

      /**
       * Find what the cloud accepted from this device without the device
       * receiving the answer. Another device may have continued from it.
       */
      private _findAcceptedSend(
        synchronizedSave: SynchronizedSave | null,
        { deviceRevisions }: PlayerSave
      ): SynchronizedSave | null {
        if (!synchronizedSave || !deviceRevisions) return null;
        for (const { digest, deviceId } of synchronizedSave.unansweredSends ||
          []) {
          const revision = deviceRevisions[deviceId] || 0;
          if (revision > synchronizedSave.revision) return { revision, digest };
        }
        return null;
      }

      /** Ask once for all the saves: they are a single progress for the player. */
      private async _askChoice(
        conflicts: AskDecision[]
      ): Promise<CloudSaveChoice | null> {
        const isGameRunning = !this._isLoadingGame;
        if (isGameRunning) await this._waitForSceneDisplayed();
        const wasPaused = this._runtimeGame.isPaused();
        if (isGameRunning) this._runtimeGame.pause(true);
        const lastCloudSave = conflicts
          .map(({ cloudSave }) => cloudSave)
          .reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
        const choicePromise = gdjs.onlineData.askCloudSaveChoice(
          this._runtimeGame,
          {
            deviceDate:
              Math.max(
                ...conflicts.map(({ deviceSave }) => deviceSave.changedAt || 0)
              ) || null,
            cloudDate: lastCloudSave.updatedAt,
            cloudDeviceName: lastCloudSave.deviceName,
          }
        );
        this._choicePromise = choicePromise;
        const playerId = gdjs.playerAuthentication.getUserId();
        try {
          const choice = await choicePromise;
          this._throwIfPlayerChanged(playerId);
          return choice;
        } finally {
          this._choicePromise = null;
          if (isGameRunning) this._runtimeGame.pause(wasPaused);
        }
      }

      /** A scene being loaded pauses the game, and can't be replaced. */
      private async _waitForSceneDisplayed() {
        while (
          !this._runtimeGame.getSceneStack().wasFirstSceneLoaded() ||
          this._runtimeGame.isLoadingScreenDisplayed()
        ) {
          await sleep(100);
        }
      }

      private async _loadCloudSaves(cloudSavesToLoad: LoadDecision[]) {
        if (!cloudSavesToLoad.length) return;
        if (!this._isLoadingGame) await this._waitForSceneDisplayed();

        let hasLoadedCloudSave = false;
        let storageToLoad: LoadDecision | null = null;
        for (const cloudSaveToLoad of cloudSavesToLoad) {
          if (cloudSaveToLoad.saveId === storageSaveId) {
            storageToLoad = cloudSaveToLoad;
            continue;
          }
          const { saveId, cloudSave } = cloudSaveToLoad;
          if (!(await this._canStillLoad(cloudSaveToLoad))) continue;
          await gdjs.saveState.writeStoredSave(cloudSave.name, cloudSave.value);
          this._onSaveLoaded(saveId, cloudSave);
          hasLoadedCloudSave = true;
        }
        // The storages are replaced last, so that the game can't save before
        // being restarted.
        if (storageToLoad && (await this._canStillLoad(storageToLoad))) {
          const storageValue = this._normalizeStorageValue(
            storageToLoad.cloudSave.value
          );
          const deviceStorageNames = Object.keys(this._readStorageValue());
          for (const name of new Set([
            ...deviceStorageNames,
            ...Object.keys(storageValue),
          ])) {
            gdjs.evtTools.storage.replaceStoredObject(
              name,
              storageValue[name] || {}
            );
          }
          this._onSaveLoaded(storageSaveId, storageToLoad.cloudSave);
          this._hasStorageChanged = false;
          hasLoadedCloudSave = true;
        }
        if (!hasLoadedCloudSave) return;

        if (!this._isLoadingGame && isAutomaticRestartEnabled) {
          logger.info('Restarting the game with the progress of the cloud.');
          this._runtimeGame.restartAtFirstScene();
        }
        hasCloudSaveJustBeenLoaded = true;
      }

      /** The game can have saved since the decision was taken. */
      private async _canStillLoad({
        saveId,
        deviceDigest,
      }: LoadDecision): Promise<boolean> {
        if (deviceDigest === null) return true;
        const deviceSave = await this._readDeviceSave(saveId);
        return (deviceSave ? deviceSave.digest : '') === deviceDigest;
      }

      private _onSaveLoaded(saveId: string, cloudSave: PlayerSave) {
        this._setSynchronizedSave(saveId, {
          revision: cloudSave.revision,
          digest: this._computeValueDigest(saveId, cloudSave.value),
        });
        if (saveId === storageSaveId) {
          this._storageChangedAt = cloudSave.updatedAt;
          this._storeStorageChangeDate();
        }
      }

      /**
       * Send a save of the device (or its deletion) if it changed.
       * @returns what to do if the cloud changed in the meantime.
       */
      private async _sendSave(saveId: string): Promise<Decision | null> {
        if (!this._isHandled(saveId)) return null;
        const synchronizedSave = this._getSynchronizedSave(saveId);
        const deviceSave = await this._readDeviceSave(saveId);
        try {
          if (!deviceSave) {
            if (!synchronizedSave || !synchronizedSave.isDeleted) return null;
            await this._fetch(
              'DELETE',
              `player-save/${encodeURIComponent(saveId)}`
            );
            this._setSynchronizedSave(saveId, null);
            // The saves which were too many can now be sent.
            this._refusedSaveIds.clear();
            return null;
          }
          if (this._isUnchanged(deviceSave, synchronizedSave)) return null;

          await this._putSave(
            saveId,
            deviceSave,
            synchronizedSave ? synchronizedSave.revision : 0,
            { keepalive: false }
          );
        } catch (error) {
          if (
            error instanceof gdjs.onlineData.OnlineDataError &&
            error.status === 409 &&
            error.data &&
            error.data.playerSave
          ) {
            return this._decide(saveId, error.data.playerSave);
          }
          if (!this._isRefusal(error)) throw error;

          this._refusedSaveIds.add(saveId);
          logger.warn(
            error.code === 'player-save/too-large'
              ? `The cloud save "${saveId}" is too large: it stays on this device only.`
              : error.code === 'player-save/too-many' ||
                  error.code === 'player-save/storage-full'
                ? `The player has too many or too large cloud saves for this game: "${saveId}" stays on this device only.`
                : `The cloud save "${saveId}" was refused (${error.code}): it stays on this device only.`
          );
        }
        return null;
      }

      private async _putSave(
        saveId: string,
        deviceSave: DeviceSave,
        baseRevision: number,
        { keepalive }: { keepalive: boolean }
      ) {
        this._lastSendAt = Date.now();
        const synchronizedSave = this._getSynchronizedSave(saveId);
        const unansweredSends = (
          (synchronizedSave && synchronizedSave.unansweredSends) ||
          []
        ).filter(({ digest }) => digest !== deviceSave.digest);
        const deviceId = this._getDeviceId({
          shouldReplace: unansweredSends.length > 0,
        });
        this._setSynchronizedSave(saveId, {
          revision: baseRevision,
          digest: synchronizedSave ? synchronizedSave.digest : '',
          unansweredSends: [
            ...unansweredSends,
            { digest: deviceSave.digest, deviceId },
          ].slice(-5),
        });
        const { revision } = await this._fetch<PlayerSave>(
          'PUT',
          `player-save/${encodeURIComponent(saveId)}`,
          {
            body: {
              value: deviceSave.value,
              baseRevision,
              deviceName: getDeviceName(),
              deviceId,
            },
            keepalive,
          }
        );
        const newSynchronizedSave = this._getSynchronizedSave(saveId);
        // Another request, sent when the game was hidden, can be finished before.
        if (newSynchronizedSave && newSynchronizedSave.revision > revision)
          return;
        const sends =
          (newSynchronizedSave && newSynchronizedSave.unansweredSends) || [];
        this._setSynchronizedSave(saveId, {
          revision,
          digest: deviceSave.digest,
          // Something else can have been sent in the meantime.
          unansweredSends: sends.slice(
            sends.findIndex(({ digest }) => digest === deviceSave.digest) + 1
          ),
        });
      }

      private async _fetch<T>(
        method: 'GET' | 'PUT' | 'DELETE',
        path: string,
        options?: { body: object; keepalive: boolean }
      ): Promise<T> {
        const playerId = gdjs.playerAuthentication.getUserId();
        const { data } = await gdjs.onlineData.fetchOnlineData<T>(
          this._runtimeGame,
          {
            method,
            path,
            asPlayer: true,
            shouldSkipCache: true,
            ...options,
          }
        );
        this._throwIfPlayerChanged(playerId);
        return data;
      }

      /** The save of a player must never be mixed with the one of another. */
      private _throwIfPlayerChanged(playerId: string) {
        if (gdjs.playerAuthentication.getUserId() !== playerId)
          throw new gdjs.onlineData.OnlineDataError('player-changed');
      }

      /** @returns true if trying again would be useless. */
      private _isRefusal(
        error: unknown
      ): error is gdjs.onlineData.OnlineDataError {
        return (
          error instanceof gdjs.onlineData.OnlineDataError &&
          [400, 403, 404, 413].includes(error.status)
        );
      }

      private _isUnchanged(
        deviceSave: DeviceSave,
        synchronizedSave: SynchronizedSave | null
      ): boolean {
        return (
          !!synchronizedSave &&
          synchronizedSave.revision > 0 &&
          synchronizedSave.digest === deviceSave.digest
        );
      }

      private async _getDeviceSaveIds(): Promise<string[]> {
        if (!this._areSaveStatesAvailable) return [storageSaveId];
        try {
          const storedSaves = await gdjs.saveState.getStoredSaves();
          return [
            storageSaveId,
            ...storedSaves.map(({ name }) => saveStateIdPrefix + name),
          ];
        } catch (error) {
          // Some browsers refuse it in private windows.
          logger.warn('The Save States of the device can not be read:', error);
          this._areSaveStatesAvailable = false;
          return [storageSaveId];
        }
      }

      private async _readDeviceSave(
        saveId: string
      ): Promise<DeviceSave | null> {
        if (saveId === storageSaveId) return this._readStorageSave();
        const name = saveId.substring(saveStateIdPrefix.length);
        return this._makeSaveStateDeviceSave(
          await gdjs.saveState.getStoredSave(name)
        );
      }

      private _makeSaveStateDeviceSave(
        storedSave: StoredSave | null
      ): DeviceSave | null {
        return (
          storedSave && {
            value: storedSave,
            digest: computeDigest(JSON.stringify(storedSave)),
            changedAt: storedSave.metadata.updatedAt || null,
          }
        );
      }

      private _readStorageSave(): DeviceSave | null {
        const value = this._readStorageValue();
        // A storage which was read by the game exists, but is empty.
        if (
          Object.keys(value).length === 0 &&
          !this._getSynchronizedSave(storageSaveId)
        )
          return null;

        return {
          value,
          digest: this._computeValueDigest(storageSaveId, value),
          changedAt:
            this._storageChangedAt || this._readState().storageChangedAt,
        };
      }

      /**
       * Games exported before the id of the game was added to the keys stored
       * their data without it. Do like when the game reads it, so that it's not
       * ignored when it's compared with the cloud.
       */
      private _importSharedStorages(cloudValue: {
        [storageName: string]: object;
      }) {
        const { getStoredObjectNames, readStoredObject, replaceStoredObject } =
          gdjs.evtTools.storage;
        const deviceStorageNames = getStoredObjectNames();
        for (const name of Object.keys(
          this._normalizeStorageValue(cloudValue)
        )) {
          if (deviceStorageNames.includes(name)) continue;
          try {
            const sharedObject = JSON.parse(readStoredObject(name) || 'null');
            if (sharedObject) replaceStoredObject(name, sharedObject);
          } catch {
            // Storages that can't be read by the game are ignored.
          }
        }
      }

      private _readStorageValue(): { [storageName: string]: object } {
        const value = {};
        for (const name of gdjs.evtTools.storage.getStoredObjectNames()) {
          try {
            value[name] = JSON.parse(
              gdjs.evtTools.storage.readStoredObject(name) || '{}'
            );
          } catch {
            // Storages that can't be read by the game are ignored.
          }
        }
        return this._normalizeStorageValue(value);
      }

      /** Ignore what must stay on the device and what is empty. */
      private _normalizeStorageValue(value: {
        [storageName: string]: object;
      }): { [storageName: string]: object } {
        if (!value || typeof value !== 'object') return {};
        const deviceOnlyStorageNames = (
          gdjs.projectData.properties.deviceOnlyStorageNames || ''
        )
          .split(',')
          .map((name) => name.trim());
        const normalizedValue = {};
        for (const name of Object.keys(value).sort()) {
          const storedObject = value[name];
          if (
            !deviceOnlyStorageNames.includes(name) &&
            storedObject &&
            typeof storedObject === 'object' &&
            Object.keys(storedObject).length > 0
          ) {
            normalizedValue[name] = storedObject;
          }
        }
        return normalizedValue;
      }

      private _computeValueDigest(saveId: string, value: any): string {
        return computeDigest(
          JSON.stringify(
            saveId === storageSaveId
              ? this._normalizeStorageValue(value)
              : value
          )
        );
      }

      private _readState(): SynchronizationState {
        try {
          const state = JSON.parse(
            window.localStorage.getItem(this._stateKey) || 'null'
          );
          if (state && state.saves) return state;
        } catch (error) {
          logger.warn('Unable to read the state of the cloud saves:', error);
        }
        return {
          playerId: '',
          deviceId: gdjs.makeUuid(),
          storageChangedAt: null,
          saves: {},
        };
      }

      private _writeState(state: SynchronizationState) {
        try {
          window.localStorage.setItem(this._stateKey, JSON.stringify(state));
        } catch (error) {
          logger.warn('Unable to store the state of the cloud saves:', error);
        }
      }

      /**
       * The saves of another player are not kept: nothing tells what they
       * became on this device.
       */
      private _getState(playerId: string): SynchronizationState {
        const state = this._readState();
        return state.playerId === playerId
          ? state
          : { ...state, playerId, deviceId: gdjs.makeUuid(), saves: {} };
      }

      private _getDeviceId({
        shouldReplace,
      }: {
        shouldReplace: boolean;
      }): string {
        const state = this._getState(gdjs.playerAuthentication.getUserId());
        if (shouldReplace) state.deviceId = gdjs.makeUuid();
        this._writeState(state);
        return state.deviceId;
      }

      private _getSynchronizedSave(saveId: string): SynchronizedSave | null {
        return (
          this._getState(gdjs.playerAuthentication.getUserId()).saves[saveId] ||
          null
        );
      }

      private _setSynchronizedSave(
        saveId: string,
        synchronizedSave: SynchronizedSave | null
      ) {
        const playerId = gdjs.playerAuthentication.getUserId();
        if (!playerId) return;
        const state = this._getState(playerId);
        if (synchronizedSave) state.saves[saveId] = synchronizedSave;
        else delete state.saves[saveId];
        this._writeState(state);
      }

      private _storeStorageChangeDate() {
        if (!this._storageChangedAt) return;
        this._writeState({
          ...this._readState(),
          storageChangedAt: this._storageChangedAt,
        });
      }
    }

    let synchronizer: CloudSavesSynchronizer | null = null;

    gdjs.registerGameLoadingCallback(async (runtimeGame) => {
      if (synchronizer) synchronizer.stop();
      synchronizer = null;
      const { areCloudSavesEnabled, projectUuid } =
        runtimeGame.getGameData().properties;
      if (!areCloudSavesEnabled || !projectUuid) return;

      try {
        synchronizer = new CloudSavesSynchronizer(runtimeGame);
        await synchronizer.loadGame();
      } catch (error) {
        // Never prevent the game from starting.
        logger.error('Unable to load the cloud saves:', error);
      }
    });

    /** Action to synchronize without waiting for the automatic synchronization. */
    export const synchronizeCloudSaves = (): gdjs.PromiseTask => {
      if (!synchronizer) {
        logger.warn(
          'Cloud saves are not enabled: enable them in the properties of the game.'
        );
        return new gdjs.PromiseTask(Promise.resolve());
      }
      return new gdjs.PromiseTask(
        synchronizer.synchronize({ canReplaceRunningGame: true })
      );
    };

    /**
     * Action to choose if the game is restarted at its first scene when a cloud
     * save is loaded while playing.
     */
    export const enableAutomaticRestart = (enable: boolean) => {
      isAutomaticRestartEnabled = enable;
    };

    /** Condition to check if everything saved on the device is also in the cloud. */
    export const areCloudSavesSynchronized = (): boolean =>
      !!synchronizer && synchronizer.isSynchronized();

    /**
     * Condition to check if the saves of the device were just replaced by the
     * ones of the cloud.
     */
    export const isCloudSaveJustLoaded = (): boolean =>
      hasCloudSaveJustBeenLoaded;

    /** Condition to check if the last synchronization failed. */
    export const hasLastCloudSavesSynchronizationFailed = (): boolean =>
      !!synchronizer && synchronizer.hasLastSynchronizationFailed;

    /** Condition to check if a save can't be sent, as it's too large or the player has too many. */
    export const isCloudSavesLimitReached = (): boolean =>
      !!synchronizer && synchronizer.hasReachedLimit();
  }
}
