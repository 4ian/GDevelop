/*
 * GDevelop JS Platform
 * Copyright 2013-2016 Florian Rival (Florian.Rival@gmail.com). All rights reserved.
 * This project is released under the MIT License.
 */

namespace gdjs {
  const logger = new gdjs.Logger('LayerPixiRenderer');

  type PostProcessingPass = {
    pass: THREE_ADDONS.Pass;
    effectName: string;
  };

  /**
   * @returns 4 if the canvas is antialiased and the GPU can multisample
   * half-float render targets 4 times (some can't), 0 otherwise.
   */
  const getHalfFloatRenderTargetSamples = (
    threeRenderer: THREE.WebGLRenderer
  ): integer => {
    const gl = threeRenderer.getContext();
    const contextAttributes = gl.getContextAttributes();
    if (
      !contextAttributes ||
      !contextAttributes.antialias ||
      typeof WebGL2RenderingContext === 'undefined' ||
      !(gl instanceof WebGL2RenderingContext)
    ) {
      return 0;
    }
    const supportedSamples: Int32Array | null = gl.getInternalformatParameter(
      gl.RENDERBUFFER,
      gl.RGBA16F,
      gl.SAMPLES
    );
    return supportedSamples && supportedSamples.includes(4) ? 4 : 0;
  };

  const FRUSTUM_EDGES: Array<[number, number]> = [
    // near plane edges
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    // far plane edges
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    // near↔far connections
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];

  /** Normalized Device Coordinates corners for near (-1) and far (+1) planes (Three.js NDC: z=-1 near, z=+1 far). */
  const NDC_CORNERS: Array<Array<float>> = [
    // near
    [-1, -1, -1],
    [+1, -1, -1],
    [+1, +1, -1],
    [-1, +1, -1],
    // far
    [-1, -1, +1],
    [+1, -1, +1],
    [+1, +1, +1],
    [-1, +1, +1],
  ];

  /** Sort convex polygon vertices around centroid to get consistent winding. */
  const sortConvexPolygon = (points: THREE.Vector3[]): THREE.Vector3[] => {
    if (points.length <= 2) return points;
    const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
    const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
    return points
      .map((p) => ({ p, a: Math.atan2(p.y - cy, p.x - cx) }))
      .sort((u, v) => u.a - v.a)
      .map((u) => u.p);
  };

