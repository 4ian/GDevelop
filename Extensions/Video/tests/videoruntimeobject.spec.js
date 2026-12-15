// @ts-check

describe('gdjs.VideoRuntimeObject', () => {
  const makeVideoRuntimeObject = () => {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
    runtimeScene.addLayer({
      name: '',
      visibility: true,
      effects: [],
      cameras: [],
      ambientLightColorR: 0,
      ambientLightColorG: 0,
      ambientLightColorB: 0,
      isLightingLayer: false,
      followBaseLayerCamera: true,
    });

    const object = new gdjs.VideoRuntimeObject(runtimeScene, {
      name: 'MyVideo',
      type: 'Video::VideoObject',
      variables: [],
      behaviors: [],
      effects: [],
      content: {
        opacity: 255,
        loop: false,
        volume: 100,
        videoResource: '',
      },
    });
    runtimeScene.addObject(object);
    return object;
  };

  it('can be resized', () => {
    const object = makeVideoRuntimeObject();

    object.setSize(320, 180);
    expect(object.getWidth()).to.be(320);
    expect(object.getHeight()).to.be(180);
  });

  it('can be resized by the Resizable capability', () => {
    const object = makeVideoRuntimeObject();
    const resizableBehavior = new gdjs.ResizableBehavior(
      object.getInstanceContainer(),
      { name: 'Resizable', type: 'ResizableCapability::ResizableBehavior' },
      object
    );

    resizableBehavior.setSize(640, 360);
    expect(object.getWidth()).to.be(640);
    expect(object.getHeight()).to.be(360);

    resizableBehavior.setWidth(100);
    expect(resizableBehavior.getWidth()).to.be(100);
    expect(resizableBehavior.getHeight()).to.be(360);
  });
});
