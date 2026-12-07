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
   * @returns {gdjs.RuntimeScene} A scene where the only model is a box that is
   * away from the model origin.
   */
  const makeSceneWithModel = () => {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const model = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(2, 4, 6),
      new THREE.MeshBasicMaterial()
    );
    box.position.set(2, 3, 5);
    model.add(box);
    // @ts-ignore - only the scene and the animations are used.
    runtimeGame.getModel3DManager().getModel = () => ({
      scene: model,
      animations: [],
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
});
