// @ts-check

describe('gdjs.RuntimeGamePixiRenderer plugins', () => {
  /** A renderer plugin set up with the WebGL context, like batch renderers. */
  class FakeRendererPlugin {
    /** @param {PIXI.Renderer} renderer */
    constructor(renderer) {
      this.contextChangeCount = 0;
      renderer.runners.contextChange.add(this);
    }
    contextChange() {
      this.contextChangeCount++;
    }
    destroy() {}
  }
  const fakeRendererPluginExtension = {
    name: 'fakeRendererPlugin',
    type: PIXI.ExtensionType.RendererPlugin,
    ref: FakeRendererPlugin,
  };

  /** @type {gdjs.RuntimeGame | null} */
  let runtimeGame = null;
  /** @type {HTMLDivElement | null} */
  let gameContainer = null;

  afterEach(() => {
    PIXI.extensions.remove(fakeRendererPluginExtension);
    if (runtimeGame) runtimeGame.dispose(true);
    if (gameContainer) gameContainer.remove();
    runtimeGame = null;
    gameContainer = null;
  });

  it('creates the plugins registered after the renderer, like the ones of a hot-reloaded extension', () => {
    runtimeGame = gdjs.getPixiRuntimeGame();
    gameContainer = document.createElement('div');
    runtimeGame.getRenderer().createStandardCanvas(gameContainer);
    const pixiRenderer = runtimeGame.getRenderer().getPIXIRenderer();
    if (!pixiRenderer) throw new Error('The game has no PixiJS renderer.');

    PIXI.extensions.add(fakeRendererPluginExtension);
    expect(pixiRenderer.plugins['fakeRendererPlugin']).to.be(undefined);

    runtimeGame.getRenderer().createRendererPluginsRegisteredAfterCreation();

    const plugin = pixiRenderer.plugins['fakeRendererPlugin'];
    expect(plugin).to.be.a(FakeRendererPlugin);
    expect(plugin.contextChangeCount).to.be(1);
    // Removed on purpose when the renderer was created.
    expect(pixiRenderer.plugins['accessibility']).to.be(undefined);
  });
});
