namespace gdjs {
  // The number of objects drawn at once is adapted to stay close to these
  // durations, in milliseconds.
  const shortWarmUpStepDuration = 10;
  const longWarmUpStepDuration = 30;

  /**
   * Draw all the 3D objects of a scene, even the ones out of the screen, so that
   * their shaders are compiled and their textures and geometries are sent to the
   * GPU.
   *
   * The scene is really drawn, with its lights, shadows and effects, because
   * shaders depend on all of them.
   */
  class ThreeObjectsWarmUpTask implements gdjs.SceneWarmUpTask {
    private _threeScenes: Array<THREE.Scene>;
    private _draw: () => void;
    private _objects: Array<THREE.Object3D> = [];
    private _drawnObjectsCount: integer = 0;
    private _objectsCountByStep: integer = 1;

    constructor(threeScenes: Array<THREE.Scene>, draw: () => void) {
      this._threeScenes = threeScenes;
      this._draw = draw;
      for (const threeScene of threeScenes) {
        threeScene.traverseVisible((object) => {
          if (
            object instanceof THREE.Mesh ||
            object instanceof THREE.Line ||
            object instanceof THREE.Points ||
            object instanceof THREE.Sprite
          ) {
            this._objects.push(object);
          }
        });
      }
    }

    getProgress(): float {
      return this._objects.length === 0
        ? 1
        : this._drawnObjectsCount / this._objects.length;
    }

    runStep(): void {
      const startTime = performance.now();
      const start = this._drawnObjectsCount;
      const end = Math.min(
        start + this._objectsCountByStep,
        this._objects.length
      );

      // Contrary to `visible`, `layers` has no effect on the children.
      const layersMasks = this._objects.map((object) => object.layers.mask);
      const frustumCulled = this._objects.map((object) => object.frustumCulled);
      this._objects.forEach((object, index) => {
        if (index >= start && index < end) {
          object.frustumCulled = false;
        } else {
          object.layers.mask = 0;
        }
      });
      try {
        this._draw();
      } finally {
        this._objects.forEach((object, index) => {
          object.layers.mask = layersMasks[index];
          object.frustumCulled = frustumCulled[index];
        });
      }
      this._drawnObjectsCount = end;

      const duration = performance.now() - startTime;
      if (duration < shortWarmUpStepDuration) {
        this._objectsCountByStep *= 2;
      } else if (duration > longWarmUpStepDuration) {
        this._objectsCountByStep = Math.max(
          1,
          Math.floor(this._objectsCountByStep / 2)
        );
      }

      if (end === this._objects.length) this._updateAllShadowMaps();
    }

    /**
     * The shadow maps that are not drawn at each frame only have the last
     * objects.
     */
    private _updateAllShadowMaps(): void {
      for (const threeScene of this._threeScenes) {
        threeScene.traverse((object) => {
          const { shadow } = object as THREE.Object3D & {
            shadow?: THREE.LightShadow;
          };
          if (shadow) shadow.needsUpdate = true;
        });
      }
    }
  }

