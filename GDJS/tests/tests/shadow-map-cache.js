// @ts-check

describe('gdjs.ShadowMapCache', function () {
  this.timeout(20000);

  const renderTargetSize = 64;

  /** @type {THREE.WebGLRenderer} */
  let threeRenderer;
  /** @type {THREE.WebGLRenderTarget} */
  let renderTarget;
  /** @type {THREE.Scene} */
  let threeScene;
  /** @type {THREE.PerspectiveCamera} */
  let threeCamera;
  /** @type {THREE.Mesh} */
  let ground;
  /** @type {THREE.Mesh} */
  let box;
  /** @type {gdjs.ShadowMapCache} */
  let shadowMapCache;

  beforeEach(() => {
    threeRenderer = new THREE.WebGLRenderer({
      canvas: document.createElement('canvas'),
    });
    threeRenderer.shadowMap.enabled = true;
    renderTarget = new THREE.WebGLRenderTarget(
      renderTargetSize,
      renderTargetSize
    );
    threeRenderer.setRenderTarget(renderTarget);

    threeScene = new THREE.Scene();
    threeCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    threeCamera.position.set(0, 8, 10);
    threeCamera.lookAt(0, 0, 0);

    ground = new THREE.Mesh(
      new THREE.BoxGeometry(20, 1, 20),
      new THREE.MeshStandardMaterial()
    );
    ground.position.set(0, -0.5, 0);
    ground.receiveShadow = true;
    ground.castShadow = true;
    threeScene.add(ground);

    box = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial()
    );
    box.position.set(0, 0.5, 0);
    box.receiveShadow = true;
    box.castShadow = true;
    threeScene.add(box);

    shadowMapCache = new gdjs.ShadowMapCache();
  });

  afterEach(() => {
    renderTarget.dispose();
    threeRenderer.dispose();
    threeRenderer.forceContextLoss();
  });

  /**
   * @param {THREE.Vector3} position
   * @param {number} distance
   */
  const addPointLight = (position, distance) => {
    const light = new THREE.PointLight(0xffffff, 30, distance);
    light.position.copy(position);
    light.castShadow = true;
    light.shadow.mapSize.set(64, 64);
    threeScene.add(light);
    return light;
  };

  /** @param {THREE.Vector3} position */
  const addSpotLight = (position) => {
    const light = new THREE.SpotLight(0xffffff, 30, 20, Math.PI / 5);
    light.position.copy(position);
    light.castShadow = true;
    light.shadow.mapSize.set(64, 64);
    threeScene.add(light);
    threeScene.add(light.target);
    return light;
  };

  /** @param {THREE.Vector3} position */
  const addDirectionalLight = (position) => {
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.copy(position);
    light.castShadow = true;
    light.shadow.mapSize.set(64, 64);
    light.shadow.camera.left = -6;
    light.shadow.camera.right = 6;
    light.shadow.camera.top = 6;
    light.shadow.camera.bottom = -6;
    light.shadow.camera.far = 30;
    threeScene.add(light);
    threeScene.add(light.target);
    return light;
  };

  const readPixels = () => {
    const pixels = new Uint8Array(renderTargetSize * renderTargetSize * 4);
    threeRenderer.readRenderTargetPixels(
      renderTarget,
      0,
      0,
      renderTargetSize,
      renderTargetSize,
      pixels
    );
    return pixels;
  };

  /**
   * Render a frame like the scene renderer does.
   * @param {Array<THREE.Light>} lights
   * @returns {Array<boolean>} for each light, true if its shadow map was
   * drawn again.
   */
  const renderWithCache = (lights) => {
    shadowMapCache.beforeRender(threeRenderer, threeScene, threeCamera);
    const areShadowMapsDrawn = lights.map(
      (light) =>
        // @ts-ignore - only lights with a shadow are given.
        light.shadow.autoUpdate || light.shadow.needsUpdate
    );
    threeRenderer.render(threeScene, threeCamera);
    shadowMapCache.afterRender();
    return areShadowMapsDrawn;
  };

  /**
   * Render a frame with the cache and check that the pixels are the same as
   * when every shadow map is drawn again.
   * @param {Array<THREE.Light>} lights
   * @returns {Array<boolean>} for each light, true if its shadow map was
   * drawn again.
   */
  const renderAndCheckPixels = (lights) => {
    const areShadowMapsDrawn = renderWithCache(lights);
    const pixels = readPixels();

    // Without the cache, Three.js draws every shadow map.
    threeRenderer.render(threeScene, threeCamera);
    const expectedPixels = readPixels();

    let differingPixelsCount = 0;
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] !== expectedPixels[i]) differingPixelsCount++;
    }
    expect(differingPixelsCount).to.be(0);

    // The render without the cache is detected: draw the shadow maps again
    // so that the next frame starts from a frame rendered with the cache.
    renderWithCache(lights);
    return areShadowMapsDrawn;
  };

  it('is not needed by a layer of a game without Three.js (2D games)', () => {
    const three = THREE;
    try {
      // @ts-ignore - Three.js is only loaded by games using 3D.
      window.THREE = undefined;
      const runtimeScene = new gdjs.RuntimeScene(gdjs.getPixiRuntimeGame());
      runtimeScene.addLayer({
        name: '',
        visibility: true,
        effects: [],
        cameras: [],
        ambientLightColorR: 0,
        ambientLightColorG: 0,
        ambientLightColorB: 0,
        isLightingLayer: false,
        followBaseLayerCamera: true,
      });
      expect(runtimeScene.getLayer('').getRenderer().getThreeScene()).to.be(
        null
      );
    } finally {
      window.THREE = three;
    }
  });

  it('draws the shadow maps once when nothing changes', () => {
    const pointLight = addPointLight(new THREE.Vector3(2, 4, 1), 15);
    const spotLight = addSpotLight(new THREE.Vector3(-3, 5, 2));
    const directionalLight = addDirectionalLight(new THREE.Vector3(3, 10, 4));
    const lights = [pointLight, spotLight, directionalLight];

    expect(renderAndCheckPixels(lights)).to.eql([true, true, true]);
    expect(renderAndCheckPixels(lights)).to.eql([false, false, false]);
    expect(renderAndCheckPixels(lights)).to.eql([false, false, false]);

    // Moving the camera does not change the shadows.
    threeCamera.position.set(3, 6, 9);
    threeCamera.lookAt(0, 0, 0);
    expect(renderAndCheckPixels(lights)).to.eql([false, false, false]);
  });

  it('lets Three.js draw the shadow maps when it is not used', () => {
    const light = addPointLight(new THREE.Vector3(2, 4, 1), 15);
    renderWithCache([light]);
    renderWithCache([light]);
    expect(light.shadow.autoUpdate).to.be(true);
    expect(light.shadow.needsUpdate).to.be(true);

    // A render made by something else is detected.
    threeRenderer.render(threeScene, threeCamera);
    expect(renderAndCheckPixels([light])).to.eql([true]);
    expect(renderAndCheckPixels([light])).to.eql([false]);
  });

  it('draws the shadow maps again when an object casting a shadow changes', () => {
    const pointLight = addPointLight(new THREE.Vector3(2, 4, 1), 15);
    const spotLight = addSpotLight(new THREE.Vector3(-3, 5, 2));
    const directionalLight = addDirectionalLight(new THREE.Vector3(3, 10, 4));
    const lights = [pointLight, spotLight, directionalLight];
    renderAndCheckPixels(lights);

    /** @type {Array<[string, () => void]>} */
    const changes = [
      ['moved', () => box.position.set(1, 0.5, -1)],
      ['rotated', () => box.rotation.set(0.3, 0.5, 0)],
      ['scaled', () => box.scale.set(1, 3, 1)],
      ['hidden', () => (box.visible = false)],
      ['shown', () => (box.visible = true)],
      ['not casting a shadow', () => (box.castShadow = false)],
      ['casting a shadow', () => (box.castShadow = true)],
      ['removed', () => threeScene.remove(box)],
      ['added', () => threeScene.add(box)],
      [
        'with another geometry',
        () => (box.geometry = new THREE.SphereGeometry(1)),
      ],
      [
        'with its vertices changed',
        () => {
          const position = box.geometry.attributes.position;
          for (let i = 0; i < position.count; i++) {
            position.setY(i, position.getY(i) * 1.5);
          }
          position.needsUpdate = true;
          box.geometry.computeBoundingSphere();
        },
      ],
      [
        'with its vertices replaced',
        () => {
          const oldPosition = /** @type {THREE.BufferAttribute} */ (
            box.geometry.attributes.position
          );
          const position = oldPosition.clone();
          for (let i = 0; i < position.count; i++) {
            position.setX(i, position.getX(i) * 2);
          }
          position.version = oldPosition.version;
          box.geometry.setAttribute('position', position);
          box.geometry.computeBoundingSphere();
        },
      ],
      ['with a part of its geometry', () => box.geometry.setDrawRange(0, 30)],
      [
        'with groups',
        () => {
          box.geometry.addGroup(0, 60, 0);
        },
      ],
      [
        'with another material',
        () =>
          (box.material = new THREE.MeshStandardMaterial({
            side: THREE.DoubleSide,
          })),
      ],
      [
        'with a side of its material changed',
        // @ts-ignore - there is a single material.
        () => (box.material.shadowSide = THREE.FrontSide),
      ],
      [
        'with its material hidden',
        // @ts-ignore - there is a single material.
        () => (box.material.visible = false),
      ],
      [
        'with its material shown',
        // @ts-ignore - there is a single material.
        () => (box.material.visible = true),
      ],
      ['on another layer', () => box.layers.set(1)],
      ['on the default layer', () => box.layers.set(0)],
      [
        'in a moved group',
        () => {
          const group = new THREE.Group();
          threeScene.add(group);
          group.add(box);
          group.position.set(-2, 0, 1);
        },
      ],
    ];
    for (const [changeName, change] of changes) {
      change();
      expect([changeName, ...renderAndCheckPixels(lights)]).to.eql([
        changeName,
        true,
        true,
        true,
      ]);
      expect([changeName, ...renderAndCheckPixels(lights)]).to.eql([
        changeName,
        false,
        false,
        false,
      ]);
    }
  });

  it('draws the shadow maps again when a light changes', () => {
    const pointLight = addPointLight(new THREE.Vector3(2, 4, 1), 15);
    const spotLight = addSpotLight(new THREE.Vector3(-3, 5, 2));
    const directionalLight = addDirectionalLight(new THREE.Vector3(3, 10, 4));
    const lights = [pointLight, spotLight, directionalLight];
    renderAndCheckPixels(lights);

    /** @type {Array<[string, () => void, Array<boolean>]>} */
    const changes = [
      [
        'point light moved',
        () => pointLight.position.set(1, 5, 2),
        [true, false, false],
      ],
      [
        'point light range',
        () => (pointLight.distance = 12),
        [true, false, false],
      ],
      [
        'point light shadow map size',
        () => {
          pointLight.shadow.mapSize.set(128, 128);
          // What the 3D lights do to have the shadow map created again.
          if (pointLight.shadow.map) pointLight.shadow.map.dispose();
          pointLight.shadow.map = null;
        },
        [true, false, false],
      ],
      [
        'spot light moved',
        () => spotLight.position.set(-2, 6, 2),
        [false, true, false],
      ],
      [
        'spot light target moved',
        () => spotLight.target.position.set(1, 0, 0),
        [false, true, false],
      ],
      [
        'spot light angle',
        () => (spotLight.angle = Math.PI / 4),
        [false, true, false],
      ],
      [
        'directional light moved',
        () => directionalLight.position.set(5, 10, 2),
        [false, false, true],
      ],
      [
        'directional light target moved',
        () => directionalLight.target.position.set(1, 0, 1),
        [false, false, true],
      ],
      [
        'directional light shadow area',
        () => {
          directionalLight.shadow.camera.right = 8;
          directionalLight.shadow.camera.updateProjectionMatrix();
        },
        [false, false, true],
      ],
    ];
    for (const [changeName, change, expectedAreShadowMapsDrawn] of changes) {
      change();
      expect([changeName, ...renderAndCheckPixels(lights)]).to.eql([
        changeName,
        ...expectedAreShadowMapsDrawn,
      ]);
      expect([changeName, ...renderAndCheckPixels(lights)]).to.eql([
        changeName,
        false,
        false,
        false,
      ]);
    }
  });

  it('draws the shadow map of a light casting a shadow again', () => {
    const pointLight = addPointLight(new THREE.Vector3(2, 4, 1), 15);
    const spotLight = addSpotLight(new THREE.Vector3(-3, 5, 2));
    const lights = [pointLight, spotLight];
    renderAndCheckPixels(lights);

    pointLight.castShadow = false;
    spotLight.visible = false;
    renderAndCheckPixels(lights);
    box.position.set(1, 0.5, -1);
    renderAndCheckPixels(lights);

    pointLight.castShadow = true;
    spotLight.visible = true;
    expect(renderAndCheckPixels(lights)).to.eql([true, true]);
    expect(renderAndCheckPixels(lights)).to.eql([false, false]);
  });

  it('only draws the shadow maps of the lights reaching a changed object', () => {
    const nearLight = addPointLight(new THREE.Vector3(1, 3, 0), 6);
    const farLight = addPointLight(new THREE.Vector3(-8, 3, 0), 6);
    const lights = [nearLight, farLight];
    renderAndCheckPixels(lights);

    box.position.set(1, 0.5, 1);
    expect(renderAndCheckPixels(lights)).to.eql([true, false]);

    // The object leaves a light and enters the other one.
    box.position.set(-7, 0.5, 1);
    expect(renderAndCheckPixels(lights)).to.eql([true, true]);
    expect(renderAndCheckPixels(lights)).to.eql([false, false]);

    box.position.set(-7, 0.5, 0);
    expect(renderAndCheckPixels(lights)).to.eql([false, true]);
  });

  it('draws at every frame the shadow maps of what it cannot check', () => {
    const nearLight = addPointLight(new THREE.Vector3(1, 3, 0), 6);
    const farLight = addPointLight(new THREE.Vector3(-8, 3, 0), 6);
    const lights = [nearLight, farLight];

    /** @param {THREE.Mesh} mesh */
    const replaceBox = (mesh) => {
      threeScene.remove(box);
      box = mesh;
      box.position.set(0, 0.5, 0);
      box.castShadow = true;
      threeScene.add(box);
    };

    /** @type {Array<[string, () => void]>} */
    const changes = [
      [
        'morph targets',
        () => {
          const geometry = new THREE.BoxGeometry(1, 1, 1);
          geometry.morphAttributes.position = [
            geometry.attributes.position.clone(),
          ];
          replaceBox(
            new THREE.Mesh(geometry, new THREE.MeshStandardMaterial())
          );
        },
      ],
      [
        'custom depth material',
        () => {
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshStandardMaterial()
          );
          mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
            depthPacking: THREE.RGBADepthPacking,
          });
          mesh.customDistanceMaterial = new THREE.MeshDistanceMaterial();
          replaceBox(mesh);
        },
      ],
      [
        'alpha tested texture',
        () => {
          const texture = new THREE.DataTexture(
            new Uint8Array([255, 255, 255, 255]),
            1,
            1
          );
          texture.needsUpdate = true;
          replaceBox(
            new THREE.Mesh(
              new THREE.BoxGeometry(1, 1, 1),
              new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5 })
            )
          );
        },
      ],
      [
        'instances',
        () =>
          replaceBox(
            new THREE.InstancedMesh(
              new THREE.BoxGeometry(1, 1, 1),
              new THREE.MeshStandardMaterial(),
              2
            )
          ),
      ],
      [
        'bones',
        () => {
          const geometry = new THREE.BoxGeometry(1, 1, 1);
          const verticesCount = geometry.attributes.position.count;
          geometry.setAttribute(
            'skinIndex',
            new THREE.Uint16BufferAttribute(
              new Array(verticesCount * 4).fill(0),
              4
            )
          );
          geometry.setAttribute(
            'skinWeight',
            new THREE.Float32BufferAttribute(
              new Array(verticesCount * 4)
                .fill(0)
                .map((_, i) => (i % 4 === 0 ? 1 : 0)),
              4
            )
          );
          const skinnedMesh = new THREE.SkinnedMesh(
            geometry,
            new THREE.MeshStandardMaterial()
          );
          const bone = new THREE.Bone();
          skinnedMesh.add(bone);
          skinnedMesh.bind(new THREE.Skeleton([bone]));
          replaceBox(skinnedMesh);
        },
      ],
    ];
    for (const [changeName, change] of changes) {
      change();

      renderAndCheckPixels(lights);
      // Only the light reaching the object has its shadow map drawn again.
      expect([changeName, ...renderAndCheckPixels(lights)]).to.eql([
        changeName,
        true,
        false,
      ]);
      expect([changeName, ...renderAndCheckPixels(lights)]).to.eql([
        changeName,
        true,
        false,
      ]);
    }
  });

  it('draws at every frame the shadow maps reached by an object that is never culled', () => {
    const nearLight = addPointLight(new THREE.Vector3(1, 3, 0), 6);
    const farLight = addPointLight(new THREE.Vector3(-8, 3, 0), 6);
    const lights = [nearLight, farLight];
    renderAndCheckPixels(lights);

    box.frustumCulled = false;
    box.position.set(1, 0.5, 1);
    // Where the object is drawn can't be known: every shadow map is drawn.
    expect(renderAndCheckPixels(lights)).to.eql([true, true]);
    expect(renderAndCheckPixels(lights)).to.eql([false, false]);
  });

  it('does nothing when shadows are disabled or drawn on demand', () => {
    const light = addPointLight(new THREE.Vector3(2, 4, 1), 15);
    renderWithCache([light]);

    threeRenderer.shadowMap.autoUpdate = false;
    renderWithCache([light]);
    expect(light.shadow.autoUpdate).to.be(true);
    threeRenderer.shadowMap.autoUpdate = true;
    expect(renderAndCheckPixels([light])).to.eql([true]);
    expect(renderAndCheckPixels([light])).to.eql([false]);

    // A light handling by itself when its shadow map is drawn is left alone.
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = false;
    shadowMapCache.beforeRender(threeRenderer, threeScene, threeCamera);
    expect(light.shadow.autoUpdate).to.be(false);
    expect(light.shadow.needsUpdate).to.be(false);
    shadowMapCache.afterRender();
    expect(light.shadow.autoUpdate).to.be(false);
    expect(light.shadow.needsUpdate).to.be(false);
  });

  it('gives the same pixels as without it while objects and lights move', () => {
    const pointLight = addPointLight(new THREE.Vector3(2, 4, 1), 9);
    const spotLight = addSpotLight(new THREE.Vector3(-3, 5, 2));
    const directionalLight = addDirectionalLight(new THREE.Vector3(3, 10, 4));
    const lights = [pointLight, spotLight, directionalLight];

    const boxes = [box];
    for (let i = 0; i < 8; i++) {
      const otherBox = new THREE.Mesh(box.geometry, box.material);
      otherBox.position.set((i % 3) * 3 - 3, 0.5, Math.floor(i / 3) * 3 - 3);
      otherBox.castShadow = true;
      otherBox.receiveShadow = true;
      threeScene.add(otherBox);
      boxes.push(otherBox);
    }

    // A fixed sequence of pseudo-random numbers.
    let seed = 12345;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };

    let drawnShadowMapsCount = 0;
    const framesCount = 60;
    for (let frame = 0; frame < framesCount; frame++) {
      const changedBox = boxes[Math.floor(random() * boxes.length)];
      const change = Math.floor(random() * 8);
      if (change === 0) {
        changedBox.position.x += random() * 2 - 1;
      } else if (change === 1) {
        changedBox.rotation.y += random();
      } else if (change === 2) {
        changedBox.visible = !changedBox.visible;
      } else if (change === 3) {
        changedBox.castShadow = !changedBox.castShadow;
      } else if (change === 4) {
        pointLight.position.x += random() - 0.5;
      } else if (change === 5) {
        spotLight.target.position.z += random() - 0.5;
      } else if (change === 6) {
        threeCamera.position.x += random() * 4 - 2;
        threeCamera.lookAt(0, 0, 0);
      }
      // Nothing changes otherwise.

      drawnShadowMapsCount +=
        renderAndCheckPixels(lights).filter(Boolean).length;
    }
    expect(drawnShadowMapsCount).to.be.lessThan(framesCount * lights.length);
  });
});
