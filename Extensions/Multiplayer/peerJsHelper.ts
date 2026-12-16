/// <reference path="peerjs.d.ts" />
namespace gdjs {
  const logger = new gdjs.Logger('Multiplayer');

  /** @category Multiplayer */
  export namespace multiplayerPeerJsHelper {
    /**
     * The type of the data that is sent across peerjs.
     * We use UInt8Array to send compressed data, but we only manipulate objects once received.
     */
    type NetworkMessage = {
      messageName: string;
      data: Uint8Array | string;
    };

    type PeerJSInitOptions = {
      onPeerUnavailable?: () => void;
    };

    /** @category Multiplayer */
    export type CompressionMethod = 'none' | 'cs:gzip' | 'cs:deflate';

    /**
     * Helper to discard invalid messages when received.
     */
    const isValidNetworkMessage = (
      message: unknown
    ): message is NetworkMessage =>
      typeof message === 'object' &&
      message !== null &&
      typeof message['messageName'] === 'string' &&
      typeof message['data'] === 'object';

    export interface IMessageData {
      readonly data: any; // The data sent with the message, an object with unknown content.
      readonly sender: String;
      getData(): any;
      getSender(): string;
    }
    /**
     * The data bound to a message name.
     * @category Multiplayer
     */
    export class MessageData implements IMessageData {
      public readonly data: any;
      public readonly sender: string;
      constructor(data: object, sender: string) {
        this.data = data;
        this.sender = sender;
      }
      public getData(): any {
        return this.data;
      }
      public getSender(): string {
        return this.sender;
      }
    }

    export interface IMessagesList {
      getName(): string;
      getMessages(): IMessageData[];
      pushMessage(data: object, sender: string): void;
    }
    /** @category Multiplayer */
    export class MessagesList implements IMessagesList {
      private readonly data: IMessageData[] = [];
      private readonly messageName: string;

      constructor(messageName: string) {
        this.messageName = messageName;
      }

      public getName(): string {
        return this.messageName;
      }

      public getMessages(): IMessageData[] {
        return this.data;
      }

      public pushMessage(data: object, sender: string): void {
        this.data.push(new MessageData(data, sender));
      }
    }

    /**
     * The peer to peer configuration.
     */
    let peerConfig: Peer.PeerJSOption = { debug: 1 };

    /**
     * The p2p client.
     */
    let peer: Peer<NetworkMessage> | null = null;

    /**
     * All connected p2p clients, keyed by their ID.
     */
    const connections = new Map<string, Peer.DataConnection<NetworkMessage>>();

    /**
     * Connections being established. They can stay so forever, while still
     * using the relay (TURN) servers, if no route to the peer is found.
     */
    const pendingConnections = new Set<Peer.DataConnection<NetworkMessage>>();

    /**
     * IDs of the connected peers reached through a relay (TURN) server.
     */
    const relayedPeerIds = new Set<string>();
    // The route of a connection can change while connected.
    const RELAY_CHECK_INTERVAL_IN_MS = 10000;
    const UNKNOWN_ROUTE_RETRY_INTERVAL_IN_MS = 1000;

    /**
     * IDs of the connected peers who are not answering, but may come back.
     */
    const interruptedPeerIds = new Set<string>();
    // Must be the same for all the players: when the host is lost, the backend only waits
    // for 3 seconds to receive the host change requests of everyone.
    const MAX_INTERRUPTION_DURATION_IN_MS = 5000;
    const CONNECTION_CHECK_INTERVAL_IN_MS = 1000;

    /**
     * Contains a map of message triggered by other p2p clients.
     * It is keyed by the event name.
     */
    const allMessages = new Map<string, IMessagesList>();

    /**
     * True if PeerJS is initialized and ready.
     */
    let ready = false;

    let _peerIdToConnectToOnceReady: string | null = null;

    /**
     * List of IDs of peers that just disconnected.
     */
    const justDisconnectedPeers: string[] = [];

    /**
     * List of IDs of peers that just remotely initiated a connection.
     */
    const justConnectedPeers: string[] = [];

    /**
     * The compression method used to compress data sent over the network.
     */
    let compressionMethod: CompressionMethod = 'none';
    export const setCompressionMethod = (method: CompressionMethod) => {
      compressionMethod = method;
    };

