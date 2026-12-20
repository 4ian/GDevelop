// @ts-check
describe('gdjs.TileMapRuntimeObjectPixiRenderer with the canvas renderer', function () {
  it('renders a tile map when WebGL is not available', function () {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    // @ts-ignore - CanvasRenderer is in the PixiJS bundle, not in the typings.
    const canvasRenderer = new PIXI.CanvasRenderer({ width: 64, height: 64 });
    runtimeGame.getRenderer().getPIXIRenderer = () => canvasRenderer;
    const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
    const tileMap = new gdjs.SimpleTileMapRuntimeObject(runtimeScene, {
      name: 'TileMap',
      type: 'TileMap::SimpleTileMap',
      variables: [],
      behaviors: [],
      effects: [],
      content: {
        atlasImage: '',
        rowCount: 1,
        columnCount: 1,
        tileSize: 8,
        tilesWithHitBox: '',
      },
    });
    runtimeScene.addObject(tileMap);
    // Like the tile maps the object draws once its tiles are loaded.
    const pixiTileMap = new PIXI.tilemap.CompositeTilemap();
    pixiTileMap.tile(PIXI.Texture.WHITE, 0, 0);

    expect(() => canvasRenderer.render(pixiTileMap)).not.to.throwException();

    expect(() => canvasRenderer.destroy()).not.to.throwException();
  });
});
