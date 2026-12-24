// @ts-check

describe('Scene3D::RealTimeReflections', () => {
  const red = new THREE.Color(1, 0, 0);
  const green = new THREE.Color(0, 1, 0);

  /** A mirror, in a closed room with walls of a single color. */
  const makeMirrorInRoom = () => {
    const mirrorMaterial = new THREE.MeshStandardMaterial({
      metalness: 1,
      roughness: 0,
    });
    const model = new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mirrorMaterial));

    const runtimeGame = gdjs.getPixiRuntimeGame();
    runtimeGame
      .getRenderer()
      .createStandardCanvas(document.createElement('div'));
    // @ts-ignore - only the scene and the animations are used.
    runtimeGame.getModel3DManager().getModel = () => ({
      scene: model,
      animations: [],
    });
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    runtimeScene.addLayer({
      name: '',
      renderingType: '3d',
      visibility: true,
      effects: [],
      cameras: [],
      ambientLightColorR: 0,
      ambientLightColorG: 0,
      ambientLightColorB: 0,
      isLightingLayer: false,
      followBaseLayerCamera: true,
    });
    const object = new gdjs.Model3DRuntimeObject(runtimeScene, {
      name: 'Mirror',
      type: 'Scene3D::Model3DObject',
      effects: [],
      variables: [],
      behaviors: [
        // @ts-ignore - the properties are specific to the behavior.
        {
          name: 'Reflections',
          type: 'Scene3D::RealTimeReflections',
          intensity: 1,
          distance: 3000,
          isUpdated: true,
        },
      ],
      content: {
        modelResourceName: 'mirror.glb',
        rotationX: 0,
        rotationY: 0,
        rotationZ: 0,
        width: 100,
        height: 100,
        depth: 100,
        keepAspectRatio: false,
        materialType: 'KeepOriginal',
        originLocation: 'ObjectCenter',
        centerLocation: 'ObjectCenter',
        animations: [],
        crossfadeDuration: 0,
        isCastingShadow: false,
        isReceivingShadow: false,
      },
    });
    object.setWidth(200);
    object.setHeight(200);
    object.setDepth(200);
    runtimeScene.addObject(object);

    const wallMaterial = new THREE.MeshBasicMaterial({
      color: red,
      side: THREE.DoubleSide,
    });
    const threeScene = runtimeScene.getLayer('').getRenderer().getThreeScene();
    if (!threeScene) throw new Error('There is no 3D scene.');
    threeScene.add(
      new THREE.Mesh(new THREE.BoxGeometry(2000, 2000, 2000), wallMaterial)
    );

    const behavior = object.getBehavior('Reflections');
    if (!(behavior instanceof gdjs.RealTimeReflectionsRuntimeBehavior)) {
      throw new Error('The behavior was not created.');
    }

    const threeRenderer = runtimeGame.getRenderer().getThreeRenderer();
    if (!threeRenderer) throw new Error('There is no 3D renderer.');

    /** @returns {'red' | 'green' | 'black' | string} The color seen in the mirror. */
    const getMirrorColor = () => {
      const target = new THREE.WebGLRenderTarget(1, 1);
      const camera = new THREE.PerspectiveCamera(10, 1, 0.1, 100);
      threeScene.updateMatrixWorld();
      object.get3DRendererObject().getWorldPosition(camera.position);
      // The 3D world is 100 times smaller than the scene.
      camera.position.z += 4;
      threeRenderer.resetState();
      threeRenderer.setRenderTarget(target);
      threeRenderer.clear();
      threeRenderer.render(threeScene, camera);
      const pixel = new Uint8Array(4);
      threeRenderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel);
      threeRenderer.setRenderTarget(null);
      target.dispose();
      if (pixel[0] > 200 && pixel[1] < 30) return 'red';
      if (pixel[1] > 200 && pixel[0] < 30) return 'green';
      if (pixel[0] < 5 && pixel[1] < 5) return 'black';
      return pixel.join(';');
    };

    /** @param {number} framesCount */
    const step = (framesCount) => {
      for (let i = 0; i < framesCount; i++) {
        behavior.stepPostEvents(runtimeScene);
      }
    };

    /** @returns {THREE.Material} */
    const getObjectMaterial = () => {
      /** @type {THREE.Material | null} */
      let material = null;
      object.get3DRendererObject().traverse((child) => {
        if (child instanceof THREE.Mesh) material = child.material;
      });
      if (!material) throw new Error('The object has no material.');
      return material;
    };

    return {
      runtimeScene,
      object,
      behavior,
      mirrorMaterial,
      wallMaterial,
      getMirrorColor,
      getObjectMaterial,
      step,
    };
  };

  it('reflects the surroundings, updated every 6 frames', () => {
    const { wallMaterial, getMirrorColor, step } = makeMirrorInRoom();
    expect(getMirrorColor()).to.be('black');
    step(1);
    expect(getMirrorColor()).to.be('red');

    wallMaterial.color.copy(green);
    step(5);
    expect(getMirrorColor()).to.be('red');
    step(1);
    expect(getMirrorColor()).to.be('green');
  });

  it('does not reflect what is too far', () => {
    const { behavior, getMirrorColor, step } = makeMirrorInRoom();
    behavior.applyBehaviorOverriding({ distance: 900 });
    step(1);
    expect(getMirrorColor()).to.be('black');
    behavior.applyBehaviorOverriding({ distance: 2000 });
    step(6);
    expect(getMirrorColor()).to.be('red');
  });

  it('can stop updating the reflections', () => {
    const { behavior, wallMaterial, getMirrorColor, step } = makeMirrorInRoom();
    step(1);
    behavior.setUpdated(false);
    wallMaterial.color.copy(green);
    step(12);
    expect(getMirrorColor()).to.be('red');

    behavior.setUpdated(true);
    step(6);
    expect(getMirrorColor()).to.be('green');
  });

  it('only changes the materials of the object, and restores them', () => {
    const { object, behavior, mirrorMaterial, getObjectMaterial, step } =
      makeMirrorInRoom();
    step(1);
    expect(getObjectMaterial()).not.to.be(mirrorMaterial);
    expect(mirrorMaterial.envMap).to.be(null);

    // The tint and the reflections are independent.
    object.setColor('255;0;0');
    object.setColor('255;255;255');
    expect(getObjectMaterial()).not.to.be(mirrorMaterial);

    behavior.activate(false);
    expect(getObjectMaterial()).to.be(mirrorMaterial);
    behavior.activate(true);
    step(1);
    expect(getObjectMaterial()).not.to.be(mirrorMaterial);
  });
});
