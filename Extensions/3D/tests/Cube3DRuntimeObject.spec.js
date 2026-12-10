// @ts-check

describe('gdjs.Cube3DRuntimeObject', () => {
  /** @typedef {'front' | 'back' | 'left' | 'right' | 'top' | 'bottom'} FaceName */
  /** @type {Array<FaceName>} */
  const faceNames = ['front', 'back', 'left', 'right', 'top', 'bottom'];

  /**
   * @param {{[faceName: string]: string}} faceResourceNames
   * @param {{enableTextureTransparency?: boolean, hiddenFaceNames?: Array<FaceName>}} [options]
   * @returns {gdjs.Cube3DObjectData}
   */
  const makeCubeObjectData = (faceResourceNames, options = {}) => {
    /** @param {FaceName} faceName */
    const isFaceVisible = (faceName) =>
      !(options.hiddenFaceNames || []).includes(faceName);
    return {
      name: 'Cube',
      type: 'Scene3D::Cube3DObject',
      variables: [],
      behaviors: [],
      effects: [],
      // @ts-ignore - the content is not fully typed.
      content: {
        width: 100,
        height: 200,
        depth: 300,
        enableTextureTransparency: !!options.enableTextureTransparency,
        facesOrientation: 'Y',
        frontFaceResourceName: faceResourceNames.front,
        backFaceResourceName: faceResourceNames.back,
        leftFaceResourceName: faceResourceNames.left,
        rightFaceResourceName: faceResourceNames.right,
        topFaceResourceName: faceResourceNames.top,
        bottomFaceResourceName: faceResourceNames.bottom,
        frontFaceResourceRepeat: false,
        backFaceResourceRepeat: false,
        leftFaceResourceRepeat: false,
        rightFaceResourceRepeat: false,
        topFaceResourceRepeat: false,
        bottomFaceResourceRepeat: false,
        frontFaceVisible: isFaceVisible('front'),
        backFaceVisible: isFaceVisible('back'),
        leftFaceVisible: isFaceVisible('left'),
        rightFaceVisible: isFaceVisible('right'),
        topFaceVisible: isFaceVisible('top'),
        bottomFaceVisible: isFaceVisible('bottom'),
        tint: '255;255;255',
        isCastingShadow: true,
        isReceivingShadow: true,
        materialType: 'StandardWithoutMetalness',
      },
    };
  };

  /** @param {string} resourceName */
  const makeFaceResourceNames = (resourceName) => ({
    front: resourceName,
    back: resourceName,
    left: resourceName,
    right: resourceName,
    top: resourceName,
    bottom: resourceName,
  });

  /** @type {Array<gdjs.RuntimeGame>} */
  let runtimeGames = [];
  afterEach(() => {
    for (const runtimeGame of runtimeGames) runtimeGame.dispose(true);
    runtimeGames = [];
  });

  const makeScene = () => {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    // The textures of the faces are created with the renderer of the game.
    runtimeGame
      .getRenderer()
      .createStandardCanvas(document.createElement('div'));
    runtimeGames.push(runtimeGame);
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
   * @param {gdjs.Cube3DRuntimeObject} object
   * @returns {THREE.Mesh}
   */
  const getMesh = (object) =>
    /** @type {THREE.Mesh} */ (object.get3DRendererObject());

  /**
   * @param {gdjs.Cube3DRuntimeObject} object
   * @returns {Array<Array<string>>} the triangles drawn with each material,
   * each triangle being written as its 3 vertices (as Three.js draws them).
   */
  const getTrianglesByMaterial = (object) => {
    const mesh = getMesh(object);
    const { index, groups } = mesh.geometry;
    if (!index) throw new Error('The box has no index.');
    if (!Array.isArray(mesh.material))
      throw new Error('The box has a single material.');
    /** @type {Array<Array<string>>} */
    const trianglesByMaterial = mesh.material.map(() => []);
    for (const group of groups) {
      for (let i = group.start; i < group.start + group.count; i += 3) {
        // The material of a face is found by comparing materials, as a group
        // draws all the faces having the same material.
        mesh.material.forEach((material, materialIndex) => {
          if (
            material === mesh.material[group.materialIndex || 0] &&
            Math.floor(index.getX(i) / 4) === materialIndex
          ) {
            trianglesByMaterial[materialIndex].push(
              [index.getX(i), index.getX(i + 1), index.getX(i + 2)].join(',')
            );
          }
        });
      }
    }
    return trianglesByMaterial;
  };

  /**
   * @param {gdjs.Cube3DRuntimeObject} object
   */
  const expectToDrawEveryFaceOnceWithItsMaterial = (object) => {
    const expectedIndex = new THREE.BoxGeometry(1, 1, 1).index;
    if (!expectedIndex) throw new Error('A box geometry has no index.');
    const expectedTrianglesByMaterial = [0, 1, 2, 3, 4, 5].map(
      (materialIndex) =>
        [0, 3].map((offset) =>
          [0, 1, 2]
            .map((i) => expectedIndex.getX(materialIndex * 6 + offset + i))
            .join(',')
        )
    );
    expect(getTrianglesByMaterial(object)).to.eql(expectedTrianglesByMaterial);

    // Every index is drawn by exactly one group.
    const { groups } = getMesh(object).geometry;
    let nextStart = 0;
    for (const group of groups) {
      expect(group.start).to.be(nextStart);
      nextStart += group.count;
    }
    expect(nextStart).to.be(36);
  };

  /** @param {gdjs.Cube3DRuntimeObject} object */
  const getGroupsCount = (object) => getMesh(object).geometry.groups.length;

  it('draws the faces having the same material together', () => {
    const runtimeScene = makeScene();
    const object = new gdjs.Cube3DRuntimeObject(
      runtimeScene,
      makeCubeObjectData(makeFaceResourceNames('wall'))
    );
    expect(getGroupsCount(object)).to.be(1);
    expectToDrawEveryFaceOnceWithItsMaterial(object);
    expect(getMesh(object).material).to.have.length(6);

    object.setFaceResourceName('top', 'roof');
    expect(getGroupsCount(object)).to.be(2);
    expectToDrawEveryFaceOnceWithItsMaterial(object);

    object.setFaceResourceName('left', 'roof');
    expect(getGroupsCount(object)).to.be(2);
    expectToDrawEveryFaceOnceWithItsMaterial(object);

    object.setFaceResourceName('left', 'door');
    expect(getGroupsCount(object)).to.be(3);
    expectToDrawEveryFaceOnceWithItsMaterial(object);

    for (const faceName of faceNames) {
      object.setFaceResourceName(faceName, 'wall');
    }
    expect(getGroupsCount(object)).to.be(1);
    expectToDrawEveryFaceOnceWithItsMaterial(object);
  });

  it('draws each face of a different material separately', () => {
    const object = new gdjs.Cube3DRuntimeObject(
      makeScene(),
      makeCubeObjectData({
        front: 'front',
        back: 'back',
        left: 'left',
        right: 'right',
        top: 'top',
        bottom: 'bottom',
      })
    );
    expect(getGroupsCount(object)).to.be(6);
    expectToDrawEveryFaceOnceWithItsMaterial(object);
  });

  it('draws the hidden faces together', () => {
    const object = new gdjs.Cube3DRuntimeObject(
      makeScene(),
      makeCubeObjectData(makeFaceResourceNames('wall'), {
        hiddenFaceNames: ['top', 'left'],
      })
    );
    expect(getGroupsCount(object)).to.be(2);
    expectToDrawEveryFaceOnceWithItsMaterial(object);

    object.setFaceVisibility('front', false);
    expect(getGroupsCount(object)).to.be(2);
    expectToDrawEveryFaceOnceWithItsMaterial(object);

    for (const faceName of faceNames) {
      object.setFaceVisibility(faceName, false);
    }
    expect(getGroupsCount(object)).to.be(1);
    expectToDrawEveryFaceOnceWithItsMaterial(object);

    for (const faceName of faceNames) {
      object.setFaceVisibility(faceName, true);
    }
    expect(getGroupsCount(object)).to.be(1);
    expectToDrawEveryFaceOnceWithItsMaterial(object);
  });

  it('draws the faces with a transparent texture separately, in the same order', () => {
    const object = new gdjs.Cube3DRuntimeObject(
      makeScene(),
      makeCubeObjectData(makeFaceResourceNames('window'), {
        enableTextureTransparency: true,
        hiddenFaceNames: ['top', 'bottom'],
      })
    );
    // The faces are blended with what is behind them: the order in which they
    // are drawn must not change.
    const { groups } = getMesh(object).geometry;
    expect(groups.map((group) => group.count)).to.eql([6, 6, 12, 6, 6]);
    expect(groups.map((group) => group.materialIndex)).to.eql([0, 1, 2, 4, 5]);
    expectToDrawEveryFaceOnceWithItsMaterial(object);
  });

  it('can be hit by a raycast on any face', () => {
    const object = new gdjs.Cube3DRuntimeObject(
      makeScene(),
      makeCubeObjectData({
        front: 'wall',
        back: 'wall',
        left: 'door',
        right: 'wall',
        top: 'roof',
        bottom: 'roof',
      })
    );
    const mesh = getMesh(object);
    mesh.updateMatrixWorld(true);
    const center = new THREE.Box3()
      .setFromObject(mesh)
      .getCenter(new THREE.Vector3());
    const raycaster = new THREE.Raycaster();
    for (const direction of [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1),
    ]) {
      // Away from the center of the face, which is on the edge shared by its
      // two triangles.
      const origin = center
        .clone()
        .add(new THREE.Vector3(3, 5, 7))
        .addScaledVector(direction, -1000);
      raycaster.set(origin, direction);
      const intersections = raycaster.intersectObject(mesh);
      expect(intersections).to.have.length(1);
      const { face } = intersections[0];
      if (!face) throw new Error('No face was hit.');
      // The face hit is the one facing the ray, and it has its own material.
      expect(face.normal.dot(direction)).to.be(-1);
      const hitMaterialIndex = Math.floor(face.a / 4);
      expect(mesh.material[face.materialIndex]).to.be(
        mesh.material[hitMaterialIndex]
      );
    }
  });
});
