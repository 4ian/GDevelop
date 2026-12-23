namespace gdjs {
  interface LightShaftsNetworkSyncData {
    i: number;
    d: number;
    f: number;
    c: number;
  }

  const lightShaftsVertexShader = /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;

  // Walk from the camera to the surface seen by each pixel, and count how many
  // steps are lit by the sun according to its shadow map.
  const lightShaftsMarchShader = {
    name: 'LightShaftsMarchShader',
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tShadow: { value: null },
      clipToWorld: { value: null },
      worldToShadow: { value: null },
      cameraPositionInWorld: { value: null },
      isLayerCameraOrthographic: { value: false },
      directionToLight: { value: null },
      maxDistance: { value: 1 },
      hazeDensity: { value: 1 },
    },
    vertexShader: lightShaftsVertexShader,
    fragmentShader: /* glsl */ `
      precision highp sampler2DShadow;

      uniform sampler2D tDepth;
      uniform sampler2DShadow tShadow;
      uniform mat4 clipToWorld;
      uniform mat4 worldToShadow;
      uniform vec3 cameraPositionInWorld;
      uniform bool isLayerCameraOrthographic;
      uniform vec3 directionToLight;
      uniform float maxDistance;
      uniform float hazeDensity;

      varying vec2 vUv;

      const int STEP_COUNT = 24;

      void main() {
        float depth = texture2D(tDepth, vUv).r;
        vec4 surface = clipToWorld * vec4(vec3(vUv, depth) * 2.0 - 1.0, 1.0);
        // With an orthographic camera, what is seen by each pixel is on parallel
        // lines, starting from the near plane instead of the camera position.
        vec3 origin = isLayerCameraOrthographic
          ? (clipToWorld * vec4(vUv * 2.0 - 1.0, -1.0, 1.0)).xyz
          : cameraPositionInWorld;
        vec3 toSurface = surface.xyz / surface.w - origin;
        float surfaceDistance = length(toSurface);
        vec3 direction = toSurface / max(surfaceDistance, 0.000001);
        float reach = min(surfaceDistance, maxDistance);

        // The noise replaces the visible slices made by the steps with grain,
        // which is blurred when the shafts are added to the image.
        float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 shadowOrigin = (worldToShadow * vec4(origin, 1.0)).xyz;
        vec3 shadowStride = (worldToShadow * vec4(direction * reach, 0.0)).xyz / float(STEP_COUNT);
        vec3 shadowPosition = shadowOrigin + shadowStride * noise;
        float light = 0.0;
        for (int i = 0; i < STEP_COUNT; i++) {
          vec2 distanceToEdge = 0.5 - abs(shadowPosition.xy - 0.5);
          float isInside = step(0.0, min(distanceToEdge.x, distanceToEdge.y));
          light += isInside * texture(tShadow, shadowPosition);
          shadowPosition += shadowStride;
        }
        light /= float(STEP_COUNT);

        // Haze scatters light mostly forward: shafts are stronger towards the sun.
        float towardsLight = 1.0 - dot(direction, directionToLight);
        float phase = 0.12 + 0.88 / (1.0 + 10.0 * towardsLight);
        float haze = 1.0 - exp(-hazeDensity * reach);
        gl_FragColor = vec4(vec3(light * haze * phase), 1.0);
      }`,
  };

  const lightShaftsCombineShader = {
    name: 'LightShaftsCombineShader',
    uniforms: {
      tDiffuse: { value: null },
      tShafts: { value: null },
      shaftsTexelSize: { value: null },
      lightColor: { value: null },
    },
    vertexShader: lightShaftsVertexShader,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform sampler2D tShafts;
      uniform vec2 shaftsTexelSize;
      uniform vec3 lightColor;

      varying vec2 vUv;

      void main() {
        vec4 color = texture2D(tDiffuse, vUv);
        float shafts = texture2D(tShafts, vUv).r * 2.0;
        for (int i = 0; i < 8; i++) {
          float angle = float(i) * 2.399963;
          vec2 offset = vec2(cos(angle), sin(angle)) * sqrt(float(i) + 1.0) * 0.9;
          shafts += texture2D(tShafts, vUv + offset * shaftsTexelSize).r;
        }
        shafts *= 0.1;
        // Opaque pixels only: the parts of the layer where there is nothing
        // must stay transparent.
        gl_FragColor = vec4(color.rgb + lightColor * shafts * color.a, color.a);
      }`,
  };

  // The shafts are blurry: they are drawn at a lower resolution.
  const lightShaftsResolutionDivider = 4;

  gdjs.PixiFiltersTools.registerFilterCreator(
    'Scene3D::LightShafts',
    new (class implements gdjs.PixiFiltersTools.FilterCreator {
      makeFilter(
        target: EffectsTarget,
        effectData: EffectData
      ): gdjs.PixiFiltersTools.Filter {
        if (typeof THREE === 'undefined') {
          return new gdjs.PixiFiltersTools.EmptyFilter();
        }
        return new (class implements gdjs.PixiFiltersTools.Filter {
          /** Adds the shafts to the image. */
          shaderPass: THREE_ADDONS.ShaderPass;
          private _marchPass: THREE_ADDONS.ShaderPass;
          private _shaftsRenderTarget: THREE.WebGLRenderTarget;
          private _isEnabled: boolean = false;
          private _intensity: float = 1;
          // In scene units.
          private _distance: float = 1500;
          private _hazeDensity: float = 1;
          private _color = new THREE.Color(0xffffff);
          private _lightPosition = new THREE.Vector3();
          private _lightTargetPosition = new THREE.Vector3();

          constructor() {
            this._shaftsRenderTarget = new THREE.WebGLRenderTarget(1, 1, {
              depthBuffer: false,
              type: THREE.HalfFloatType,
            });
            this._marchPass = new THREE_ADDONS.ShaderPass(
              lightShaftsMarchShader
            );
            this._marchPass.renderToScreen = false;
            const marchUniforms = this._marchPass.uniforms;
            marchUniforms.clipToWorld.value = new THREE.Matrix4();
            marchUniforms.cameraPositionInWorld.value = new THREE.Vector3();
            marchUniforms.directionToLight.value = new THREE.Vector3();

            this.shaderPass = new THREE_ADDONS.ShaderPass(
              lightShaftsCombineShader
            );
            const combineUniforms = this.shaderPass.uniforms;
            combineUniforms.tShafts.value = this._shaftsRenderTarget.texture;
            combineUniforms.shaftsTexelSize.value = new THREE.Vector2();
            combineUniforms.lightColor.value = new THREE.Color();

            const combine = this.shaderPass.render.bind(this.shaderPass);
            this.shaderPass.render = (
              renderer,
              writeBuffer,
              readBuffer,
              deltaTime,
              maskActive
            ) => {
              this._drawShafts(renderer, readBuffer, deltaTime, maskActive);
              combine(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
            };
          }

          /**
           * @returns The first light casting shadows, once its shadow map is
           * drawn.
           */
          private _findLight(
            scene: THREE.Scene
          ): THREE.DirectionalLight | null {
            for (const child of scene.children) {
              if (
                child instanceof THREE.DirectionalLight &&
                child.castShadow &&
                // Distant shadows are cast by a black light.
                child.color.getHex() !== 0 &&
                child.shadow.map &&
                child.shadow.map.depthTexture
              ) {
                return child;
              }
            }
            return null;
          }

          private _drawShafts(
            renderer: THREE.WebGLRenderer,
            readBuffer: THREE.WebGLRenderTarget,
            deltaTime: float,
            maskActive: boolean
          ): void {
            const scene = target.get3DRendererObject() as THREE.Scene | null;
            const layerRenderer = target.getRuntimeLayer!()!.getRenderer();
            const camera = layerRenderer.getThreeCamera();
            const lightColor: THREE.Color =
              this.shaderPass.uniforms.lightColor.value;
            // The shadow map is only up to date now that the scene is drawn.
            const light = scene && this._findLight(scene);
            const depthTexture = layerRenderer.getSceneDepthTexture();
            if (
              !light ||
              !light.shadow.map ||
              !camera ||
              !depthTexture ||
              this._intensity <= 0
            ) {
              lightColor.setRGB(0, 0, 0);
              return;
            }
            lightColor.copy(light.color);
            lightColor.multiply(this._color);
            lightColor.multiplyScalar(
              (light.intensity / Math.PI) * this._intensity
            );

            const width = Math.max(
              1,
              Math.ceil(readBuffer.width / lightShaftsResolutionDivider)
            );
            const height = Math.max(
              1,
              Math.ceil(readBuffer.height / lightShaftsResolutionDivider)
            );
            this._shaftsRenderTarget.setSize(width, height);
            this.shaderPass.uniforms.shaftsTexelSize.value.set(
              1 / width,
              1 / height
            );

            const uniforms = this._marchPass.uniforms;
            uniforms.tDepth.value = depthTexture;
            uniforms.tShadow.value = light.shadow.map.depthTexture;
            uniforms.worldToShadow.value = light.shadow.matrix;
            uniforms.clipToWorld.value.multiplyMatrices(
              camera.matrixWorld,
              camera.projectionMatrixInverse
            );
            uniforms.cameraPositionInWorld.value.setFromMatrixPosition(
              camera.matrixWorld
            );
            uniforms.isLayerCameraOrthographic.value =
              camera instanceof THREE.OrthographicCamera;
            uniforms.directionToLight.value
              .subVectors(
                this._lightPosition.setFromMatrixPosition(light.matrixWorld),
                this._lightTargetPosition.setFromMatrixPosition(
                  light.target.matrixWorld
                )
              )
              .normalize();
            const inverseWorldScale = target
              .getRuntimeScene()
              .getScene()
              .getRenderer3DInverseWorldScale();
            const maxDistance = Math.max(
              0.0001,
              this._distance * inverseWorldScale
            );
            uniforms.maxDistance.value = maxDistance;
            uniforms.hazeDensity.value = this._hazeDensity / maxDistance;
            this._marchPass.render(
              renderer,
              this._shaftsRenderTarget,
              readBuffer,
              deltaTime,
              maskActive
            );
          }

          isEnabled(target: EffectsTarget): boolean {
            return this._isEnabled;
          }
          setEnabled(target: EffectsTarget, enabled: boolean): boolean {
            if (this._isEnabled === enabled) {
              return true;
            }
            if (enabled) {
              return this.applyEffect(target);
            } else {
              return this.removeEffect(target);
            }
          }
          applyEffect(target: EffectsTarget): boolean {
            if (!(target instanceof gdjs.Layer)) {
              return false;
            }
            // The depth texture is counted once per enabled effect.
            if (this._isEnabled) {
              return true;
            }
            const layerRenderer = target.getRenderer();
            layerRenderer.setSceneDepthTextureNeeded(true);
            layerRenderer.addPostProcessingPass(
              this.shaderPass,
              effectData.name
            );
            this._isEnabled = true;
            return true;
          }
          removeEffect(target: EffectsTarget): boolean {
            if (!(target instanceof gdjs.Layer)) {
              return false;
            }
            if (!this._isEnabled) {
              return true;
            }
            const layerRenderer = target.getRenderer();
            layerRenderer.removePostProcessingPass(this.shaderPass);
            layerRenderer.setSceneDepthTextureNeeded(false);
            // It's created again if the effect is enabled again.
            this._shaftsRenderTarget.dispose();
            this._isEnabled = false;
            return true;
          }
          updatePreRender(target: gdjs.EffectsTarget): any {}
          updateDoubleParameter(parameterName: string, value: number): void {
            if (parameterName === 'intensity') {
              this._intensity = Math.max(0, value);
            } else if (parameterName === 'distance') {
              this._distance = Math.max(0, value);
            } else if (parameterName === 'hazeDensity') {
              this._hazeDensity = Math.max(0, value);
            }
          }
          getDoubleParameter(parameterName: string): number {
            if (parameterName === 'intensity') {
              return this._intensity;
            }
            if (parameterName === 'distance') {
              return this._distance;
            }
            if (parameterName === 'hazeDensity') {
              return this._hazeDensity;
            }
            return 0;
          }
          updateStringParameter(parameterName: string, value: string): void {
            if (parameterName === 'color') {
              this._color.setHex(gdjs.rgbOrHexStringToNumber(value));
            }
          }
          updateColorParameter(parameterName: string, value: number): void {
            if (parameterName === 'color') {
              this._color.setHex(value);
            }
          }
          getColorParameter(parameterName: string): number {
            if (parameterName === 'color') {
              return this._color.getHex();
            }
            return 0;
          }
          updateBooleanParameter(parameterName: string, value: boolean): void {}
          getNetworkSyncData(): LightShaftsNetworkSyncData {
            return {
              i: this._intensity,
              d: this._distance,
              f: this._hazeDensity,
              c: this._color.getHex(),
            };
          }
          updateFromNetworkSyncData(
            syncData: LightShaftsNetworkSyncData
          ): void {
            this._intensity = syncData.i;
            this._distance = syncData.d;
            this._hazeDensity = syncData.f;
            this._color.setHex(syncData.c);
          }
        })();
      }
    })()
  );
}
