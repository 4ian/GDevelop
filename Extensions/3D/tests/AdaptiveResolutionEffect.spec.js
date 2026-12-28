// @ts-check

describe('Scene3D::AdaptiveResolution', () => {
  const originalNow = performance.now;
  let time = 0;
  beforeEach(() => {
    time = 1000;
    performance.now = () => time;
  });
  afterEach(() => {
    performance.now = originalNow;
  });

  /**
   * @param {{minimumResolution?: number, maximumResolution?: number}} [parameters]
   * @returns {gdjs.RuntimeLayer}
   */
  const make3DLayerWithAdaptiveResolution = (parameters) => {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    runtimeGame
      .getRenderer()
      .createStandardCanvas(document.createElement('div'));
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    runtimeScene.addLayer({
      name: '',
      renderingType: '3d',
      visibility: true,
      effects: [
        {
          name: 'Resolution',
          effectType: 'Scene3D::AdaptiveResolution',
          stringParameters: {},
          booleanParameters: {},
          doubleParameters: {
            targetFramerate: 60,
            minimumResolution: 50,
            maximumResolution: 100,
            ...parameters,
          },
        },
      ],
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
   * @returns {number} The width of the 3D rendering, in proportion to the game.
   */
  const getScale = (layer) => {
    const composer = layer.getRenderer().getThreeEffectComposer();
    if (!composer) throw new Error('The layer should have a composer.');
    return (
      composer.renderTarget1.width /
      layer.getRuntimeScene().getGame().getGameResolutionWidth()
    );
  };

  /**
   * Play frames on a device with a 60 Hz screen.
   * @param {gdjs.RuntimeLayer} layer
   * @param {number} seconds
   * @param {(scale: number) => number} getRenderingDuration In milliseconds.
   * @returns {number[]} The scales used, without consecutive duplicates.
   */
  const play = (layer, seconds, getRenderingDuration) => {
    /** @type {number[]} */
    const scales = [];
    const endTime = time + seconds * 1000;
    while (time < endTime) {
      layer.updatePreRender();
      const scale = getScale(layer);
      if (scales[scales.length - 1] !== scale) scales.push(scale);
      time += Math.max(1000 / 60, getRenderingDuration(scale));
    }
    return scales;
  };

  it('keeps the full resolution when the game is fast enough', () => {
    const layer = make3DLayerWithAdaptiveResolution();
    expect(play(layer, 30, () => 10)).to.eql([1]);
  });

  it('lowers the resolution until the game is fast enough, and raises it back', () => {
    const layer = make3DLayerWithAdaptiveResolution();
    play(layer, 10, (scale) => 30 * scale * scale);
    // The highest resolution at which a frame takes less than 1/60 s is 0.745.
    expect(getScale(layer)).to.be.within(0.65, 0.76);

    play(layer, 120, (scale) => 10 * scale * scale);
    expect(getScale(layer)).to.be(1);
  });

  it('tries less and less often a resolution that is too high', () => {
    const layer = make3DLayerWithAdaptiveResolution();
    /** @param {number} scale */
    const getRenderingDuration = (scale) => 30 * scale * scale;
    play(layer, 10, getRenderingDuration);
    const firstChangesCount = play(layer, 60, getRenderingDuration).length;
    play(layer, 180, getRenderingDuration);
    const lastChangesCount = play(layer, 60, getRenderingDuration).length;
    expect(lastChangesCount).to.be.lessThan(firstChangesCount);
    expect(lastChangesCount).to.be.lessThan(6);
  });

  it('comes back to the full resolution when a lower one is not faster', () => {
    const layer = make3DLayerWithAdaptiveResolution();
    // Slowed down by the events of the game.
    const scales = play(layer, 20, () => 40);
    expect(Math.min(...scales)).to.be.within(0.49, 0.51);
    expect(getScale(layer)).to.be(1);
  });

  it('lowers the graphics quality only when the lowest resolution is not enough', () => {
    const layer = make3DLayerWithAdaptiveResolution();
    const manager = layer
      .getRuntimeScene()
      .getGame()
      .getGraphicsQualityManager();
    /** @param {(scale: number) => number} getRenderingDuration */
    const playAndGetQuality = (getRenderingDuration) => {
      play(layer, 20, (scale) => {
        manager.update(time, 0);
        return getRenderingDuration(scale);
      });
      return manager.getQuality();
    };
    // Fast enough with a resolution of 60%.
    expect(playAndGetQuality((scale) => 45 * scale * scale)).to.be('high');
    // Too slow even at the minimum resolution (50%), except in low quality.
    expect(
      playAndGetQuality(
        (scale) => (manager.isAtLeast('medium') ? 160 : 60) * scale * scale
      )
    ).to.be('low');
  });

  it('waits longer and longer after trying a lower resolution for nothing', () => {
    const layer = make3DLayerWithAdaptiveResolution();
    // A screen limited to 30 Hz.
    const getRenderingDuration = () => 1000 / 30;
    /** @param {number[]} scales */
    const countTries = (scales) =>
      scales.filter((scale, index) => index > 0 && scale === 1).length;
    expect(countTries(play(layer, 5 * 60, getRenderingDuration))).to.be.within(
      3,
      4
    );
    // Then at most every 10 minutes.
    play(layer, 30 * 60, getRenderingDuration);
    expect(countTries(play(layer, 30 * 60, getRenderingDuration))).to.be.within(
      2,
      3
    );

    // The resolution is still lowered when it's useful.
    layer.setEffectDoubleParameter('Resolution', 'retryDelay', 20);
    play(layer, 10, (scale) => 30 * scale * scale);
    expect(getScale(layer)).to.be.within(0.65, 0.76);
  });

  it('can be forced to a resolution during the game, then be adaptive again', () => {
    const layer = make3DLayerWithAdaptiveResolution();
    play(layer, 20, () => 40);
    expect(getScale(layer)).to.be(1);

    layer.setEffectDoubleParameter('Resolution', 'minimumResolution', 75);
    layer.setEffectDoubleParameter('Resolution', 'maximumResolution', 75);
    expect(play(layer, 60, () => 40)).to.eql([0.75]);

    layer.setEffectDoubleParameter('Resolution', 'minimumResolution', 50);
    layer.setEffectDoubleParameter('Resolution', 'maximumResolution', 100);
    play(layer, 60, () => 10);
    expect(getScale(layer)).to.be(1);
  });

  it('never goes below the minimum, nor over the maximum', () => {
    const layer = make3DLayerWithAdaptiveResolution({
      minimumResolution: 70,
      maximumResolution: 80,
    });
    const scales = play(layer, 30, (scale) => 100 * scale * scale);
    expect(Math.min(...scales)).to.be.within(0.69, 0.71);
    expect(Math.max(...scales)).to.be.within(0.79, 0.81);
  });

  it('ignores loadings and restores the resolution when disabled', () => {
    const layer = make3DLayerWithAdaptiveResolution();
    expect(play(layer, 30, () => 2000)).to.eql([1]);
    play(layer, 10, (scale) => 60 * scale * scale);
    expect(getScale(layer)).to.be.lessThan(0.6);
    layer.enableEffect('Resolution', false);
    expect(getScale(layer)).to.be(1);
    expect(layer.getRenderer().hasPostProcessingPass()).to.be(false);
  });
});
