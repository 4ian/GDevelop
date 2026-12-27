namespace gdjs {
  interface DirectionalLightFilterNetworkSyncData {
    i: number;
    c: number;
    e: number;
    r: number;
    t: string;
  }
  const shadowHelper = false;

  // Part of the shadow map, on each side, where shadows fade out (or are
  // progressively replaced by the distant shadows) instead of being cut.
  const shadowFadeRatio = 0.06;
  // Distant shadows are drawn again at least each time this number of frames
  // is reached. In between, their shadow map is reused.
  const distantShadowMaxAge = 15;
  // How much the area covered by the distant shadows is larger than necessary,
  // so that it doesn't have to be drawn again as soon as the camera moves.
  const distantShadowMargin = 0.05;

  const shadowMapSizes = { low: 512, medium: 1024, high: 2048 };

  /**
   * Three.js cuts directional light shadows at the edge of the shadow map.
   * Change its shaders to fade them, and to support distant shadows.
   *
   * Distant shadows are the shadow map of a black light, placed just before the
   * light it completes. It's identified by its negative shadow intensity.
   *
   * The changes depend on each other: if a Three.js update changed any part of
   * this code, nothing is changed. Shadows are then cut, without distant ones.
   *
   * @returns true if the shaders support fading and distant shadows.
   */
  const patchShadowShaders = (): boolean => {
    const shaderChunk = THREE.ShaderChunk;
    // Already done, if this file was loaded again by a hot reload.
    if (
      shaderChunk.shadowmap_pars_fragment.includes('applyDirectionalShadow')
    ) {
      return true;
    }

    const uniformDeclaration =
      'uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];';
    const getShadowCall = (lightName: string) =>
      `getShadow( directionalShadowMap[ i ], ${lightName}.shadowMapSize, ${lightName}.shadowIntensity, ${lightName}.shadowBias, ${lightName}.shadowRadius, vDirectionalShadowCoord[ i ] )`;
    const getFadedShadowCall = (lightName: string) =>
      `applyDirectionalShadow( getShadow( directionalShadowMap[ i ], ${lightName}.shadowMapSize, 1.0, ${lightName}.shadowBias, ${lightName}.shadowRadius, vDirectionalShadowCoord[ i ] ), ${lightName}.shadowIntensity, vDirectionalShadowCoord[ i ].xyz )`;

    const changes: Array<{
      chunkName:
        | 'shadowmap_pars_fragment'
        | 'lights_fragment_begin'
        | 'shadowmask_pars_fragment';
      original: string;
      replacement: string;
    }> = [
      {
        chunkName: 'shadowmap_pars_fragment',
        original: uniformDeclaration,
        replacement: `${uniformDeclaration}
		float distantDirectionalShadow = 1.0;
		float applyDirectionalShadow( float shadow, float shadowIntensity, vec3 shadowCoord ) {
			vec2 distanceToEdge = 0.5 - abs( shadowCoord.xy - 0.5 );
			float coverage = shadowCoord.z > 1.0 ? 0.0 : smoothstep( 0.0, ${shadowFadeRatio.toFixed(
        3
      )}, min( distanceToEdge.x, distanceToEdge.y ) );
			float fadedShadow = mix( distantDirectionalShadow, shadow, coverage );
			if ( shadowIntensity < 0.0 ) {
				distantDirectionalShadow = fadedShadow;
				return 1.0;
			}
			distantDirectionalShadow = 1.0;
			return mix( 1.0, fadedShadow, shadowIntensity );
		}`,
      },
      {
        chunkName: 'lights_fragment_begin',
        original: getShadowCall('directionalLightShadow'),
        replacement: getFadedShadowCall('directionalLightShadow'),
      },
      {
        chunkName: 'shadowmask_pars_fragment',
        original: getShadowCall('directionalLight'),
        replacement: getFadedShadowCall('directionalLight'),
      },
    ];
    for (const { chunkName, original } of changes) {
      if (!shaderChunk[chunkName].includes(original)) {
        console.error(
          `Unable to find the shadow code to change in "${chunkName}": shadows won't fade and distant shadows are disabled.`
        );
        return false;
      }
    }
    for (const { chunkName, original, replacement } of changes) {
      shaderChunk[chunkName] = shaderChunk[chunkName].replace(
        original,
        () => replacement
      );
    }
    return true;
  };
  const areDistantShadowsSupported =
    typeof THREE !== 'undefined' && patchShadowShaders();

  gdjs.PixiFiltersTools.registerFilterCreator(
    'Scene3D::DirectionalLight',
    new (class implements gdjs.PixiFiltersTools.FilterCreator {
      makeFilter(
        target: EffectsTarget,
        effectData: EffectData
      ): gdjs.PixiFiltersTools.Filter {
        if (typeof THREE === 'undefined') {
          return new gdjs.PixiFiltersTools.EmptyFilter();
        }
        return new (class implements gdjs.PixiFiltersTools.Filter {
          private _top: string = 'Z+';
          private _elevation: float = 45;
          private _rotation: float = 0;
          private _shadowMapSize: float = 1024;
          private _isShadowQualityAutomatic: boolean = false;
          private _areDistantShadowsAllowed: boolean = true;
          private _minimumShadowBias: float = 0;
          private _shadowNormalBias: float = 0;
          private _distanceFromCamera: float = 1500;
          private _frustumSize: float = 4000;
          private _isShadowFittedToCamera: boolean = false;
          private _shadowDistance: float = 2000;
          private _distantShadowDistance: float = 0;
          private _shadowCenter = new THREE.Vector3();
          private _lightOffset = new THREE.Vector3();
          private _origin = new THREE.Vector3();
          private _cameraFrustumCorner = new THREE.Vector3();
          private _shadowCameraRotation = new THREE.Matrix4();
          private _shadowCameraRight = new THREE.Vector3();
          private _shadowCameraUp = new THREE.Vector3();
          private _shadowCameraForward = new THREE.Vector3();

          private _isEnabled: boolean = false;
          private _light: THREE.DirectionalLight;
          /** Only used for its shadow map: it's black. */
          private _distantLight: THREE.DirectionalLight;
          private _distantShadowAge: integer = 0;
          private _distantShadowCenter = new THREE.Vector3(Infinity, 0, 0);
          private _distantShadowRadius: float = 0;
          private _distantLightDirection = new THREE.Vector3();
          private _lightDirection = new THREE.Vector3();
          private _shadowMapDirty = true;
          private _shadowCameraHelper: THREE.CameraHelper | null;

          constructor() {
            this._light = new THREE.DirectionalLight();
            this._distantLight = new THREE.DirectionalLight(0x000000);
            this._distantLight.shadow.autoUpdate = false;

            if (shadowHelper) {
              this._shadowCameraHelper = new THREE.CameraHelper(
                this._light.shadow.camera
              );
            } else {
              this._shadowCameraHelper = null;
            }

            this._light.shadow.camera.updateProjectionMatrix();
          }

          private _updateShadowCamera(
            light: THREE.DirectionalLight,
            frustumSize: float,
            lightDistance: float,
            inverseWorldScale: float
          ): void {
            const halfFrustumSize = (frustumSize / 2) * inverseWorldScale;
            const near = 1 * inverseWorldScale;
            const far = (lightDistance + 10000) * inverseWorldScale;
            const shadowCamera = light.shadow.camera;
            // The world scale can be changed in the editor.
            if (
              shadowCamera.right === halfFrustumSize &&
              shadowCamera.near === near &&
              shadowCamera.far === far
            ) {
              return;
            }

            shadowCamera.near = near;
            shadowCamera.far = far;
            shadowCamera.right = halfFrustumSize;
            shadowCamera.left = -halfFrustumSize;
            shadowCamera.top = halfFrustumSize;
            shadowCamera.bottom = -halfFrustumSize;
            // Three.js only updates it when the shadow map is created.
            shadowCamera.updateProjectionMatrix();
          }

          private _setShadowMapSize(shadowMapSize: float): void {
            if (this._shadowMapSize === shadowMapSize) return;
            this._shadowMapSize = shadowMapSize;
            this._shadowMapDirty = true;
          }

          private _updateAutomaticShadowQuality(game: gdjs.RuntimeGame): void {
            if (!this._isShadowQualityAutomatic) {
              this._areDistantShadowsAllowed = true;
              return;
            }
            const quality = game.getGraphicsQualityManager().getQuality();
            this._setShadowMapSize(shadowMapSizes[quality]);
            this._areDistantShadowsAllowed = quality === 'high';
          }

          private _updateShadowMapSize(): void {
            if (!this._shadowMapDirty) {
              return;
            }
            this._shadowMapDirty = false;

            for (const light of [this._light, this._distantLight]) {
              light.shadow.mapSize.set(
                this._shadowMapSize,
                this._shadowMapSize
              );

              // Force the recreation of the shadow map texture:
              light.shadow.map?.dispose();
              light.shadow.map = null;
              light.shadow.needsUpdate = true;
            }
          }

          private _hasDistantShadow(): boolean {
            return (
              areDistantShadowsSupported &&
              this._areDistantShadowsAllowed &&
              this._light.castShadow &&
              this._isShadowFittedToCamera &&
              this._distantShadowDistance > this._shadowDistance
            );
          }

          /**
           * Add the light used for the distant shadows to the scene, or remove
           * it, as each shadow map has a cost even when it's not used.
           */
          private _updateDistantLightPresence(scene: THREE.Scene): void {
            const hasDistantShadow = this._hasDistantShadow();
            this._distantLight.castShadow = hasDistantShadow;
            if (hasDistantShadow === (this._distantLight.parent === scene)) {
              return;
            }
            if (hasDistantShadow) {
              // Shaders need it to be just before the light it completes.
              scene.remove(this._light);
              scene.add(this._distantLight);
              scene.add(this._distantLight.target);
              scene.add(this._light);
              this._distantShadowAge = distantShadowMaxAge;
            } else {
              this._removeDistantLight(scene);
            }
          }

          private _removeDistantLight(scene: THREE.Scene): void {
            scene.remove(this._distantLight);
            scene.remove(this._distantLight.target);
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
            const scene = target.get3DRendererObject() as
              | THREE.Scene
              | null
              | undefined;
            if (!scene) {
              return false;
            }
            scene.add(this._light);
            scene.add(this._light.target);
            if (this._shadowCameraHelper) {
              scene.add(this._shadowCameraHelper);
            }

            this._isEnabled = true;
            return true;
          }
          removeEffect(target: EffectsTarget): boolean {
            const scene = target.get3DRendererObject() as
              | THREE.Scene
              | null
              | undefined;
            if (!scene) {
              return false;
            }
            scene.remove(this._light);
            scene.remove(this._light.target);
            this._removeDistantLight(scene);
            if (this._shadowCameraHelper) {
              scene.remove(this._shadowCameraHelper);
            }
            this._isEnabled = false;
            return true;
          }
          updatePreRender(target: gdjs.EffectsTarget): any {
            const scene = target.getRuntimeScene().getScene();
            const inverseWorldScale = scene.getRenderer3DInverseWorldScale();

            this._updateAutomaticShadowQuality(scene.getGame());
            this._updateShadowMapSize();

            // Avoid shadow acne due to depth buffer precision.
            const biasMultiplier =
              this._shadowMapSize < 1024
                ? 2
                : this._shadowMapSize < 2048
                  ? 1.25
                  : 1;
            this._light.shadow.bias =
              -this._minimumShadowBias * biasMultiplier * inverseWorldScale;

            // Apply update to the light position and its target.
            // By doing this, the shadows are "following" the GDevelop camera.
            if (!target.getRuntimeLayer) {
              return;
            }
            const layer = target.getRuntimeLayer();
            const threeCamera = layer.getRenderer().getThreeCamera();
            const threeScene = target.get3DRendererObject() as
              | THREE.Scene
              | null
              | undefined;
            if (threeScene) {
              this._updateDistantLightPresence(threeScene);
            }
            let frustumSize = this._frustumSize;
            let lightDistance = this._distanceFromCamera;
            if (this._isShadowFittedToCamera && threeCamera) {
              if (this._hasDistantShadow()) {
                this._updateDistantShadow(threeCamera, inverseWorldScale);
              }
              const radius = this._fitShadowToCamera(
                threeCamera,
                this._shadowDistance,
                inverseWorldScale
              );
              // Leave a texel on each side for the snapping to texels.
              frustumSize =
                (2 * radius * this._shadowMapSize) / (this._shadowMapSize - 2);
              // Objects between the light and the visible area must cast
              // shadows too.
              lightDistance = this._distanceFromCamera + radius;
            } else {
              // Contrary to cameras, lights are within the scene so they
              // already take world scale into account.
              this._shadowCenter.set(
                layer.getCameraX(),
                layer.getCameraY(),
                layer.getCameraZ(layer.getInitialCamera3DFieldOfView())
              );
            }
            this._updateShadowCamera(
              this._light,
              frustumSize,
              lightDistance,
              inverseWorldScale
            );
            // Contrary to the bias, the normal bias is a distance in the
            // world: convert it from texels of the shadow map.
            this._light.shadow.normalBias =
              (this._shadowNormalBias * frustumSize * inverseWorldScale) /
              this._shadowMapSize;
            this._updateLightOffset(this._light, lightDistance);
            this._snapShadowCenterToShadowMapTexels(this._light, frustumSize);
            this._light.target.position.copy(this._shadowCenter);
            this._light.position
              .copy(this._shadowCenter)
              .add(this._lightOffset);
          }

          /**
           * Draw the distant shadows again, but only when it's needed: most of
           * the time, the shadow map drawn a few frames ago is still good.
           */
          private _updateDistantShadow(
            threeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
            inverseWorldScale: float
          ): void {
            const radius = this._fitShadowToCamera(
              threeCamera,
              this._distantShadowDistance,
              inverseWorldScale
            );
            const lightDistance = this._distanceFromCamera + radius;
            this._updateLightOffset(this._distantLight, lightDistance);
            this._lightDirection.copy(this._lightOffset).normalize();

            this._distantShadowAge++;
            if (
              this._distantShadowAge < distantShadowMaxAge &&
              // What the camera sees is still covered.
              this._distantShadowCenter.distanceTo(this._shadowCenter) +
                radius <=
                this._distantShadowRadius &&
              // The light has the same direction.
              this._distantLightDirection.distanceToSquared(
                this._lightDirection
              ) < 1e-10
            ) {
              return;
            }
            this._distantShadowAge = 0;
            this._distantShadowCenter.copy(this._shadowCenter);
            this._distantShadowRadius = radius * (1 + distantShadowMargin);
            this._distantLightDirection.copy(this._lightDirection);
            const frustumSize = 2 * this._distantShadowRadius;

            this._updateShadowCamera(
              this._distantLight,
              frustumSize,
              lightDistance,
              inverseWorldScale
            );
            const shadow = this._distantLight.shadow;
            shadow.intensity = -1;
            shadow.radius = this._light.shadow.radius;
            shadow.bias = this._light.shadow.bias;
            shadow.normalBias =
              (this._shadowNormalBias * frustumSize * inverseWorldScale) /
              this._shadowMapSize;
            shadow.needsUpdate = true;
            this._snapShadowCenterToShadowMapTexels(
              this._distantLight,
              frustumSize
            );
            this._distantLight.target.position.copy(this._shadowCenter);
            this._distantLight.position
              .copy(this._shadowCenter)
              .add(this._lightOffset);
          }

          /**
           * Center the shadow on the part of the camera frustum closer than
           * the given distance, so that the shadow map only covers what can
           * be seen.
           *
           * The shadow covers the bounding sphere of this part of the frustum
           * rather than its bounding box: the sphere size doesn't change when
           * the camera turns, so the shadow map texels keep the same size and
           * the edges of shadows don't flicker.
           *
           * @returns The radius of the sphere, in the scene coordinates.
           */
          private _fitShadowToCamera(
            threeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
            shadowDistance: float,
            inverseWorldScale: float
          ): float {
            // The frustum is symmetric, so a corner of the near and far planes
            // gives the distance of every corner to the view axis.
            const near = threeCamera.near;
            const far = threeCamera.far;
            const nearCornerDistanceToAxis = this._cameraFrustumCorner
              .set(1, 1, -1)
              .applyMatrix4(threeCamera.projectionMatrixInverse)
              .setZ(0)
              .length();
            const farCornerDistanceToAxis = this._cameraFrustumCorner
              .set(1, 1, 1)
              .applyMatrix4(threeCamera.projectionMatrixInverse)
              .setZ(0)
              .length();
            const shadowFar = Math.max(
              near,
              Math.min(far, shadowDistance * inverseWorldScale)
            );
            const shadowFarCornerDistanceToAxis =
              far > near
                ? nearCornerDistanceToAxis +
                  ((farCornerDistanceToAxis - nearCornerDistanceToAxis) *
                    (shadowFar - near)) /
                    (far - near)
                : farCornerDistanceToAxis;

            // The smallest sphere has its center on the view axis, at the same
            // distance of the near and far corners, unless it's farther than
            // the far corners.
            const centerDepth =
              shadowFar > near
                ? gdjs.evtTools.common.clamp(
                    (shadowFar * shadowFar +
                      shadowFarCornerDistanceToAxis *
                        shadowFarCornerDistanceToAxis -
                      near * near -
                      nearCornerDistanceToAxis * nearCornerDistanceToAxis) /
                      (2 * (shadowFar - near)),
                    near,
                    shadowFar
                  )
                : near;
            const radius = Math.max(
              Math.hypot(centerDepth - near, nearCornerDistanceToAxis),
              Math.hypot(shadowFar - centerDepth, shadowFarCornerDistanceToAxis)
            );

            // The camera is not in the scene: convert the center to the scene
            // coordinates (scaled by the world scale and mirrored on Y).
            threeCamera.updateMatrixWorld();
            this._shadowCenter
              .set(0, 0, -centerDepth)
              .applyMatrix4(threeCamera.matrixWorld);
            this._shadowCenter.set(
              this._shadowCenter.x / inverseWorldScale,
              -this._shadowCenter.y / inverseWorldScale,
              this._shadowCenter.z / inverseWorldScale
            );
            return radius / inverseWorldScale;
          }
          private _updateLightOffset(
            light: THREE.DirectionalLight,
            lightDistance: float
          ): void {
            if (this._top === 'Y-') {
              this._lightOffset.set(
                lightDistance *
                  Math.cos(gdjs.toRad(-this._rotation + 90)) *
                  Math.cos(gdjs.toRad(this._elevation)),
                -lightDistance * Math.sin(gdjs.toRad(this._elevation)),
                lightDistance *
                  Math.sin(gdjs.toRad(-this._rotation + 90)) *
                  Math.cos(gdjs.toRad(this._elevation))
              );
              // The default up vector (Y+ in world coordinates) is parallel to
              // the light when the elevation is 90°, which makes the shadow
              // camera orientation unstable. This horizontal axis is always
              // orthogonal to the light and gives the same shadow frustum,
              // turned by 90°.
              light.shadow.camera.up.set(
                Math.cos(gdjs.toRad(this._rotation)),
                0,
                -Math.sin(gdjs.toRad(this._rotation))
              );
            } else {
              this._lightOffset.set(
                lightDistance *
                  Math.cos(gdjs.toRad(this._rotation)) *
                  Math.cos(gdjs.toRad(this._elevation)),
                lightDistance *
                  Math.sin(gdjs.toRad(this._rotation)) *
                  Math.cos(gdjs.toRad(this._elevation)),
                lightDistance * Math.sin(gdjs.toRad(this._elevation))
              );
              light.shadow.camera.up.copy(THREE.Object3D.DEFAULT_UP);
            }
          }
          /**
           * Move the shadow center by less than a texel so that the shadow map
           * texels stay at the same place in the world when the camera moves.
           * Otherwise, the edges of shadows flicker as they are rasterized
           * differently on each frame.
           */
          private _snapShadowCenterToShadowMapTexels(
            light: THREE.DirectionalLight,
            frustumSize: float
          ): void {
            // The shadow camera axes are computed like Three.js does in
            // `LightShadow.updateMatrices`, in world coordinates, where the Y
            // axis is the opposite of the scene one (the scene is mirrored on Y).
            this._shadowCameraForward.set(
              this._lightOffset.x,
              -this._lightOffset.y,
              this._lightOffset.z
            );
            this._shadowCameraRotation.lookAt(
              this._shadowCameraForward,
              this._origin,
              light.shadow.camera.up
            );
            this._shadowCameraRotation.extractBasis(
              this._shadowCameraRight,
              this._shadowCameraUp,
              this._shadowCameraForward
            );
            this._shadowCameraRight.y = -this._shadowCameraRight.y;
            this._shadowCameraUp.y = -this._shadowCameraUp.y;

            const texelSize = frustumSize / this._shadowMapSize;
            const right = this._shadowCenter.dot(this._shadowCameraRight);
            const up = this._shadowCenter.dot(this._shadowCameraUp);
            this._shadowCenter
              .addScaledVector(
                this._shadowCameraRight,
                Math.round(right / texelSize) * texelSize - right
              )
              .addScaledVector(
                this._shadowCameraUp,
                Math.round(up / texelSize) * texelSize - up
              );
          }
          updateDoubleParameter(parameterName: string, value: number): void {
            if (parameterName === 'intensity') {
              this._light.intensity = value * Math.PI;
            } else if (parameterName === 'elevation') {
              this._elevation = value;
            } else if (parameterName === 'rotation') {
              this._rotation = value;
            } else if (parameterName === 'distanceFromCamera') {
              this._distanceFromCamera = value;
            } else if (parameterName === 'frustumSize') {
              this._frustumSize = value;
            } else if (parameterName === 'shadowDistance') {
              this._shadowDistance = value;
            } else if (parameterName === 'distantShadowDistance') {
              this._distantShadowDistance = value;
            } else if (parameterName === 'minimumShadowBias') {
              this._minimumShadowBias = value;
            } else if (parameterName === 'shadowNormalBias') {
              this._shadowNormalBias = Math.max(0, value);
            } else if (parameterName === 'shadowIntensity') {
              this._light.shadow.intensity = gdjs.evtTools.common.clamp(
                value,
                0,
                1
              );
            } else if (parameterName === 'shadowSoftness') {
              this._light.shadow.radius = Math.max(0, value);
            }
          }
          getDoubleParameter(parameterName: string): number {
            if (parameterName === 'intensity') {
              return this._light.intensity / Math.PI;
            } else if (parameterName === 'elevation') {
              return this._elevation;
            } else if (parameterName === 'rotation') {
              return this._rotation;
            } else if (parameterName === 'distanceFromCamera') {
              return this._distanceFromCamera;
            } else if (parameterName === 'frustumSize') {
              return this._frustumSize;
            } else if (parameterName === 'shadowDistance') {
              return this._shadowDistance;
            } else if (parameterName === 'distantShadowDistance') {
              return this._distantShadowDistance;
            } else if (parameterName === 'minimumShadowBias') {
              return this._minimumShadowBias;
            } else if (parameterName === 'shadowNormalBias') {
              return this._shadowNormalBias;
            } else if (parameterName === 'shadowIntensity') {
              return this._light.shadow.intensity;
            } else if (parameterName === 'shadowSoftness') {
              return this._light.shadow.radius;
            }
            return 0;
          }
          updateStringParameter(parameterName: string, value: string): void {
            if (parameterName === 'color') {
              this._light.color = new THREE.Color(
                gdjs.rgbOrHexStringToNumber(value)
              );
            }
            if (parameterName === 'top') {
              this._top = value;
            }
            if (parameterName === 'shadowRenderingMode') {
              this._isShadowFittedToCamera = value === 'fittedToCameraView';
            }
            if (parameterName === 'shadowQuality') {
              this._isShadowQualityAutomatic = value === 'auto';
              if (value === 'low' || value === 'medium' || value === 'high') {
                this._setShadowMapSize(shadowMapSizes[value]);
              }
            }
          }
          updateColorParameter(parameterName: string, value: number): void {
            if (parameterName === 'color') {
              this._light.color.setHex(value);
            }
          }
          getColorParameter(parameterName: string): number {
            if (parameterName === 'color') {
              return this._light.color.getHex();
            }
            return 0;
          }
          updateBooleanParameter(parameterName: string, value: boolean): void {
            if (parameterName === 'isCastingShadow') {
              this._light.castShadow = value;
            }
          }
          getNetworkSyncData(): DirectionalLightFilterNetworkSyncData {
            return {
              i: this._light.intensity,
              c: this._light.color.getHex(),
              e: this._elevation,
              r: this._rotation,
              t: this._top,
            };
          }
          updateFromNetworkSyncData(syncData: any): void {
            this._light.intensity = syncData.i;
            this._light.color.setHex(syncData.c);
            this._elevation = syncData.e;
            this._rotation = syncData.r;
            this._top = syncData.t;
          }
        })();
      }
    })()
  );
}
