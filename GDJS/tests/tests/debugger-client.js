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
});

describe('gdjs.AbstractDebuggerClient pause and resume', function () {
  const makeFakeDebuggerClient = (runtimeGame) => ({
    _runtimegame: runtimeGame,
    _hasPausedSounds: false,
    pauseGame: gdjs.AbstractDebuggerClient.prototype.pauseGame,
    resumeGame: gdjs.AbstractDebuggerClient.prototype.resumeGame,
  });

  const spyOnSoundManager = (soundManager) => {
    const calls = [];
    soundManager.pauseAllActiveSounds = function () {
      calls.push('pause');
      this._paused = true;
    };
    soundManager.resumeAllActiveSounds = function () {
      calls.push('resume');
      this._paused = false;
    };
    return calls;
  };

  it('pauses and resumes the sounds with the game', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const calls = spyOnSoundManager(runtimeGame.getSoundManager());
    const debuggerClient = makeFakeDebuggerClient(runtimeGame);

    debuggerClient.pauseGame();
    expect(runtimeGame.isPaused()).to.be(true);
    expect(calls).to.eql(['pause']);

    // Pausing again does not pause the sounds twice.
    debuggerClient.pauseGame();
    expect(calls).to.eql(['pause']);

    debuggerClient.resumeGame();
    expect(runtimeGame.isPaused()).to.be(false);
    expect(calls).to.eql(['pause', 'resume']);

    // Resuming again does not resume the sounds twice.
    debuggerClient.resumeGame();
    expect(calls).to.eql(['pause', 'resume']);
  });

  it('does not resume sounds that were paused for another reason', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const soundManager = runtimeGame.getSoundManager();
    const calls = spyOnSoundManager(soundManager);
    const debuggerClient = makeFakeDebuggerClient(runtimeGame);

    // Simulate the sounds being paused because the app went in background.
    soundManager.pauseAllActiveSounds();
    calls.length = 0;

    debuggerClient.pauseGame();
    debuggerClient.resumeGame();
    expect(calls).to.eql([]);
    expect(soundManager.areAllActiveSoundsPaused()).to.be(true);
  });
});