    /**
     * Helper function to compress data sent over the network.
     */
    async function compressData(data: object): Promise<Uint8Array | string> {
      if (compressionMethod === 'none') {
        // If no compression is used, we just stringify the data,
        // PeerJS will compress it to binary data.
        const jsonString = JSON.stringify(data);
        return jsonString;
      }

      const compressionStreamFormat =
        compressionMethod === 'cs:gzip' ? 'gzip' : 'deflate';

      const jsonString = JSON.stringify(data);
      const encoder = new TextEncoder();
      const array = encoder.encode(jsonString);

      // @ts-ignore - We checked that CompressionStream is available in the browser.
      const cs = new CompressionStream(compressionStreamFormat);
      const writer = cs.writable.getWriter();
      writer.write(array);
      writer.close();

      const compressedStream = cs.readable;
      const reader = compressedStream.getReader();
      const chunks: any[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
      }

      const compressedData = new Uint8Array(
        chunks.reduce((acc, chunk) => acc.concat(Array.from(chunk)), [])
      );
      return compressedData;
    }

    /**
     * Helper function to decompress data received over the network.
     * It returns the parsed JSON object, if valid, or undefined.
     */
    async function decompressData(
      receivedData: Uint8Array | string
    ): Promise<object | undefined> {
      if (compressionMethod === 'none') {
        // If no compression is used, we just parse the data.
        if (typeof receivedData !== 'string') {
          logger.error(
            `Error while parsing message using compressionMethod ${compressionMethod}: received data is not a string.`
          );
          return;
        }

        try {
          const parsedData = JSON.parse(receivedData);
          return parsedData;
        } catch (e) {
          logger.error(
            `Error while parsing message: ${(e as Error).toString()}`
          );
          return;
        }
      }
      const compressionStreamFormat =
        compressionMethod === 'cs:gzip' ? 'gzip' : 'deflate';

      // @ts-ignore - We checked that DecompressionStream is available in the browser.
      const ds = new DecompressionStream(compressionStreamFormat);
      const writer = ds.writable.getWriter();
      writer.write(receivedData);
      writer.close();

      const decompressedStream = ds.readable;
      const reader = decompressedStream.getReader();
      const chunks: any[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
      }

      const decompressedData = new Uint8Array(
        chunks.reduce((acc, chunk) => acc.concat(Array.from(chunk)), [])
      );
      const decoder = new TextDecoder();
      const jsonStringData = decoder.decode(decompressedData); // Convert Uint8Array back to string
      try {
        const parsedData = JSON.parse(jsonStringData);
        return parsedData;
      } catch (e) {
        logger.error(`Error while parsing message: ${(e as Error).toString()}`);
        return;
      }
    }

    /**
     * Helper function to get the messages list for a given message name.
     */
    export const getOrCreateMessagesList = (
      messageName: string
    ): IMessagesList => {
      const messagesList = allMessages.get(messageName);
      if (messagesList) return messagesList;
      const newMessagesList = new MessagesList(messageName);
      allMessages.set(messageName, newMessagesList);
      return newMessagesList;
    };

    const _onReady = () => {
      ready = true;
      if (_peerIdToConnectToOnceReady) {
        connect(_peerIdToConnectToOnceReady);
        _peerIdToConnectToOnceReady = null;
      }
    };

    /**
     * Returns true if the connection goes through a relay (TURN) server, false if
     * it is direct, and null if the route is not known (yet).
     */
    const isConnectionRelayed = async (
      connection: Peer.DataConnection<NetworkMessage>
    ): Promise<boolean | null> => {
      if (!connection.peerConnection) return null;

      const stats = new Map<string, any>();
      (await connection.peerConnection.getStats()).forEach((report) => {
        stats.set(report.id, report);
      });
      const reports = Array.from(stats.values());

      const transport = reports.find(
        (report) =>
          report.type === 'transport' && report.selectedCandidatePairId
      );
      const selectedCandidatePair = transport
        ? stats.get(transport.selectedCandidatePairId)
        : // Not all browsers tell the candidate pair used by the transport.
          reports.find(
            (report) =>
              report.type === 'candidate-pair' &&
              (report.selected ||
                (report.nominated && report.state === 'succeeded'))
          );
      if (!selectedCandidatePair) return null;

      return [
        selectedCandidatePair.localCandidateId,
        selectedCandidatePair.remoteCandidateId,
      ].some((candidateId) => {
        const candidate = stats.get(candidateId);
        return !!candidate && candidate.candidateType === 'relay';
      });
    };

