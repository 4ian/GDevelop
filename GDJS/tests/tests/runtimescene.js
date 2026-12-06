// @ts-check
/**
 * Test for gdjs.RuntimeScene
 */

describe('gdjs.RuntimeScene integration tests', function () {
  describe('Object and behavior lifecycles (using TestObject and TestBehavior)', function () {
    it('should properly create and destroy object, including the behaviors', function () {
      const runtimeGame = gdjs.getPixiRuntimeGame();
      const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
      runtimeScene.loadFromScene({sceneData: {
        layers: [
          {
            name: '',
            visibility: true,
            cameras: [],
            effects: [],
            ambientLightColorR: 127,
            ambientLightColorB: 127,
            ambientLightColorG: 127,
            isLightingLayer: false,
            followBaseLayerCamera: false,
          },
        ],
        variables: [],
        r: 0,
        v: 0,
        b: 0,
        mangledName: 'Scene1',
        name: 'Scene1',
        stopSoundsOnStartup: false,
        title: '',
            renderer3DWorldScale: 100,
        behaviorsSharedData: [],
        objects: [
          {
            type: 'TestObject::TestObject',
            name: 'Object1',
            behaviors: [
              {
                type: 'TestBehavior::TestBehavior',
                name: 'SomeBehavior',
              },
            ],
            variables: [],
            effects: [],
          },
        ],
        objectsGroups: [],
        instances: [],
        usedResources: [],
        uiSettings: {
          grid: false,
          gridType: 'rectangular',
          gridWidth: 10,
          gridHeight: 10,
          gridDepth: 10,
          gridOffsetX: 0,
          gridOffsetY: 0,
          gridOffsetZ: 0,
          gridColor: 0,
          gridAlpha: 1,
          snap: false,
        windowMask: false,
        }
      }, usedExtensionsWithVariablesData: []});

      const object = runtimeScene.createObject('Object1');
      if (!object) {
        throw new Error('object should have been created');
      }

      // Check that the behavior was properly created
      expect(object.getVariables().get('lastState').getAsString()).to.eql(
        'created'
      );

      // Check that the behaviors are properly destroyed
      runtimeScene.markObjectForDeletion(object);
      expect(object.getVariables().get('lastState').getAsString()).to.eql(
        'onDestroy'
      );

      const object2 = runtimeScene.createObject('Object1');
      if (!object2) {
        throw new Error('object should have been created');
      }

      // Check that the behaviors are properly destroyed
      runtimeScene.unloadScene();
      expect(object2.getVariables().get('lastState').getAsString()).to.eql(
        'onDestroy'
      );
    });
  });

  describe('Layers (using a Sprite object)', function () {
    it('should handle objects on layers', () => {
      const runtimeGame = gdjs.getPixiRuntimeGame();
      const runtimeScene = new gdjs.RuntimeScene(runtimeGame);
      runtimeScene.loadFromScene({sceneData: {
        layers: [
          {
            name: '',
            visibility: true,
            cameras: [],
            effects: [],
            ambientLightColorR: 127,
            ambientLightColorB: 127,
            ambientLightColorG: 127,
            isLightingLayer: false,
            followBaseLayerCamera: false,
          },
          {
            name: 'MyLayer',
            visibility: true,
            cameras: [],
            effects: [],
            ambientLightColorR: 127,
            ambientLightColorB: 127,
            ambientLightColorG: 127,
            isLightingLayer: false,
            followBaseLayerCamera: false,
          },
        ],
        variables: [],
        r: 0,
        v: 0,
        b: 0,
        mangledName: 'Scene1',
        name: 'Scene1',
        stopSoundsOnStartup: false,
        title: '',
        behaviorsSharedData: [],
        objects: [
          {
            type: 'Sprite',
            name: 'MyObject',
            behaviors: [],
            effects: [],
            // @ts-expect-error ts-migrate(2322) FIXME: Type '{ type: string; name: string; behaviors: nev... Remove this comment to see the full error message
            animations: [],
            updateIfNotVisible: false,
          },
        ],
        instances: [],
      }, usedExtensionsWithVariablesData: []});

      expect(runtimeScene.hasLayer('')).to.be(true);
      expect(runtimeScene.hasLayer('MyLayer')).to.be(true);
      expect(runtimeScene.hasLayer('MyOtherLayer')).to.be(false);

      const object1 = runtimeScene.createObject('MyObject');
      const object2 = runtimeScene.createObject('MyObject');
      const object3 = runtimeScene.createObject('MyObject');
      if (!object1 || !object2 || !object3) {
        throw new Error('object should have been created');
      }
      object2.setLayer('MyLayer');

      runtimeScene.addLayer({
        name: 'MyOtherLayer',
        visibility: true,
        cameras: [],
        effects: [],
        isLightingLayer: false,
        followBaseLayerCamera: false,
        ambientLightColorR: 128,
        ambientLightColorG: 128,
        ambientLightColorB: 128,
      });
      expect(runtimeScene.hasLayer('')).to.be(true);
      expect(runtimeScene.hasLayer('MyLayer')).to.be(true);
      expect(runtimeScene.hasLayer('MyOtherLayer')).to.be(true);

      object3.setLayer('MyOtherLayer');
      expect(object1.getLayer()).to.be('');
      expect(object2.getLayer()).to.be('MyLayer');
      expect(object3.getLayer()).to.be('MyOtherLayer');

      runtimeScene.removeLayer('MyLayer');

      expect(object1.getLayer()).to.be('');
      expect(object2.getLayer()).to.be('');
      expect(object3.getLayer()).to.be('MyOtherLayer');
      expect(runtimeScene.hasLayer('')).to.be(true);
      expect(runtimeScene.hasLayer('MyLayer')).to.be(false);
      expect(runtimeScene.hasLayer('MyOtherLayer')).to.be(true);
    });

    it('invalidates layer and elapsed time caches on addLayer, setLayer, and setTimeScale', () => {
      const runtimeGame = gdjs.getPixiRuntimeGame();
      const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
      runtimeScene.loadFromScene({
        sceneData: {
          layers: [
            {
              name: '',
              visibility: true,
              cameras: [],
              effects: [],
              ambientLightColorR: 127,
              ambientLightColorB: 127,
              ambientLightColorG: 127,
              isLightingLayer: false,
              followBaseLayerCamera: false,
            },
          ],
          variables: [],
          r: 0,
          v: 0,
          b: 0,
          mangledName: 'Scene1',
          name: 'Scene1',
          stopSoundsOnStartup: false,
          title: '',
          renderer3DWorldScale: 100,
          behaviorsSharedData: [],
          objects: [
            {
              type: 'Sprite',
              name: 'MyObject',
              behaviors: [],
              effects: [],
              // @ts-expect-error ts-migrate(2322)
              animations: [],
              updateIfNotVisible: false,
            },
          ],
          instances: [],
        },
        usedExtensionsWithVariablesData: [],
      });

      let currentStepMs = 1000 / 60;
      runtimeScene._timeManager.getElapsedTime = () => currentStepMs;

      const obj = runtimeScene.createObject('MyObject');
      if (!obj) {
        throw new Error('object should have been created');
      }
      // Assign to a layer before it exists (falls back to base layer).
      obj.setLayer('LateLayer');
      runtimeScene.renderAndStep(currentStepMs);
      expect(obj.getElapsedTime()).to.be(currentStepMs);

      // Adding the layer later must invalidate the object's cached layer.
      runtimeScene.addLayer({
        name: 'LateLayer',
        visibility: true,
        cameras: [],
        effects: [],
        isLightingLayer: false,
        followBaseLayerCamera: false,
        ambientLightColorR: 128,
        ambientLightColorG: 128,
        ambientLightColorB: 128,
      });
      const lateLayer = runtimeScene.getLayer('LateLayer');
      lateLayer.setTimeScale(0.5);

      runtimeScene.renderAndStep(currentStepMs);
      expect(obj.getElapsedTime()).to.be(currentStepMs * 0.5);

      // Changing time scale mid-frame is reflected immediately.
      lateLayer.setTimeScale(2);
      expect(obj.getElapsedTime()).to.be(currentStepMs * 2);
      expect(lateLayer.getElapsedTime()).to.be(currentStepMs * 2);
      // @ts-expect-error Verify JS callers passing null still fall back to the layer's container.
      expect(lateLayer.getElapsedTime(null)).to.be(currentStepMs * 2);

      // Switching back to base layer updates elapsed time immediately.
      obj.setLayer('');
      expect(obj.getElapsedTime()).to.be(currentStepMs);

      // Unloading and reloading the scene must reset cached frame elapsed time before renderAndStep.
      runtimeScene.unloadScene();
      currentStepMs = 33;
      runtimeScene.loadFromScene({
        sceneData: {
          layers: [
            {
              name: '',
              visibility: true,
              cameras: [],
              effects: [],
              ambientLightColorR: 127,
              ambientLightColorB: 127,
              ambientLightColorG: 127,
              isLightingLayer: false,
              followBaseLayerCamera: false,
            },
          ],
          variables: [],
          r: 0,
          v: 0,
          b: 0,
          mangledName: 'Scene1',
          name: 'Scene1',
          stopSoundsOnStartup: false,
          title: '',
          renderer3DWorldScale: 100,
          behaviorsSharedData: [],
          objects: [
            {
              type: 'Sprite',
              name: 'MyObject',
              behaviors: [],
              effects: [],
              // @ts-expect-error ts-migrate(2322)
              animations: [],
              updateIfNotVisible: false,
            },
          ],
          instances: [],
        },
        usedExtensionsWithVariablesData: [],
      });
      const reloadedObj = runtimeScene.createObject('MyObject');
      if (!reloadedObj) {
        throw new Error('reloaded object should have been created');
      }
      expect(reloadedObj.getElapsedTime()).to.be(33);
      expect(runtimeScene.getLayer('').getElapsedTime()).to.be(33);
    });

    it('invalidates cached elapsed time on network sync and loadFromScene, and object layer on direct mutation/reinitialize/removeLayer', () => {
      const runtimeGame = gdjs.getPixiRuntimeGame();
      const runtimeScene = new gdjs.TestRuntimeScene(runtimeGame);
      const makeLayerData = (name) => ({
        name,
        visibility: true,
        cameras: [],
        effects: [],
        ambientLightColorR: 127,
        ambientLightColorB: 127,
        ambientLightColorG: 127,
        isLightingLayer: false,
        followBaseLayerCamera: false,
      });
      runtimeScene.addLayer(makeLayerData(''));
      runtimeScene.addLayer(makeLayerData('FastLayer'));
      runtimeScene.getLayer('FastLayer').setTimeScale(3);

      const objData = {
        name: 'Obj',
        type: '',
        variables: [],
        behaviors: [],
        effects: [],
      };
      const obj = new gdjs.TestRuntimeObject(runtimeScene, objData);
      runtimeScene.addObject(obj);
      obj.setLayer('FastLayer');
      runtimeScene.renderAndStep(10);
      expect(obj.getElapsedTime()).to.be(30);

      // Direct mutation of `obj.layer`, reinitialize, and removeLayer invalidate cached layer.
      obj.layer = '';
      expect(obj.getElapsedTime()).to.be(10);
      obj.layer = 'FastLayer';
      expect(obj.getElapsedTime()).to.be(30);
      obj.reinitialize(objData);
      expect(obj.getElapsedTime()).to.be(10);
      obj.setLayer('FastLayer');
      runtimeScene.removeLayer('FastLayer');
      expect(obj.getLayer()).to.be('');
      expect(obj.getElapsedTime()).to.be(10);

      // Network time sync mid-frame invalidates cached elapsed time immediately.
      runtimeScene.updateFromNetworkSyncData(
        {
          id: runtimeScene.getOrCreateNetworkId(),
          time: {
            elapsedTime: 42,
            timeScale: 1,
            timeFromStart: 42,
            firstFrame: false,
            timers: new Hashtable(),
            firstUpdateDone: true,
          },
        },
        {}
      );
      expect(obj.getElapsedTime()).to.be(42);
      expect(runtimeScene.getLayer('').getElapsedTime()).to.be(42);

      // loadFromScene (when _isLoaded === false) resets timeManager to 0 and invalidates cache.
      runtimeScene.renderAndStep(20);
      expect(obj.getElapsedTime()).to.be(20);
      runtimeScene.loadFromScene({
        sceneData: {
          layers: [makeLayerData('')],
          variables: [],
          r: 0,
          v: 0,
          b: 0,
          mangledName: 'Scene1',
          name: 'Scene1',
          stopSoundsOnStartup: false,
          title: '',
          renderer3DWorldScale: 100,
          behaviorsSharedData: [],
          objects: [
            {
              type: 'Sprite',
              name: 'MyObject',
              behaviors: [],
              effects: [],
              // @ts-expect-error ts-migrate(2322)
              animations: [],
              updateIfNotVisible: false,
            },
          ],
          instances: [],
        },
        usedExtensionsWithVariablesData: [],
      });
      const loadedObj = runtimeScene.createObject('MyObject');
      if (!loadedObj) {
        throw new Error('loaded object should have been created');
      }
      expect(runtimeScene.getLayer('').getElapsedTime()).to.be(0);
      expect(loadedObj.getElapsedTime()).to.be(0);
    });
  });
});
