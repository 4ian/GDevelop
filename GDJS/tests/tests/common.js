/**
 * Common tests for gdjs game engine.
 * See README.md for more information.
 */
describe('gdjs', function() {
	it('should define gdjs', function() {
		expect(gdjs).to.be.ok();
	});

	it('should allow to register scene callbacks (and unregister them)', () => {
		const fakeCb = () => {};
		const fakeCb2 = () => {};
		gdjs.registerFirstRuntimeSceneLoadedCallback(fakeCb);
		gdjs.registerRuntimeScenePreEventsCallback(fakeCb2);

		expect(gdjs.callbacksFirstRuntimeSceneLoaded).to.contain(fakeCb);
		expect(gdjs.callbacksRuntimeScenePreEvents).to.contain(fakeCb2);

		gdjs._unregisterCallback(fakeCb);
		expect(gdjs.callbacksFirstRuntimeSceneLoaded).not.to.contain(fakeCb);

		gdjs._unregisterCallback(fakeCb2);
		expect(gdjs.callbacksRuntimeScenePreEvents).not.to.contain(fakeCb2);
	});
});

describe('gdjs.evtTools.object.twoListsTest', function() {
	it('should properly pick objects', function(){
		var map1 = new Hashtable();
		var map2 = new Hashtable();

		const runtimeGame = gdjs.getPixiRuntimeGame();
		var runtimeScene = new gdjs.RuntimeScene(runtimeGame);
		var obj1A = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj1B = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj1C = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj2A = new gdjs.RuntimeObject(runtimeScene, {name: "obj2", type: "", behaviors: [], effects: []});
		var obj2B = new gdjs.RuntimeObject(runtimeScene, {name: "obj2", type: "", behaviors: [], effects: []});
		var obj2C = new gdjs.RuntimeObject(runtimeScene, {name: "obj2", type: "", behaviors: [], effects: []});

		var list1 = [obj1A, obj1B, obj1C];
		var list2 = [obj2A, obj2B, obj2C];
		map1.put("obj1", list1);
		map2.put("obj2", list2);

		expect(gdjs.evtTools.object.twoListsTest(function() {return true;}, map1, map2, false)).to.be.ok();
		expect(gdjs.evtTools.object.twoListsTest(function() {return false;}, map1, map2, true)).to.be.ok();
		expect(gdjs.evtTools.object.twoListsTest(function(obj1, obj2, value) {return value;}, map1, map2, false, true)).to.be.ok();
		expect(list1).to.have.length(3);
		expect(list2).to.have.length(3);

		expect(gdjs.evtTools.object.twoListsTest(function(obj1, obj2) {return obj1 === obj1B && obj2 === obj2C;}, map1, map2, true)).to.be.ok();
		expect(list1).to.have.length(2); //obj1B should have been filtered out.
		expect(list2).to.have.length(3); //but not obj2C

		expect(gdjs.evtTools.object.twoListsTest(function(obj1, obj2) {return obj1 === obj1A && obj2 === obj2C;}, map1, map2, false)).to.be.ok();
		expect(list1).to.have.length(1); //All objects but obj1A and obj2C
		expect(list2).to.have.length(1); //should have been filtered out
		expect(list1[0]).to.be(obj1A);
		expect(list2[0]).to.be(obj2C);
	});
});

describe('gdjs.evtTools.object.pickObjectsIf', function() {
	it('should properly pick objects', function(){
		var map1 = new Hashtable();

		const runtimeGame = gdjs.getPixiRuntimeGame();
		var runtimeScene = new gdjs.RuntimeScene(runtimeGame);
		var obj1A = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj1B = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj1C = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});

		var list1 = [obj1A, obj1B, obj1C];
		map1.put("obj1", list1);

		expect(gdjs.evtTools.object.pickObjectsIf(function() {return true;}, map1, false)).to.be.ok();
		expect(gdjs.evtTools.object.pickObjectsIf(function() {return false;}, map1, true)).to.be.ok();
		expect(gdjs.evtTools.object.pickObjectsIf(function(obj, value) {return value;}, map1, false, true)).to.be.ok();
		expect(list1).to.have.length(3);

		expect(gdjs.evtTools.object.pickObjectsIf(function(obj) {return obj == obj1A || obj == obj1C;}, map1, false)).to.be.ok();
		expect(list1).to.have.length(2);

		expect(gdjs.evtTools.object.pickObjectsIf(function(obj) {return obj == obj1C;}, map1, true)).to.be.ok();
		expect(list1).to.have.length(1);
		expect(list1[0]).to.be(obj1A);
	});
});

