//@ts-check
/**
 * Tests for the serialization used by the debugger client to send the game state.
 */

describe('gdjs.circularSafeStringify', function () {
  it('serializes plain objects like JSON.stringify', function () {
    const object = { a: 1, b: 'text', c: { d: [1, 2, { e: true }] } };
    expect(gdjs.circularSafeStringify(object)).to.be(JSON.stringify(object));
  });

  it('replaces circular references with a placeholder', function () {
    const root = { name: 'root', child: { name: 'child' } };
    // @ts-ignore
    root.child.parent = root;
    // @ts-ignore
    root.self = root;
    // @ts-ignore
    root.child.self = root.child;

    expect(JSON.parse(gdjs.circularSafeStringify(root))).to.eql({
      name: 'root',
      child: {
        name: 'child',
        parent: '[Circular ~]',
        self: '[Circular ~.child]',
      },
      self: '[Circular ~]',
    });
  });

  it('calls the replacer for each value', function () {
    const object = { keep: 1, remove: 2, nested: { remove: 3, keep: 4 } };
    const serialized = gdjs.circularSafeStringify(object, (key, value) =>
      key === 'remove' ? '[Removed]' : value
    );

    expect(JSON.parse(serialized)).to.eql({
      keep: 1,
      remove: '[Removed]',
      nested: { remove: '[Removed]', keep: 4 },
    });
  });

  it('replaces values past the maximum depth, for all properties of an object', function () {
    const object = {
      l1: { l2: { l3: { x: 1, y: 2 }, z: 3 }, w: 4 },
    };

    expect(JSON.parse(gdjs.circularSafeStringify(object, undefined, 1))).to.eql(
      {
        l1: {
          l2: { l3: '[Max depth reached]', z: '[Max depth reached]' },
          w: 4,
        },
      }
    );
    expect(JSON.parse(gdjs.circularSafeStringify(object, undefined, 2))).to.eql(
      {
        l1: {
          l2: {
            l3: { x: '[Max depth reached]', y: '[Max depth reached]' },
            z: 3,
          },
          w: 4,
        },
      }
    );
    expect(JSON.parse(gdjs.circularSafeStringify(object, undefined, 3))).to.eql(
      object
    );
  });

  it('keeps serializing siblings after a branch reached the maximum depth', function () {
    const object = {
      first: { deep: { deeper: 1 } },
      second: 2,
      third: { ok: true },
    };

    expect(JSON.parse(gdjs.circularSafeStringify(object, undefined, 1))).to.eql(
      {
        first: { deep: { deeper: '[Max depth reached]' } },
        second: 2,
        third: { ok: true },
      }
    );
  });

  it('truncates deeply nested variables consistently', function () {
    const variablesContainer = new gdjs.VariablesContainer();
    const structure = variablesContainer.get('Root');
    let current = structure;
    for (let i = 0; i < 6; i++) {
      current = current.getChild('Child' + i);
    }
    current.setString('Deep value');

    const serialized = JSON.parse(
      gdjs.circularSafeStringify({ variablesContainer }, undefined, 6)
    );
    const root = serialized.variablesContainer._variables.items.Root;
    expect(root._type).to.be('structure');
    expect(root._children.Child0._type).to.be('structure');
    // The variable past the depth limit is entirely replaced by the placeholder,
    // not a mix of real fields and placeholders.
    expect(root._children.Child0._children.Child1).to.be('[Max depth reached]');
  });
});

