/*
GDevelop - Pathfinding Behavior Extension
Copyright (c) 2013-2016 Florian Rival (Florian.Rival@gmail.com)
 */

namespace gdjs {
  const tileDebugDrawingColors = {
    even: 0x778ee8,
    odd: 0x5f77d6,
    rebuilt: 0xb3c2ff,
  };

  // The same colors and sizes as the bridge tool of the in-game editor (see
  // `NavMeshBridgeEditor`).
  const bridgeDebugDrawingColor = 0x4fc3f7;
  const bridgeArcSegmentCount = 24;
  const bridgeEndDiameter = 36;
  const bridgeEndSegmentCount = 48;

  class NavMeshDebuggerPixiRenderer {
    obstaclesManager: NavMeshObstaclesManager;
    debugDrawerUtils: RecastNav.DebugDrawerUtils | null = null;
    enabled = false;
    meshes: Array<THREE.Mesh | THREE.LineSegments> = [];
    material: THREE.MeshStandardMaterial | null = null;
    bridgeMaterial: THREE.LineBasicMaterial | null = null;
    bridgeEndMaterial: THREE.MeshBasicMaterial | null = null;
    isRegisteredFor2D = false;

    constructor(obstaclesManager: NavMeshObstaclesManager) {
      this.obstaclesManager = obstaclesManager;
    }

    setEnabled(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      enabled: boolean
    ): void {
      this.enabled = enabled;
      if (enabled) {
        this.renderFor3D();
        if (!this.isRegisteredFor2D) {
          this.isRegisteredFor2D = true;
          this.registerFor2D(instanceContainer);
        }
      } else {
        this.removeFor3D();
      }
    }

    private registerFor2D(instanceContainer: gdjs.RuntimeInstanceContainer) {
      instanceContainer
        .getScene()
        .registerDebugDrawHook((rendererObject: PIXI.Graphics) => {
          if (!this.enabled || this.obstaclesManager.is3D) {
            return;
          }
          const { navMesh, obstacles } = this.obstaclesManager;
          if (!navMesh) {
            return;
          }
          const firstObstacle: gdjs.NavMeshObstacleRuntimeBehavior = obstacles
            .values()
            .next().value;
          if (!firstObstacle) {
            return;
          }
          const scene = firstObstacle.owner.getRuntimeScene();
          const layer = scene.getLayer(firstObstacle.owner.getLayer());
          const workingPoint: FloatPoint = [0, 0];

          let fillColor = -1;

          if (!this.debugDrawerUtils) {
            this.debugDrawerUtils = new RecastNav.DebugDrawerUtils();
          }
          const primitives = this.debugDrawerUtils.drawNavMesh(navMesh);
          const speedScaleY = this.obstaclesManager.speedScaleY;
          for (const primitive of primitives) {
            switch (primitive.type) {
              case 'tris':
                for (let i = 0; i + 2 < primitive.vertices.length; i += 3) {
                  const [x0, y0, z0] = primitive.vertices[i];
                  if (y0 < 1) {
                    const [x1, _y1, z1] = primitive.vertices[i + 1];
                    const [x2, _y2, z2] = primitive.vertices[i + 2];
                    const color =
                      tileDebugDrawingColors[
                        this.obstaclesManager.getTileDebugDrawing(
                          (x0 + x1 + x2) / 3,
                          (z0 + z1 + z2) / 3
                        )
                      ];
                    if (color !== fillColor) {
                      if (fillColor !== -1) {
                        rendererObject.endFill();
                      }
                      fillColor = color;
                      rendererObject.beginFill(color, 0.5);
                    }

                    const positions: Array<float> = [];
                    positions.push.apply(
                      positions,
                      layer.applyLayerTransformation(
                        x0,
                        z0 * speedScaleY,
                        0,
                        workingPoint
                      )
                    );
                    positions.push.apply(
                      positions,
                      layer.applyLayerTransformation(
                        x1,
                        z1 * speedScaleY,
                        0,
                        workingPoint
                      )
                    );
                    positions.push.apply(
                      positions,
                      layer.applyLayerTransformation(
                        x2,
                        z2 * speedScaleY,
                        0,
                        workingPoint
                      )
                    );
                    rendererObject.drawPolygon(positions);
                  }
                }
                break;
            }
          }
          if (fillColor !== -1) {
            rendererObject.endFill();
          }
        });
    }