describe('gdjs.evtTools.object.pickRandomObject', function() {
	it('should pick only one object', function(){
		const runtimeGame = gdjs.getPixiRuntimeGame();
		var runtimeScene = new gdjs.RuntimeScene(runtimeGame);
		var obj1A = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj1B = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj1C = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj2A = new gdjs.RuntimeObject(runtimeScene, {name: "obj2", type: "", behaviors: [], effects: []});
		var obj2B = new gdjs.RuntimeObject(runtimeScene, {name: "obj2", type: "", behaviors: [], effects: []});

		var map1 = new Hashtable();
		var list1 = [obj1A, obj1B, obj1C];
		map1.put("obj1", list1);

		expect(gdjs.evtTools.object.pickRandomObject(runtimeScene, map1)).to.be.ok();
		expect(list1).to.have.length(1);
		expect(gdjs.evtTools.object.pickRandomObject(runtimeScene, map1)).to.be.ok();
		expect(list1).to.have.length(1);

		list1.length = 0;
		expect(gdjs.evtTools.object.pickRandomObject(runtimeScene, map1)).to.not.be.ok();

		var map2 = new Hashtable();
		map2.put("obj1", [obj1A, obj1B, obj1C]);
		map2.put("obj2", [obj2A, obj2B]);
		expect(gdjs.evtTools.object.pickRandomObject(runtimeScene, map2)).to.be.ok();
		expect(map2.get("obj1").length + map2.get("obj2").length).to.be(1);
	});
});


describe('gdjs.evtTools.object.pickOnly', function() {
	it('picks only the object passed as parameter', function(){
		const runtimeGame = gdjs.getPixiRuntimeGame();
		var runtimeScene = new gdjs.RuntimeScene(runtimeGame);
		var obj1A = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj1B = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj1C = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
		var obj2A = new gdjs.RuntimeObject(runtimeScene, {name: "obj2", type: "", behaviors: [], effects: []});
		var obj2B = new gdjs.RuntimeObject(runtimeScene, {name: "obj2", type: "", behaviors: [], effects: []});

		var map1 = new Hashtable();
		map1.put("obj1", [obj1A, obj1B, obj1C]);

		gdjs.evtTools.object.pickOnly(map1, obj1B);
		expect(map1.get("obj1")).to.have.length(1);
		expect(map1.get("obj1")[0]).to.be(obj1B);

		var map2 = new Hashtable();
		map2.put("obj1", [obj1A, obj1B, obj1C]);
		map2.put("obj2", [obj2A, obj2B]);

		gdjs.evtTools.object.pickOnly(map2, obj2A);
		expect(map2.get("obj1")).to.have.length(0);
		expect(map2.get("obj2")).to.have.length(1);
		expect(map2.get("obj2")[0]).to.be(obj2A);

		var map3 = new Hashtable();
		map3.put("obj1", [obj1A, obj1B, obj1C]);
		map3.put("obj2", [obj2A, obj2B]);

		gdjs.evtTools.object.pickOnly(map3, null);
		expect(map3.get("obj1")).to.have.length(0);
		expect(map3.get("obj2")).to.have.length(0);
	});
});

describe('gdjs.evtTools.object.pickNearestObject', function() {
	var map1 = new Hashtable();

	const runtimeGame = gdjs.getPixiRuntimeGame();
	var runtimeScene = new gdjs.RuntimeScene(runtimeGame);
	var obj1A = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
	var obj1B = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
	var obj1C = new gdjs.RuntimeObject(runtimeScene, {name: "obj1", type: "", behaviors: [], effects: []});
	obj1A.setPosition(50, 50);
	obj1B.setPosition(160, 160);
	obj1C.setPosition(100, 300);

	it('should pick nearest object', function(){
		var list1 = [obj1A, obj1B, obj1C];
		map1.put("obj1", list1);

		expect(gdjs.evtTools.object.pickNearestObject(map1, 100, 90, false)).to.be(true);
		expect(list1).to.have.length(1);
		expect(list1[0]).to.be(obj1A);
	});

	it('should pick furthest object when inverted', function(){
		var list1 = [obj1A, obj1B, obj1C];
		map1.put("obj1", list1);

		expect(gdjs.evtTools.object.pickNearestObject(map1, 100, 90, true)).to.be(true);
		expect(list1).to.have.length(1);
		expect(list1[0]).to.be(obj1C);
	});
});

