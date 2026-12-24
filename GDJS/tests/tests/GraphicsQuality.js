// @ts-check

describe('gdjs.GraphicsQualityManager', () => {
  let time = 0;
  beforeEach(() => {
    time = 1000;
  });

  /**
   * @param {gdjs.GraphicsQualityManager} manager
   * @param {number} seconds
   * @param {(quality: string) => number} getFrameDuration In milliseconds.
   * @param {{isLoweringPostponed?: boolean, maximumFramerate?: number}} [options]
   * @returns {string[]} The qualities used, without consecutive duplicates.
   */
  const play = (manager, seconds, getFrameDuration, options) => {
    /** @type {string[]} */
    const qualities = [];
    const endTime = time + seconds * 1000;
    while (time < endTime) {
      if (options && options.isLoweringPostponed) manager.postponeLowering();
      manager.update(time, (options && options.maximumFramerate) || 0);
      const quality = manager.getQuality();
      if (qualities[qualities.length - 1] !== quality) qualities.push(quality);
      time += getFrameDuration(quality);
    }
    return qualities;
  };

  // The tests are not run on a mobile device.
  it('keeps the initial quality when the game is fast enough', () => {
    const manager = new gdjs.GraphicsQualityManager();
    expect(play(manager, 60, () => 1000 / 60)).to.eql(['high']);
    expect(play(manager, 60, () => 1000 / 50)).to.eql(['high']);
  });

  it('targets the maximum framerate of the game when it is under 60 FPS', () => {
    const manager = new gdjs.GraphicsQualityManager();
    expect(play(manager, 60, () => 1000 / 30, { maximumFramerate: 30 })).to.eql(
      ['high']
    );
    expect(
      play(manager, 60, () => 1000 / 60, { maximumFramerate: 144 })
    ).to.eql(['high']);
    expect(play(manager, 4, () => 1000 / 20, { maximumFramerate: 30 })).to.eql([
      'high',
      'medium',
    ]);
  });

  it('lowers the quality until the game is fast enough, without raising it', () => {
    const manager = new gdjs.GraphicsQualityManager();
    const getFrameDuration = (/** @type {string} */ quality) =>
      quality === 'high' ? 40 : 1000 / 60;
    expect(play(manager, 60, getFrameDuration)).to.eql(['high', 'medium']);
    expect(play(manager, 60, () => 1000 / 60)).to.eql(['medium']);
    expect(
      play(manager, 60, (quality) => (quality === 'low' ? 25 : 40))
    ).to.eql(['medium', 'low']);
  });

  it('ignores short slowdowns and scene loadings', () => {
    const manager = new gdjs.GraphicsQualityManager();
    for (let i = 0; i < 10; i++) {
      expect(play(manager, 2, () => 50)).to.eql(['high']);
      expect(play(manager, 1, () => 1000 / 60)).to.eql(['high']);
    }
    expect(play(manager, 60, () => 3000)).to.eql(['high']);
  });

  it('restores the initial quality once for all when lowering it is useless', () => {
    const manager = new gdjs.GraphicsQualityManager();
    expect(play(manager, 300, () => 1000 / 30)).to.eql([
      'high',
      'medium',
      'low',
      'high',
    ]);
  });

  it('can be postponed while something else can make the game faster', () => {
    const manager = new gdjs.GraphicsQualityManager();
    expect(play(manager, 30, () => 40, { isLoweringPostponed: true })).to.eql([
      'high',
    ]);
    expect(play(manager, 4, () => 40)).to.eql(['high', 'medium']);
  });

  it('can be forced, and automatic again', () => {
    const manager = new gdjs.GraphicsQualityManager();
    manager.setQuality('medium');
    expect(play(manager, 60, () => 40)).to.eql(['medium']);
    expect(manager.isAtLeast('low')).to.be(true);
    expect(manager.isAtLeast('medium')).to.be(true);
    expect(manager.isAtLeast('high')).to.be(false);

    manager.setQuality('unknown');
    expect(manager.getQuality()).to.be('medium');
    manager.setQuality('auto');
    expect(manager.getQuality()).to.be('high');
  });

  it('can be read and changed by events', () => {
    const runtimeScene = new gdjs.RuntimeScene(gdjs.getPixiRuntimeGame());
    const { systemInfo } = gdjs.evtTools;
    expect(systemInfo.getGraphicsQuality(runtimeScene)).to.be('high');
    systemInfo.setGraphicsQuality(runtimeScene, 'medium');
    expect(systemInfo.getGraphicsQuality(runtimeScene)).to.be('medium');
    expect(systemInfo.isGraphicsQualityAtLeast(runtimeScene, 'medium')).to.be(
      true
    );
    expect(systemInfo.isGraphicsQualityAtLeast(runtimeScene, 'high')).to.be(
      false
    );
  });
});