describe('gdjs.AbstractDebuggerClient.sendRuntimeGameDump', function () {
  it('does not serialize typed arrays and Three.js objects', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(300), 3)
    );
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geometry));
    const texture = new THREE.DataTexture(new Uint8Array(400), 10, 10);
    const material = new THREE.MeshStandardMaterial({ map: texture });
    // Exporting Three.js objects is slow, even if the result is not sent.
    const threeObjects = [group, geometry, texture, material];
    threeObjects.forEach((threeObject) => {
      threeObject.toJSON = () => {
        throw new Error('toJSON should not be called.');
      };
    });
    const terrain = {
      heights: new Float32Array(1000),
      size: 10,
      group,
      geometry,
      material,
      uniforms: { map: { value: texture } },
      chunks: [group, 'other'],
    };
    terrain.renderer = { terrain };
    // @ts-ignore - simulate data attached by an extension.
    runtimeGame.__terrain = terrain;

    let message = '';
    gdjs.AbstractDebuggerClient.prototype.sendRuntimeGameDump.call({
      _runtimegame: runtimeGame,
      _sendMessage: (sentMessage) => {
        message = sentMessage;
      },
    });

    expect(JSON.parse(message).payload.__terrain).to.eql({
      heights: '[Float32Array removed from the debugger]',
      size: 10,
      group: '[Three.js object removed from the debugger]',
      geometry: '[Three.js object removed from the debugger]',
      material: '[Three.js object removed from the debugger]',
      uniforms: {
        map: { value: '[Three.js object removed from the debugger]' },
      },
      chunks: ['[Three.js object removed from the debugger]', 'other'],
      renderer: { terrain: '[Circular ~.payload.__terrain]' },
    });
  });

  it('excludes cached layer references (_baseLayer and _cachedLayer)', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    // @ts-ignore - simulate cached layer references on container and object.
    runtimeGame.__cachedLayerSample = {
      _baseLayer: { _name: '', _timeScale: 1 },
      object: { name: 'Player', _cachedLayer: { _name: '', _timeScale: 1 } },
    };

    let message = '';
    gdjs.AbstractDebuggerClient.prototype.sendRuntimeGameDump.call({
      _runtimegame: runtimeGame,
      _sendMessage: (sentMessage) => {
        message = sentMessage;
      },
    });

    expect(JSON.parse(message).payload.__cachedLayerSample).to.eql({
      _baseLayer: '[Removed from the debugger]',
      object: {
        name: 'Player',
        _cachedLayer: '[Removed from the debugger]',
      },
    });
  });

  it('keeps variables named like an excluded key (e.g. "owner")', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const variables = runtimeGame.getVariables();
    variables.get('owner').setString('Player 1');
    variables.get('MyStructure').getChild('owner').setNumber(2);
    // @ts-ignore - simulate a behavior referencing its owner, which must still be excluded.
    runtimeGame.__behaviorSample = { owner: { name: 'Player' } };

    let message = '';
    gdjs.AbstractDebuggerClient.prototype.sendRuntimeGameDump.call({
      _runtimegame: runtimeGame,
      _sendMessage: (sentMessage) => {
        message = sentMessage;
      },
    });

    const payload = JSON.parse(message).payload;
    const serializedVariables = payload._variables._variables.items;
    expect(serializedVariables.owner._str).to.be('Player 1');
    expect(serializedVariables.MyStructure._children.owner._value).to.be(2);
    expect(payload.__behaviorSample).to.eql({
      owner: '[Removed from the debugger]',
    });
  });
});

describe('gdjs.AbstractDebuggerClient._reportCrash', function () {
  it('sends no scene name when the in-game editor has no scene', async function () {
    // An in-game editor that has not loaded a scene yet.
    const runtimeGame = new gdjs.RuntimeGame(gdjs.createProjectData({}), {
      initialRuntimeGameStatus: {
        isPaused: true,
        isInGameEdition: true,
        sceneName: null,
        injectedExternalLayoutName: null,
        skipCreatingInstancesFromScene: false,
        eventsBasedObjectType: null,
        eventsBasedObjectVariantName: null,
        editorId: null,
      },
    });
    // Set by exported games, and read for the game id.
    const previousProjectData = gdjs.projectData;
    gdjs.projectData = runtimeGame.getGameData();

    let message = '';
    await gdjs.AbstractDebuggerClient.prototype._reportCrash.call(
      {
        _runtimegame: runtimeGame,
        _sendMessage: (sentMessage) => {
          message = sentMessage;
        },
      },
      new Error('Some error')
    );
    gdjs.projectData = previousProjectData;
    runtimeGame.dispose(true);

    expect(JSON.parse(message).payload.gameState.sceneNames).to.eql([]);
  });
});

