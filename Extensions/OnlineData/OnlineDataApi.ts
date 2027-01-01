namespace gdjs {
  const logger = new gdjs.Logger('Online data');

  /** @category Other extensions > Online Data */
  export namespace onlineData {
    const requestTimeoutInMs = 30 * 1000;

    /**
     * An error with a code that can be read in events. It's the one sent by the
     * server (like "shared-item/too-large"), or one of these:
     * - "not-logged-in": the player must log in to do this.
     * - "login-too-old": the player must log in again.
     * - "network-error": the server can't be reached.
     * - "http-404", "http-500"...: the server refused without giving a code.
     */
    export class OnlineDataError extends Error {
      code: string;
      status: number;
      /** The body of the answer, if any. */
      data: any;

      constructor(code: string, status: number = 0, data: any = null) {
        super(`Online data request failed: ${code}`);
        this.code = code;
        this.status = status;
        this.data = data;
      }
    }

    /** @returns null if the player can't use online data as a logged in player. */
    export const getPlayerWithExpiringToken = (): {
      playerId: string;
      playerToken: string;
    } | null => {
      const playerId = gdjs.playerAuthentication.getUserId();
      const playerToken = gdjs.playerAuthentication.getUserToken();
      return playerId &&
        playerToken &&
        gdjs.playerAuthentication.isUserTokenExpiring()
        ? { playerId, playerToken }
        : null;
    };

    /**
     * Make a request about the game to the online data service.
     * @throws {OnlineDataError}
     */
    export const fetchOnlineData = async <T>(
      runtimeGame: gdjs.RuntimeGame,
      {
        method,
        path,
        searchParams,
        body,
        asPlayer,
        keepalive,
        shouldSkipCache,
      }: {
        method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
        path: string;
        searchParams?: Record<string, string>;
        body?: object;
        asPlayer: boolean;
        /** To finish the request even if the game is closed. */
        keepalive?: boolean;
        shouldSkipCache?: boolean;
      }
    ): Promise<{ data: T; nextPageSearchParams: URLSearchParams | null }> => {
      const rootApi = runtimeGame.isUsingGDevelopDevelopmentEnvironment()
        ? 'https://api-dev.gdevelop.io'
        : 'https://api.gdevelop.io';
      const url = new URL(
        `${rootApi}/play/game/${gdjs.projectData.properties.projectUuid}/${path}`
      );
      for (const name in searchParams) {
        url.searchParams.set(name, searchParams[name]);
      }
      if (runtimeGame.isPreview()) url.searchParams.set('isPreview', 'true');

      const headers: Record<string, string> = {};
      if (body) headers['Content-Type'] = 'application/json';
      const player = getPlayerWithExpiringToken();
      if (asPlayer) {
        if (!player) {
          throw new OnlineDataError(
            gdjs.playerAuthentication.isAuthenticated()
              ? 'login-too-old'
              : 'not-logged-in'
          );
        }
        url.searchParams.set('playerId', player.playerId);
        headers['Authorization'] = `player-game-token ${player.playerToken}`;
      }

      const abortController = new AbortController();
      const timeoutId = setTimeout(
        () => abortController.abort(),
        requestTimeoutInMs
      );
      let response: Response;
      let text: string;
      try {
        response = await fetch(url.toString(), {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
          keepalive,
          cache: shouldSkipCache ? 'no-cache' : 'default',
          signal: abortController.signal,
        });
        text = await response.text();
      } catch (error) {
        // The answer can't be read by the browser when the token is refused
        // before reaching the service, which looks like a network error.
        if (asPlayer && player && navigator.onLine) {
          gdjs.playerAuthentication.handleRefusedUserToken(
            runtimeGame,
            player.playerToken,
            { isRevoked: false }
          );
        }
        throw new OnlineDataError('network-error');
      } finally {
        clearTimeout(timeoutId);
      }

      let data: any = null;
      try {
        data = JSON.parse(text);
      } catch {
        // Some answers are not in JSON, like "OK".
      }

      if (!response.ok) {
        const code = (data && data.code) || `http-${response.status}`;
        if (asPlayer && player && response.status === 401) {
          gdjs.playerAuthentication.handleRefusedUserToken(
            runtimeGame,
            player.playerToken,
            { isRevoked: code === 'player-token/revoked' }
          );
        }
        throw new OnlineDataError(code, response.status, data);
      }

      const nextPageLink = /<([^>]*)>;\s*rel="?next"?/.exec(
        response.headers.get('link') || ''
      );
      return {
        data: data as T,
        nextPageSearchParams: nextPageLink
          ? new URL(nextPageLink[1], rootApi).searchParams
          : null,
      };
    };

    let lastRequestErrorCode = '';

    /**
     * Run a request made by an action, which can be awaited in events. Its
     * failure is known with a condition and an expression.
     */
    export const runActionRequest = (
      description: string,
      request: () => Promise<void>
    ): gdjs.PromiseTask =>
      new gdjs.PromiseTask(
        (async () => request())().then(
          () => {
            lastRequestErrorCode = '';
          },
          (error) => {
            lastRequestErrorCode =
              error instanceof OnlineDataError ? error.code : 'unknown-error';
            logger.error(`Unable to ${description}:`, error);
          }
        )
      );

    /** Condition to check if the last finished action using online data failed. */
    export const hasLastRequestFailed = (): boolean => !!lastRequestErrorCode;

    /** The reason of the failure of the last finished action, or an empty string. */
    export const getLastRequestErrorCode = (): string => lastRequestErrorCode;

    /**
     * Call a function when the game can be closed at any time: it's hidden, or
     * the mobile app is sent to the background.
     * @returns a function to stop it.
     */
    export const onGameHidden = (callback: () => void): (() => void) => {
      const onVisibilityChange = () => {
        if (document.visibilityState === 'hidden') callback();
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('pagehide', callback);
      // Cordova event.
      document.addEventListener('pause', callback);
      return () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('pagehide', callback);
        document.removeEventListener('pause', callback);
      };
    };
  }
}
