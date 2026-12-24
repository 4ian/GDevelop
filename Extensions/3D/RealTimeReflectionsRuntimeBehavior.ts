namespace gdjs {
  interface RealTimeReflectionsBehaviorData extends BehaviorData {
    intensity: number;
    distance: number;
    isUpdated: boolean;
  }

  const cubeResolution = 128;
  const cubeFacesCount = 6;

  type SimplifiableForReflections = {
    /**
     * Can be set on the `userData` of a Three.js object to draw it in a simpler
     * way in the reflections, as they are small and blurry.
     */
    setSimplifiedForReflections?: (isSimplified: boolean) => void;
  };

  /**
   * Draws what is around an object in a cube, and filters it to be used as the
   * environment map of PBR materials.
   */
  class ReflectionProbe {
    private _threeRenderer: THREE.WebGLRenderer;
    private _cube: THREE.WebGLCubeRenderTarget;
    private _cubeCamera: THREE.CubeCamera;
    private _pmremGenerator: THREE.PMREMGenerator;
    private _environment: THREE.WebGLRenderTarget | null = null;
    private _nextFace: integer = 0;

    constructor(threeRenderer: THREE.WebGLRenderer) {
      this._threeRenderer = threeRenderer;
      this._cube = new THREE.WebGLCubeRenderTarget(cubeResolution, {
        type: THREE.HalfFloatType,
      });
      this._cubeCamera = new THREE.CubeCamera(1, 1000, this._cube);
      this._cubeCamera.coordinateSystem = threeRenderer.coordinateSystem;
      this._cubeCamera.updateCoordinateSystem();
      this._pmremGenerator = new THREE.PMREMGenerator(threeRenderer);
    }

    /** @returns null until the surroundings were entirely drawn once. */
    getEnvironmentMap(): THREE.Texture | null {
      return this._environment ? this._environment.texture : null;
    }

    isDrawingFaces(): boolean {
      return this._nextFace > 0;
    }

    /**
     * Draw the next face of the cube, or all of them the first time.
     * The environment map only changes once all the faces are drawn.
     */
    draw(
      threeScene: THREE.Scene,
      threeObject: THREE.Object3D,
      near: float,
      far: float
    ): void {
      if (this._nextFace === 0) {
        // All the faces must be seen from the same position.
        threeScene.updateMatrixWorld();
        threeObject.getWorldPosition(this._cubeCamera.position);
        this._cubeCamera.updateMatrixWorld();
        // Distances are in pixels of the scene.
        const worldScale = threeScene.matrixWorld.getMaxScaleOnAxis();
        for (const faceCamera of this._cubeCamera
          .children as THREE.PerspectiveCamera[]) {
          faceCamera.near = near * worldScale;
          faceCamera.far = Math.max(far, near * 2) * worldScale;
          faceCamera.updateProjectionMatrix();
        }
      }

      const simplifiedObjects: Array<SimplifiableForReflections> = [];
      threeScene.traverse(({ userData }) => {
        if (userData.setSimplifiedForReflections) {
          simplifiedObjects.push(userData);
        }
      });
      const setSimplified = (isSimplified: boolean) => {
        for (const simplifiedObject of simplifiedObjects) {
          simplifiedObject.setSimplifiedForReflections?.(isSimplified);
        }
      };

      const threeRenderer = this._threeRenderer;
      const previousRenderTarget = threeRenderer.getRenderTarget();
      const wasVisible = threeObject.visible;
      const wasUpdatingShadows = threeRenderer.shadowMap.autoUpdate;
      threeObject.visible = false;
      // The shadows of the last frame are used.
      threeRenderer.shadowMap.autoUpdate = false;
      setSimplified(true);

      const facesCount = this._environment ? 1 : cubeFacesCount;
      for (let i = 0; i < facesCount; i++) {
        threeRenderer.setRenderTarget(this._cube, this._nextFace);
        threeRenderer.clear();
        threeRenderer.render(
          threeScene,
          this._cubeCamera.children[this._nextFace] as THREE.PerspectiveCamera
        );
        this._nextFace = (this._nextFace + 1) % cubeFacesCount;
      }

      setSimplified(false);
      threeObject.visible = wasVisible;
      threeRenderer.shadowMap.autoUpdate = wasUpdatingShadows;
      if (this._nextFace === 0) {
        this._environment = this._pmremGenerator.fromCubemap(
          this._cube.texture,
          this._environment
        );
      }
      threeRenderer.setRenderTarget(previousRenderTarget);
    }

    dispose(): void {
      this._cube.dispose();
      this._pmremGenerator.dispose();
      if (this._environment) this._environment.dispose();
    }
  }

  /**
   * Makes the PBR materials of a 3D model reflect what is around the object,
   * instead of the skybox only.
   * @category Behaviors > 3D
   */
  export class RealTimeReflectionsRuntimeBehavior extends gdjs.RuntimeBehavior {
    private _intensity: float;
    private _distance: float;
    private _isUpdated: boolean;
    private _probe: ReflectionProbe | null = null;

    constructor(
      instanceContainer: gdjs.RuntimeInstanceContainer,
      behaviorData: RealTimeReflectionsBehaviorData,
      owner: gdjs.RuntimeObject
    ) {
      super(instanceContainer, behaviorData, owner);
      this._intensity = behaviorData.intensity;
      this._distance = behaviorData.distance;
      this._isUpdated = behaviorData.isUpdated;
    }

    override applyBehaviorOverriding(
      behaviorData: Partial<RealTimeReflectionsBehaviorData>
    ): boolean {
      if (behaviorData.intensity !== undefined) {
        this.setIntensity(behaviorData.intensity);
      }
      if (behaviorData.distance !== undefined) {
        this._distance = behaviorData.distance;
      }
      if (behaviorData.isUpdated !== undefined) {
        this.setUpdated(behaviorData.isUpdated);
      }
      return true;
    }

    override onDeActivate(): void {
      this._removeReflections();
    }

    override onDestroy(): void {
      this._removeReflections();
    }

    private _removeReflections(): void {
      if (!this._probe) return;
      this._setEnvironmentMap(null);
      this._probe.dispose();
      this._probe = null;
    }

    private _setEnvironmentMap(environmentMap: THREE.Texture | null): void {
      if (this.owner instanceof gdjs.Model3DRuntimeObject) {
        this.owner.setEnvironmentMap(environmentMap, this._intensity);
      }
    }

    override doStepPostEvents(
      instanceContainer: gdjs.RuntimeInstanceContainer
    ): void {
      if (this._intensity <= 0 || !this.owner.isVisible()) return;
      if (
        !this._isUpdated &&
        this._probe &&
        this._probe.getEnvironmentMap() &&
        !this._probe.isDrawingFaces()
      ) {
        return;
      }
      const gameRenderer = instanceContainer.getGame().getRenderer();
      const threeRenderer = gameRenderer.getThreeRenderer();
      const threeObject = this.owner.get3DRendererObject();
      if (!threeRenderer || !threeObject) return;

      let root: THREE.Object3D = threeObject;
      while (root.parent) root = root.parent;
      const threeScene = root as THREE.Scene;
      if (!threeScene.isScene) return;
      // Materials receiving shadows can't be drawn before the shadow maps are,
      // which is done when the layer is rendered for the first time.
      if (
        threeRenderer.shadowMap.enabled &&
        threeScene.children.some((child) => {
          const light = child as THREE.DirectionalLight;
          return light.isLight && light.castShadow && !light.shadow.map;
        })
      ) {
        return;
      }

      if (!this._probe) this._probe = new ReflectionProbe(threeRenderer);
      // PixiJS and Three.js share the same WebGL context.
      threeRenderer.resetState();
      this._probe.draw(
        threeScene,
        threeObject,
        Math.max(1, this.owner.getHeight() * 0.1),
        this._distance
      );
      threeRenderer.resetState();
      const pixiRenderer = gameRenderer.getPIXIRenderer();
      if (pixiRenderer) pixiRenderer.reset();
      this._setEnvironmentMap(this._probe.getEnvironmentMap());
    }

    getIntensity(): float {
      return this._intensity;
    }

    setIntensity(intensity: float): void {
      this._intensity = Math.max(0, intensity);
      if (this._probe) {
        this._setEnvironmentMap(this._probe.getEnvironmentMap());
      }
    }

    isUpdated(): boolean {
      return this._isUpdated;
    }

    /**
     * @param isUpdated false to keep the reflections as they are, which is free.
     */
    setUpdated(isUpdated: boolean): void {
      this._isUpdated = isUpdated;
    }
  }

  gdjs.registerBehavior(
    'Scene3D::RealTimeReflections',
    gdjs.RealTimeReflectionsRuntimeBehavior
  );
}
