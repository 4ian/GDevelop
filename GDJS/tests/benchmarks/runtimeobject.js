describe('gdjs.RuntimeObject', function() {
    const runtimeGame = gdjs.getPixiRuntimeGame();
    const runtimeScene = new gdjs.RuntimeScene(runtimeGame);

	it('benchmark getAABB of rotated vs non rotated objects', function(){
    this.timeout(20000);
		var object = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		object.getWidth = function() { return 10; };
		object.getHeight = function() { return 20; };
		object.setPosition(15, 20);

        const benchmarkSuite = makeBenchmarkSuite({
            benchmarksCount: 60,
            iterationsCount: 180000,
        });
        benchmarkSuite
          .add('getAABB of a non rotated, default center', (i) => {
            object.setX(i);
            object.getAABB();
          })
          .add('getAABB of a rotated, default center', (i) => {
            object.setX(i);
            object.getAABB();
          });

        console.log(benchmarkSuite.run());
	});

	it('benchmark getAABB of rotated vs non rotated objects, with non default center', function(){
    this.timeout(20000);
		var object = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		object.getWidth = function() { return 10; };
		object.getHeight = function() { return 20; };
		object.getCenterX = function() { return 0 };
		object.getCenterY = function() { return 0 };
		object.setPosition(15, 20);

        const benchmarkSuite = makeBenchmarkSuite({
            benchmarksCount: 60,
            iterationsCount: 180000,
        });
        benchmarkSuite
          .add('getAABB of a non rotated, non default center', (i) => {
            object.setAngle(0);
            object.setX(i);
            object.getAABB();
          })
          .add('getAABB of a rotated, non default center', (i) => {
            object.setAngle(90);
            object.setX(i);
            object.getAABB();
          });

        console.log(benchmarkSuite.run());
    });

    it('benchmark getElapsedTime, OnceTriggers, and Hashtable.clear', function () {
        this.timeout(20000);
        const benchScene = new gdjs.RuntimeScene(runtimeGame);
        benchScene.addLayer({
            name: '',
            visibility: true,
            cameras: [],
            effects: [],
            ambientLightColorR: 0,
            ambientLightColorG: 0,
            ambientLightColorB: 0,
            isLightingLayer: false,
            followBaseLayerCamera: false,
        });
        var object = new gdjs.RuntimeObject(benchScene, {name: "obj1", type: "", behaviors: [], effects: []});
        benchScene.addObject(object);
        benchScene.renderAndStep(16);
        var triggers = new gdjs.OnceTriggers();
        var map = new Hashtable();
        var activeMap = new Hashtable();
        var srcOne = [object];
        var dstOne = [object];

        const benchmarkSuite = makeBenchmarkSuite({
            benchmarksCount: 60,
            iterationsCount: 100000,
        });
        benchmarkSuite
          .add('RuntimeObject.getElapsedTime', () => {
            object.getElapsedTime();
          })
          .add('RuntimeScene.getLayer (base)', () => {
            benchScene.getLayer('');
          })
          .add('gdjs.copyArray (1 element)', () => {
            gdjs.copyArray(srcOne, dstOne);
          })
          .add('OnceTriggers.startNewFrame (idle)', () => {
            triggers.startNewFrame();
          })
          .add('OnceTriggers.startNewFrame (active)', (i) => {
            triggers.triggerOnce(i & 7);
            triggers.startNewFrame();
          })
          .add('Hashtable.clear (empty)', () => {
            map.clear();
          })
          .add('Hashtable.put/clear/get (active)', () => {
            activeMap.put('KeyA', true);
            activeMap.clear();
            activeMap.get('KeyA');
          });

        console.log(benchmarkSuite.run());
    });
});