describe('Pausing the game for debugging', function () {
  /**
   * A Howl that plays nothing (browsers refuse to play audio in tests), so that
   * the sound manager is tested for real.
   */
  class FakeHowl {
    _playingSoundIds = new Set();
    _soundIds = new Set();

    state() {
      return 'loaded';
    }
    play(idOrSprite) {
      const id =
        typeof idOrSprite === 'number' ? idOrSprite : this._soundIds.size + 1;
      this._soundIds.add(id);
      this._playingSoundIds.add(id);
      return id;
    }
    pause(id) {
      this._playingSoundIds.delete(id);
    }
    playing(id) {
      return this._playingSoundIds.has(id);
    }
    // A sound with a seek of 0 is considered as stopped when paused.
    seek() {
      return 1;
    }
    _soundById(id) {
      return this._soundIds.has(id) ? {} : null;
    }
    volume() {}
    loop() {}
    rate() {}
    on() {}
    once() {}
  }

  /** @param {gdjs.RuntimeGame} runtimeGame */
  const sendDebuggerCommand = (runtimeGame, command) => {
    // @ts-ignore - handleCommand is protected.
    gdjs.AbstractDebuggerClient.prototype.handleCommand.call(
      { _runtimegame: runtimeGame, sendRuntimeGameDump: () => {} },
      { command }
    );
  };

  /** @type {gdjs.RuntimeGame} */
  let runtimeGame;
  /** @type {gdjs.HowlerSoundManager} */
  let soundManager;
  /** @type {gdjs.HowlerSound} */
  let music;
  /** @type {gdjs.HowlerSound} */
  let sound;
  /** @type {gdjs.HowlerSound} */
  let soundPausedByTheGame;

  beforeEach(function () {
    /** @type {ResourceData} */
    const audioResource = {
      kind: 'audio',
      name: 'Audio',
      file: 'Audio.wav',
      metadata: '',
      userAdded: true,
    };
    runtimeGame = gdjs.getPixiRuntimeGame({
      resources: { resources: [audioResource] },
    });
    soundManager = runtimeGame.getSoundManager();
    // @ts-ignore
    soundManager._loadedMusics.set(audioResource, new FakeHowl());
    // @ts-ignore
    soundManager._loadedSounds.set(audioResource, new FakeHowl());

    soundManager.playMusic('Audio', true, 100, 1);
    soundManager.playSoundOnChannel('Audio', 1, true, 100, 1);
    soundManager.playSoundOnChannel('Audio', 2, true, 100, 1);
    music = soundManager._freeMusics[0];
    sound = soundManager._sounds[1];
    soundPausedByTheGame = soundManager._sounds[2];
    soundPausedByTheGame.pause();
  });

  it('pauses and resumes the sounds when the debugger pauses and resumes the game', function () {
    expect(music.playing()).to.be(true);
    expect(sound.playing()).to.be(true);

    sendDebuggerCommand(runtimeGame, 'pause');
    expect(runtimeGame.isPaused()).to.be(true);
    expect(music.playing()).to.be(false);
    expect(sound.playing()).to.be(false);

    sendDebuggerCommand(runtimeGame, 'play');
    expect(runtimeGame.isPaused()).to.be(false);
    expect(music.playing()).to.be(true);
    expect(sound.playing()).to.be(true);
    expect(soundPausedByTheGame.playing()).to.be(false);
  });

  it('pauses the sounds when the game is paused by the "Pause game execution" action', function () {
    gdjs.evtTools.debuggerTools.pause(new gdjs.RuntimeScene(runtimeGame));
    expect(runtimeGame.isPaused()).to.be(true);
    expect(music.playing()).to.be(false);
    expect(sound.playing()).to.be(false);

    sendDebuggerCommand(runtimeGame, 'play');
    expect(music.playing()).to.be(true);
    expect(sound.playing()).to.be(true);
  });

  it('pauses a sound started while the game is paused', function () {
    sendDebuggerCommand(runtimeGame, 'pause');
    soundManager.playSoundOnChannel('Audio', 3, true, 100, 1);
    const newSound = soundManager._sounds[3];
    expect(newSound.playing()).to.be(false);

    sendDebuggerCommand(runtimeGame, 'play');
    expect(newSound.playing()).to.be(true);
  });

  it('does not resume sounds that were paused for another reason', function () {
    // Simulate the sounds being paused because the app went in background.
    soundManager.pauseAllActiveSounds();

    sendDebuggerCommand(runtimeGame, 'pause');
    sendDebuggerCommand(runtimeGame, 'play');
    expect(music.playing()).to.be(false);
    expect(sound.playing()).to.be(false);

    soundManager.resumeAllActiveSounds();
    expect(music.playing()).to.be(true);
    expect(sound.playing()).to.be(true);
  });
});
