namespace gdjs {
  type FloatPoint3D = [float, float, float];

  const epsilon = 1 / (1 << 16);

  const removeMetalness = (material: THREE.Material): void => {
    //@ts-ignore
    if (material.metalness) {
      //@ts-ignore
      material.metalness = 0;
    }
  };

  const removeMetalnessFromMesh = (node: THREE.Object3D) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.material) {
      return;
    }
    if (Array.isArray(mesh.material)) {
      for (let index = 0; index < mesh.material.length; index++) {
        removeMetalness(mesh.material[index]);
      }
    } else {
      removeMetalness(mesh.material);
    }
  };

  const traverseToRemoveMetalnessFromMeshes = (node: THREE.Object3D) =>
    node.traverse(removeMetalnessFromMesh);

  const convertToBasicMaterial = (
    material: THREE.Material
  ): THREE.MeshBasicMaterial => {
    const basicMaterial = new THREE.MeshBasicMaterial();
    basicMaterial.name = material.name;
    //@ts-ignore
    if (material.color) {
      //@ts-ignore
      basicMaterial.color = material.color;
    }
    //@ts-ignore
    if (material.map) {
      //@ts-ignore
      basicMaterial.map = material.map;
    }
    return basicMaterial;
  };

  const setBasicMaterialTo = (node: THREE.Object3D): void => {
    const mesh = node as THREE.Mesh;
    if (!mesh.material) {
      return;
    }

    if (Array.isArray(mesh.material)) {
      for (let index = 0; index < mesh.material.length; index++) {
        mesh.material[index] = convertToBasicMaterial(mesh.material[index]);
      }
    } else {
      mesh.material = convertToBasicMaterial(mesh.material);
    }
  };

  const traverseToSetBasicMaterialFromMeshes = (node: THREE.Object3D) =>
    node.traverse(setBasicMaterialTo);

  type MaterialWithColor = THREE.Material & { color?: THREE.Color };

  /**
   * A material of the model cloned for one instance, so that it can be tinted
   * or faded without changing the materials shared by the other instances.
   */
  type InstanceMaterial = {
    material: MaterialWithColor;
    originalColor: THREE.Color | null;
    originalOpacity: float;
    originalAlphaHash: boolean;
  };

  type ReplacedMeshMaterial = {
    mesh: THREE.Mesh;
    material: THREE.Material | Array<THREE.Material>;
  };

  const workTint = new THREE.Color();

  type BoneBox = { boneIndex: integer; box: THREE.Box3 };

  const boneBoxesByGeometry = new WeakMap<
    THREE.BufferGeometry,
    Array<BoneBox>
  >();
  const workVector = new THREE.Vector3();
  const workMatrix = new THREE.Matrix4();
  const workBoneBox = new THREE.Box3();
  const workMeshBox = new THREE.Box3();

  /**
   * Return, for each bone moving some vertices of the mesh, the box of these
   * vertices in the bone space. A box stays valid for any pose of its bone.
   */
  const getBoneBoxes = (skinnedMesh: THREE.SkinnedMesh): Array<BoneBox> => {
    const geometry = skinnedMesh.geometry;
    let boneBoxes = boneBoxesByGeometry.get(geometry);
    if (boneBoxes) return boneBoxes;

    const boneInverses = skinnedMesh.skeleton.boneInverses;
    const boxes = boneInverses.map(() => new THREE.Box3());
    const positions = geometry.getAttribute('position');
    const skinIndices = geometry.getAttribute('skinIndex');
    const skinWeights = geometry.getAttribute('skinWeight');
    for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex++) {
      for (let component = 0; component < 4; component++) {
        if (skinWeights.getComponent(vertexIndex, component) === 0) continue;
        const boneIndex = skinIndices.getComponent(vertexIndex, component);
        workVector
          .fromBufferAttribute(positions, vertexIndex)
          .applyMatrix4(skinnedMesh.bindMatrix)
          .applyMatrix4(boneInverses[boneIndex]);
        boxes[boneIndex].expandByPoint(workVector);
      }
    }
    boneBoxes = [];
    for (let boneIndex = 0; boneIndex < boxes.length; boneIndex++) {
      if (!boxes[boneIndex].isEmpty())
        boneBoxes.push({ boneIndex, box: boxes[boneIndex] });
    }
    boneBoxesByGeometry.set(geometry, boneBoxes);
    return boneBoxes;
  };

  class Model3DRuntimeObject3DRenderer extends gdjs.RuntimeObject3DRenderer {
    private _model3DRuntimeObject: gdjs.Model3DRuntimeObject;
    /**
     * The 3D model stretched in a 1x1x1 cube.
     */
    private _threeObject: THREE.Object3D;
    private _originalModel: THREE_ADDONS.GLTF;
    private _skinnedMeshes: Array<THREE.SkinnedMesh> = [];
    private _animationMixer: THREE.AnimationMixer;
    private _action: THREE.AnimationAction | null;
    /**
     * The materials of this instance, cloned only once a tint or an opacity
     * is set. Without them, the meshes use the materials of the model.
     */
    private _instanceMaterials: Array<InstanceMaterial> = [];
    /**
     * The materials the meshes had before being given `_instanceMaterials`,
     * to put them back when the tint and the opacity are back to defaults.
     */
    private _replacedMeshMaterials: Array<ReplacedMeshMaterial> = [];

    /**
     * The environment reflected by this instance, null for the scene one.
     */
    private _environmentMap: THREE.Texture | null = null;
    private _environmentMapIntensity: float = 1;

    /**
     * The model origin evaluated according to the object configuration.
     *
     * Coordinates are between 0 and 1.
     */
    private _modelOriginPoint: FloatPoint3D;

    constructor(
      runtimeObject: gdjs.Model3DRuntimeObject,
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {
      // GLB files with skeleton must not have any transformation to work properly.
      const originalModel = instanceContainer
        .getGame()
        .getModel3DManager()
        .getModel(runtimeObject._modelResourceName);
      // _updateModel will actually add a clone of the model.
      const model = new THREE.Group();

      // Create a group to transform the object according to
      // position, angle and dimensions.
      const group = new THREE.Group();
      group.rotation.order = 'ZYX';
      group.add(model);
      super(runtimeObject, instanceContainer, group);

      this._model3DRuntimeObject = runtimeObject;
      this._threeObject = model;
      this._originalModel = originalModel;
      this._modelOriginPoint = [0, 0, 0];

      this.updateSize();
      this.updatePosition();
      this.updateRotation();

      this._animationMixer = new THREE.AnimationMixer(model);
      this._action = null;
    }

    updateAnimation(timeDelta: float) {
      this._animationMixer.update(timeDelta);
      this._updateSkinnedMeshesBounds();
    }

    /**
     * Make the bounds used to cull skinned meshes follow their bones, as
     * Three.js only evaluates them once, for the first pose rendered.
     */
    private _updateSkinnedMeshesBounds() {
      if (this._skinnedMeshes.length === 0) return;

      this._threeObject.updateMatrixWorld();
      for (let index = 0; index < this._skinnedMeshes.length; index++) {
        const skinnedMesh = this._skinnedMeshes[index];
        const bones = skinnedMesh.skeleton.bones;
        const boneBoxes = getBoneBoxes(skinnedMesh);
        workMeshBox.makeEmpty();
        for (let boxIndex = 0; boxIndex < boneBoxes.length; boxIndex++) {
          const boneBox = boneBoxes[boxIndex];
          workMatrix.multiplyMatrices(
            skinnedMesh.bindMatrixInverse,
            bones[boneBox.boneIndex].matrixWorld
          );
          workMeshBox.union(
            workBoneBox.copy(boneBox.box).applyMatrix4(workMatrix)
          );
        }
        if (!skinnedMesh.boundingSphere) {
          skinnedMesh.boundingSphere = new THREE.Sphere();
        }
        workMeshBox.getBoundingSphere(skinnedMesh.boundingSphere);
      }
    }

    override updatePosition() {
      const originPoint = this.getOriginPoint();
      const centerPoint = this.getCenterPoint();
      this.get3DRendererObject().position.set(
        this._object.getX() -
          this._object.getWidth() * (originPoint[0] - centerPoint[0]),
        this._object.getY() -
          this._object.getHeight() * (originPoint[1] - centerPoint[1]),
        this._object.getZ() -
          this._object.getDepth() * (originPoint[2] - centerPoint[2])
      );
    }

    getOriginPoint(): FloatPoint3D {
      //@ts-ignore
      const point: FloatPoint3D = gdjs.staticArray(
        Model3DRuntimeObject3DRenderer.prototype.getOriginPoint
      );
      const originPoint = this._model3DRuntimeObject._originPoint;
      point[0] =
        originPoint[0] === null ? this._modelOriginPoint[0] : originPoint[0];
      point[1] =
        originPoint[1] === null ? this._modelOriginPoint[1] : originPoint[1];
      point[2] =
        originPoint[2] === null ? this._modelOriginPoint[2] : originPoint[2];
      return point;
    }

    getCenterPoint(): FloatPoint3D {
      //@ts-ignore
      const point: FloatPoint3D = gdjs.staticArray(
        Model3DRuntimeObject3DRenderer.prototype.getCenterPoint
      );
      const centerPoint = this._model3DRuntimeObject._centerPoint;
      point[0] =
        centerPoint[0] === null ? this._modelOriginPoint[0] : centerPoint[0];
      point[1] =
        centerPoint[1] === null ? this._modelOriginPoint[1] : centerPoint[1];
      point[2] =
        centerPoint[2] === null ? this._modelOriginPoint[2] : centerPoint[2];
      return point;
    }

    /**
     * Transform `threeObject` to fit in a 1x1x1 cube.
     *
     * When the object change of size, rotation or position,
     * the transformation is done on the parent of `threeObject`.
     *
     * This function doesn't mutate anything outside of `threeObject`.
     */
    stretchModelIntoUnitaryCube(
      threeObject: THREE.Object3D,
      rotationX: float,
      rotationY: float,
      rotationZ: float
    ): THREE.Box3 {
      // These formulas are also used in:
      // - Model3DEditor.modelSize
      // - Model3DRendered2DInstance
      threeObject.rotation.set(
        gdjs.toRad(rotationX),
        gdjs.toRad(rotationY),
        gdjs.toRad(rotationZ)
      );
      threeObject.updateMatrixWorld(true);
      const boundingBox = new THREE.Box3().setFromObject(threeObject);

      const shouldKeepModelOrigin =
        this._model3DRuntimeObject._originPoint[0] === null ||
        this._model3DRuntimeObject._originPoint[1] === null ||
        this._model3DRuntimeObject._originPoint[2] === null;
      if (shouldKeepModelOrigin) {
        // Keep the origin as part of the model.
        // For instance, a model can be 1 face of a cube and we want to keep the
        // inside as part of the object even if it's just void.
        // It also avoids to have the origin outside of the object box.
        boundingBox.expandByPoint(
          new THREE.Vector3(
            this._model3DRuntimeObject._originPoint[0] === null
              ? 0
              : boundingBox.min[0],
            this._model3DRuntimeObject._originPoint[1] === null
              ? 0
              : boundingBox.min[1],
            this._model3DRuntimeObject._originPoint[2] === null
              ? 0
              : boundingBox.min[2]
          )
        );
      }
      const modelWidth = boundingBox.max.x - boundingBox.min.x;
      const modelHeight = boundingBox.max.y - boundingBox.min.y;
      const modelDepth = boundingBox.max.z - boundingBox.min.z;

      // Center the model.
      const centerPoint = this._model3DRuntimeObject._centerPoint;
      if (centerPoint[0] !== null) {
        threeObject.position.x = -(
          boundingBox.min.x +
          modelWidth * centerPoint[0]
        );
      }
      if (centerPoint[1] !== null) {
        // The model is flipped on Y axis.
        threeObject.position.y = -(
          boundingBox.min.y +
          modelHeight * (1 - centerPoint[1])
        );
      }
      if (centerPoint[2] !== null) {
        threeObject.position.z = -(
          boundingBox.min.z +
          modelDepth * centerPoint[2]
        );
      }

      // Rotate the model.
      threeObject.scale.set(1, 1, 1);
      threeObject.rotation.set(
        gdjs.toRad(rotationX),
        gdjs.toRad(rotationY),
        gdjs.toRad(rotationZ)
      );

      // Stretch the model in a 1x1x1 cube.
      const scaleX = modelWidth < epsilon ? 1 : 1 / modelWidth;
      const scaleY = modelHeight < epsilon ? 1 : 1 / modelHeight;
      const scaleZ = modelDepth < epsilon ? 1 : 1 / modelDepth;

      const scaleMatrix = new THREE.Matrix4();
      // Flip on Y because the Y axis is on the opposite side of direct basis.
      // It avoids models to be like a mirror refection.
      scaleMatrix.makeScale(scaleX, -scaleY, scaleZ);
      threeObject.updateMatrix();
      threeObject.applyMatrix4(scaleMatrix);

      return boundingBox;
    }

    private _updateDefaultTransformation(
      threeObject: THREE.Object3D,
      rotationX: float,
      rotationY: float,
      rotationZ: float,
      originalWidth: float,
      originalHeight: float,
      originalDepth: float,
      keepAspectRatio: boolean
    ) {
      const boundingBox = this.stretchModelIntoUnitaryCube(
        threeObject,
        rotationX,
        rotationY,
        rotationZ
      );
      const modelWidth = boundingBox.max.x - boundingBox.min.x;
      const modelHeight = boundingBox.max.y - boundingBox.min.y;
      const modelDepth = boundingBox.max.z - boundingBox.min.z;

      this._modelOriginPoint[0] =
        modelWidth < epsilon ? 0 : -boundingBox.min.x / modelWidth;
      this._modelOriginPoint[1] =
        modelHeight < epsilon ? 0 : -boundingBox.min.y / modelHeight;
      this._modelOriginPoint[2] =
        modelDepth < epsilon ? 0 : -boundingBox.min.z / modelDepth;

      // The model is flipped on Y axis.
      this._modelOriginPoint[1] = 1 - this._modelOriginPoint[1];

      if (keepAspectRatio) {
        // Reduce the object dimensions to keep aspect ratio.
        const widthRatio =
          modelWidth < epsilon
            ? Number.POSITIVE_INFINITY
            : originalWidth / modelWidth;
        const heightRatio =
          modelHeight < epsilon
            ? Number.POSITIVE_INFINITY
            : originalHeight / modelHeight;
        const depthRatio =
          modelDepth < epsilon
            ? Number.POSITIVE_INFINITY
            : originalDepth / modelDepth;
        let scaleRatio = Math.min(widthRatio, heightRatio, depthRatio);
        if (!Number.isFinite(scaleRatio)) {
          scaleRatio = 1;
        }

        this._object._setOriginalWidth(scaleRatio * modelWidth);
        this._object._setOriginalHeight(scaleRatio * modelHeight);
        this._object._setOriginalDepth(scaleRatio * modelDepth);
      } else {
        this._object._setOriginalWidth(originalWidth);
        this._object._setOriginalHeight(originalHeight);
        this._object._setOriginalDepth(originalDepth);
      }
    }

    /**
     * `_updateModel` should always be called after this method.
     * Ideally, use `Model3DRuntimeObject#_reloadModel` instead.
     */
    _reloadModel(
      runtimeObject: Model3DRuntimeObject,
      instanceContainer: gdjs.RuntimeInstanceContainer
    ) {
      this._originalModel = instanceContainer
        .getGame()
        .getModel3DManager()
        .getModel(runtimeObject._modelResourceName);
    }

    _updateModel(
      rotationX: float,
      rotationY: float,
      rotationZ: float,
      originalWidth: float,
      originalHeight: float,
      originalDepth: float,
      keepAspectRatio: boolean
    ) {
      // Start from the original model because:
      // - _replaceMaterials is destructive
      // - _updateDefaultTransformation may need to work with meshes in local space

      // This group hold the rotation defined by properties.
      const threeObject = new THREE.Group();
      threeObject.rotation.order = 'ZYX';
      const root = THREE_ADDONS.SkeletonUtils.clone(this._originalModel.scene);
      threeObject.add(root);

      this._replaceMaterials(threeObject);
      // The previous instance materials were used by the replaced 3D object.
      this._disposeInstanceMaterials();

      this._updateDefaultTransformation(
        threeObject,
        rotationX,
        rotationY,
        rotationZ,
        originalWidth,
        originalHeight,
        originalDepth,
        keepAspectRatio
      );

      // Replace the 3D object.
      this.get3DRendererObject().remove(this._threeObject);
      this.get3DRendererObject().add(threeObject);
      this._threeObject = threeObject;
      this._skinnedMeshes = [];
      threeObject.traverse((child) => {
        const skinnedMesh = child as THREE.SkinnedMesh;
        if (skinnedMesh.isSkinnedMesh) this._skinnedMeshes.push(skinnedMesh);
      });
      this.updatePosition();
      this._updateShadow();
      this.updateTintAndOpacity();

      // Start the current animation on the new 3D object.
      this._animationMixer = new THREE.AnimationMixer(root);
      const isAnimationPaused = this._model3DRuntimeObject.isAnimationPaused();
      this._model3DRuntimeObject.setAnimationIndex(
        this._model3DRuntimeObject.getAnimationIndex()
      );
      if (isAnimationPaused) {
        this.pauseAnimation();
      }
    }

    /**
     * Replace materials to better work with lights (or no light).
     */
    private _replaceMaterials(threeObject: THREE.Object3D) {
      if (
        this._model3DRuntimeObject._materialType ===
        gdjs.Model3DRuntimeObject.MaterialType.StandardWithoutMetalness
      ) {
        traverseToRemoveMetalnessFromMeshes(threeObject);
      } else if (
        this._model3DRuntimeObject._materialType ===
        gdjs.Model3DRuntimeObject.MaterialType.Basic
      ) {
        traverseToSetBasicMaterialFromMeshes(threeObject);
      }
    }

    /**
     * Apply the tint, the opacity and the environment map of the object to its
     * materials.
     *
     * Materials are cloned for this instance only when the tint is not white,
     * the opacity is below 255 or there is an environment map. Otherwise, the
     * meshes keep the materials of the model, shared by all instances.
     */
    updateTintAndOpacity() {
      const tint = this._model3DRuntimeObject.getColor();
      const opacity = this._model3DRuntimeObject.getOpacity();
      const tintComponents = gdjs.rgbOrHexToRGBColor(tint);
      const isWhite =
        tintComponents[0] === 255 &&
        tintComponents[1] === 255 &&
        tintComponents[2] === 255;
      // The shadows are not faded by the alpha hash: hide the model when it's
      // fully faded, so that it doesn't keep casting its shadow.
      this._threeObject.visible = opacity > 0;
      if (isWhite && opacity >= 255 && !this._environmentMap) {
        this._restoreModelMaterials();
        return;
      }
      if (this._instanceMaterials.length === 0) {
        this._cloneMaterials();
      }

      // The tint is picked in sRGB, like colors in the editor, and converted
      // to the linear space where the material colors are.
      workTint.setRGB(
        tintComponents[0] / 255,
        tintComponents[1] / 255,
        tintComponents[2] / 255,
        THREE.SRGBColorSpace
      );
      const isFading = opacity < 255;
      for (const instanceMaterial of this._instanceMaterials) {
        const { material, originalColor, originalOpacity, originalAlphaHash } =
          instanceMaterial;
        if (material.color && originalColor) {
          material.color.copy(originalColor).multiply(workTint);
        }
        material.opacity = (originalOpacity * opacity) / 255;
        // Materials already blended keep their transparency. The other ones
        // are faded with a dithering (alpha hash): they stay opaque and keep
        // writing the depth, which avoids sorting issues between transparent
        // objects.
        const shouldUseAlphaHash =
          originalAlphaHash || (isFading && !material.transparent);
        if (material.alphaHash !== shouldUseAlphaHash) {
          material.alphaHash = shouldUseAlphaHash;
          // The alpha hash is a shader variant.
          material.needsUpdate = true;
        }
      }
      this._updateEnvironmentMap();
    }

    /**
     * Set what is reflected by the PBR materials of this instance.
     * @param environmentMap The environment map, or null to use the scene one.
     */
    setEnvironmentMap(
      environmentMap: THREE.Texture | null,
      intensity: float
    ): void {
      if (
        this._environmentMap === environmentMap &&
        this._environmentMapIntensity === intensity
      ) {
        return;
      }
      this._environmentMap = environmentMap;
      this._environmentMapIntensity = intensity;
      this.updateTintAndOpacity();
    }

    private _updateEnvironmentMap(): void {
      for (const instanceMaterial of this._instanceMaterials) {
        const material =
          instanceMaterial.material as THREE.MeshStandardMaterial;
        if (!material.isMeshStandardMaterial) continue;
        material.envMap = this._environmentMap;
        material.envMapIntensity = this._environmentMapIntensity;
      }
    }

    private _cloneMaterials() {
      const clonedMaterials = new Map<THREE.Material, THREE.Material>();
      const getClonedMaterial = (material: THREE.Material): THREE.Material => {
        let clonedMaterial = clonedMaterials.get(material);
        if (!clonedMaterial) {
          // Textures are not cloned: they stay shared with the model.
          const instanceMaterial: MaterialWithColor = material.clone();
          clonedMaterial = instanceMaterial;
          clonedMaterials.set(material, instanceMaterial);
          this._instanceMaterials.push({
            material: instanceMaterial,
            originalColor:
              instanceMaterial.color && instanceMaterial.color.isColor
                ? instanceMaterial.color.clone()
                : null,
            originalOpacity: instanceMaterial.opacity,
            originalAlphaHash: instanceMaterial.alphaHash,
          });
        }
        return clonedMaterial;
      };
      this._threeObject.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) {
          return;
        }
        this._replacedMeshMaterials.push({ mesh, material: mesh.material });
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(getClonedMaterial)
          : getClonedMaterial(mesh.material);
      });
    }

    private _restoreModelMaterials() {
      for (const { mesh, material } of this._replacedMeshMaterials) {
        mesh.material = material;
      }
      this._disposeInstanceMaterials();
    }

    private _disposeInstanceMaterials() {
      for (const { material } of this._instanceMaterials) {
        material.dispose();
      }
      this._instanceMaterials.length = 0;
      this._replacedMeshMaterials.length = 0;
    }

    /**
     * Release the materials cloned for this instance.
     */
    onDestroyed() {
      this._restoreModelMaterials();
    }

    getAnimationCount() {
      return this._originalModel.animations.length;
    }

    getAnimationName(animationIndex: integer) {
      return this._originalModel.animations[animationIndex].name;
    }

    _updateShadow() {
      this._threeObject.traverse((child) => {
        child.castShadow = this._model3DRuntimeObject._isCastingShadow;
        child.receiveShadow = this._model3DRuntimeObject._isReceivingShadow;
      });
    }

    /**
     * Return true if animation has ended.
     * The animation had ended if:
     * - it's not configured as a loop;
     * - the current frame is the last frame;
     * - the last frame has been displayed long enough.
     */
    hasAnimationEnded(): boolean {
      if (!this._action) {
        return true;
      }
      return !this._action.isRunning();
    }

    animationPaused() {
      if (!this._action) {
        return;
      }
      return this._action.paused;
    }

    pauseAnimation() {
      if (!this._action) {
        return;
      }
      this._action.paused = true;
    }

    resumeAnimation() {
      if (!this._action) {
        return;
      }
      this._action.paused = false;
    }

    playAnimation(
      animationName: string,
      shouldLoop: boolean,
      ignoreCrossFade: boolean = false
    ) {
      const clip = THREE.AnimationClip.findByName(
        this._originalModel.animations,
        animationName
      );
      if (!clip) {
        console.error(
          `The GLB file: ${this._model3DRuntimeObject._modelResourceName} doesn't have any animation named: ${animationName}`
        );
        return;
      }
      const previousAction = this._action;
      this._action = this._animationMixer.clipAction(clip);
      // Reset the animation and play it from the start.
      // `clipAction` always gives back the same action for a given animation
      // and its likely to be in a finished or at least started state.
      this._action.reset();
      this._action.setLoop(
        shouldLoop ? THREE.LoopRepeat : THREE.LoopOnce,
        Number.POSITIVE_INFINITY
      );
      this._action.clampWhenFinished = true;
      this._action.timeScale =
        this._model3DRuntimeObject.getAnimationSpeedScale();

      if (
        previousAction &&
        previousAction !== this._action &&
        !ignoreCrossFade
      ) {
        this._action.crossFadeFrom(
          previousAction,
          this._model3DRuntimeObject._crossfadeDuration,
          false
        );
      }
      this._action.play();
      // Make sure the first frame is displayed.
      this._animationMixer.update(0);
    }

    getAnimationElapsedTime(): float {
      return this._action ? this._action.time : 0;
    }

    setAnimationElapsedTime(time: float): void {
      if (this._action) {
        this._action.time = time;
      }
    }

    setAnimationTimeScale(timeScale: float): void {
      if (this._action) {
        this._action.timeScale = timeScale;
      }
    }

    getAnimationDuration(animationName: string): float {
      const clip = THREE.AnimationClip.findByName(
        this._originalModel.animations,
        animationName
      );
      return clip ? clip.duration : 0;
    }
  }

  /** @category Renderers > 3D Model */
  export const Model3DRuntimeObjectRenderer = Model3DRuntimeObject3DRenderer;
  /** @category Renderers > 3D Model */
  export type Model3DRuntimeObjectRenderer = Model3DRuntimeObject3DRenderer;
}
