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
});