    /**
     * Regularly check if the connection goes through a relay (TURN) server,
     * until it is closed.
     */
    const watchConnectionRoute = async (
      connection: Peer.DataConnection<NetworkMessage>
    ) => {
      let isRelayed: boolean | null = null;
      try {
        isRelayed = await isConnectionRelayed(connection);
      } catch (error) {
        logger.warn(
          `Unable to know if the connection to peer ${connection.peer} is relayed: ${error}`
        );
      }
      if (connections.get(connection.peer) !== connection) return;

      if (isRelayed && !relayedPeerIds.has(connection.peer)) {
        relayedPeerIds.add(connection.peer);
        logger.info(
          `Connection to peer ${connection.peer} uses a TURN relay: synchronization limited to ${gdjs.multiplayer.RELAYED_PEER_MAX_SYNC_RATE} updates per second.`
        );
      } else if (isRelayed === false) {
        relayedPeerIds.delete(connection.peer);
      }

      setTimeout(
        () => watchConnectionRoute(connection),
        isRelayed === null
          ? UNKNOWN_ROUTE_RETRY_INTERVAL_IN_MS
          : RELAY_CHECK_INTERVAL_IN_MS
      );
    };

    const getConnectionStatus = ({
      peerConnection,
    }: Peer.DataConnection<NetworkMessage>):
      | 'connected'
      | 'interrupted'
      | 'lost' => {
      // PeerJS removes it when the connection is closed.
      if (!peerConnection) return 'lost';
      const states = [
        peerConnection.connectionState,
        peerConnection.iceConnectionState,
      ];
      if (states.includes('failed') || states.includes('closed')) return 'lost';
      return states.includes('disconnected') ? 'interrupted' : 'connected';
    };

    /**
     * Watch the connection until it's closed. When the network is interrupted, let some
     * time to the connection to come back before considering that the peer is disconnected.
     */
    const watchConnectionStatus = (
      connection: Peer.DataConnection<NetworkMessage>
    ) => {
      let interruptionTimeout: ReturnType<typeof setTimeout> | null = null;

      const updateStatus = () => {
        if (connections.get(connection.peer) !== connection) {
          if (interruptionTimeout) clearTimeout(interruptionTimeout);
          clearInterval(checkInterval);
          return;
        }

        const status = getConnectionStatus(connection);
        if (
          status === 'lost' ||
          (status === 'interrupted' &&
            !interruptionTimeout &&
            !gdjs.multiplayerMessageManager.canWaitForInterruptedPeers())
        ) {
          _closeConnection(connection);
        } else if (status === 'interrupted' && !interruptionTimeout) {
          logger.info(
            `Connection to peer ${connection.peer} is interrupted, waiting for it to come back.`
          );
          interruptedPeerIds.add(connection.peer);
          interruptionTimeout = setTimeout(() => {
            interruptionTimeout = null;
            if (
              connections.get(connection.peer) !== connection ||
              getConnectionStatus(connection) === 'connected'
            ) {
              interruptedPeerIds.delete(connection.peer);
              return;
            }
            logger.info(
              `Connection to peer ${connection.peer} did not come back, closing it.`
            );
            _closeConnection(connection);
          }, MAX_INTERRUPTION_DURATION_IN_MS);
        } else if (status === 'connected' && interruptionTimeout) {
          logger.info(`Connection to peer ${connection.peer} is back.`);
          clearTimeout(interruptionTimeout);
          interruptionTimeout = null;
          interruptedPeerIds.delete(connection.peer);
        }
      };

      connection.on('iceStateChanged', updateStatus);
      if (connection.peerConnection) {
        connection.peerConnection.addEventListener(
          'connectionstatechange',
          updateStatus
        );
      }
      // Also regularly check it, as events are not reliable on all browsers.
      const checkInterval = setInterval(
        updateStatus,
        CONNECTION_CHECK_INTERVAL_IN_MS
      );
    };

    /**
     * Internal function called when a connection with a remote peer is initiated.
     * @param connection The DataConnection of the peer
     */
    const _onConnect = (connection: Peer.DataConnection<NetworkMessage>) => {
      // The peer can leave and come back before its interrupted connection is closed.
      const previousConnection = connections.get(connection.peer);
      if (previousConnection) _closeConnection(previousConnection);

      connections.set(connection.peer, connection);
      watchConnectionRoute(connection);
      connection.on('data', async (data) => {
        if (isValidNetworkMessage(data)) {
          const messagesList = getOrCreateMessagesList(data.messageName);
          const messageSender = connection.peer;
          const decompressedData = await decompressData(data.data);
          if (!decompressedData) return;

          messagesList.pushMessage(decompressedData, messageSender);
        }
      });

      // Close event is only for graceful disconnection,
      // but we want onDisconnect to trigger for any type of disconnection,
      // so we register a listener for both event types.
      connection.on('error', () => {
        _closeConnection(connection);
      });
      connection.on('close', () => {
        _onDisconnect(connection);
      });
      watchConnectionStatus(connection);
    };