describe('gdjs.OnceTriggers', function () {
	it('triggers once per consecutive sequence and survives JSON network sync', function () {
		const triggers = new gdjs.OnceTriggers();

		// Idle frame should be a safe no-op.
		triggers.startNewFrame();
		expect(triggers.triggerOnce(1)).to.be(true);
		// Second call in same frame still sees last frame empty.
		expect(triggers.triggerOnce(1)).to.be(true);

		// Next frame: trigger 1 was active last frame -> false.
		triggers.startNewFrame();
		expect(triggers.triggerOnce(1)).to.be(false);
		expect(triggers.triggerOnce(2)).to.be(true);

		// JSON roundtrip (keys become strings in JSON).
		const serialized = JSON.parse(JSON.stringify(triggers.getNetworkSyncData()));
		const restored = new gdjs.OnceTriggers();
		restored.updateNetworkSyncData(serialized);
		restored.startNewFrame();
		expect(restored.triggerOnce(1)).to.be(false);
		expect(restored.triggerOnce(2)).to.be(false);
		expect(restored.triggerOnce(3)).to.be(true);

		// Idle frame clears previous triggers so trigger 1 can fire again.
		restored.startNewFrame();
		restored.startNewFrame();
		expect(restored.triggerOnce(1)).to.be(true);
	});

	it('handles null/undefined sync data, snapshot isolation, and ignores false or non-numeric sync keys', function () {
		const triggers = new gdjs.OnceTriggers();
		triggers.triggerOnce(10);
		const snapshot = triggers.getNetworkSyncData();

		// Mutating triggers afterwards must not mutate the previously captured snapshot.
		triggers.startNewFrame();
		triggers.triggerOnce(20);
		expect(snapshot.onceTriggers).to.eql({ 10: true });
		expect(snapshot.lastFrameOnceTriggers).to.eql({});

		// Null/undefined sync data clears active and previous triggers.
		triggers.updateNetworkSyncData(null);
		expect(triggers.triggerOnce(10)).to.be(true);
		triggers.startNewFrame();
		triggers.updateNetworkSyncData(undefined);
		expect(triggers.triggerOnce(10)).to.be(true);

		// False values and whitespace/non-numeric keys in sync data must be ignored.
		triggers.updateNetworkSyncData({
			onceTriggers: { 0: false, 5: true, ' ': true, invalid: true },
			lastFrameOnceTriggers: { 0: false, 7: true, ' ': true },
		});
		expect(triggers.triggerOnce(0)).to.be(true);
		expect(triggers.triggerOnce(7)).to.be(false);
		triggers.startNewFrame();
		expect(triggers.triggerOnce(5)).to.be(false);
		expect(triggers.triggerOnce(0)).to.be(false);
	});
});

describe('Hashtable', function () {
	it('clears cleanly and supports null-prototype backing objects', function () {
		const map = new Hashtable();
		const emptyItemsRef = map.items;
		map.clear();
		expect(map.items).to.be(emptyItemsRef);
		expect(map.firstKey()).to.be(null);
		map.put('a', 1);
		map.put('b', 2);
		expect(map.containsKey('a')).to.be(true);
		map.clear();
		expect(map.containsKey('a')).to.be(false);
		expect(map.firstKey()).to.be(null);

		const keys = [];
		const values = [];
		map.keys(keys);
		map.values(values);
		expect(keys).to.eql([]);
		expect(values).to.eql([]);

		map.put('c', 3);
		expect(map.get('c')).to.be(3);

		// Repeated put/clear cycles stay consistent.
		for (let i = 0; i < 5; ++i) {
			map.clear();
			expect(map.firstKey()).to.be(null);
			map.put('k' + i, i);
			expect(map.containsKey('k' + i)).to.be(true);
			expect(map.get('k' + i)).to.be(i);
		}

		const nullProto = Object.create(null);
		nullProto.x = 42;
		const nullProtoMap = Hashtable.newFrom(nullProto);
		expect(nullProtoMap.containsKey('x')).to.be(true);
		expect(nullProtoMap.firstKey()).to.be('x');
		nullProtoMap.keys(keys);
		nullProtoMap.values(values);
		expect(keys).to.eql(['x']);
		expect(values).to.eql([42]);
		nullProtoMap.clear();
		expect(nullProtoMap.containsKey('x')).to.be(false);
		nullProtoMap.put('y', 99);
		expect(nullProtoMap.get('y')).to.be(99);
	});
});

describe('gdjs.copyArray', function () {
	it('copies 0, 1, and multiple elements and adjusts length', function () {
		const dst = [1, 2, 3];
		gdjs.copyArray([], dst);
		expect(dst).to.eql([]);

		gdjs.copyArray(['only'], dst);
		expect(dst).to.eql(['only']);

		gdjs.copyArray(['a', 'b', 'c'], dst);
		expect(dst).to.eql(['a', 'b', 'c']);

		gdjs.copyArray(['x', 'y'], dst);
		expect(dst).to.eql(['x', 'y']);

		// Aliasing (src === dst) for 0, 1, and multiple elements.
		const empty = [];
		gdjs.copyArray(empty, empty);
		expect(empty).to.eql([]);

		const single = ['solo'];
		gdjs.copyArray(single, single);
		expect(single).to.eql(['solo']);

		const multi = [10, 20, 30];
		gdjs.copyArray(multi, multi);
		expect(multi).to.eql([10, 20, 30]);
	});
});
