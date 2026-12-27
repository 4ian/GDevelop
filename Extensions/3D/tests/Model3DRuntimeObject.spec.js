// @ts-check

describe('gdjs.Model3DRuntimeObject', () => {
  /** @type {Array<gdjs.Model3DObjectData['content']['originLocation']>} */
  const originLocations = [
    'ModelOrigin',
    'ObjectCenter',
    'BottomCenterZ',
    'BottomCenterY',
    'TopLeft',
  ];
  /** @type {Array<gdjs.Model3DObjectData['content']['centerLocation']>} */
  const centerLocations = [
    'ModelOrigin',
    'ObjectCenter',
    'CenteredOnZ',
    'BottomCenterZ',
    'BottomCenterY',
  ];

  /**
   * @param {gdjs.Model3DObjectData['content']['originLocation']} originLocation
   * @param {gdjs.Model3DObjectData['content']['centerLocation']} centerLocation
   * @returns {gdjs.Model3DObjectData}
   */
  const makeModelObjectData = (originLocation, centerLocation) => ({
    name: 'Model',
    type: 'Scene3D::Model3DObject',
    variables: [],
    behaviors: [],
    effects: [],
    // @ts-ignore - the content is not fully typed.
    content: {
      width: 100,
      height: 100,
      depth: 100,
      modelResourceName: '',
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      keepAspectRatio: true,
      materialType: 'Basic',
      originLocation,
      centerLocation,
      animations: [],
      crossfadeDuration: 0,
      isCastingShadow: false,
      isReceivingShadow: false,
    },
  });

  /**
   * @returns {THREE.Group} A model with a box that is away from the model
   * origin.
   */
  const makeBoxModel = () => {
    const model = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(2, 4, 6),
      new THREE.MeshBasicMaterial()
    );
    box.position.set(2, 3, 5);
    model.add(box);
    return model;
  };

  /**
   * @returns {{model: THREE.Group, animations: Array<THREE.AnimationClip>}}
   * A model with a skinned box and a "Move" animation moving its bone far from
   * the bind pose.
   */
  const makeSkinnedBoxModel = () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const vertexCount = geometry.getAttribute('position').count;
    const skinIndices = [];
    const skinWeights = [];
    for (let index = 0; index < vertexCount; index++) {
      skinIndices.push(1, 0, 0, 0);
      skinWeights.push(1, 0, 0, 0);
    }
    geometry.setAttribute(
      'skinIndex',
      new THREE.Uint16BufferAttribute(skinIndices, 4)
    );
    geometry.setAttribute(
      'skinWeight',
      new THREE.Float32BufferAttribute(skinWeights, 4)
    );
    const rootBone = new THREE.Bone();
    rootBone.name = 'Root';
    const movingBone = new THREE.Bone();
    movingBone.name = 'Moving';
    rootBone.add(movingBone);
    const skinnedMesh = new THREE.SkinnedMesh(
      geometry,
      new THREE.MeshBasicMaterial()
    );
    skinnedMesh.add(rootBone);
    skinnedMesh.bind(new THREE.Skeleton([rootBone, movingBone]));
    const model = new THREE.Group();
    model.add(skinnedMesh);
    const animations = [
      new THREE.AnimationClip('Move', 1, [
        new THREE.VectorKeyframeTrack(
          'Moving.position',
          [0, 1],
          [0, 0, 0, 20, 0, 0]
        ),
      ]),
    ];
    return { model, animations };
  };

  /**
   * @param {THREE.Group} model
   * @param {Array<THREE.AnimationClip>} animations
   * @returns {gdjs.RuntimeScene} A scene where it's the only model.
   */
  const makeSceneWithModel = (model = makeBoxModel(), animations = []) => {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    // @ts-ignore - only the scene and the animations are used.
    runtimeGame.getModel3DManager().getModel = () => ({
      scene: model,
      animations,
    });
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    runtimeScene.addLayer({
      name: '',
      renderingType: '3d',
      visibility: true,
      effects: [],
      cameras: [],
      ambientLightColorR: 0,
      ambientLightColorG: 0,
      ambientLightColorB: 0,
      isLightingLayer: false,
      followBaseLayerCamera: true,
    });
    return runtimeScene;
  };

  /**
   * @param {gdjs.Model3DRuntimeObject} object
   * @returns {Array<number>} The size of the object and where it's displayed.
   */
  const getObjectLayout = (object) => {
    const threeObject = object.get3DRendererObject();
    threeObject.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(threeObject);
    return [
      object.getWidth(),
      object.getHeight(),
      object.getDepth(),
      object.getCenterXInScene(),
      object.getCenterYInScene(),
      object.getCenterZInScene(),
      ...box.min.toArray(),
      ...box.max.toArray(),
    ].map((value) => Math.round(value * 1000) / 1000);
  };

  it('is the same after its points are changed as when created with these points', () => {
    const runtimeScene = makeSceneWithModel();
    const differences = [];
    for (const oldOriginLocation of originLocations) {
      for (const oldCenterLocation of centerLocations) {
        for (const newOriginLocation of originLocations) {
          for (const newCenterLocation of centerLocations) {
            const oldObjectData = makeModelObjectData(
              oldOriginLocation,
              oldCenterLocation
            );
            const newObjectData = makeModelObjectData(
              newOriginLocation,
              newCenterLocation
            );
            const expectedObject = new gdjs.Model3DRuntimeObject(
              runtimeScene,
              newObjectData
            );
            expectedObject.setPosition(200, 300);
            expectedObject.setZ(400);

            const object = new gdjs.Model3DRuntimeObject(
              runtimeScene,
              oldObjectData
            );
            object.setPosition(200, 300);
            object.setZ(400);
            object.updateFromObjectData(oldObjectData, newObjectData);

            const layout = getObjectLayout(object);
            const expectedLayout = getObjectLayout(expectedObject);
            if (JSON.stringify(layout) !== JSON.stringify(expectedLayout)) {
              differences.push(
                `${oldOriginLocation}/${oldCenterLocation} -> ${newOriginLocation}/${newCenterLocation}: ${JSON.stringify(layout)} instead of ${JSON.stringify(expectedLayout)}`
              );
            }
          }
        }
      }
    }
    expect(differences).to.eql([]);
  });

  it('is still rendered when an animation moves a skinned mesh away from its first pose', () => {
    const { model, animations } = makeSkinnedBoxModel();
    const runtimeScene = makeSceneWithModel(model, animations);
    const objectData = makeModelObjectData('ModelOrigin', 'ModelOrigin');
    objectData.content.animations = [
      { name: 'Move', source: 'Move', loop: false },
    ];
    const object = new gdjs.Model3DRuntimeObject(runtimeScene, objectData);

    const threeObject = object.get3DRendererObject();
    let threeScene = threeObject;
    while (threeScene.parent) threeScene = threeScene.parent;
    /** @type {Array<THREE.SkinnedMesh>} */
    const skinnedMeshes = [];
    threeObject.traverse((child) => {
      // @ts-ignore
      if (child.isSkinnedMesh) skinnedMeshes.push(child);
    });
    const skinnedMesh = skinnedMeshes[0];

    const renderer = new THREE.WebGLRenderer();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    /** @returns {number} The triangles drawn by a camera aimed at the mesh. */
    const renderLookingAtMesh = () => {
      threeScene.updateMatrixWorld(true);
      const target = new THREE.Vector3();
      skinnedMesh.getVertexPosition(0, target);
      target.applyMatrix4(skinnedMesh.matrixWorld);
      camera.position.set(target.x, target.y, target.z + 5);
      camera.lookAt(target);
      renderer.render(threeScene, camera);
      return renderer.info.render.triangles;
    };

    expect(renderLookingAtMesh()).to.be(12);

    // @ts-ignore - the renderer is private.
    object._renderer.updateAnimation(0.5);
    expect(renderLookingAtMesh()).to.be(12);

    renderer.dispose();
  });

  describe('tint and opacity', () => {
    /**
     * @returns {THREE.Group} A model with several meshes: one with an array
     * of materials, two sharing a textured material, one with vertex colors
     * and a skinned one.
     */
    const makeModelWithSeveralMeshes = () => {
      const texture = new THREE.Texture();
      const texturedMaterial = new THREE.MeshStandardMaterial({
        color: 0x808080,
        map: texture,
      });
      const model = new THREE.Group();
      model.add(
        new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [
          new THREE.MeshStandardMaterial({ color: 0xff8000 }),
          texturedMaterial,
        ])
      );
      model.add(
        new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), texturedMaterial)
      );
      model.add(
        new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), texturedMaterial)
      );
      const vertexColorsGeometry = new THREE.BoxGeometry(1, 1, 1);
      vertexColorsGeometry.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(
          new Array(
            vertexColorsGeometry.getAttribute('position').count * 3
          ).fill(0.5),
          3
        )
      );
      model.add(
        new THREE.Mesh(
          vertexColorsGeometry,
          new THREE.MeshStandardMaterial({ vertexColors: true })
        )
      );
      model.add(makeSkinnedBoxModel().model);
      return model;
    };

    /**
     * @param {THREE.Object3D} threeObject
     * @returns {Array<THREE.Material>} The materials of the meshes, in order.
     */
    const getMaterials = (threeObject) => {
      /** @type {Array<THREE.Material>} */
      const materials = [];
      threeObject.traverse((node) => {
        /** @type {THREE.Mesh} */
        // @ts-ignore - only meshes are used.
        const mesh = node;
        if (!mesh.isMesh) return;
        if (Array.isArray(mesh.material)) materials.push(...mesh.material);
        else materials.push(mesh.material);
      });
      return materials;
    };

    /**
     * @param {THREE.Material} material
     * @returns {string} The material properties changed by a tint or an
     * opacity.
     */
    const describeMaterial = (material) => {
      /** @type {THREE.MeshStandardMaterial} */
      // @ts-ignore - all the materials of these models have a color.
      const materialWithColor = material;
      return JSON.stringify({
        color: materialWithColor.color.getHexString(),
        opacity: material.opacity,
        alphaHash: material.alphaHash,
        transparent: material.transparent,
        depthWrite: material.depthWrite,
      });
    };

    /**
     * @param {gdjs.Model3DObjectData['content']['materialType']} materialType
     */
    const makeObjectWithSeveralMeshes = (materialType = 'KeepOriginal') => {
      const model = makeModelWithSeveralMeshes();
      const runtimeScene = makeSceneWithModel(model);
      const objectData = makeModelObjectData('ModelOrigin', 'ModelOrigin');
      objectData.content.materialType = materialType;
      const object = new gdjs.Model3DRuntimeObject(runtimeScene, objectData);
      const otherObject = new gdjs.Model3DRuntimeObject(
        runtimeScene,
        objectData
      );
      return { model, runtimeScene, objectData, object, otherObject };
    };

    it('shares the materials of the model with the default tint and opacity', () => {
      const { model, object, otherObject } =
        makeObjectWithSeveralMeshes('KeepOriginal');
      const modelMaterials = getMaterials(model);

      expect(getMaterials(object.get3DRendererObject())).to.eql(modelMaterials);
      expect(getMaterials(otherObject.get3DRendererObject())).to.eql(
        modelMaterials
      );
      expect(object.getColor()).to.be('255;255;255');
      expect(object.getOpacity()).to.be(255);
    });

    for (const materialType of /** @type {const} */ ([
      'Basic',
      'StandardWithoutMetalness',
      'KeepOriginal',
    ])) {
      it(`tints only the materials of the instance (${materialType} material)`, () => {
        const { model, object, otherObject } =
          makeObjectWithSeveralMeshes(materialType);
        const modelMaterialsBefore = getMaterials(model).map(describeMaterial);
        const otherObjectMaterials = getMaterials(
          otherObject.get3DRendererObject()
        );
        const otherObjectMaterialsBefore =
          otherObjectMaterials.map(describeMaterial);

        object.setColor('255;0;0');

        const materials = getMaterials(object.get3DRendererObject());
        for (const material of materials) {
          expect(getMaterials(model)).not.to.contain(material);
          expect(otherObjectMaterials).not.to.contain(material);
        }
        // The textured material shared by 3 meshes of the model is cloned once.
        expect(new Set(materials).size).to.be(
          new Set(getMaterials(otherObject.get3DRendererObject())).size
        );
        expect(getMaterials(model).map(describeMaterial)).to.eql(
          modelMaterialsBefore
        );
        expect(otherObjectMaterials.map(describeMaterial)).to.eql(
          otherObjectMaterialsBefore
        );
        // The original color is multiplied by the tint.
        expect(
          materials.map((material) =>
            // @ts-ignore - all the materials of these models have a color.
            material.color.getHexString()
          )
        ).to.eql(
          otherObjectMaterials.map((material) =>
            // @ts-ignore - all the materials of these models have a color.
            material.color.r > 0
              ? new THREE.Color(
                  // @ts-ignore
                  material.color.r,
                  0,
                  0
                ).getHexString()
              : '000000'
          )
        );
        // Textures are not cloned.
        expect(
          // @ts-ignore - the second material is the textured one.
          materials[1].map
        ).to.be(
          // @ts-ignore
          otherObjectMaterials[1].map
        );
      });
    }

    it('fades with a dithering, keeping the materials opaque', () => {
      const { model, object, otherObject } = makeObjectWithSeveralMeshes();
      otherObject.hide(true);
      const modelMaterialsBefore = getMaterials(model).map(describeMaterial);

      object.setOpacity(100);

      for (const material of getMaterials(object.get3DRendererObject())) {
        expect(material.alphaHash).to.be(true);
        expect(material.transparent).to.be(false);
        expect(material.depthWrite).to.be(true);
        expect(material.opacity).to.be(100 / 255);
      }
      expect(getMaterials(model).map(describeMaterial)).to.eql(
        modelMaterialsBefore
      );

      // Fully faded, the model is not drawn, and doesn't cast its shadow.
      const threeObject = object.get3DRendererObject();
      let threeScene = threeObject;
      while (threeScene.parent) threeScene = threeScene.parent;
      const renderer = new THREE.WebGLRenderer();
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 10000);
      camera.position.set(0, 0, 1000);
      camera.lookAt(0, 0, 0);
      /** @returns {number} */
      const countDrawCalls = () => {
        renderer.render(threeScene, camera);
        return renderer.info.render.calls;
      };
      const drawCallsWhenFaded = countDrawCalls();
      expect(drawCallsWhenFaded).to.be.greaterThan(0);
      object.setOpacity(-10);
      expect(object.getOpacity()).to.be(0);
      expect(countDrawCalls()).to.be(0);
      object.setOpacity(1);
      expect(countDrawCalls()).to.be(drawCallsWhenFaded);
      renderer.dispose();

      object.setOpacity(300);
      expect(object.getOpacity()).to.be(255);
    });

    it('keeps blending the materials that are already transparent', () => {
      const model = new THREE.Group();
      model.add(
        new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5 })
        )
      );
      const runtimeScene = makeSceneWithModel(model);
      const objectData = makeModelObjectData('ModelOrigin', 'ModelOrigin');
      objectData.content.materialType = 'KeepOriginal';
      const object = new gdjs.Model3DRuntimeObject(runtimeScene, objectData);

      object.setOpacity(127.5);

      const [material] = getMaterials(object.get3DRendererObject());
      expect(material.alphaHash).to.be(false);
      expect(material.transparent).to.be(true);
      expect(material.opacity).to.be(0.25);
    });

    it('releases the cloned materials when back to the defaults or destroyed', () => {
      const { model, object, runtimeScene } = makeObjectWithSeveralMeshes();
      const modelMaterials = getMaterials(model);

      object.setColor('0;255;0');
      object.setOpacity(10);
      const clonedMaterials = new Set(
        getMaterials(object.get3DRendererObject())
      );
      let disposedMaterialsCount = 0;
      for (const material of clonedMaterials) {
        material.addEventListener('dispose', () => disposedMaterialsCount++);
      }

      object.setOpacity(255);
      expect(disposedMaterialsCount).to.be(0);
      object.setColor('255;255;255');
      expect(disposedMaterialsCount).to.be(clonedMaterials.size);
      expect(getMaterials(object.get3DRendererObject())).to.eql(modelMaterials);

      object.setColor('#ff0000');
      const newClonedMaterials = new Set(
        getMaterials(object.get3DRendererObject())
      );
      let newDisposedMaterialsCount = 0;
      for (const material of newClonedMaterials) {
        material.addEventListener('dispose', () => newDisposedMaterialsCount++);
      }
      object.deleteFromScene();
      runtimeScene.renderAndStep(1000 / 60);
      expect(newDisposedMaterialsCount).to.be(newClonedMaterials.size);
      for (const material of modelMaterials) {
        expect(newClonedMaterials).not.to.contain(material);
      }
    });

    it('tints and fades again the model after it is reloaded', () => {
      const { model, object, objectData } = makeObjectWithSeveralMeshes();
      object.setColor('0;0;255');
      object.setOpacity(50);
      const clonedMaterials = getMaterials(object.get3DRendererObject());
      let disposedMaterialsCount = 0;
      for (const material of new Set(clonedMaterials)) {
        material.addEventListener('dispose', () => disposedMaterialsCount++);
      }

      // Changing the material type rebuilds the model of the instance.
      const newObjectData = JSON.parse(JSON.stringify(objectData));
      newObjectData.content.materialType = 'StandardWithoutMetalness';
      object.updateFromObjectData(objectData, newObjectData);

      expect(disposedMaterialsCount).to.be(new Set(clonedMaterials).size);
      const materials = getMaterials(object.get3DRendererObject());
      for (const material of materials) {
        expect(getMaterials(model)).not.to.contain(material);
        expect(clonedMaterials).not.to.contain(material);
        // @ts-ignore - all the materials of these models have a color.
        expect(material.color.r).to.be(0);
        expect(material.alphaHash).to.be(true);
      }

      // Same after a change of the 3D model resource.
      const otherObjectData = JSON.parse(JSON.stringify(newObjectData));
      otherObjectData.content.modelResourceName = 'other-model.glb';
      object.updateFromObjectData(newObjectData, otherObjectData);
      for (const material of getMaterials(object.get3DRendererObject())) {
        expect(getMaterials(model)).not.to.contain(material);
        // @ts-ignore - all the materials of these models have a color.
        expect(material.color.r).to.be(0);
        expect(material.alphaHash).to.be(true);
      }
    });

    it('uses the default tint of the object and the opacity of the instance', () => {
      const { model, runtimeScene, objectData } = makeObjectWithSeveralMeshes();
      objectData.content.tint = '255;0;0';
      const object = new gdjs.Model3DRuntimeObject(runtimeScene, objectData);
      /** @type {InstanceData} */
      const instanceData = {
        name: 'Model',
        x: 0,
        y: 0,
        angle: 0,
        layer: '',
        zOrder: 0,
        customSize: false,
        width: 0,
        height: 0,
        locked: false,
        persistentUuid: '',
        opacity: 64,
        numberProperties: [],
        stringProperties: [],
        initialVariables: [],
      };
      object.extraInitializationFromInitialInstance(instanceData);

      expect(object.getColor()).to.be('255;0;0');
      expect(object.getOpacity()).to.be(64);
      for (const material of getMaterials(object.get3DRendererObject())) {
        expect(getMaterials(model)).not.to.contain(material);
        expect(material.alphaHash).to.be(true);
      }

      // An opacity back to 255 is not stored in the instance anymore.
      delete instanceData.opacity;
      object.extraInitializationFromInitialInstance(instanceData);
      expect(object.getOpacity()).to.be(255);

      // The default tint is changed by a hot-reload or in the editor.
      const newObjectData = JSON.parse(JSON.stringify(objectData));
      newObjectData.content.tint = '0;255;0';
      object.updateFromObjectData(objectData, newObjectData);
      expect(object.getColor()).to.be('0;255;0');
    });

    it('synchronizes the tint and the opacity over the network', () => {
      const { object, otherObject } = makeObjectWithSeveralMeshes();
      object.setColor('10;20;30');
      object.setOpacity(40);

      otherObject.updateFromNetworkSyncData(object.getNetworkSyncData({}), {});
      expect(otherObject.getColor()).to.be('10;20;30');
      expect(otherObject.getOpacity()).to.be(40);

      // Data from a peer without the tint and the opacity changes nothing.
      const networkSyncData = object.getNetworkSyncData({});
      // @ts-ignore - simulate a peer with an older version.
      delete networkSyncData.ti;
      // @ts-ignore
      delete networkSyncData.opa;
      object.updateFromNetworkSyncData(networkSyncData, {});
      expect(object.getColor()).to.be('10;20;30');
      expect(object.getOpacity()).to.be(40);
    });

    it('reflects its own environment map, whatever its tint', () => {
      const { model, object, otherObject } = makeObjectWithSeveralMeshes();
      const environmentMap = new THREE.Texture();
      const getEnvironmentMaps = () => {
        /** @type {Array<THREE.Texture | null>} */
        const environmentMaps = [];
        for (const material of getMaterials(object.get3DRendererObject())) {
          if (material instanceof THREE.MeshStandardMaterial) {
            environmentMaps.push(material.envMap);
          }
        }
        return environmentMaps;
      };
      const pbrMaterialsCount = getEnvironmentMaps().length;
      expect(pbrMaterialsCount).to.be.greaterThan(0);

      object.setEnvironmentMap(environmentMap, 0.5);
      expect(getEnvironmentMaps()).to.eql(
        new Array(pbrMaterialsCount).fill(environmentMap)
      );
      for (const material of getMaterials(object.get3DRendererObject())) {
        expect(getMaterials(model)).not.to.contain(material);
        if (material instanceof THREE.MeshStandardMaterial) {
          expect(material.envMapIntensity).to.be(0.5);
        }
      }
      // The other instances are not changed.
      expect(getMaterials(otherObject.get3DRendererObject())).to.eql(
        getMaterials(model)
      );

      object.setColor('255;0;0');
      object.setColor('255;255;255');
      expect(getEnvironmentMaps()).to.eql(
        new Array(pbrMaterialsCount).fill(environmentMap)
      );

      object.setEnvironmentMap(null, 1);
      expect(getMaterials(object.get3DRendererObject())).to.eql(
        getMaterials(model)
      );
    });
  });
});