    /**
     * Internal function called to wait for a connection to be established.
     */
    const _waitForConnection = (
      connection: Peer.DataConnection<NetworkMessage>,
      onConnected?: () => void
    ) => {
      pendingConnections.add(connection);
      connection.on('open', () => {
        pendingConnections.delete(connection);
        _onConnect(connection);
        if (onConnected) onConnected();
      });
      connection.on('error', () => {
        // Errors can also happen once connected.
        if (!pendingConnections.delete(connection)) return;
        connection.close();
      });
    };

    /**
     * Internal function called when a remote client disconnects.
     */
    const _onDisconnect = (connection: Peer.DataConnection<NetworkMessage>) => {
      // The peer may already be connected again with another connection.
      if (connections.get(connection.peer) !== connection) return;
      justDisconnectedPeers.push(connection.peer);
      _forgetConnection(connection);
    };

    const _forgetConnection = (
      connection: Peer.DataConnection<NetworkMessage>
    ) => {
      connections.delete(connection.peer);
      relayedPeerIds.delete(connection.peer);
      interruptedPeerIds.delete(connection.peer);
    };

    /**
     * Close the connection and consider that the peer is disconnected. If it was not closed,
     * the peer could continue to send data if the network is back.
     */
    const _closeConnection = (
      connection: Peer.DataConnection<NetworkMessage>
    ) => {
      _onDisconnect(connection);
      connection.close();
    };

    // Close the connections when the player leaves the page, so that the other players know
    // it right away instead of believing that the network is interrupted.
    let peerIdsDisconnectedByPageHide: string[] = [];
    window.addEventListener('pagehide', () => {
      for (const connection of Array.from(connections.values())) {
        peerIdsDisconnectedByPageHide.push(connection.peer);
        // The game can still run for a few frames: don't let it believe that the other
        // players left, because the host would tell it to the backend.
        _forgetConnection(connection);
        connection.close();
      }
      // Also close the connections being established.
      disconnectFromAllPeers();
    });
    window.addEventListener('pageshow', (event) => {
      // The page can be restored as it was (with the "back" button for example).
      if (event.persisted) {
        justDisconnectedPeers.push(...peerIdsDisconnectedByPageHide);
      }
      peerIdsDisconnectedByPageHide = [];
    });

    /**
     * Internal function called to initialize PeerJS after it
     * has been configured.
     */
    const initializePeerJS = (initOptions: PeerJSInitOptions = {}) => {
      if (peer !== null) return;
      peer = new Peer(peerConfig);
      peer.on('open', () => {
        _onReady();
      });
      peer.on('error', (error) => {
        // TODO: Support other error types listed in https://peerjs.com/docs/#peeron-error
        if (
          initOptions.onPeerUnavailable &&
          // @ts-ignore - PeerJS adds `type` on errors, but it doesn't show in their TS types.
          error.type === 'peer-unavailable'
        ) {
          logger.error('Peer is unavailable.');
          initOptions.onPeerUnavailable();
        } else {
          logger.error(
            // @ts-ignore - PeerJS adds `type` on errors, but it doesn't show in their TS types.
            `PeerJS error (${error.type || 'unknown'}):`,
            error
          );
        }
      });
      peer.on('connection', (connection) => {
        _waitForConnection(connection, () => {
          justConnectedPeers.push(connection.peer);
        });
      });
      peer.on('close', () => {
        peer = null;
        initializePeerJS(initOptions);
      });
      peer.on('disconnected', peer.reconnect);
    };
    export const useDefaultBrokerServer = initializePeerJS;

    /**
     * Connects to another p2p client.
     * @param id - The other client's ID.
     */
    export const connect = (id: string) => {
      if (peer === null || !ready) {
        _peerIdToConnectToOnceReady = id;
        return;
      }
      _waitForConnection(peer.connect(id));
    };