    removeFor3D() {
      for (const mesh of this.meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      this.meshes.length = 0;
    }

    /**
     * Free the debug drawer from the WebAssembly memory.
     */
    dispose() {
      this.removeFor3D();
      if (this.debugDrawerUtils) {
        this.debugDrawerUtils.dispose();
        this.debugDrawerUtils = null;
      }
    }

    renderFor3D() {
      this.removeFor3D();
      if (!this.enabled || !this.obstaclesManager.is3D) {
        return;
      }
      const { navMesh, obstacles } = this.obstaclesManager;
      if (!navMesh) {
        return;
      }
      const firstObstacle: gdjs.NavMeshObstacleRuntimeBehavior = obstacles
        .values()
        .next().value;
      const scene = firstObstacle.owner.getRuntimeScene();
      const layer = scene.getLayer(firstObstacle.owner.getLayer());
      const rendererObject = layer.get3DRendererObject();
      if (!rendererObject) {
        return;
      }
      if (!this.debugDrawerUtils) {
        this.debugDrawerUtils = new RecastNav.DebugDrawerUtils();
      }
      const primitives = this.debugDrawerUtils.drawNavMesh(navMesh);
      for (const primitive of primitives) {
        switch (primitive.type) {
          case 'tris':
            const geometry = new THREE.BufferGeometry();
            const positions = new Float32Array(primitive.vertices.length * 3);
            const colors = new Float32Array(primitive.vertices.length * 3);
            const color = new THREE.Color();

            for (let i = 0; i < primitive.vertices.length; i++) {
              const [x, y, z] = primitive.vertices[i];

              // Invert triangles side
              const triangleVertexIndex = i % 3;
              const vertexIndex =
                triangleVertexIndex === 0
                  ? i + 1
                  : triangleVertexIndex === 1
                    ? i - 1
                    : i;

              positions[vertexIndex * 3 + 0] = x;
              positions[vertexIndex * 3 + 1] = z;
              positions[vertexIndex * 3 + 2] = y;
            }
            for (let i = 0; i + 2 < primitive.vertices.length; i += 3) {
              const [x0, , z0] = primitive.vertices[i];
              const [x1, , z1] = primitive.vertices[i + 1];
              const [x2, , z2] = primitive.vertices[i + 2];
              color.setHex(
                tileDebugDrawingColors[
                  this.obstaclesManager.getTileDebugDrawing(
                    (x0 + x1 + x2) / 3,
                    (z0 + z1 + z2) / 3
                  )
                ]
              );
              for (let vertexIndex = i; vertexIndex < i + 3; vertexIndex++) {
                color.toArray(colors, vertexIndex * 3);
              }
            }

            geometry.setAttribute(
              'position',
              new THREE.BufferAttribute(positions, 3)
            );
            geometry.setAttribute(
              'color',
              new THREE.BufferAttribute(colors, 3)
            );

            if (!this.material) {
              this.material = new THREE.MeshStandardMaterial({
                vertexColors: true,
              });
            }
            const mesh = new THREE.Mesh(geometry, this.material);
            this.meshes.push(mesh);
            rendererObject.add(mesh);
            break;
        }
      }
      this.renderBridgesFor3D(rendererObject);
    }

    /**
     * Draw the bridges as arcs as high as the jumps of the characters (see
     * `NavMeshCharacterRuntimeBehavior.getBridgeArcZ`), with an arrow in the
     * middle of one-way bridges.
     */
    private renderBridgesFor3D(rendererObject: THREE.Object3D): void {
      const bridges = this.obstaclesManager.getBridges();
      if (bridges.size === 0) {
        return;
      }
      const positions: Array<float> = [];
      const point = new THREE.Vector3();
      const nextPoint = new THREE.Vector3();
      for (const { connection, jumpHeight } of bridges.values()) {
        // Connections are in the coordinates of Recast: Y is the height.
        const fromX = connection.startX;
        const fromY = connection.startZ;
        const fromZ = connection.startY;
        const toX = connection.endX;
        const toY = connection.endZ;
        const toZ = connection.endY;
        const arcHeight = jumpHeight + Math.abs(toZ - fromZ) / 2;
        const getPoint = (progress: float, target: THREE.Vector3) =>
          target.set(
            fromX + (toX - fromX) * progress,
            fromY + (toY - fromY) * progress,
            fromZ +
              (toZ - fromZ) * progress +
              4 * arcHeight * progress * (1 - progress)
          );
        for (let index = 0; index < bridgeArcSegmentCount; index++) {
          getPoint(index / bridgeArcSegmentCount, point);
          getPoint((index + 1) / bridgeArcSegmentCount, nextPoint);
          positions.push(
            point.x,
            point.y,
            point.z,
            nextPoint.x,
            nextPoint.y,
            nextPoint.z
          );
        }
        // Arrows like in the editor: two to the end of one-way bridges, one
        // in each direction for bridges crossed both ways.
        const arcLength = Math.hypot(toX - fromX, toY - fromY, toZ - fromZ);
        const arrowSize = Math.min(24, Math.max(8, arcLength * 0.06));
        [0.4, 0.6].forEach((progress, arrowIndex) => {
          getPoint(progress, point);
          getPoint(progress + 0.01, nextPoint);
          const tangent = nextPoint.sub(point).normalize();
          if (connection.isBidirectional && arrowIndex === 0) {
            tangent.negate();
          }
          const side = new THREE.Vector3().crossVectors(
            tangent,
            new THREE.Vector3(0, 0, 1)
          );
          if (side.lengthSq() < 0.000001) {
            side.set(1, 0, 0);
          }
          side.normalize();
          const normal = new THREE.Vector3()
            .crossVectors(side, tangent)
            .normalize();
          for (const wingDirection of [side, normal]) {
            for (const sign of [1, -1]) {
              positions.push(
                point.x,
                point.y,
                point.z,
                point.x -
                  tangent.x * arrowSize +
                  wingDirection.x * sign * arrowSize * 0.6,
                point.y -
                  tangent.y * arrowSize +
                  wingDirection.y * sign * arrowSize * 0.6,
                point.z -
                  tangent.z * arrowSize +
                  wingDirection.z * sign * arrowSize * 0.6
              );
            }
          }
        });
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(positions), 3)
      );
      if (!this.bridgeMaterial) {
        this.bridgeMaterial = new THREE.LineBasicMaterial({
          color: bridgeDebugDrawingColor,
          toneMapped: false,
          depthTest: false,
          transparent: true,
        });
      }
      const lines = new THREE.LineSegments(geometry, this.bridgeMaterial);
      lines.renderOrder = Number.MAX_SAFE_INTEGER;
      lines.frustumCulled = false;
      this.meshes.push(lines);
      rendererObject.add(lines);

      // A disc on each end, like the handles of the editor.
      if (!this.bridgeEndMaterial) {
        this.bridgeEndMaterial = new THREE.MeshBasicMaterial({
          color: bridgeDebugDrawingColor,
          opacity: 0.4,
          toneMapped: false,
          depthTest: false,
          transparent: true,
        });
      }
      const contourPositions: Array<float> = [];
      for (const { connection } of bridges.values()) {
        for (const [x, y, z] of [
          [connection.startX, connection.startZ, connection.startY],
          [connection.endX, connection.endZ, connection.endY],
        ]) {
          const disc = new THREE.Mesh(
            new THREE.CircleGeometry(
              bridgeEndDiameter / 2,
              bridgeEndSegmentCount
            ),
            this.bridgeEndMaterial
          );
          disc.position.set(x, y, z + 1);
          disc.renderOrder = Number.MAX_SAFE_INTEGER;
          this.meshes.push(disc);
          rendererObject.add(disc);
          for (let index = 0; index < bridgeEndSegmentCount; index++) {
            const angle = (2 * Math.PI * index) / bridgeEndSegmentCount;
            const nextAngle =
              (2 * Math.PI * (index + 1)) / bridgeEndSegmentCount;
            const radius = bridgeEndDiameter / 2;
            contourPositions.push(
              x + radius * Math.cos(angle),
              y + radius * Math.sin(angle),
              z + 1,
              x + radius * Math.cos(nextAngle),
              y + radius * Math.sin(nextAngle),
              z + 1
            );
          }
        }
      }
      const contourGeometry = new THREE.BufferGeometry();
      contourGeometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(contourPositions), 3)
      );
      const contours = new THREE.LineSegments(
        contourGeometry,
        this.bridgeMaterial
      );
      contours.renderOrder = Number.MAX_SAFE_INTEGER;
      contours.frustumCulled = false;
      this.meshes.push(contours);
      rendererObject.add(contours);
    }
  }

  // Register the class to let the engine use it.
  /**
   * @category Debugging > Debugger Renderer
   */
  export type NavMeshDebuggerRenderer = NavMeshDebuggerPixiRenderer;
  /**
   * @category Debugging > Debugger Renderer
   */
  export const NavMeshDebuggerRenderer = NavMeshDebuggerPixiRenderer;
}
