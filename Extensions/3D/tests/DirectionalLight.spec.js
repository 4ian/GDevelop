// @ts-check

describe('Scene3D::DirectionalLight', () => {
  /**
   * @param {'Z+' | 'Y-'} top
   * @param {'fittedToCameraView' | 'centeredAroundCamera'} shadowRenderingMode
   * @returns {EffectData}
   */
  const makeDirectionalLightEffectData = (top, shadowRenderingMode) => ({
    name: 'Sun',
    effectType: 'Scene3D::DirectionalLight',
    stringParameters: { top, shadowQuality: 'medium', shadowRenderingMode },
    booleanParameters: { isCastingShadow: true },
    doubleParameters: {
      // A vertical light is a special case for the "Y-" top.
      elevation: top === 'Y-' ? 90 : 37,
      rotation: 23,
      intensity: 1,
      frustumSize: 4000,
      distanceFromCamera: 1500,
      minimumShadowBias: 0,
      shadowDistance: 1500,
      shadowIntensity: 0.6,
      shadowSoftness: 2.5,
    },
  });

  /**
   * @param {EffectData} effectData
   * @returns {gdjs.RuntimeLayer}
   */
  const make3DLayerWithEffect = (effectData) => {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    runtimeGame
      .getRenderer()
      .createStandardCanvas(document.createElement('div'));
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    runtimeScene.addLayer({
      name: '',
      renderingType: '3d',
      visibility: true,
      effects: [effectData],
      cameras: [],
      ambientLightColorR: 0,
      ambientLightColorG: 0,
      ambientLightColorB: 0,
      isLightingLayer: false,
      followBaseLayerCamera: true,
    });
    return runtimeScene.getLayer('');
  };

  /**
   * @param {gdjs.RuntimeLayer} layer
   */
  const renderLayer = (layer) => {
    const runtimeScene = layer.getRuntimeScene();
    runtimeScene.render();
    // The scene renderer only renders layers having 3D objects with Three.js.
    const threeRenderer = runtimeScene
      .getGame()
      .getRenderer()
      .getThreeRenderer();
    const threeScene = layer.getRenderer().getThreeScene();
    const threeCamera = layer.getRenderer().getThreeCamera();
    if (!threeRenderer || !threeScene || !threeCamera) {
      throw new Error('The layer is not rendered with Three.js.');
    }
    threeRenderer.render(threeScene, threeCamera);
  };

  /**
   * @param {gdjs.RuntimeLayer} layer
   * @returns {THREE.DirectionalLight}
   */
  const getDirectionalLight = (layer) => {
    const threeScene = layer.getRenderer().getThreeScene();
    const light =
      threeScene &&
      threeScene.children.find(
        (child) => child instanceof THREE.DirectionalLight
      );
    if (!(light instanceof THREE.DirectionalLight)) {
      throw new Error('The directional light is not in the scene.');
    }
    return light;
  };

  /**
   * @param {THREE.DirectionalLight} light
   * @returns {[float, float]} The position of a fixed point in the shadow map,
   * inside the texel where it falls.
   */
  const getPositionInShadowMapTexel = (light) => {
    const position = new THREE.Vector4(0.1, -0.2, 0.03, 1).applyMatrix4(
      light.shadow.matrix
    );
    const x = position.x * light.shadow.mapSize.x;
    const y = position.y * light.shadow.mapSize.y;
    return [x - Math.floor(x), y - Math.floor(y)];
  };

  for (const top of /** @type {Array<'Z+' | 'Y-'>} */ (['Z+', 'Y-'])) {
    for (const shadowRenderingMode of /** @type {Array<'fittedToCameraView' | 'centeredAroundCamera'>} */ ([
      'fittedToCameraView',
      'centeredAroundCamera',
    ])) {
      it(`keeps shadow map texels in place when the camera moves (top: ${top}, rendering mode: ${shadowRenderingMode})`, () => {
        const layer = make3DLayerWithEffect(
          makeDirectionalLightEffectData(top, shadowRenderingMode)
        );
        const light = getDirectionalLight(layer);
        const shadowCaster = new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshStandardMaterial()
        );
        shadowCaster.castShadow = true;
        layer.getRenderer().getThreeScene()?.add(shadowCaster);

        renderLayer(layer);
        const [initialX, initialY] = getPositionInShadowMapTexel(light);
        for (let i = 1; i < 6; i++) {
          layer.setCameraX(123.4 + i * 37.3, 0);
          layer.setCameraY(-55.1 + i * 13.7, 0);
          layer.setCameraRotation(i * 17, 0);
          layer.setCameraRotationX(i * 11, 0);
          renderLayer(layer);

          const [x, y] = getPositionInShadowMapTexel(light);
          expect(Math.abs(x - initialX)).to.be.below(0.001);
          expect(Math.abs(y - initialY)).to.be.below(0.001);
        }
      });
    }
  }

  it('covers what the camera sees up to the shadow distance, with a smaller shadow map area', () => {
    const layer = make3DLayerWithEffect(
      makeDirectionalLightEffectData('Z+', 'fittedToCameraView')
    );
    const light = getDirectionalLight(layer);
    const threeCamera = layer.getRenderer().getThreeCamera();
    if (!threeCamera) throw new Error('The layer has no 3D camera.');
    layer.setCameraX(1234, 0);
    layer.setCameraY(-567, 0);
    layer.setCameraRotation(30, 0);
    layer.setCameraRotationX(70, 0);
    renderLayer(layer);

    // The world scale is 100.
    expect(light.shadow.camera.right * 2 * 100).to.be.below(4000);
    const shadowDistance = 1500 / 100;
    for (const depth of [
      threeCamera.near,
      shadowDistance / 2,
      shadowDistance,
    ]) {
      for (const [x, y] of [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
        [0, 0],
      ]) {
        const cornerOnNearPlane = new THREE.Vector3(x, y, -1).applyMatrix4(
          threeCamera.projectionMatrixInverse
        );
        const visiblePoint = cornerOnNearPlane
          .multiplyScalar(depth / threeCamera.near)
          .applyMatrix4(threeCamera.matrixWorld);
        const positionInShadowMap = new THREE.Vector4(
          visiblePoint.x,
          visiblePoint.y,
          visiblePoint.z,
          1
        ).applyMatrix4(light.shadow.matrix);
        for (const coordinate of [
          positionInShadowMap.x,
          positionInShadowMap.y,
          positionInShadowMap.z,
        ]) {
          expect(coordinate).to.be.within(0, 1);
        }
      }
    }
  });

  it('applies the shadow intensity and softness', () => {
    const layer = make3DLayerWithEffect(
      makeDirectionalLightEffectData('Z+', 'centeredAroundCamera')
    );
    const light = getDirectionalLight(layer);
    expect(light.shadow.intensity).to.be(0.6);
    expect(light.shadow.radius).to.be(2.5);

    layer.setEffectDoubleParameter('Sun', 'shadowIntensity', 2);
    layer.setEffectDoubleParameter('Sun', 'shadowSoftness', 4);
    expect(light.shadow.intensity).to.be(1);
    expect(light.shadow.radius).to.be(4);
  });

  it('applies a shadow frustum size changed after the first rendering', () => {
    const layer = make3DLayerWithEffect(
      makeDirectionalLightEffectData('Z+', 'centeredAroundCamera')
    );
    const light = getDirectionalLight(layer);
    renderLayer(layer);
    // The world scale is 100.
    expect(light.shadow.camera.right).to.be(4000 / 2 / 100);

    layer.setEffectDoubleParameter('Sun', 'frustumSize', 1000);
    renderLayer(layer);
    expect(light.shadow.camera.right).to.be(1000 / 2 / 100);
  });

  describe('distant shadows', () => {
    /**
     * @param {gdjs.RuntimeLayer} layer
     */
    const getShadowCastingLights = (layer) => {
      const threeScene = layer.getRenderer().getThreeScene();
      if (!threeScene) throw new Error('The layer has no 3D scene.');
      /** @type {THREE.DirectionalLight[]} */
      const lights = [];
      for (const child of threeScene.children) {
        if (child instanceof THREE.DirectionalLight && child.castShadow) {
          lights.push(child);
        }
      }
      return lights;
    };

    const makeLayerWithDistantShadows = () => {
      const effectData = makeDirectionalLightEffectData(
        'Z+',
        'fittedToCameraView'
      );
      effectData.doubleParameters.shadowDistance = 300;
      effectData.doubleParameters.distantShadowDistance = 9000;
      return make3DLayerWithEffect(effectData);
    };

    it('adds a black light before the main one, only when needed', () => {
      const layer = makeLayerWithDistantShadows();
      renderLayer(layer);
      const lights = getShadowCastingLights(layer);
      expect(lights.length).to.be(2);
      expect(lights[0].color.getHex()).to.be(0);
      expect(lights[1].color.getHex()).not.to.be(0);
      expect(lights[0].shadow.camera.right).to.be.above(
        lights[1].shadow.camera.right * 3
      );

      layer.setEffectDoubleParameter('Sun', 'distantShadowDistance', 0);
      renderLayer(layer);
      expect(getShadowCastingLights(layer).length).to.be(1);

      layer.setEffectDoubleParameter('Sun', 'distantShadowDistance', 9000);
      layer.setEffectStringParameter(
        'Sun',
        'shadowRenderingMode',
        'centeredAroundCamera'
      );
      renderLayer(layer);
      expect(getShadowCastingLights(layer).length).to.be(1);
    });

    it('follows the graphics quality of the game when automatic', () => {
      const layer = makeLayerWithDistantShadows();
      layer.setEffectStringParameter('Sun', 'shadowQuality', 'auto');
      const graphicsQualityManager = layer
        .getRuntimeScene()
        .getGame()
        .getGraphicsQualityManager();

      /** @type {Array<[string, number, number]>} */
      const cases = [
        ['high', 2, 2048],
        ['medium', 1, 1024],
        ['low', 1, 512],
        ['high', 2, 2048],
      ];
      for (const [quality, lightsCount, shadowMapSize] of cases) {
        graphicsQualityManager.setQuality(quality);
        renderLayer(layer);
        const lights = getShadowCastingLights(layer);
        expect(lights.length).to.be(lightsCount);
        for (const light of lights) {
          expect(light.shadow.mapSize.x).to.be(shadowMapSize);
        }
      }

      // A chosen quality is always used.
      graphicsQualityManager.setQuality('low');
      layer.setEffectStringParameter('Sun', 'shadowQuality', 'medium');
      renderLayer(layer);
      const lights = getShadowCastingLights(layer);
      expect(lights.length).to.be(2);
      expect(lights[0].shadow.mapSize.x).to.be(1024);
    });

    it('only draws the shadow map again when the camera moved or after some frames', () => {
      const layer = makeLayerWithDistantShadows();
      renderLayer(layer);
      const { shadow } = getShadowCastingLights(layer)[0];
      let drawingsCount = 0;
      const updateMatrices = shadow.updateMatrices.bind(shadow);
      shadow.updateMatrices = (light) => {
        drawingsCount++;
        updateMatrices(light);
      };

      for (let i = 0; i < 10; i++) {
        layer.setCameraX(layer.getCameraX() + 5, 0);
        renderLayer(layer);
      }
      expect(drawingsCount).to.be(0);

      layer.setCameraX(layer.getCameraX() + 3000, 0);
      renderLayer(layer);
      expect(drawingsCount).to.be(1);

      for (let i = 0; i < 30; i++) renderLayer(layer);
      expect(drawingsCount).to.be(3);

      layer.setEffectDoubleParameter('Sun', 'rotation', 90);
      renderLayer(layer);
      expect(drawingsCount).to.be(4);
    });
  });
});