    /**
     * Disconnects from all other p2p clients, and stops connecting to new ones.
     */
    export const disconnectFromAllPeers = () => {
      _peerIdToConnectToOnceReady = null;
      for (const connection of connections.values()) connection.close();
      // The "close" event is not sent for a connection which was never opened.
      for (const connection of pendingConnections) connection.close();
      pendingConnections.clear();
    };

    /**
     * Send a message to a specific peer.
     * @param ids - The IDs of the clients to send the event to.
     * @param messageName - The event to trigger.
     * @param eventData - Additional data to send with the event.
     */
    export const sendDataTo = async (
      ids: string[],
      messageName: string,
      messageData: object
    ) => {
      if (!ids.length) return;

      const compressedData = await compressData(messageData);

      for (const id of ids) {
        const connection = connections.get(id);
        if (connection) {
          connection.send({
            messageName,
            data: compressedData,
          });
        }
      }
    };

    export const getAllMessagesMap = () => allMessages;

    /**
     * Connects to a custom broker server.
     * @param host The host of the broker server.
     * @param port The port of the broker server.
     * @param path The path (part of the url after the host) to the broker server.
     * @param key Optional password to connect to the broker server.
     * @param ssl Use ssl?
     * @param peerJSInitOptions @see PeerJSInitOptions
     */
    export const useCustomBrokerServer = (
      host: string,
      port: number,
      path: string,
      key: string,
      ssl: boolean,
      peerJSInitOptions: PeerJSInitOptions = {}
    ) => {
      Object.assign(peerConfig, {
        host,
        port,
        path,
        secure: ssl,
        // All servers have "peerjs" as default key
        key: key.length === 0 ? 'peerjs' : key,
      });
      initializePeerJS(peerJSInitOptions);
    };

    /**
     * Adds an ICE server candidate, and removes the default ones provided by PeerJs. Must be called before connecting to a broker.
     * @param urls The URL of the STUN/TURN server.
     * @param username An optional username to send to the server.
     * @param credential An optional password to send to the server.
     */
    export const useCustomICECandidate = (
      urls: string,
      username?: string,
      credential?: string
    ) => {
      peerConfig.config = peerConfig.config || {};
      peerConfig.config.iceServers = peerConfig.config.iceServers || [];
      peerConfig.config.iceServers.push({
        urls,
        username,
        credential,
      });
    };

    /**
     * Forces the usage of a relay (TURN) server, to avoid sharing IP addresses with the other peers.
     * @param shouldUseRelayServer Whether relay-only should be enabled or disabled.
     */
    export const forceUseRelayServer = (shouldUseRelayServer: boolean) => {
      peerConfig.config = peerConfig.config || {};
      peerConfig.config.iceTransportPolicy = shouldUseRelayServer
        ? 'relay'
        : 'all';
    };

    /**
     * Returns the own current peer ID.
     * @see Peer.id
     */
    export const getCurrentId = (): string => {
      if (peer === null) return '';
      return peer.id;
    };

    /**
     * Returns true once PeerJS finished initialization.
     * @see ready
     */
    export const isReady = () => ready;

    /**
     * Return peers that have disconnected in the frame.
     */
    export const getJustDisconnectedPeers = () => justDisconnectedPeers;

    /**
     * Returns the list of all currently connected peers.
     */
    export const getAllPeers = () => Array.from(connections.keys());

    /**
     * Returns true if the connection to this peer goes through a relay (TURN) server.
     */
    export const isPeerRelayed = (peerId: string): boolean =>
      relayedPeerIds.has(peerId);

    /**
     * Returns true if the peer is still considered as connected, but is not answering
     * because the network is interrupted.
     */
    export const isPeerInterrupted = (peerId: string): boolean =>
      interruptedPeerIds.has(peerId);

    /**
     * Returns true if at least one connection goes through a relay (TURN) server.
     */
    export const isAnyPeerRelayed = (): boolean => relayedPeerIds.size > 0;

    gdjs.callbacksRuntimeScenePostEvents.push(() => {
      // Clear the list of messages at the end of the frame, assuming they've been all processed.
      for (const messagesList of allMessages.values()) {
        messagesList.getMessages().length = 0;
      }
      // Clear the list of just connected and disconnected peers.
      if (justDisconnectedPeers.length > 0) {
        justDisconnectedPeers.length = 0;
      }
      if (justConnectedPeers.length > 0) {
        justConnectedPeers.length = 0;
      }
    });
  }
}