  /**
   * Intersect a frustum edge segment [a,b] with plane Z=0.
   * Returns point or null if no intersection on the segment.
   */
  const intersectSegmentWithZ0 = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    eps = 1e-9
  ): THREE.Vector3 | null => {
    const az = a.z,
      bz = b.z;
    const dz = bz - az;

    // If both z on same side and not on plane, no crossing.
    if (Math.abs(dz) < eps) {
      // Segment is (almost) parallel to plane.
      if (Math.abs(az) < eps && Math.abs(bz) < eps) {
        // Entire segment lies on plane: return endpoints (handled by caller via dedup).
        // Here we return null and let caller add endpoints if needed.
        return null;
      }
      return null;
    }

    // Solve a.z + t*(b.z - a.z) = 0  ⇒  t = -a.z / (b.z - a.z)
    const t = -az / dz;
    if (t < -eps || t > 1 + eps) {
      // Intersection beyond the segment bounds.
      return null;
    }

    const p = new THREE.Vector3(
      a.x + t * (b.x - a.x),
      a.y + t * (b.y - a.y),
      0
    );
    return p;
  };

  /** Remove near-duplicate points. */
  const dedupPoints = (
    points: THREE.Vector3[],
    eps = 1e-6
  ): THREE.Vector3[] => {
    const out: THREE.Vector3[] = [];
    for (const p of points) {
      const exists = out.some(
        (q) => Math.abs(p.x - q.x) < eps && Math.abs(p.y - q.y) < eps
      );
      if (!exists) out.push(p);
    }
    return out;
  };

  /**
   * Compute the convex polygon of the camera frustum clipped by plane Z=0.
   * Returns ordered vertices (world coords, z=0). Empty array if no intersection.
   */
  const clipFrustumAgainstZ0 = (camera: THREE.Camera): THREE.Vector3[] => {
    camera.updateMatrixWorld(true);

    // Get the 8 corners of the camera frustum in world coordinates.
    const corners = NDC_CORNERS.map((ndc) =>
      new THREE.Vector3(ndc[0], ndc[1], ndc[2]).unproject(camera)
    );
    if (corners.length !== 8) return [];

    const hits: THREE.Vector3[] = [];

    // 1) Add vertices that already lie on the plane (z≈0).
    for (const v of corners) {
      if (Math.abs(v.z) < 1e-9) {
        hits.push(new THREE.Vector3(v.x, v.y, 0));
      }
    }

    // 2) Intersect each frustum edge with plane Z=0.
    for (const [i, j] of FRUSTUM_EDGES) {
      const a = corners[i],
        b = corners[j];
      const p = intersectSegmentWithZ0(a, b);
      if (p) hits.push(p);
    }

    // Deduplicate and order.
    const unique = dedupPoints(hits);
    if (unique.length < 3) return [];
    return sortConvexPolygon(unique);
  };

  /**
   * Intersect the ray going through a normalized device coordinate (nx, ny)
   * with the plane Z=0. Returns the hit point in THREE world coords (z=0)
   * or null if the ray doesn't intersect the plane in front of the camera.
   */
  const projectNDCToZ0 = (
    camera: THREE.Camera,
    nx: number,
    ny: number
  ): THREE.Vector3 | null => {
    if (!camera) return null;

    camera.updateMatrixWorld(true);

    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const p = new THREE.Vector3(nx, ny, 0.5);

    if (camera instanceof THREE.OrthographicCamera) {
      // For ortho, unproject a point on the camera plane, and use forward dir.
      p.z = 0; // on the camera plane
      p.unproject(camera); // gives a point on the camera plane in world coords
      origin.copy(p);
      camera.getWorldDirection(dir);
    } else {
      // Perspective: unproject a point on the frustum plane, build a ray.
      p.unproject(camera);
      origin.copy(camera.position);
      dir.copy(p).sub(origin).normalize();
    }

    const dz = dir.z;
    if (Math.abs(dz) < 1e-8) return null; // parallel
    const t = -origin.z / dz;
    if (t <= 0) return null; // behind the camera => not visible

    return origin.addScaledVector(dir, t).setZ(0);
  };

  const assumedFovIn2D = 45;

  /**
   * The renderer for a gdjs.Layer using Pixi.js.
   * @category Renderers > Layers
   */
  export class LayerPixiRenderer {
    private _pixiContainer: PIXI.Container;

    private _layer: gdjs.RuntimeLayer;
    private _runtimeGameRenderer: gdjs.RuntimeGameRenderer;

    /**
     * True for a layer of a scene, false for a layer inside a custom object
     * (only the former is covering the whole screen).
     */
    private _isSceneLayer: boolean;

    /** For a lighting layer, the sprite used to display the render texture. */
    private _lightingSprite: PIXI.Sprite | null = null;
    private _isLightingLayer: boolean;
    private _clearColor: Array<integer>;

    /**
     * The render texture where the whole 2D layer is rendered.
     * The render texture is then used for lighting (if it's a light layer)
     * or to be rendered in a 3D scene (for a 2D+3D layer).
     */
    private _renderTexture: PIXI.RenderTexture | null = null;

    // Width and height are tracked when a render texture is used.
    private _oldWidth: float | null = null;
    private _oldHeight: float | null = null;

    // For a 3D (or 2D+3D) layer:
    private _threeGroup: THREE.Group | null = null;
    private _threeScene: THREE.Scene | null = null;
    private _threeCamera:
      | THREE.PerspectiveCamera
      | THREE.OrthographicCamera
      | null = null;
    private _threeCameraDirty: boolean = false;
    private _threeEffectComposer: THREE_ADDONS.EffectComposer | null = null;
    private _threeRenderPass: THREE_ADDONS.RenderPass | null = null;
    private _customRenderPass: THREE_ADDONS.N8AOPass | null = null;
    private _sceneDepthRenderPass: THREE_ADDONS.SceneDepthRenderPass | null =
      null;
    private _sceneDepthTextureUsersCount = 0;
    private _postProcessingPasses: PostProcessingPass[] = [];
    // The antialiasing (if any) and output passes, after the effects.
    private _threeFinalPasses: THREE_ADDONS.Pass[] = [];
    // The multisampling of the render target in which the scene is rendered
    // with post-processing, like the canvas, so that effects keep its antialiasing.
    private _renderTargetSamples = 0;
    // Created for layers rendered in 3D only: Three.js is not loaded by 2D games.
    private _shadowMapCache: gdjs.ShadowMapCache | null = null;
    private _basis: Basis | null = null;
    private static matrix4: THREE.Matrix4 | null = null;

    // For a 2D+3D layer, the 2D rendering is done on the render texture
    // and then must be displayed on a plane in the 3D world:
    private _threePlaneTexture: THREE.Texture | null = null;
    private _threePlaneGeometry: THREE.PlaneGeometry | null = null;
    private _threePlaneMaterial: THREE.ShaderMaterial | null = null;
    private _threePlaneMesh: THREE.Mesh | null = null;
    private _threePlaneMeshDebugOutline: THREE.LineSegments | null = null;

    /**
     * Pixi doesn't sort children with zIndex == 0.
     */
    private static readonly zeroZOrderForPixi = Math.pow(2, -24);

    private static vectorForProjections: THREE.Vector3 | null = null;

    /**
     * @param layer The layer
     * @param runtimeInstanceContainerRenderer The scene renderer
     */
    constructor(
      layer: gdjs.RuntimeLayer,
      runtimeInstanceContainerRenderer: gdjs.RuntimeInstanceContainerRenderer,
      runtimeGameRenderer: gdjs.RuntimeGameRenderer
    ) {
      this._pixiContainer = new PIXI.Container();
      this._pixiContainer.sortableChildren = true;
      this._layer = layer;
      this._runtimeGameRenderer = runtimeGameRenderer;
      const instanceContainer = layer.getInstanceContainer();
      this._isSceneLayer = instanceContainer === instanceContainer.getScene();
      this._isLightingLayer = layer.isLightingLayer();
      const parentRendererObject =
        runtimeInstanceContainerRenderer.getRendererObject();
      if (parentRendererObject) {
        parentRendererObject.addChild(this._pixiContainer);
      }
      this._pixiContainer.filters = [];
      this._updateFilterArea();

      // Setup rendering for lighting or 3D rendering:
      const pixiRenderer = runtimeGameRenderer.getPIXIRenderer();
      if (this._isLightingLayer) {
        this._clearColor = layer.getClearColor();
        this._setupLightingRendering(
          pixiRenderer,
          runtimeInstanceContainerRenderer
        );
      } else {
        // Clear color is used as background color of transparent sprites.
        this._clearColor = [
          ...gdjs.hexNumberToRGBArray(
            this._layer.getRuntimeScene().getBackgroundColor()
          ),
          0,
        ];
        this._setup3DRendering(pixiRenderer, runtimeInstanceContainerRenderer);
      }
    }

    onCreated() {
      // The layer is now fully initialized. Adapt the 3D camera position
      // (which we could not do before in `_setup3DRendering`).
      this._update3DCameraAspectAndPosition();

      // Uncomment to show the outline of the 2D rendering plane.
      // this.show2DRenderingPlaneDebugOutline(true);
    }

    onGameResolutionResized() {
      // Ensure the 3D camera aspect is updated:
      this._update3DCameraAspectAndPosition();

      this._updateFilterArea();
    }

    /**
     * Tell PixiJS the area on which the effects (filters) of a scene layer must
     * be applied: the whole screen.
     *
     * Without this, PixiJS uses the bounding box of what the layer contains,
     * which has two downsides:
     * - the bounding box of the whole layer is computed at every frame;
     * - when this bounding box is smaller than the screen, PixiJS renders the
     *   layer in a bigger (rounded up to a power of two) texture taken from its
     *   pool. Effects reading the neighbor pixels (blurs notably) then read the
     *   empty area around the layer, which shows up as a seam on the right and
     *   bottom edges of the screen.
     */
    private _updateFilterArea() {
      if (!this._isSceneLayer) {
        // A layer of a custom object only covers the object: let PixiJS compute
        // the area from its content.
        return;
      }
      const pixiRenderer = this._runtimeGameRenderer.getPIXIRenderer();
      if (!pixiRenderer) {
        return;
      }
      const filterArea = this._pixiContainer.filterArea;
      if (filterArea) {
        filterArea.x = 0;
        filterArea.y = 0;
        filterArea.width = pixiRenderer.screen.width;
        filterArea.height = pixiRenderer.screen.height;
      } else {
        this._pixiContainer.filterArea = new PIXI.Rectangle(
          0,
          0,
          pixiRenderer.screen.width,
          pixiRenderer.screen.height
        );
      }
    }

    private _update3DCameraAspectAndPosition() {
      if (!this._threeCamera) {
        return;
      }
      if (this._threeCamera instanceof THREE.OrthographicCamera) {
        const inverseWorldScale = this._layer
          .getRuntimeScene()
          .getScene()
          .getRenderer3DInverseWorldScale();
        const width = this._layer.getWidth() * inverseWorldScale;
        const height = this._layer.getHeight() * inverseWorldScale;
        this._threeCamera.left = -width / 2;
        this._threeCamera.right = width / 2;
        this._threeCamera.top = height / 2;
        this._threeCamera.bottom = -height / 2;
      } else {
        this._threeCamera.aspect =
          this._layer.getWidth() / this._layer.getHeight();
      }
      this._threeCamera.updateProjectionMatrix();

      this.updatePosition();
    }

    getRendererObject(): PIXI.Container {
      return this._pixiContainer;
    }

    getThreeScene(): THREE.Scene | null {
      return this._threeScene;
    }

    getThreeGroup(): THREE.Group | null {
      return this._threeGroup;
    }

    getThreeCamera():
      | THREE.PerspectiveCamera
      | THREE.OrthographicCamera
      | null {
      return this._threeCamera;
    }

    getThreeEffectComposer(): THREE_ADDONS.EffectComposer | null {
      return this._threeEffectComposer;
    }

    /**
     * Add a pass applying an effect after the rendering of the scene.
     * Passes are applied in the order of the effects of the layer.
     * @param pass The pass to add.
     * @param effectName The name of the effect adding the pass.
     */
    addPostProcessingPass(pass: THREE_ADDONS.Pass, effectName: string) {
      if (!this._threeEffectComposer) {
        return;
      }
      const renderTarget = this._threeEffectComposer.renderTarget1;
      pass.setSize(renderTarget.width, renderTarget.height);
      this._postProcessingPasses.push({ pass, effectName });
      this.updatePostProcessingPassesOrder();
      this._updateSceneRenderPass();
    }

    removePostProcessingPass(pass: THREE_ADDONS.Pass) {
      this._postProcessingPasses = this._postProcessingPasses.filter(
        (postProcessingPass) => postProcessingPass.pass !== pass
      );
      this.updatePostProcessingPassesOrder();
      this._updateSceneRenderPass();
    }

    /**
     * Put the post-processing passes in the order of the effects of the layer.
     */
    updatePostProcessingPassesOrder() {
      if (!this._threeEffectComposer) {
        return;
      }
      const effectNames = Object.keys(this._layer.getRendererEffects());
      this._postProcessingPasses.sort(
        (a, b) =>
          effectNames.indexOf(a.effectName) - effectNames.indexOf(b.effectName)
      );

      const passes = this._threeEffectComposer.passes;
      passes.splice(
        1,
        passes.length - 1,
        ...this._postProcessingPasses.map(({ pass }) => pass),
        ...this._threeFinalPasses
      );
    }

    hasPostProcessingPass() {
      if (!this._threeEffectComposer) {
        return false;
      }
      return (
        this._threeEffectComposer.passes[0] !== this._threeRenderPass ||
        this._postProcessingPasses.length > 0
      );
    }

    /**
     * Replace the pass rendering the scene to compute the ambient occlusion.
     * @param pass The pass rendering the scene, or null to use the default one.
     */
    setCustomRenderPass(pass: THREE_ADDONS.N8AOPass | null) {
      this._customRenderPass = pass;
      this._updateSceneRenderPass();
    }

    /**
     * Declare that an effect needs the depth of the scene (see
     * `getSceneDepthTexture`), or doesn't need it anymore.
     */
    setSceneDepthTextureNeeded(isNeeded: boolean) {
      this._sceneDepthTextureUsersCount = Math.max(
        0,
        this._sceneDepthTextureUsersCount + (isNeeded ? 1 : -1)
      );
      this._updateSceneRenderPass();
    }

    /**
     * @returns The depth of the scene rendered in this frame, if an effect
     * declared it needed it with `setSceneDepthTextureNeeded`.
     */
    getSceneDepthTexture(): THREE.DepthTexture | null {
      if (this._customRenderPass) {
        return this._customRenderPass.beautyRenderTarget.depthTexture;
      }
      if (this._sceneDepthTextureUsersCount > 0 && this._sceneDepthRenderPass) {
        return this._sceneDepthRenderPass.depthTexture;
      }
      return null;
    }

    private _updateSceneRenderPass() {
      if (
        !this._threeEffectComposer ||
        !this._threeRenderPass ||
        !this._threeScene ||
        !this._threeCamera
      ) {
        return;
      }
      let sceneRenderPass: THREE_ADDONS.Pass = this._threeRenderPass;
      // To keep the antialiasing of the canvas, the scene is rendered in a
      // multisampled render target owned by a pass. The render targets of the
      // composer are only written by full-screen passes: multisampling them
      // would resolve them after each effect.
      if (this._customRenderPass) {
        sceneRenderPass = this._customRenderPass;
        this._setRenderTargetSamples(this._customRenderPass.beautyRenderTarget);
      } else if (
        this._sceneDepthTextureUsersCount > 0 ||
        (this._renderTargetSamples > 0 && this._postProcessingPasses.length > 0)
      ) {
        if (!this._sceneDepthRenderPass) {
          this._sceneDepthRenderPass = new THREE_ADDONS.SceneDepthRenderPass(
            this._threeScene,
            this._threeCamera
          );
        }
        sceneRenderPass = this._sceneDepthRenderPass;
        this._setRenderTargetSamples(this._sceneDepthRenderPass.renderTarget);
        // The depth is only copied from the samples when an effect reads it.
        this._sceneDepthRenderPass.renderTarget.resolveDepthBuffer =
          this._sceneDepthTextureUsersCount > 0;
      }
      const previousSceneRenderPass = this._threeEffectComposer.passes[0];
      if (previousSceneRenderPass === sceneRenderPass) {
        return;
      }
      if (previousSceneRenderPass === this._sceneDepthRenderPass) {
        // Free the render target until the pass is used again.
        this._sceneDepthRenderPass.renderTarget.dispose();
      }
      // The pass was not resized with the composer while it was not in it.
      const renderTarget = this._threeEffectComposer.renderTarget1;
      sceneRenderPass.setSize(renderTarget.width, renderTarget.height);
      this._threeEffectComposer.passes[0] = sceneRenderPass;
    }

    private _setRenderTargetSamples(renderTarget: THREE.WebGLRenderTarget) {
      // The stencil is only used while rendering the scene: never copy it from
      // the samples. On Windows (Direct3D), WebGL copies it on the CPU, which
      // stalls the GPU every frame (ambient occlusion, depth of field...).
      renderTarget.resolveStencilBuffer = false;
      if (renderTarget.samples === this._renderTargetSamples) {
        return;
      }
      renderTarget.samples = this._renderTargetSamples;
      // Recreate the WebGL buffers with the new number of samples.
      renderTarget.dispose();
    }

    /**
     * The sprite, displaying the "render texture" of the layer, to display
     * for a lighting layer.
     */
    getLightingSprite(): PIXI.Sprite | null {
      return this._lightingSprite;
    }

    /**
     * Create, or re-create, Three.js objects for 3D rendering of this layer.
     */
    private _setup3DRendering(
      pixiRenderer: PIXI.Renderer | null,
      runtimeInstanceContainerRenderer: gdjs.RuntimeInstanceContainerRenderer
    ): void {
      if (typeof THREE === 'undefined') {
        return;
      }
      // TODO (3D): ideally we would avoid the need for this check at all,
      // maybe by having separate rendering classes for custom object layers and scene layers.
      if (this._layer instanceof gdjs.Layer) {
        if (
          this._layer.getRenderingType() ===
            gdjs.RuntimeLayerRenderingType.THREE_D ||
          this._layer.getRenderingType() ===
            gdjs.RuntimeLayerRenderingType.TWO_D_PLUS_THREE_D
        ) {
          if (this._threeScene || this._threeGroup || this._threeCamera) {
            throw new Error(
              'Tried to setup 3D rendering for a layer that is already set up.'
            );
          }

          this._threeScene = new THREE.Scene();
          this._threeGroup = new THREE.Group();
          this._threeScene.add(this._threeGroup);

          if (
            this._layer.getCameraType() ===
            gdjs.RuntimeLayerCameraType.ORTHOGRAPHIC
          ) {
            const inverseWorldScale = this._layer
              .getRuntimeScene()
              .getScene()
              .getRenderer3DInverseWorldScale();
            const width = this._layer.getWidth() * inverseWorldScale;
            const height = this._layer.getHeight() * inverseWorldScale;
            this._threeCamera = new THREE.OrthographicCamera(
              -width / 2,
              width / 2,
              height / 2,
              -height / 2
            );
          } else {
            this._threeCamera = new THREE.PerspectiveCamera(
              this._layer.getInitialCamera3DFieldOfView(),
              1
            );
          }
          this._threeCamera.rotation.order = 'ZYX';
          // Layer 0 is enable by default for camera and all objects.
          // Layer 1 is used by InGameEditor to display helpers without having
          // them casting rays.
          this._threeCamera.layers.enable(1);

          this.updateWorldScale();

          const game = this._layer.getRuntimeScene().getGame();
          const threeRenderer = game.getRenderer().getThreeRenderer();
          if (threeRenderer) {
            // Keep a stencil buffer when the layer is rendered through
            // post-processing passes, like when it's rendered on the canvas.
            const drawingBufferSize = threeRenderer.getDrawingBufferSize(
              new THREE.Vector2()
            );
            this._renderTargetSamples =
              getHalfFloatRenderTargetSamples(threeRenderer);
            this._threeEffectComposer = new THREE_ADDONS.EffectComposer(
              threeRenderer,
              new THREE.WebGLRenderTarget(
                drawingBufferSize.x,
                drawingBufferSize.y,
                { type: THREE.HalfFloatType, stencilBuffer: true }
              )
            );
            this._threeRenderPass = new THREE_ADDONS.RenderPass(
              this._threeScene,
              this._threeCamera
            );
            this._threeEffectComposer.addPass(this._threeRenderPass);
            // SMAA can't smooth thin details (like grass): it's only used
            // when the canvas is not multisampled (on mobile, if disabled).
            if (
              game.getAntialiasingMode() !== 'none' &&
              this._renderTargetSamples === 0
            ) {
              this._threeFinalPasses.push(new THREE_ADDONS.SMAAPass());
            }
            const outputPass = new THREE_ADDONS.OutputPass();
            // The composer result is drawn on top of the layers already rendered
            // on the canvas: blend it (the buffers hold premultiplied colors)
            // instead of overwriting everything.
            outputPass.material.transparent = true;
            outputPass.material.depthTest = false;
            outputPass.material.depthWrite = false;
            outputPass.material.blending = THREE.CustomBlending;
            outputPass.material.blendEquation = THREE.AddEquation;
            outputPass.material.blendSrc = THREE.OneFactor;
            outputPass.material.blendDst = THREE.OneMinusSrcAlphaFactor;
            // TODO: the composer blends transparency in linear space, unlike
            // rendering without post-processing (in sRGB space), and the output
            // pass converts premultiplied colors to sRGB. So semi-transparent
            // pixels can be brighter than without effects, especially over
            // the layers below. Fixing this needs a decision on which blending
            // to match, keeping the light added by a bloom on transparent pixels.
            this._threeFinalPasses.push(outputPass);
            for (const pass of this._threeFinalPasses) {
              this._threeEffectComposer.addPass(pass);
            }
          }

          if (
            this._layer.getRenderingType() ===
            gdjs.RuntimeLayerRenderingType.TWO_D_PLUS_THREE_D
          ) {
            if (
              this._renderTexture ||
              this._threePlaneGeometry ||
              this._threePlaneMaterial ||
              this._threePlaneTexture ||
              this._threePlaneMesh
            )
              throw new Error(
                'Tried to setup PixiJS plane for 2D rendering in 3D for a layer that is already set up.'
              );

            this.set2DPlaneMaxDrawingDistance(
              this._layer.getInitialCamera2DPlaneMaxDrawingDistance()
            );

            // If we have both 2D and 3D objects to be rendered, create a render texture that PixiJS will use
            // to render, and that will be projected on a plane by Three.js
            this._createPixiRenderTexture(pixiRenderer);

            // Create the plane that will show this texture.
            this._threePlaneGeometry = new THREE.PlaneGeometry(1, 1);

            // Create the texture to project on the plane.
            // Use a buffer to create a "fake" DataTexture, just so the texture
            // is considered initialized by Three.js.
            const width = 1;
            const height = 1;
            const size = width * height;
            const data = new Uint8Array(4 * size);
            const texture = new THREE.DataTexture(data, width, height);
            texture.needsUpdate = true;

            this._threePlaneTexture = texture;
            this._threePlaneTexture.generateMipmaps = false;
            const filter =
              this._layer.getRuntimeScene().getGame().getScaleMode() ===
              'nearest'
                ? THREE.NearestFilter
                : THREE.LinearFilter;
            this._threePlaneTexture.minFilter = filter;
            this._threePlaneTexture.magFilter = filter;
            this._threePlaneTexture.wrapS = THREE.ClampToEdgeWrapping;
            this._threePlaneTexture.wrapT = THREE.ClampToEdgeWrapping;
            // This disable the gamma correction done by THREE as PIXI is already doing it.
            const noGammaCorrectionShader: THREE.ShaderMaterialParameters = {
              vertexShader: `
                varying vec2 vUv;
                void main() {
                  vUv = uv;
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
              `,
              fragmentShader: `
                uniform sampler2D map;
                varying vec2 vUv;
                void main() {
                  vec4 texel = texture2D(map, vUv);
                  gl_FragColor = texel;
                }
              `,
              uniforms: {
                map: { value: this._threePlaneTexture },
              },
              side: THREE.FrontSide,
              transparent: true,
            };
            this._threePlaneMaterial = new THREE.ShaderMaterial(
              noGammaCorrectionShader
            );
            this._threePlaneMaterial.depthWrite = false;

            // Finally, create the mesh shown in the scene.
            this._threePlaneMesh = new THREE.Mesh(
              this._threePlaneGeometry,
              this._threePlaneMaterial
            );

            // Force to render the mesh last (after the rest of 3D objects, including
            // transparent ones). In most cases, the 2D rendering is composed of a lot
            // of transparent areas, and we can't risk it being displayed first and wrongly
            // occluding 3D objects shown behind.
            // Leave `MAX_SAFE_INTEGER` free for objects that should always be
            // drawn on top like editor or debugger helpers.
            this._threePlaneMesh.renderOrder = Number.MAX_SAFE_INTEGER - 1;
            this._threeScene.add(this._threePlaneMesh);
          }

          // Note: we can not update the position of the camera at this point,
          // because the layer might not be fully constructed.
          // See `onCreated`.
        }
      } else {
        // This is a layer of a custom object.

        const parentThreeObject =
          runtimeInstanceContainerRenderer.get3DRendererObject();
        if (!parentThreeObject) {
          // No parent 3D renderer object, 3D is disabled.
          return;
        }

        if (!this._threeGroup) {
          // TODO (3D) - optimization: do not create a THREE.Group if no 3D object are contained inside.
          this._threeGroup = new THREE.Group();
          parentThreeObject.add(this._threeGroup);
        }
      }
    }

    setCamera3DNearPlaneDistance(distance: number) {
      if (!this._threeCamera) return;

      const inverseWorldScale = this._layer
        .getRuntimeScene()
        .getRenderer3DInverseWorldScale();
      this._threeCamera.near = Math.min(
        // 0 is not a valid value for three js perspective camera:
        // https://threejs.org/docs/#api/en/cameras/PerspectiveCamera.
        Math.max(distance * inverseWorldScale, 0.000001),
        // Near value cannot exceed far value.
        this._threeCamera.far
      );
      this._threeCameraDirty = true;
    }

    getCamera3DNearPlaneDistance(): float {
      if (!this._threeCamera) return 0;
      const worldScale = this._layer
        .getRuntimeScene()
        .getRenderer3DWorldScale();
      return this._threeCamera.near * worldScale;
    }

    setCamera3DFarPlaneDistance(distance: number) {
      if (!this._threeCamera) return;
      const inverseWorldScale = this._layer
        .getRuntimeScene()
        .getRenderer3DInverseWorldScale();
      this._threeCamera.far = Math.max(
        distance * inverseWorldScale,
        this._threeCamera.near
      );
      this._threeCameraDirty = true;
    }

    getCamera3DFarPlaneDistance(): float {
      if (!this._threeCamera) return 0;
      const worldScale = this._layer
        .getRuntimeScene()
        .getRenderer3DWorldScale();
      return this._threeCamera.far * worldScale;
    }

    setCamera3DFieldOfView(angle: number) {
      if (!this._threeCamera) return;
      if (this._threeCamera instanceof THREE.OrthographicCamera) return;

      this._threeCamera.fov = Math.min(Math.max(angle, 0), 180);
      this._threeCameraDirty = true;
    }

    getCamera3DFieldOfView(): float {
      if (!this._threeCamera) return 0;
      return this._threeCamera
        ? this._threeCamera instanceof THREE.OrthographicCamera
          ? 0
          : this._threeCamera.fov
        : assumedFovIn2D;
    }

    show2DRenderingPlane(enable: boolean) {
      if (!this._threePlaneMesh) return;
      if (this._threePlaneMesh.visible === enable) return;
      this._threePlaneMesh.visible = enable;
    }

    /**
     * Enable or disable the drawing of an outline of the 2D rendering plane.
     * Useful to visually see where the 2D rendering is done in the 3D world.
     */
    show2DRenderingPlaneDebugOutline(enable: boolean) {
      if (!this._threePlaneMesh) return;
      if (enable && !this._threePlaneMeshDebugOutline) {
        // Add rectangle outline around the plane.
        const edges = new THREE.EdgesGeometry(this._threePlaneGeometry);
        const lineMaterial = new THREE.LineBasicMaterial({
          color: 0xff0000,
        });
        this._threePlaneMeshDebugOutline = new THREE.LineSegments(
          edges,
          lineMaterial
        );

        // Attach the outline to the plane so it follows position/scale/rotation.
        this._threePlaneMesh.add(this._threePlaneMeshDebugOutline);
      }
      if (!enable && this._threePlaneMeshDebugOutline) {
        this._threePlaneMesh.remove(this._threePlaneMeshDebugOutline);
        this._threePlaneMeshDebugOutline = null;
      }
    }

    /** Maximum size of the 2D plane, in pixels. */
    private _2DPlaneMaxDrawingDistance: float = 5000;
    /** Tilt degrees below which the 2D plane is not clamped. */
    private _2DPlaneClampFreeTiltDeg: float = 0.1;
    /** Tilt degrees below which the 2D plane is fully clamped. */
    private _2DPlaneClampHardTiltDeg: float = 6;
    private _2DPlaneClampRampPower: float = 1.5; // 1 = linear, >1 = smoother

    /**
     * Set the maximum "drawing distance", in pixels, of the 2D when in the 3D world.
     * This corresponds to the "height" of the 2D plane.
     * Used when the 3D camera is tilted on the X or Y axis (instead of looking down the Z axis,
     * as it's done by default for 2D games).
     * This is useful to avoid the 2D plane being too big when the camera is tilted.
     */
    set2DPlaneMaxDrawingDistance(h: float) {
      this._2DPlaneMaxDrawingDistance = Math.max(0, h);
    }

    get2DPlaneMaxDrawingDistance(): float {
      return this._2DPlaneMaxDrawingDistance;
    }

    /**
     * Set the tilt degrees below which the 2D plane is not clamped.
     */
    set2DPlaneClampFreeTiltDegrees(d: number) {
      this._2DPlaneClampFreeTiltDeg = Math.max(0, d);
    }

    /**
     * Set the tilt degrees below which the 2D plane is clamped (see `set2DPlaneMaxDrawingDistance`).
     */
    set2DPlaneClampHardTiltDegrees(d: number) {
      this._2DPlaneClampHardTiltDeg = Math.max(0, d);
    }

    /**
     * Set the ramp power of the 2D plane clamping (see `set2DPlaneMaxDrawingDistance`). Used
     * for smoother transition between clamped and unclamped.
     */
    set2DPlaneClampRampPower(p: number) {
      this._2DPlaneClampRampPower = Math.max(0.1, p);
    }

    /**
     * Get the size of the 2D plane, in the world coordinates.
     */
    private _get2DPlaneSize(): [number, number] {
      if (!this._threeCamera) return [0, 0];

      // Compute the intersection of the frustrum of the camera on the Z=0 plane.
      // In theory, that's where the entire 2D rendering should be displayed.
      const poly = clipFrustumAgainstZ0(this._threeCamera);

      if (poly.length === 0) {
        // No intersection at all: Z=0 not in view.
        return [0, 0];
      }

      // Compute the axis-aligned bounds on Z=0 (world units) of the polygon,
      // so we can compute the size of the plane doing the 2D rendering.
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      let boxW = Math.max(1e-8, maxX - minX);
      let boxH = Math.max(1e-8, maxY - minY);

      // Keep 2D layer aspect ratio (so texture isn't stretched).
      const targetAspect = this._layer.getWidth() / this._layer.getHeight();
      const boxAspect = boxW / boxH;
      if (boxAspect < targetAspect) {
        boxW = targetAspect * boxH;
      } else {
        boxH = boxW / targetAspect;
      }

      // Decide if we should cap based on camera tilt (X/Y) ---
      const forward = new THREE.Vector3();
      this._threeCamera.getWorldDirection(forward);
      // |forward.z| ≈ 1  -> no tilt (look mostly perpendicular to Z=0).
      // |forward.z| ≈ 0  -> grazing the horizon (strong tilt).

      const freeCos = Math.cos(
        THREE.MathUtils.degToRad(this._2DPlaneClampFreeTiltDeg)
      );
      const hardCos = Math.cos(
        THREE.MathUtils.degToRad(this._2DPlaneClampHardTiltDeg)
      );
      const tiltCos = Math.abs(forward.z);

      // Map tiltCos ∈ [hardCos, freeCos] to w ∈ [1, 0]
      let w = 0;
      if (tiltCos <= hardCos)
        w = 1; // fully clamped
      else if (tiltCos >= freeCos)
        w = 0; // no clamp
      else w = (freeCos - tiltCos) / (freeCos - hardCos);

      // Ease it
      w = Math.pow(w, this._2DPlaneClampRampPower);

      // Interpolate Infinity→base via 1/w (bounded):
      const BIG = 1e12; // “practically infinite”
      const denom = Math.max(w, 1e-6);
      const maxDrawingDistance =
        this._2DPlaneMaxDrawingDistance *
        this._layer.getRuntimeScene().getRenderer3DInverseWorldScale();
      const effectiveMaxH = Math.min(BIG, maxDrawingDistance / denom);

      // Apply the max height.
      if (effectiveMaxH < BIG) {
        const clampedH = Math.max(1e-8, Math.min(boxH, effectiveMaxH));
        if (clampedH !== boxH) {
          boxH = clampedH;
          boxW = targetAspect * boxH; // keep aspect
        }
      }

      return [boxW, boxH];
    }

    private _get2DPlanePosition(boxH: number): [number, number] {
      if (!this._threeCamera) return [0, 0];

      // Choose the plane position (anchor to bottom of screen, heading-invariant) ---
      const bottomLeft = projectNDCToZ0(this._threeCamera, -1, -1);
      const bottomRight = projectNDCToZ0(this._threeCamera, +1, -1);

      let cx: number, cy: number;

      if (bottomLeft && bottomRight) {
        // Midpoint of the bottom-of-screen segment on Z=0:
        const mx = 0.5 * (bottomLeft.x + bottomRight.x);
        const my = 0.5 * (bottomLeft.y + bottomRight.y);

        // Tangent along the bottom line (unit):
        let dx = bottomRight.x - bottomLeft.x;
        let dy = bottomRight.y - bottomLeft.y;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;

        // Inward normal n = +90° rotation of d in XY plane:
        // d = (dx, dy)  ->  n = (-dy, dx)
        let nx = -dy;
        let ny = dx;

        // Ensure n points "into the screen":
        const midIn = projectNDCToZ0(this._threeCamera, 0, -0.5);
        if (midIn) {
          const vx = midIn.x - mx;
          const vy = midIn.y - my;
          if (vx * nx + vy * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
        }

        // Place the plane so its bottom edge lies on the bottom-of-screen line:
        cx = mx + nx * (boxH * 0.5);
        cy = my + ny * (boxH * 0.5);
      } else {
        // Fallback to the camera center projected on Z=0 if bottom line not visible:
        const centerRay = projectNDCToZ0(this._threeCamera, 0, 0);
        if (centerRay) {
          cx = centerRay.x;
          cy = centerRay.y;
        } else {
          // Fallback to the camera position if the center ray is not visible:
          cx = this._threeCamera.position.x;
          cy = this._threeCamera.position.y;
        }
      }
      return [cx, cy];
    }

    updateWorldScale(): void {
      if (!this._threeScene || !this._threeCamera) {
        return;
      }
      const inverseWorldScale = this._layer
        .getRuntimeScene()
        .getRenderer3DInverseWorldScale();
      // Use a mirroring on the Y axis to follow the same axis as in the 2D, PixiJS, rendering.
      // We use a mirroring rather than a camera rotation so that the Z order is not changed.
      this._threeScene.scale.set(
        inverseWorldScale,
        -inverseWorldScale,
        inverseWorldScale
      );
      if (this._threeCamera instanceof THREE.OrthographicCamera) {
        const width = this._layer.getWidth() * inverseWorldScale;
        const height = this._layer.getHeight() * inverseWorldScale;
        this._threeCamera.left = -width / 2;
        this._threeCamera.right = width / 2;
        this._threeCamera.top = height / 2;
        this._threeCamera.bottom = -height / 2;
      }
      this._threeCamera.near =
        this._layer.getInitialCamera3DNearPlaneDistance() * inverseWorldScale;
      this._threeCamera.far =
        this._layer.getInitialCamera3DFarPlaneDistance() * inverseWorldScale;

      this._threeCamera.updateProjectionMatrix();
    }

    updatePosition(): void {
      const instanceContainer = this._layer.getInstanceContainer();
      const runtimeGame = instanceContainer.getGame();
      const inverseWorldScale = this._layer
        .getRuntimeScene()
        .getRenderer3DInverseWorldScale();

      // Update the 3D camera position and rotation.
      if (this._threeCamera) {
        const angle = -gdjs.toRad(this._layer.getCameraRotation());
        this._threeCamera.position.x =
          this._layer.getCameraX() * inverseWorldScale;
        // The scene is mirrored on Y
        this._threeCamera.position.y =
          -this._layer.getCameraY() * inverseWorldScale;
        this._threeCamera.rotation.z = angle;

        if (this._threeCamera instanceof THREE.OrthographicCamera) {
          this._threeCamera.zoom = this._layer.getCameraZoom();
          this._threeCamera.updateProjectionMatrix();
          this._threeCamera.position.z =
            this._layer.getCameraZ(null) * inverseWorldScale;
        } else {
          this._threeCamera.position.z =
            this._layer.getCameraZ(this._threeCamera.fov) * inverseWorldScale;
        }
      }

      let effectivePixiZoom = 1;
      const angle = -gdjs.toRad(this._layer.getCameraRotation());
      const angleCosValue = Math.cos(angle);
      const angleSinValue = Math.sin(angle);

      // Determine if this layer will actually render in 3D mode.
      // A layer configured for 3D (has _threeCamera and _threePlaneMesh) but with no
      // 3D objects will be rendered directly in 2D mode, so it should use 2D-style
      // pixi container setup to avoid a zoom mismatch.
      // Keep in sync with: `shouldRenderLayerIn3D` in `runtimescene-pixi-renderer.ts`.
      const shouldRenderLayerIn3D =
        runtimeGame.isInGameEdition() ||
        (this._threeCamera && this._threePlaneMesh && this.has3DObjects());

      // Update the 2D plane in the 3D world position, size and rotation,
      // and update the 2D Pixi container position, size and rotation.
      if (this._threeCamera && this._threePlaneMesh) {
        const [boxW, boxH] = this._get2DPlaneSize();

        if (boxW === 0 || boxH === 0) {
          // No size means the 2D plane is not visible.
          this._threePlaneMesh.visible = false;
        } else {
          this._threePlaneMesh.visible = true;

          const [cx, cy] = this._get2DPlanePosition(boxH);

          // The size and position are in the world coordinates, but the plane
          // is in the scene, which is scaled by the inverse of the world scale
          // and mirrored on Y.
          const worldScale = this._layer
            .getRuntimeScene()
            .getRenderer3DWorldScale();
          const planeWidth = boxW * worldScale;
          const planeHeight = boxH * worldScale;
          const planeX = cx * worldScale;
          const planeY = -cy * worldScale;

          // Update the 2D plane size, position and rotation (so 2D remains upright).
          // Plane size (geometry is 1×1).
          this._threePlaneMesh.scale.set(planeWidth, planeHeight, 1);
          this._threePlaneMesh.position.set(planeX, planeY, 0);
          this._threePlaneMesh.rotation.set(0, 0, -angle);

          if (shouldRenderLayerIn3D) {
            // Update the 2D Pixi container size and rotation to match the "zoom" (which comes from the 2D plane size)
            // rotation and position.
            effectivePixiZoom = this._layer.getWidth() / planeWidth; // == height/planeHeight
            this._pixiContainer.scale.set(effectivePixiZoom, effectivePixiZoom);
            this._pixiContainer.rotation = angle;

            const centerX2d =
              planeX * effectivePixiZoom * angleCosValue -
              planeY * effectivePixiZoom * angleSinValue;
            const centerY2d =
              planeX * effectivePixiZoom * angleSinValue +
              planeY * effectivePixiZoom * angleCosValue;
            this._pixiContainer.position.x =
              this._layer.getWidth() / 2 - centerX2d;
            this._pixiContainer.position.y =
              this._layer.getHeight() / 2 - centerY2d;
          }
        }
      }

      // 2D only (no 3D rendering and so no 2D plane in the 3D world):
      // Update the 2D Pixi container position, size and rotation.
      // This also applies to layers configured for 3D but with no 3D objects,
      // since they will be rendered directly in 2D mode.
      if (!shouldRenderLayerIn3D) {
        effectivePixiZoom = this._layer.getCameraZoom();

        this._pixiContainer.rotation = angle;
        this._pixiContainer.scale.x = effectivePixiZoom;
        this._pixiContainer.scale.y = effectivePixiZoom;
        const centerX =
          this._layer.getCameraX() * effectivePixiZoom * angleCosValue -
          this._layer.getCameraY() * effectivePixiZoom * angleSinValue;
        const centerY =
          this._layer.getCameraX() * effectivePixiZoom * angleSinValue +
          this._layer.getCameraY() * effectivePixiZoom * angleCosValue;
        this._pixiContainer.position.x =
          instanceContainer.getViewportOriginX() - centerX;
        this._pixiContainer.position.y =
          instanceContainer.getViewportOriginY() - centerY;
      }

      // Pixel rounding for the Pixi rendering (be it for 2D only
      // or for the 2D rendering shown in the 2D plane in the 3D world).
      if (
        runtimeGame.getPixelsRounding() &&
        (angleCosValue === 0 || angleSinValue === 0) &&
        Number.isInteger(effectivePixiZoom)
      ) {
        // Camera rounding is important for pixel perfect games.
        // Otherwise, the camera position fractional part is added to
        // the sprite one and it changes in which direction sprites are rounded.
        // It makes sprites rounding inconsistent with each other
        // and they seem to move on pixel left and right.
        //
        // PIXI uses a floor function on sprites position on the screen,
        // so a floor must be applied on the camera position too.
        // According to the above calculus,
        // _pixiContainer.position is the opposite of the camera,
        // this is why the ceil function is used floor(x) = -ceil(-x).
        //
        // When the camera directly follows an object,
        // given this object dimension is even,
        // the decimal part of onScenePosition and cameraPosition are the same.
        //
        // Doing the calculus without rounding:
        // onScreenPosition = onScenePosition - cameraPosition
        // onScreenPosition = 980.75 - 200.75
        // onScreenPosition = 780
        //
        // Doing the calculus with rounding:
        // onScreenPosition = floor(onScenePosition + ceil(-cameraPosition))
        // onScreenPosition = floor(980.75 + ceil(-200.75))
        // onScreenPosition = floor(980.75 - 200)
        // onScreenPosition = floor(780.75)
        // onScreenPosition = 780

        if (
          this._layer
            .getRuntimeScene()
            .getGame()
            .getRenderer()
            .getPIXIRenderer() instanceof PIXI.Renderer
        ) {
          // TODO Revert from `round` to `ceil` when the issue is fixed in Pixi.
          // Since the upgrade to Pixi 7, sprites are rounded with `round`
          // instead of `floor`.
          // https://github.com/pixijs/pixijs/issues/9868
          this._pixiContainer.position.x = Math.round(
            this._pixiContainer.position.x
          );
          this._pixiContainer.position.y = Math.round(
            this._pixiContainer.position.y
          );
        } else {
          this._pixiContainer.position.x = Math.ceil(
            this._pixiContainer.position.x
          );
          this._pixiContainer.position.y = Math.ceil(
            this._pixiContainer.position.y
          );
        }
      }
    }

    updateResolution() {
      if (this._threeEffectComposer) {
        const game = this._layer.getRuntimeScene().getGame();
        this._threeEffectComposer.setSize(
          game.getGameResolutionWidth(),
          game.getGameResolutionHeight()
        );
      }
    }

    isCameraRotatedIn3D() {
      return (
        this._threeCamera &&
        (this._threeCamera.rotation.x !== 0 ||
          this._threeCamera.rotation.y !== 0)
      );
    }

    getCameraRotationY(): number {
      return this._threeCamera
        ? gdjs.toDegrees(this._threeCamera.rotation.y)
        : 0;
    }

    setCameraRotationY(rotationY: float): void {
      if (!this._threeCamera) {
        return;
      }
      this._threeCamera.rotation.y = gdjs.toRad(rotationY);
      this.invalidateRotation();
    }

    getCameraRotationX(): number {
      return this._threeCamera
        ? gdjs.toDegrees(this._threeCamera.rotation.x)
        : 0;
    }

    setCameraRotationX(rotationX: float): void {
      if (!this._threeCamera) {
        return;
      }
      this._threeCamera.rotation.x = gdjs.toRad(rotationX);
      this.invalidateRotation();
    }

    invalidateRotation(): void {
      if (this._basis) {
        this._basis.isDirty = true;
      }
    }

    getCameraForwardX(): number {
      return this.getBasis().forwardX;
    }

    getCameraForwardY(): number {
      return this.getBasis().forwardY;
    }

    getCameraForwardZ(): number {
      return this.getBasis().forwardZ;
    }

    getCameraUpX(): number {
      return this.getBasis().upX;
    }

    getCameraUpY(): number {
      return this.getBasis().upY;
    }

    getCameraUpZ(): number {
      return this.getBasis().upZ;
    }

    getCameraRightX(): number {
      return this.getBasis().rightX;
    }

    getCameraRightY(): number {
      return this.getBasis().rightY;
    }

    getCameraRightZ(): number {
      return this.getBasis().rightZ;
    }

    private getBasis(): Basis {
      if (!this._basis) {
        this._basis = new Basis();
      }
      if (!this._basis.isDirty || !this._threeCamera) {
        return this._basis;
      }

      let rotationMatrix = gdjs.LayerPixiRenderer.matrix4;
      if (!rotationMatrix) {
        rotationMatrix = new THREE.Matrix4();
        gdjs.LayerPixiRenderer.matrix4 = rotationMatrix;
      }
      rotationMatrix.makeRotationFromEuler(this._threeCamera.rotation);
      const elements = rotationMatrix.elements;

      this._basis.forwardX = -elements[8];
      this._basis.forwardY = elements[9];
      this._basis.forwardZ = -elements[10];

      this._basis.rightX = elements[0];
      this._basis.rightY = -elements[1];
      this._basis.rightZ = elements[2];

      this._basis.upX = elements[4];
      this._basis.upY = -elements[5];
      this._basis.upZ = elements[6];

      return this._basis;
    }

    transformTo3DWorld(
      screenX: float,
      screenY: float,
      worldZ: float,
      cameraId: integer,
      result: FloatPoint
    ): FloatPoint {
      const camera = this._threeCamera;
      if (!camera) {
        result[0] = 0;
        result[1] = 0;
        return result;
      }
      const width = this._layer.getWidth();
      const height = this._layer.getHeight();
      const normalizedX = (screenX / width) * 2 - 1;
      const normalizedY = -(screenY / height) * 2 + 1;

      let vector = LayerPixiRenderer.vectorForProjections;
      if (!vector) {
        vector = new THREE.Vector3();
        LayerPixiRenderer.vectorForProjections = vector;
      }

      camera.updateMatrixWorld();

      // The Three.js scene is scaled by the inverse world scale,
      // so the camera is in Three.js units and not in scene units.
      const runtimeScene = this._layer.getRuntimeScene();
      const threeWorldZ =
        worldZ * runtimeScene.getRenderer3DInverseWorldScale();

      if (camera instanceof THREE.OrthographicCamera) {
        // https://discourse.threejs.org/t/how-to-unproject-mouse2d-with-orthographic-camera/4777
        vector.set(normalizedX, normalizedY, 0);
        vector.unproject(camera);
        // The unprojected point is on the camera.
        // Find x and y for a given z along the camera direction line.
        const direction = new THREE.Vector3();
        camera.getWorldDirection(direction);
        const distance = (threeWorldZ - vector.z) / direction.z;
        vector.x += distance * direction.x;
        vector.y += distance * direction.y;
      } else {
        // https://stackoverflow.com/questions/13055214/mouse-canvas-x-y-to-three-js-world-x-y-z
        vector.set(normalizedX, normalizedY, 0.5);
        vector.unproject(camera);
        // The unprojected point is on the frustum plane.
        // Find x and y for a given z along the line between the camera and
        // the one on the frustum.
        vector.sub(camera.position).normalize();
        const distance = (threeWorldZ - camera.position.z) / vector.z;
        vector.x = distance * vector.x + camera.position.x;
        vector.y = distance * vector.y + camera.position.y;
      }

      // The plane z == worldZ may not be visible on the camera.
      if (!Number.isFinite(vector.x) || !Number.isFinite(vector.y)) {
        result[0] = 0;
        result[1] = 0;
        return result;
      }

      const worldScale = runtimeScene.getRenderer3DWorldScale();
      result[0] = vector.x * worldScale;
      result[1] = -vector.y * worldScale;
      return result;
    }

    updateVisibility(visible: boolean): void {
      this._pixiContainer.visible = !!visible;
      if (this._threeGroup) this._threeGroup.visible = !!visible;
    }

    updatePreRender(): void {
      if (this._threeCameraDirty) {
        const camera = this.getThreeCamera();
        if (camera) {
          camera.updateProjectionMatrix();
        }
        this._threeCameraDirty = false;
      }
    }

    /**
     * Add a child to the pixi container associated to the layer.
     * All objects which are on this layer must be children of this container.
     *
     * @param pixiChild The child (PIXI object) to be added.
     * @param zOrder The z order of the associated object.
     */
    addRendererObject(pixiChild, zOrder: float): void {
      const child = pixiChild as PIXI.DisplayObject;
      child.zIndex = zOrder || LayerPixiRenderer.zeroZOrderForPixi;
      this._pixiContainer.addChild(child);
    }

    /**
     * Change the z order of a child associated to an object.
     *
     * @param pixiChild The child (PIXI object) to be modified.
     * @param newZOrder The z order of the associated object.
     */
    changeRendererObjectZOrder(pixiChild, newZOrder: float): void {
      const child = pixiChild as PIXI.DisplayObject;
      child.zIndex = newZOrder;
    }

    /**
     * Remove a child from the internal pixi container.
     * Should be called when an object is deleted or removed from the layer.
     *
     * @param child The child (PIXI object) to be removed.
     */
    removeRendererObject(child): void {
      this._pixiContainer.removeChild(child);
    }

    has3DObjects(): boolean {
      return !!this._threeGroup && this._threeGroup.children.length > 0;
    }

    has2DObjects(): boolean {
      return this._pixiContainer.children.length > 0;
    }

    /**
     * @returns The cache of the shadow maps of the lights of the layer, to be
     * used when rendering its 3D scene.
     */
    getShadowMapCache(): gdjs.ShadowMapCache {
      if (!this._shadowMapCache) this._shadowMapCache = new ShadowMapCache();
      return this._shadowMapCache;
    }

    add3DRendererObject(object: THREE.Object3D): void {
      if (!this._threeGroup) return;

      this._threeGroup.add(object);
    }

    remove3DRendererObject(object: THREE.Object3D): void {
      if (!this._threeGroup) return;

      this._threeGroup.remove(object);
    }

    updateClearColor(): void {
      this._clearColor = this._layer.getClearColor();
      // this._createPixiRenderTexture(); // TODO: Check this was useless
    }

    /**
     * Create the PixiJS RenderTexture used to display the whole layer.
     * Can be used either for lighting or for rendering the layer in a texture
     * so it can then be consumed by Three.js to render it in 3D.
     */
    private _createPixiRenderTexture(pixiRenderer: PIXI.Renderer | null): void {
      if (!pixiRenderer || pixiRenderer.type !== PIXI.RENDERER_TYPE.WEBGL) {
        return;
      }
      if (this._renderTexture) {
        logger.error(
          'Tried to create a PixiJS RenderTexture for a layer that already has one.'
        );
        return;
      }

      this._oldWidth = pixiRenderer.screen.width;
      this._oldHeight = pixiRenderer.screen.height;
      const width = this._oldWidth;
      const height = this._oldHeight;
      const resolution = pixiRenderer.resolution;
      this._renderTexture = PIXI.RenderTexture.create({
        // A size of 0 is forbidden by Pixi.
        width: width || 100,
        height: height || 100,
        resolution,
      });
      this._renderTexture.baseTexture.scaleMode = PIXI.SCALE_MODES.LINEAR;
      logger.info(`RenderTexture created for layer ${this._layer.getName()}.`);
    }

    /**
     * Render the layer of the PixiJS RenderTexture, so that it can be then displayed
     * with a blend mode (for a lighting layer) or consumed by Three.js (for 2D+3D layers).
     */
    renderOnPixiRenderTexture(pixiRenderer: PIXI.Renderer) {
      if (!this._renderTexture) {
        return;
      }
      if (
        this._oldWidth !== pixiRenderer.screen.width ||
        this._oldHeight !== pixiRenderer.screen.height
      ) {
        // A size of 0 is forbidden by Pixi.
        this._renderTexture.resize(
          pixiRenderer.screen.width || 100,
          pixiRenderer.screen.height || 100
        );
        this._oldWidth = pixiRenderer.screen.width;
        this._oldHeight = pixiRenderer.screen.height;
      }
      const oldRenderTexture = pixiRenderer.renderTexture.current || undefined;
      const oldSourceFrame = pixiRenderer.renderTexture.sourceFrame;
      pixiRenderer.renderTexture.bind(this._renderTexture);

      // The background is the ambient color for lighting layers
      // and transparent for 2D+3D layers.
      this._clearColor[3] = this._isLightingLayer ? 1 : 0;
      pixiRenderer.renderTexture.clear(this._clearColor);

      pixiRenderer.render(this._pixiContainer, {
        renderTexture: this._renderTexture,
        clear: false,
      });
      pixiRenderer.renderTexture.bind(
        oldRenderTexture,
        oldSourceFrame,
        undefined
      );
    }

    /**
     * Set the texture of the 2D plane in the 3D world to be the same WebGL texture
     * as the PixiJS RenderTexture - so that the 2D rendering can be shown in the 3D world.
     */
    updateThreePlaneTextureFromPixiRenderTexture(
      threeRenderer: THREE.WebGLRenderer,
      pixiRenderer: PIXI.Renderer
    ): void {
      if (!this._threePlaneTexture || !this._renderTexture) {
        return;
      }

      const glTexture =
        this._renderTexture.baseTexture._glTextures[pixiRenderer.CONTEXT_UID];
      if (glTexture) {
        // "Hack" into the Three.js renderer by getting the internal WebGL texture for the PixiJS plane,
        // and set it so that it's the same as the WebGL texture for the PixiJS RenderTexture.
        // This works because PixiJS and Three.js are using the same WebGL context.
        const texture: any = threeRenderer.properties.get(
          this._threePlaneTexture
        );
        if (!texture.__webglInit) {
          // Otherwise, Three.js would create its own WebGL texture when the
          // plane is first drawn, replacing this one: the first frame drawn
          // (the only one in a gameplay test screenshot) would miss the 2D objects.
          threeRenderer.initTexture(this._threePlaneTexture);
        }
        texture.__webglTexture = glTexture.texture;
      }
    }

    /**
     * Enable the use of a PIXI.RenderTexture to render the PIXI.Container
     * of the layer and, in the scene PIXI container, replace the container
     * of the layer by a sprite showing this texture.
     * used only in lighting for now as the sprite could have MULTIPLY blend mode.
     */
    private _setupLightingRendering(
      pixiRenderer: PIXI.Renderer | null,
      runtimeInstanceContainerRenderer: gdjs.RuntimeInstanceContainerRenderer
    ): void {
      this._createPixiRenderTexture(pixiRenderer);
      if (!this._renderTexture) {
        return;
      }

      this._lightingSprite = new PIXI.Sprite(this._renderTexture);
      this._lightingSprite.blendMode = PIXI.BLEND_MODES.MULTIPLY;
      const parentPixiContainer =
        runtimeInstanceContainerRenderer.getRendererObject();
      if (parentPixiContainer) {
        const index = parentPixiContainer.getChildIndex(this._pixiContainer);
        parentPixiContainer.addChildAt(this._lightingSprite, index);
        parentPixiContainer.removeChild(this._pixiContainer);
      }
    }
  }

  class Basis {
    isDirty = true;
    forwardX: float = 0;
    forwardY: float = 0;
    forwardZ: float = 0;
    upX: float = 0;
    upY: float = 0;
    upZ: float = 0;
    rightX: float = 0;
    rightY: float = 0;
    rightZ: float = 0;
  }

  type ShadowCastingLight =
    | THREE.PointLight
    | THREE.SpotLight
    | THREE.DirectionalLight;

  type ShadowCasterState = {
    /** What the shadow of the object depends on, or null if this is unknown. */
    signature: number[] | null;
    /** The attributes can be replaced by others having the same version. */
    position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null;
    index: THREE.BufferAttribute | null;
    /** The sphere Three.js uses to cull the object from a shadow map. */
    boundingSphere: THREE.Sphere;
    isFrustumCulled: boolean;
    lastSeenFrame: integer;
  };

  const getBufferAttributeVersion = (
    attribute:
      | THREE.BufferAttribute
      | THREE.InterleavedBufferAttribute
      | null
      | undefined
  ): number => {
    if (!attribute) return -1;
    const interleavedAttribute = attribute as THREE.InterleavedBufferAttribute;
    return interleavedAttribute.isInterleavedBufferAttribute
      ? interleavedAttribute.data.version
      : (attribute as THREE.BufferAttribute).version;
  };

  /**
   * Write everything Three.js reads from an object to draw it in a shadow
   * map.
   * @returns the length of the signature, or -1 when the shadow depends on
   * more than what can be written (bones, instances, morph targets, textures
   * cutting the shadow, custom code...): the shadow is then considered as
   * changing at every frame.
   */
  const writeShadowCasterSignature = (
    caster: THREE.Mesh | THREE.Line | THREE.Points,
    signature: number[]
  ): integer => {
    const mesh = caster as THREE.Mesh;
    const geometry = mesh.geometry;
    if (
      !mesh.isMesh ||
      (mesh as THREE.SkinnedMesh).isSkinnedMesh ||
      (mesh as THREE.InstancedMesh).isInstancedMesh ||
      (mesh as THREE.BatchedMesh).isBatchedMesh ||
      (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0) ||
      mesh.customDepthMaterial ||
      mesh.customDistanceMaterial ||
      mesh.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow ||
      mesh.onAfterShadow !== THREE.Object3D.prototype.onAfterShadow ||
      !geometry.attributes.position ||
      (geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry
    ) {
      return -1;
    }

    let length = 0;
    const matrixWorldElements = mesh.matrixWorld.elements;
    for (let i = 0; i < 16; i++) {
      signature[length++] = matrixWorldElements[i];
    }
    signature[length++] = mesh.layers.mask;

    signature[length++] = geometry.id;
    signature[length++] = getBufferAttributeVersion(
      geometry.attributes.position
    );
    signature[length++] = getBufferAttributeVersion(geometry.index);
    signature[length++] = geometry.drawRange.start;
    signature[length++] = geometry.drawRange.count;
    const groups = geometry.groups;
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      signature[length++] = group.start;
      signature[length++] = group.count;
      signature[length++] =
        group.materialIndex === undefined ? -1 : group.materialIndex;
    }

    const materials = mesh.material;
    const materialsCount = Array.isArray(materials) ? materials.length : 1;
    for (let i = 0; i < materialsCount; i++) {
      const material = (Array.isArray(materials) ? materials[i] : materials) as
        | (THREE.MeshStandardMaterial & { id: number })
        | undefined;
      if (!material) {
        signature[length++] = -1;
        continue;
      }
      if (
        material.alphaMap ||
        material.displacementMap ||
        (material.map && material.alphaTest > 0) ||
        material.alphaToCoverage ||
        material.clipShadows ||
        (material.clippingPlanes && material.clippingPlanes.length > 0)
      ) {
        return -1;
      }
      // The id is missing from the types of Three.js.
      signature[length++] = material.id;
      signature[length++] = material.visible ? 1 : 0;
      signature[length++] = material.side;
      signature[length++] =
        material.shadowSide === null ? -1 : material.shadowSide;
      signature[length++] = material.alphaTest;
      signature[length++] = material.wireframe ? 1 : 0;
    }
    return length;
  };

  /**
   * Write everything Three.js reads from a light to set up the camera drawing
   * its shadow map.
   * @returns the length of the signature.
   */
  const writeShadowSignature = (
    light: ShadowCastingLight,
    camera: THREE.Camera,
    signature: number[]
  ): integer => {
    const shadow = light.shadow;
    const shadowCamera = shadow.camera as THREE.PerspectiveCamera;
    const target = (light as THREE.SpotLight).target;
    let length = 0;
    const matrices = [light.matrixWorld, shadowCamera.projectionMatrix];
    if (target) matrices.push(target.matrixWorld);
    for (const matrix of matrices) {
      for (let i = 0; i < 16; i++) {
        signature[length++] = matrix.elements[i];
      }
    }
    signature[length++] = (light as THREE.PointLight).distance || 0;
    signature[length++] = (light as THREE.SpotLight).angle || 0;
    signature[length++] = (shadow as THREE.SpotLightShadow).focus || 0;
    signature[length++] = (shadow as THREE.SpotLightShadow).aspect || 0;
    signature[length++] = shadowCamera.near;
    signature[length++] = shadowCamera.far;
    signature[length++] = shadow.mapSize.x;
    signature[length++] = shadow.mapSize.y;
    // Objects are drawn in the shadow maps according to the layers of the
    // camera of the scene.
    signature[length++] = camera.layers.mask;
    return length;
  };

  const isSameSignature = (
    signature: number[],
    otherSignature: number[],
    otherSignatureLength: integer
  ): boolean => {
    if (signature.length !== otherSignatureLength) return false;
    for (let i = 0; i < otherSignatureLength; i++) {
      if (signature[i] !== otherSignature[i]) return false;
    }
    return true;
  };

  /**
   * Keep the shadow map of a light as it is when drawing it again would give
   * the same one: the light did not change, and no object able to cast a
   * shadow in it changed, appeared or disappeared.
   *
   * Three.js draws the shadow map of each light at every render. In a scene
   * with a few lights, this is most of what is drawn: every object close to
   * a light is drawn once more (6 times for a point light).
   *
   * @category Renderers > Layers
   */
  export class ShadowMapCache {
    private _frame: integer = 0;
    private _shadowMapType: THREE.ShadowMapType | null = null;
    private _casterStates = new Map<THREE.Object3D, ShadowCasterState>();
    /** The signature of the shadows, when their map was drawn the last time. */
    private _shadowSignatures = new Map<THREE.LightShadow, number[]>();
    private _lights: ShadowCastingLight[] = [];
    private _casters: Array<THREE.Mesh | THREE.Line | THREE.Points> = [];
    /** The shadows that Three.js is forbidden to draw without being asked to. */
    private _heldShadows: THREE.LightShadow[] = [];
    /** The bounding spheres, before and after, of the casters that changed. */
    private _changedSpheres: THREE.Sphere[] = [];
    private _changedSpheresCount: integer = 0;
    /** True if a caster that is drawn in every shadow map changed. */
    private _hasUnboundedChange = false;
    private _sceneWithUpdatedMatrixWorld: THREE.Scene | null = null;
    private _signature: number[] = [];
    private _box = new THREE.Box3();
    private _sphere = new THREE.Sphere();

    /**
     * To be called before rendering the scene: only the shadow maps that
     * would be drawn differently are drawn by this render.
     */
    beforeRender(
      threeRenderer: THREE.WebGLRenderer,
      threeScene: THREE.Scene,
      threeCamera: THREE.Camera
    ): void {
      const shadowMap = threeRenderer.shadowMap;
      if (
        !shadowMap.enabled ||
        !shadowMap.autoUpdate ||
        // Variance shadow maps are also made of objects receiving shadows.
        shadowMap.type === THREE.VSMShadowMap
      ) {
        this._forgetEverything();
        return;
      }

      this._lights.length = 0;
      this._casters.length = 0;
      this._findLightsAndCasters(threeScene);
      if (this._lights.length === 0) {
        this._forgetEverything();
        return;
      }

      // The world matrices are read below: update them now, instead of
      // letting Three.js do it at the beginning of each render of the scene.
      if (threeScene.matrixWorldAutoUpdate) {
        threeScene.updateMatrixWorld();
        threeScene.matrixWorldAutoUpdate = false;
        this._sceneWithUpdatedMatrixWorld = threeScene;
      }

      this._frame++;
      this._findChangedCasters();

      // Three.js creates again all the shadow maps when their type changes.
      const hasShadowMapTypeChanged = this._shadowMapType !== shadowMap.type;
      this._shadowMapType = shadowMap.type;

      for (const light of this._lights) {
        const shadow = light.shadow;
        const signatureLength = writeShadowSignature(
          light,
          threeCamera,
          this._signature
        );
        const lastSignature = this._shadowSignatures.get(shadow);
        const mustBeDrawn =
          // Three.js needs a shadow map to exist.
          !shadow.map ||
          !lastSignature ||
          hasShadowMapTypeChanged ||
          // The shadow map was drawn by a render not made by the layer (see
          // `afterRender`): it's unknown what was drawn in it.
          !shadow.needsUpdate ||
          !isSameSignature(lastSignature, this._signature, signatureLength) ||
          this._hasChangedCasterInShadow(light);
        if (mustBeDrawn) {
          this._shadowSignatures.set(
            shadow,
            this._signature.slice(0, signatureLength)
          );
        }
        shadow.autoUpdate = false;
        shadow.needsUpdate = mustBeDrawn;
        this._heldShadows.push(shadow);
      }

      // Forget the shadows of the lights that are not casting one anymore:
      // what happens around them is not checked.
      if (this._shadowSignatures.size > this._heldShadows.length) {
        for (const shadow of this._shadowSignatures.keys()) {
          if (shadow.autoUpdate) this._shadowSignatures.delete(shadow);
        }
      }
    }

    /**
     * To be called after rendering the scene: any other render of the scene
     * (by an extension, in VR...) draws all the shadow maps as usual.
     */
    afterRender(): void {
      for (const shadow of this._heldShadows) {
        if (shadow.needsUpdate) {
          // The shadow map was not drawn by Three.js (for example, the light
          // is on a layer the camera does not see).
          this._shadowSignatures.delete(shadow);
        }
        shadow.autoUpdate = true;
        // Three.js resets this when it draws the shadow map: this is how
        // a render not made by the layer is noticed.
        shadow.needsUpdate = true;
      }
      this._heldShadows.length = 0;

      if (this._sceneWithUpdatedMatrixWorld) {
        this._sceneWithUpdatedMatrixWorld.matrixWorldAutoUpdate = true;
        this._sceneWithUpdatedMatrixWorld = null;
      }
    }

    private _forgetEverything(): void {
      this._casterStates.clear();
      this._shadowSignatures.clear();
      this._shadowMapType = null;
    }

    private _findLightsAndCasters(object: THREE.Object3D): void {
      if (!object.visible) return;

      const light = object as ShadowCastingLight;
      const caster = object as THREE.Mesh | THREE.Line | THREE.Points;
      if (
        (light as THREE.PointLight).isPointLight ||
        (light as THREE.SpotLight).isSpotLight ||
        (light as THREE.DirectionalLight).isDirectionalLight
      ) {
        if (light.castShadow && light.shadow.autoUpdate) {
          this._lights.push(light);
        }
      } else if (
        caster.castShadow &&
        ((caster as THREE.Mesh).isMesh ||
          (caster as THREE.Line).isLine ||
          (caster as THREE.Points).isPoints)
      ) {
        this._casters.push(caster);
      }

      const children = object.children;
      for (let i = 0; i < children.length; i++) {
        this._findLightsAndCasters(children[i]);
      }
    }

    private _findChangedCasters(): void {
      this._changedSpheresCount = 0;
      this._hasUnboundedChange = false;

      for (const caster of this._casters) {
        const signatureLength = writeShadowCasterSignature(
          caster,
          this._signature
        );
        let state = this._casterStates.get(caster);
        if (!state) {
          state = {
            signature: null,
            position: null,
            index: null,
            boundingSphere: new THREE.Sphere(),
            isFrustumCulled: caster.frustumCulled,
            lastSeenFrame: this._frame,
          };
          this._casterStates.set(caster, state);
        } else {
          state.lastSeenFrame = this._frame;
          if (
            signatureLength !== -1 &&
            state.signature &&
            state.isFrustumCulled === caster.frustumCulled &&
            state.position === caster.geometry.attributes.position &&
            state.index === caster.geometry.index &&
            isSameSignature(state.signature, this._signature, signatureLength)
          ) {
            continue;
          }
          // The shadow of the caster disappears from where it was.
          this._addChangedCaster(state);
        }

        state.signature =
          signatureLength === -1
            ? null
            : this._signature.slice(0, signatureLength);
        state.isFrustumCulled = caster.frustumCulled;
        state.position = caster.geometry.attributes.position;
        state.index = caster.geometry.index;
        this._updateBoundingSphere(caster, state.boundingSphere);
        this._addChangedCaster(state);
      }

      if (this._casterStates.size > this._casters.length) {
        for (const [caster, state] of this._casterStates) {
          if (state.lastSeenFrame !== this._frame) {
            this._addChangedCaster(state);
            this._casterStates.delete(caster);
          }
        }
      }
    }

    /**
     * Compute the bounding sphere like `THREE.Frustum.intersectsObject`, which
     * is used by Three.js to choose the objects drawn in a shadow map.
     */
    private _updateBoundingSphere(
      caster: THREE.Mesh | THREE.Line | THREE.Points,
      boundingSphere: THREE.Sphere
    ): void {
      const casterWithBoundingSphere = caster as THREE.SkinnedMesh;
      if (casterWithBoundingSphere.boundingSphere !== undefined) {
        if (casterWithBoundingSphere.boundingSphere === null) {
          casterWithBoundingSphere.computeBoundingSphere();
        }
        boundingSphere.copy(casterWithBoundingSphere.boundingSphere);
      } else {
        const geometry = caster.geometry;
        if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
        boundingSphere.copy(geometry.boundingSphere!);
      }
      boundingSphere.applyMatrix4(caster.matrixWorld);
    }

    private _addChangedCaster(state: ShadowCasterState): void {
      if (!state.isFrustumCulled) {
        this._hasUnboundedChange = true;
        return;
      }
      if (this._changedSpheresCount === this._changedSpheres.length) {
        this._changedSpheres.push(new THREE.Sphere());
      }
      this._changedSpheres[this._changedSpheresCount++].copy(
        state.boundingSphere
      );
    }

    /**
     * Check if a caster that changed is, or was, in what the shadow map of
     * the light covers. The light must be the same as when its shadow map was
     * drawn the last time.
     */
    private _hasChangedCasterInShadow(light: ShadowCastingLight): boolean {
      if (this._hasUnboundedChange) return true;
      if (this._changedSpheresCount === 0) return false;

      const shadow = light.shadow;
      const pointLight = light as THREE.PointLight;
      if (pointLight.isPointLight) {
        // The 6 faces of the shadow map cover a cube around the light.
        const far =
          pointLight.distance || (shadow.camera as THREE.PerspectiveCamera).far;
        this._sphere.center.setFromMatrixPosition(light.matrixWorld);
        this._sphere.radius = far;
        this._sphere.getBoundingBox(this._box);
        for (let i = 0; i < this._changedSpheresCount; i++) {
          if (this._box.intersectsSphere(this._changedSpheres[i])) return true;
        }
        return false;
      }

      // The frustum was set by Three.js when the shadow map was drawn.
      const frustum = shadow.getFrustum();
      for (let i = 0; i < this._changedSpheresCount; i++) {
        if (frustum.intersectsSphere(this._changedSpheres[i])) return true;
      }
      return false;
    }
  }

  //Register the class to let the engine use it.
  /**
   * @category Renderers > Layers
   */
  export type LayerRenderer = gdjs.LayerPixiRenderer;
  /**
   * @category Renderers > Layers
   */
  export const LayerRenderer = gdjs.LayerPixiRenderer;
}