  /**
   * The renderer for a gdjs.RuntimeScene using Pixi.js.
   * @category Renderers > Scene
   */
  export class RuntimeScenePixiRenderer
    implements gdjs.RuntimeInstanceContainerPixiRenderer
  {
    private _runtimeGameRenderer: gdjs.RuntimeGamePixiRenderer | null;
    private _runtimeScene: gdjs.RuntimeScene;
    private _pixiContainer: PIXI.Container;
    private _profilerText: PIXI.Text | null = null;
    private _showCursorAtNextRender: boolean = false;
    private _threeRenderer: THREE.WebGLRenderer | null = null;
    private _layerRenderingMetrics: {
      rendered2DLayersCount: number;
      rendered3DLayersCount: number;
    } = {
      rendered2DLayersCount: 0,
      rendered3DLayersCount: 0,
    };
    private _backgroundColor: THREE.Color | null = null;

    constructor(
      runtimeScene: gdjs.RuntimeScene,
      runtimeGameRenderer: gdjs.RuntimeGamePixiRenderer | null
    ) {
      this._runtimeGameRenderer = runtimeGameRenderer;
      this._runtimeScene = runtimeScene;
      this._pixiContainer = new PIXI.Container();

      // Contains the layers of the scene (and, optionally, debug PIXI objects).
      this._pixiContainer.sortableChildren = true;

      this._threeRenderer = this._runtimeGameRenderer
        ? this._runtimeGameRenderer.getThreeRenderer()
        : null;
    }

    onGameResolutionResized() {
      const pixiRenderer = this._runtimeGameRenderer
        ? this._runtimeGameRenderer.getPIXIRenderer()
        : null;
      if (!pixiRenderer) {
        return;
      }
      const runtimeGame = this._runtimeScene.getGame();

      // TODO (3D): should this be done for each individual layer?
      // Especially if we remove _pixiContainer entirely.
      this._pixiContainer.scale.x =
        pixiRenderer.screen.width / runtimeGame.getGameResolutionWidth();
      this._pixiContainer.scale.y =
        pixiRenderer.screen.height / runtimeGame.getGameResolutionHeight();

      for (const runtimeLayer of this._runtimeScene._orderedLayers) {
        runtimeLayer.getRenderer().onGameResolutionResized();
      }
    }

    onSceneUnloaded() {
      // TODO (3D): call the method with the same name on RuntimeLayers so they can dispose?
    }

    /**
     * Draw the scene.
     * @param options See `gdjs.RuntimeScene.render`.
     */
    render(options?: gdjs.RuntimeSceneRenderOptions) {
      const runtimeGameRenderer = this._runtimeGameRenderer;
      if (!runtimeGameRenderer) return;

      const pixiRenderer = runtimeGameRenderer.getPIXIRenderer();
      if (!pixiRenderer) return;

      const threeRenderer = this._threeRenderer;
      const isBackgroundColorForced =
        !!options && options.backgroundColor !== undefined;
      const backgroundColor =
        options && options.backgroundColor !== undefined
          ? options.backgroundColor
          : this._runtimeScene.getBackgroundColor();
      const shouldClearCanvas =
        isBackgroundColorForced || this._runtimeScene.getClearCanvas();

      // If we are in VR, we cannot render like this: we must use the special VR
      // rendering method to not display a black screen.
      //
      // We cannot call it here either - the headset will request a frame to be rendered
      // whenever it wants and we must oblige, however this will  be called whenever
      // we do a step - and we may step multiple times or none at all depending on the
      // min/max FPS and possibly other factors, and the headset will not allow that.
      //
      // It is therefore left to the VR extension to call the VR rendering method whenever
      // the headset require a new image, we'll just disable rendering when stepping to
      // not interfere with the headset's rendering.
      if (threeRenderer && threeRenderer.xr.isPresenting) return;

      this._layerRenderingMetrics.rendered2DLayersCount = 0;
      this._layerRenderingMetrics.rendered3DLayersCount = 0;

      if (threeRenderer) {
        // Layered 2D, 3D or 2D+3D rendering.
        threeRenderer.info.autoReset = false;
        threeRenderer.info.reset();

        /** Useful to render the background color. */
        let isFirstRender = true;

        /**
         * true if the last layer rendered 3D objects using Three.js, false otherwise.
         * Useful to avoid needlessly resetting the WebGL states between layers (which can be expensive).
         */
        let lastRenderWas3D = true;

        // Even if no rendering at all has been made already, setting up the Three.js/PixiJS renderers
        // might have changed some WebGL states already. Reset the state for the very first frame.
        // And, out of caution, keep doing it for every frame.
        // TODO (3D): optimization - check if this can be done only on the very first frame.
        threeRenderer.resetState();

        // Render each layer one by one.
        for (let i = 0; i < this._runtimeScene._orderedLayers.length; ++i) {
          const runtimeLayer = this._runtimeScene._orderedLayers[i];
          if (!runtimeLayer.isVisible()) continue;

          const runtimeLayerRenderer = runtimeLayer.getRenderer();
          const runtimeLayerRenderingType = runtimeLayer.getRenderingType();

          if (!this._shouldRenderLayerIn3D(runtimeLayer)) {
            // Render a layer with 2D rendering (PixiJS).

            if (lastRenderWas3D) {
              // Ensure the state is clean for PixiJS to render.
              threeRenderer.resetState();
              pixiRenderer.reset();
            }

            if (isFirstRender) {
              // Render the background color.
              pixiRenderer.background.color = backgroundColor;
              pixiRenderer.background.alpha = 1;
              if (shouldClearCanvas) pixiRenderer.clear();

              isFirstRender = false;
            }

            if (runtimeLayer.isLightingLayer()) {
              // Render the lights on the render texture used then by the lighting Sprite.
              runtimeLayerRenderer.renderOnPixiRenderTexture(pixiRenderer);
            }

            // TODO (2d lights): refactor to remove the need for `getLightingSprite`.
            const pixiContainer =
              (runtimeLayer.isLightingLayer() &&
                runtimeLayerRenderer.getLightingSprite()) ||
              runtimeLayerRenderer.getRendererObject();

            pixiRenderer.render(pixiContainer, { clear: false });
            this._layerRenderingMetrics.rendered2DLayersCount++;

            lastRenderWas3D = false;
          } else {
            // Render a layer with 3D rendering, and possibly some 2D rendering too.
            const threeScene = runtimeLayerRenderer.getThreeScene();
            const threeCamera = runtimeLayerRenderer.getThreeCamera();
            const threeEffectComposer =
              runtimeLayerRenderer.getThreeEffectComposer();

            // Render the 3D objects of this layer.
            if (threeScene && threeCamera && threeEffectComposer) {
              // TODO (3D) - optimization: do this at the beginning for all layers that are 2d+3d?
              // So the second pass is clearer (just rendering 2d or 3d layers without doing PixiJS renders in between).
              if (
                runtimeLayerRenderingType ===
                gdjs.RuntimeLayerRenderingType.TWO_D_PLUS_THREE_D
              ) {
                const layerHas2DObjectsToRender =
                  runtimeLayerRenderer.has2DObjects();

                if (layerHas2DObjectsToRender) {
                  if (lastRenderWas3D) {
                    // Ensure the state is clean for PixiJS to render.
                    threeRenderer.resetState();
                    pixiRenderer.reset();
                  }

                  // Do the rendering of the PixiJS objects of the layer on the render texture.
                  // Then, update the texture of the plane showing the PixiJS rendering,
                  // so that the 2D rendering made by PixiJS can be shown in the 3D world.
                  runtimeLayerRenderer.renderOnPixiRenderTexture(pixiRenderer);
                  runtimeLayerRenderer.updateThreePlaneTextureFromPixiRenderTexture(
                    // The renderers are needed to find the internal WebGL texture.
                    threeRenderer,
                    pixiRenderer
                  );
                  this._layerRenderingMetrics.rendered2DLayersCount++;

                  lastRenderWas3D = false;
                }
                runtimeLayerRenderer.show2DRenderingPlane(
                  layerHas2DObjectsToRender
                );
              }

              if (!lastRenderWas3D) {
                // It's important to reset the internal WebGL state of PixiJS, then Three.js
                // to ensure the 3D rendering is made properly by Three.js
                pixiRenderer.reset();
                threeRenderer.resetState();
              }

              // The background shown by an effect (a skybox), replaced by
              // the forced background color while this layer is drawn.
              let replacedThreeSceneBackground:
                | THREE.Color
                | THREE.Texture
                | null = null;
              if (isFirstRender) {
                // Render the background color.
                threeRenderer.setClearColor(backgroundColor);
                threeRenderer.resetState();
                if (shouldClearCanvas) threeRenderer.clear();
                if (!this._backgroundColor) {
                  this._backgroundColor = new THREE.Color();
                }
                this._backgroundColor.set(backgroundColor);
                if (
                  isBackgroundColorForced &&
                  threeScene.background &&
                  threeScene.background !== this._backgroundColor
                ) {
                  replacedThreeSceneBackground = threeScene.background;
                  threeScene.background = this._backgroundColor;
                }
                if (!threeScene.background) {
                  threeScene.background = this._backgroundColor;
                }

                isFirstRender = false;
              } else {
                // It's important to set the background to null, as maybe the first rendered
                // layer has changed and so the Three.js scene background must be reset.
                if (threeScene.background === this._backgroundColor) {
                  threeScene.background = null;
                }
              }

              // Clear the depth as each layer is independent and display on top of the previous one,
              // even 3D objects.
              threeRenderer.clearDepth();
              if (runtimeLayerRenderer.hasPostProcessingPass()) {
                // Whatever the pass rendering the scene is, it must clear the
                // composer buffers with a transparent color, so that the parts
                // of the layer where nothing is rendered stay transparent (the
                // layers rendered before this one must remain visible).
                const clearAlpha = threeRenderer.getClearAlpha();
                threeRenderer.setClearAlpha(0);
                threeEffectComposer.render();
                threeRenderer.setClearAlpha(clearAlpha);
              } else {
                threeRenderer.render(threeScene, threeCamera);
              }
              if (replacedThreeSceneBackground) {
                threeScene.background = replacedThreeSceneBackground;
              }

              this._layerRenderingMetrics.rendered3DLayersCount++;

              lastRenderWas3D = true;
            }
          }
        }

        const debugContainer = this._runtimeScene
          .getDebuggerRenderer()
          .getRendererObject();

        if (debugContainer) {
          threeRenderer.resetState();
          pixiRenderer.reset();
          pixiRenderer.render(debugContainer);
          lastRenderWas3D = false;
        }

        if (!lastRenderWas3D) {
          // Out of caution, reset the WebGL states from PixiJS to start again
          // with a 3D rendering on the next frame.
          pixiRenderer.reset();
        }

        // Uncomment to display some debug metrics from Three.js.
        // console.log(threeRenderer.info);
      } else {
        // 2D only rendering.

        // Render lights in render textures first.
        for (const runtimeLayer of this._runtimeScene._orderedLayers) {
          if (runtimeLayer.isLightingLayer()) {
            // Render the lights on the render texture used then by the lighting Sprite.
            const runtimeLayerRenderer = runtimeLayer.getRenderer();
            runtimeLayerRenderer.renderOnPixiRenderTexture(pixiRenderer);
          }
        }

        // this._renderProfileText(); //Uncomment to display profiling times

        // Render all the layers then.
        // TODO: replace by a loop like in 3D?
        pixiRenderer.background.color = backgroundColor;
        pixiRenderer.render(this._pixiContainer, {
          clear: shouldClearCanvas,
        });
        this._layerRenderingMetrics.rendered2DLayersCount++;
      }

      // synchronize showing the cursor with rendering (useful to reduce
      // blinking while switching from in-game cursor)
      if (this._showCursorAtNextRender) {
        const canvas = runtimeGameRenderer.getCanvas();
        if (canvas) canvas.style.cursor = '';
        this._showCursorAtNextRender = false;
      }

      // Uncomment to check the number of 2D&3D rendering done
      // console.log(this._layerRenderingMetrics);
    }

    /**
     * Determine if a layer will actually render in 3D mode.
     * Keep in sync with: `shouldRenderLayerIn3D` in `layer-pixi-renderer.ts`.
     */
    private _shouldRenderLayerIn3D(runtimeLayer: gdjs.RuntimeLayer): boolean {
      return (
        this._runtimeScene.getGame().isInGameEdition() ||
        (runtimeLayer.getRenderingType() !==
          gdjs.RuntimeLayerRenderingType.TWO_D &&
          runtimeLayer.getRenderer().has3DObjects())
      );
    }

    /**
     * Do what `render` does that the game logic can depend on, without
     * drawing anything: update the world matrices of the 3D scenes and of
     * their cameras, as Three.js does at the beginning of a render. Raycasts
     * against 3D objects and their bounding boxes read them.
     *
     * Only the layers that `render` would draw in 3D are updated, so that
     * the game logic reads the same matrices whether frames are drawn or not.
     */
    updateWithoutDrawing() {
      const threeRenderer = this._threeRenderer;
      if (!threeRenderer || threeRenderer.xr.isPresenting) return;

      for (const runtimeLayer of this._runtimeScene._orderedLayers) {
        if (!runtimeLayer.isVisible()) continue;
        if (!this._shouldRenderLayerIn3D(runtimeLayer)) continue;

        const runtimeLayerRenderer = runtimeLayer.getRenderer();
        const threeScene = runtimeLayerRenderer.getThreeScene();
        const threeCamera = runtimeLayerRenderer.getThreeCamera();
        if (
          !threeScene ||
          !threeCamera ||
          !runtimeLayerRenderer.getThreeEffectComposer()
        ) {
          continue;
        }
        if (threeScene.matrixWorldAutoUpdate) threeScene.updateMatrixWorld();
        if (!threeCamera.parent && threeCamera.matrixWorldAutoUpdate) {
          threeCamera.updateMatrixWorld();
        }
      }
    }

    /**
     * @returns What to do before showing the scene, to avoid a freeze when it's
     * drawn for the first time. The canvas is not changed by these tasks.
     */
    createWarmUpTasks(): Array<gdjs.SceneWarmUpTask> {
      if (!this._threeRenderer) return [];
      const threeScenes: Array<THREE.Scene> = [];
      for (const runtimeLayer of this._runtimeScene._orderedLayers) {
        const threeScene = runtimeLayer.getRenderer().getThreeScene();
        if (threeScene && runtimeLayer.isVisible())
          threeScenes.push(threeScene);
      }
      return [
        new ThreeObjectsWarmUpTask(threeScenes, () =>
          this._draw3DLayersOutsideCanvas()
        ),
      ];
    }

    /**
     * Draw the 3D layers like `render`, except that the canvas is unchanged: a
     * loading screen, or the previous frame, stays visible.
     */
    private _draw3DLayersOutsideCanvas(): void {
      const threeRenderer = this._threeRenderer;
      const pixiRenderer = this._runtimeGameRenderer?.getPIXIRenderer();
      if (!threeRenderer || !pixiRenderer) return;

      const previousScissor = threeRenderer.getScissor(new THREE.Vector4());
      const previousScissorTest = threeRenderer.getScissorTest();
      threeRenderer.resetState();
      // It's only applied to the canvas, not to the other render targets.
      threeRenderer.setScissor(0, 0, 0, 0);
      threeRenderer.setScissorTest(true);
      try {
        for (const runtimeLayer of this._runtimeScene._orderedLayers) {
          if (!runtimeLayer.isVisible()) continue;
          if (!this._shouldRenderLayerIn3D(runtimeLayer)) continue;

          const runtimeLayerRenderer = runtimeLayer.getRenderer();
          const threeScene = runtimeLayerRenderer.getThreeScene();
          const threeCamera = runtimeLayerRenderer.getThreeCamera();
          const threeEffectComposer =
            runtimeLayerRenderer.getThreeEffectComposer();
          if (!threeScene || !threeCamera || !threeEffectComposer) continue;

          threeRenderer.setRenderTarget(null);
          if (runtimeLayerRenderer.hasPostProcessingPass()) {
            threeEffectComposer.render();
          } else {
            threeRenderer.render(threeScene, threeCamera);
          }
        }
      } finally {
        threeRenderer.setScissor(previousScissor);
        threeRenderer.setScissorTest(previousScissorTest);
        // The loading screen is drawn by PixiJS.
        threeRenderer.resetState();
        pixiRenderer.reset();
      }
    }

    /**
     * Unless you know what you are doing, use the VR extension instead of this function directly.
     *
     * In VR, only 3D elements can be rendered, 2D cannot.
     * This rendering method skips over all 2D layers and elements, and simply renders the 3D content.
     * This method is to be called by the XRSession's `requestAnimationFrame` for rendering to
     * the headset whenever the headset requests the screen to be drawn. Note that while an XRSession
     * is in progress, the regular `requestAnimationFrame` will be disabled. Make sure that whenever you
     * enter an XRSession, you:
     * - Call this function first and foremost when the XRSession's requestAnimationFrame fires,
     *   as it is necessary to draw asap as the headset will eventually stop waiting and just draw the
     *   framebuffer as it is to maintain a constant screen refresh rate, which can be in the middle of
     *   or even before rendering if we aren't fast enough, leading to screen flashes and bugs.
     * - Call GDevelop's step function to give the scene a chance to step after having drawn to the screen
     *   to allow the game to actually progress, since GDevelop will no longer step by itself with
     *   `requestAnimationFrame` disabled.
     *
     * Note to engine developers: `threeRenderer.resetState()` may NOT be called in this function,
     * as WebXR modifies the WebGL state in a way that resetting it will cause an improper render
     * that will lead to a black screen being displayed in VR mode.
     */
    renderForVR() {
      const runtimeGameRenderer = this._runtimeGameRenderer;
      if (!runtimeGameRenderer) return;

      const threeRenderer = this._threeRenderer;
      // VR rendering relies on ThreeJS
      if (!threeRenderer)
        throw new Error('Cannot render a scene with no 3D elements in VR!');

      // Render each layer one by one.
      let isFirstRender = true;
      for (let i = 0; i < this._runtimeScene._orderedLayers.length; ++i) {
        const runtimeLayer = this._runtimeScene._orderedLayers[i];
        if (!runtimeLayer.isVisible()) continue;

        const runtimeLayerRenderer = runtimeLayer.getRenderer();
        const runtimeLayerRenderingType = runtimeLayer.getRenderingType();
        if (
          runtimeLayerRenderingType === gdjs.RuntimeLayerRenderingType.TWO_D ||
          !runtimeLayerRenderer.has3DObjects()
        )
          continue;

        // Render a layer with 3D rendering, and no 2D rendering at all for VR.
        const threeScene = runtimeLayerRenderer.getThreeScene();
        const threeCamera = runtimeLayerRenderer.getThreeCamera();
        if (!threeScene || !threeCamera) continue;

        if (isFirstRender) {
          // Render the background color.
          threeRenderer.setClearColor(this._runtimeScene.getBackgroundColor());
          if (this._runtimeScene.getClearCanvas()) threeRenderer.clear();
          threeScene.background = new THREE.Color(
            this._runtimeScene.getBackgroundColor()
          );

          isFirstRender = false;
        } else {
          // It's important to set the background to null, as maybe the first rendered
          // layer has changed and so the Three.js scene background must be reset.
          threeScene.background = null;
        }

        // Clear the depth as each layer is independent and display on top of the previous one,
        // even 3D objects.
        threeRenderer.clearDepth();
        threeRenderer.render(threeScene, threeCamera);
      }
    }

    _renderProfileText() {
      const profiler = this._runtimeScene.getProfiler();
      if (!profiler) {
        return;
      }
      if (!this._profilerText) {
        this._profilerText = new PIXI.Text(' ', {
          align: 'left',
          stroke: '#FFF',
          strokeThickness: 1,
        });

        // Add on top of all layers:
        this._pixiContainer.addChild(this._profilerText);
      }
      const average = profiler.getFramesAverageMeasures();
      const outputs = [];
      gdjs.Profiler.getProfilerSectionTexts('All', average, outputs);
      this._profilerText.text = outputs.join('\n');
    }

    hideCursor(): void {
      this._showCursorAtNextRender = false;

      const canvas = this._runtimeGameRenderer
        ? this._runtimeGameRenderer.getCanvas()
        : null;
      if (canvas) canvas.style.cursor = 'none';
    }

    showCursor(): void {
      this._showCursorAtNextRender = true;
    }

    getPIXIContainer() {
      return this._pixiContainer;
    }

    getRendererObject() {
      return this._pixiContainer;
    }

    get3DRendererObject() {
      // There is no notion of a container for all 3D objects. Each 3D object is
      // added to their layer container.
      return null;
    }

    /** @deprecated use `runtimeGame.getRenderer().getPIXIRenderer()` instead */
    getPIXIRenderer() {
      return this._runtimeGameRenderer
        ? this._runtimeGameRenderer.getPIXIRenderer()
        : null;
    }

    setLayerIndex(layer: gdjs.RuntimeLayer, index: float): void {
      const layerPixiRenderer: gdjs.LayerPixiRenderer = layer.getRenderer();
      let layerPixiObject: PIXI.Container | PIXI.Sprite | null =
        layerPixiRenderer.getRendererObject();
      if (layer.isLightingLayer()) {
        // TODO (2d lights): refactor to remove the need for `getLightingSprite`.
        layerPixiObject = layerPixiRenderer.getLightingSprite();
      }
      if (!layerPixiObject) {
        return;
      }
      if (this._pixiContainer.children.indexOf(layerPixiObject) === index) {
        return;
      }
      this._pixiContainer.removeChild(layerPixiObject);
      this._pixiContainer.addChildAt(layerPixiObject, index);
    }
  }

  // Register the class to let the engine use it.
  /** @category Renderers > Scene */
  export type RuntimeSceneRenderer = gdjs.RuntimeScenePixiRenderer;
  /** @category Renderers > Scene */
  export const RuntimeSceneRenderer = gdjs.RuntimeScenePixiRenderer;
}
