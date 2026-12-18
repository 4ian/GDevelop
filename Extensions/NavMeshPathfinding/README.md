# NavMesh pathfinding extension

To update the library:
- Clone this fork https://github.com/D8H/recast-navigation-js
- Check out `main`
- Get the wasm build with npm
- Copy the wasm build into `recast-navigation-js/packages/recast-navigation-wasm/build`
- Run `yarn build`
- Check out `umd-build`
- Run `yarn build`
- Copy `recast-navigation-js/packages/recast-navigation/recast-navigation-generators.js` into this folder as `A_recast-navigation-generators.js` (include files are loaded sorted by name: it must be loaded before the behaviors), and the wasm build

`recast-navigation.wasm.js` and `recast-navigation.wasm.wasm` are the build of `@recast-navigation/wasm` (the version used by `GDJS/package.json`), unchanged.

## How navigation meshes are built

Navigation meshes are tiled (see `NavMeshTileBuilder.ts`): each tile is built from the triangles of the obstacles touching it, with the low level functions of Recast (`RecastNav.RawModule`, the WebAssembly module, which the vendored `RecastNav` doesn't expose otherwise).

- The triangles of each obstacle are kept until the obstacle changes (see `NavMeshObstacleGeometry.ts`), so that terrains are not converted again when something else moves. Obstacles that changed are converted again at most 10 times per second.
- When an obstacle moves by more than half a cell, only the tiles around its old and new positions are built again: one tile per frame, at most 40 per second, and each tile at most 10 times per second. The crowd is kept: agents keep their paths.
- The first build of a large level is spread over several frames, starting from the tiles around characters. The tiles needed by `moveTo` are built right away.

The tile cache of Recast (`TileCache`, with box and cylinder obstacles) is not used: its tiles have no detail meshes, so characters would not follow the height of terrains (the height was wrong by 9 pixels on average, 32 pixels at most, on a test terrain with 5 pixel cells, against 4 pixels on average with detail meshes).

## Bridges

Bridges let characters cross gaps (or climb ladders, jump down ledges...) between places the navigation mesh doesn't connect. They are stored on the instances of obstacles (the `bridges` property of the obstacle behavior, overridden on the instance, as JSON: see `NavMeshObstacleBridge` in `NavMeshObstacleRuntimeBehavior.ts`): each bridge starts on its obstacle (relative to its position, so it follows it when it moves) and ends at a point of the scene. It's crossed both ways, from its start to its end, or from its end to its start.

- Bridges are the "off-mesh connections" of Detour (see `NavMeshTileBuilder.addTile`). Each connection is stored in the tile containing its start, so the end must be in the same tile or in a neighbor tile (tiles are at least 32 cells wide). `NavMeshObstaclesManager.readBridges` reads the bridges of the obstacles when they changed (or when an obstacle with bridges moved), gives one-way bridges entered from their end reversed to Detour, and only builds again the tiles containing the old and new starts of the bridges that changed.
- Characters follow the crowd in a straight line from one end to the other, with the height of a parabola reaching the "Jump height" of the bridge above its highest end (see `NavMeshCharacterRuntimeBehavior.getBridgeArcZ`). The conditions "Is crossing a bridge" and the expressions `BridgeName`, `BridgeStartX`... describe the crossing, for instance to play a jump animation.
- Characters with a 3D physics character behavior (`PhysicsCharacter3D`) really jump: the jump speed and the forward speed are computed from the gravity of the physics character to land on the end of the bridge (jumping higher when the bridge is too long for the maximum forward speed), the agent waits at the end of the bridge, and the path is searched again when the character lands. Such characters are also kept on the floor by the physics engine: the navigation mesh only moves them horizontally (its floor can be a cell above the actual floor).
- In the in-game editor, `NavMeshBridgeEditor.ts` shows a toolbar when an obstacle is selected. Its first button adds a bridge with two clicks: its start, on the obstacle under the cursor (or the selected one), then its end; a disc under the cursor shows where the floor is searched (the drawings of the tool are hidden while the point under the cursor is searched, or the ray would hit them). The other buttons change a bridge of the selected obstacle (the next button chooses which one, drawn brighter): crossed both ways or one way, reversed, deleted. Changes override the `bridges` property on the instance with `InGameEditor.updateInstancesBehaviorOverridings`, which sends them to the IDE like the properties panel. Arcs are drawn for all the bridges, with the height of the jump and arrows showing their direction. The tool is included with `addInGameEditorIncludeFile` on the obstacle behavior.
