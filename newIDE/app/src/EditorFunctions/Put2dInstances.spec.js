// @flow
import { editorFunctions, type EditorFunctionGenericOutput } from './index';
import { makeFakeLaunchFunctionOptionsWithProject } from './TestHelpers';
import { PixiResourcesLoaderMock } from '../fixtures/TestPixiResourcesLoader';

const gd: libGDevelop = global.gd;

describe('put_2d_instances (modifications of existing instances)', () => {
  let project: gdProject;
  let testScene: gdLayout;

  beforeEach(() => {
    // $FlowFixMe[invalid-constructor]
    project = new gd.ProjectHelper.createNewGDJSProject();
    testScene = project.insertNewLayout('TestScene', 0);
    testScene.getObjects().insertNewObject(project, 'Sprite', 'Player', 0);
  });

  afterEach(() => {
    project.delete();
  });

  // Collect every instance of the scene with the attributes asserted on by the
  // tests. `id` is the 10-character prefix of the persistent uuid, as reported
  // by `describe_instances` and expected in `existing_instance_ids`.
  const getInstances = (
    scene: gdLayout
  ): Array<{|
    id: string,
    x: number,
    y: number,
    layer: string,
    zOrder: number,
  |}> => {
    const instances = [];
    const functor = new gd.InitialInstanceJSFunctor();
    // $FlowFixMe[cannot-write]
    functor.invoke = instancePtr => {
      const instance: gdInitialInstance = gd.wrapPointer(
        // $FlowFixMe[incompatible-type]
        instancePtr,
        gd.InitialInstance
      );
      instances.push({
        id: instance.getPersistentUuid().slice(0, 10),
        x: instance.getX(),
        y: instance.getY(),
        layer: instance.getLayer(),
        zOrder: instance.getZOrder(),
      });
    };
    // $FlowFixMe[incompatible-type]
    scene.getInitialInstances().iterateOverInstances(functor);
    functor.delete();
    return instances;
  };

  const putInstances = async (args: any) => {
    const result: EditorFunctionGenericOutput = await editorFunctions.put_2d_instances.launchFunction(
      {
        ...makeFakeLaunchFunctionOptionsWithProject(project),
        args: {
          scene_name: 'TestScene',
          object_name: 'Player',
          layer_name: '',
          ...args,
        },
      }
    );
    expect(result.success).toBe(true);
    return result;
  };

  const launchPutInstances = (
    args: any
  ): Promise<EditorFunctionGenericOutput> =>
    editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      toolsVersion: 'v25',
      args: { scope: { type: 'scene', scene_name: 'TestScene' }, ...args },
    });

  it('creates the layer of new instances when it does not exist, and says so', async () => {
    const result = await launchPutInstances({
      object_name: 'Player',
      layer_name: 'UI',
      brush_kind: 'point',
      brush_position: '10,20',
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain(
      'Layer "UI" did not exist in scene "TestScene": it was created, in front of the other layers.'
    );
    expect(testScene.getLayerAt(testScene.getLayersCount() - 1).getName()).toBe(
      'UI'
    );
    expect(getInstances(testScene).map(instance => instance.layer)).toEqual([
      'UI',
    ]);
  });

  it('uses the only layer written with another case instead of creating one', async () => {
    testScene.insertNewLayer('UI', testScene.getLayersCount());
    const layersCount = testScene.getLayersCount();

    const result = await launchPutInstances({
      object_name: 'Player',
      layer_name: 'ui',
      brush_kind: 'point',
      brush_position: '10,20',
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain('Layer "ui" does not exist: used "UI".');
    expect(testScene.getLayersCount()).toBe(layersCount);
    expect(getInstances(testScene)[0].layer).toBe('UI');
  });

  it('refuses a missing layer written almost like an existing one', async () => {
    testScene.insertNewLayer('Background', testScene.getLayersCount());
    const layersCount = testScene.getLayersCount();

    const result = await launchPutInstances({
      object_name: 'Player',
      layer_name: 'Backgroud',
      brush_kind: 'point',
      brush_position: '10,20',
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain(
      'Layer "Backgroud" does not exist in scene "TestScene" and was not created: its name is close to "Background".'
    );
    expect(testScene.getLayersCount()).toBe(layersCount);
    expect(getInstances(testScene)).toEqual([]);
  });

  it('refuses a missing layer written like several existing ones but for the case', async () => {
    testScene.insertNewLayer('UI', testScene.getLayersCount());
    testScene.insertNewLayer('ui', testScene.getLayersCount());
    const layersCount = testScene.getLayersCount();

    const result = await launchPutInstances({
      object_name: 'Player',
      layer_name: 'Ui',
      brush_kind: 'point',
      brush_position: '10,20',
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain('its name is close to "UI", "ui".');
    expect(testScene.getLayersCount()).toBe(layersCount);
    expect(getInstances(testScene)).toEqual([]);
  });

  it('creates a missing layer which resembles no existing one', async () => {
    testScene.insertNewLayer('Background', testScene.getLayersCount());
    testScene.insertNewLayer('GUI', testScene.getLayersCount());

    const result = await launchPutInstances({
      object_name: 'Player',
      layer_name: 'UI',
      brush_kind: 'point',
      brush_position: '10,20',
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain(
      'Layer "UI" did not exist in scene "TestScene": it was created, in front of the other layers.'
    );
    expect(getInstances(testScene).map(instance => instance.layer)).toEqual([
      'UI',
    ]);
  });

  it('does not create a layer for a call that places nothing', async () => {
    const layersCount = testScene.getLayersCount();

    const failed = await launchPutInstances({
      object_name: 'Missing',
      layer_name: 'UI',
      brush_kind: 'point',
      brush_position: '10,20',
    });
    const erased = await launchPutInstances({
      object_name: 'Player',
      layer_name: 'UI',
      brush_kind: 'erase',
    });

    expect(failed.success).toBe(false);
    expect(failed.message).toContain('Existing objects and groups: "Player".');
    expect(erased.success).toBe(false);
    expect(erased.message).toContain('Layer not found: UI');
    expect(testScene.getLayersCount()).toBe(layersCount);
  });

  it('fills the brush, the layer and a position given as an array when they can only mean one thing', async () => {
    const result = await launchPutInstances({
      object_name: 'player',
      brush_position: [10, 20],
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain(
      '`brush_kind` was missing: the "point" brush was used.'
    );
    expect(result.message).toContain(
      'Object "player" does not exist: used "Player".'
    );
    expect(getInstances(testScene)).toEqual([
      expect.objectContaining({ x: 10, y: 20, layer: '' }),
    ]);
  });

  it('does not guess the layer of existing instances, nor that the none brush creates one', async () => {
    const created = await launchPutInstances({
      object_name: 'Player',
      layer_name: '',
      brush_kind: 'point',
      brush_position: '10,20',
    });
    expect(created.success).toBe(true);
    const [{ id }] = getInstances(testScene);

    await expect(
      launchPutInstances({
        object_name: 'Player',
        brush_kind: 'none',
        existing_instance_ids: id,
        instances_z_order: 5,
      })
    ).rejects.toThrow('layer_name');
    const noneWithPosition = await launchPutInstances({
      object_name: 'Player',
      layer_name: '',
      brush_kind: 'none',
      brush_position: '200,300',
    });

    expect(noneWithPosition.success).toBe(false);
    expect(getInstances(testScene)).toHaveLength(1);
  });

  it('succeeds, with what to check, when there is nothing to erase', async () => {
    const result = await launchPutInstances({
      object_name: 'Player',
      layer_name: '',
      brush_kind: 'erase',
      brush_position: '500,500',
      brush_size: 10,
    });

    expect(result.success).toBe(true);
    expect(result.nothingChanged).toBe(true);
    expect(result.message).toContain(
      'No instance was erased. No instance matched the brush'
    );
  });

  it('moves an existing instance to a different layer with the none brush', async () => {
    testScene.insertNewLayer('UI', testScene.getLayersCount());
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 1,
    });
    const [created] = getInstances(testScene);
    expect(created.layer).toBe('');

    const result = await putInstances({
      brush_kind: 'none',
      layer_name: 'UI',
      existing_instance_ids: created.id,
    });

    expect(result.message).toEqual(
      expect.stringContaining('Moved 1 instance of "Player" to layer "UI".')
    );
    const [moved] = getInstances(testScene);
    expect(moved.layer).toBe('UI');
    // The instance was moved to another layer, not repositioned.
    expect(moved.x).toBe(100);
    expect(moved.y).toBe(200);
    expect(getInstances(testScene)).toHaveLength(1);
  });

  it('changes the Z-order of an existing instance with the none brush', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 1,
    });
    const [created] = getInstances(testScene);

    const result = await putInstances({
      brush_kind: 'none',
      existing_instance_ids: created.id,
      instances_z_order: 42,
    });

    expect(result.message).toEqual(
      expect.stringContaining(
        'Changed Z-order of 1 instance of "Player" to 42.'
      )
    );
    const [modified] = getInstances(testScene);
    expect(modified.zOrder).toBe(42);
  });

  // A request whose values all equal the current ones does nothing: it must
  // fail with an explanation instead of returning a misleading success.
  it('fails when the requested values are identical to the current ones', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 1,
      instances_z_order: 5,
    });
    const [created] = getInstances(testScene);
    expect(created.zOrder).toBe(5);

    const result = await editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      args: {
        scene_name: 'TestScene',
        object_name: 'Player',
        layer_name: '',
        brush_kind: 'none',
        existing_instance_ids: created.id,
        instances_z_order: 5,
      },
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        'Matched 1 existing instance but the requested values are identical to their current ones, so nothing changed.'
      )
    );
    // The "none" brush cannot move: the failure must point to the point brush.
    expect(result.message).toEqual(
      expect.stringContaining('To move instances, use the "point" brush')
    );
  });

  // Matching instances with the none brush but not asking for any change is a
  // no-op: it must fail so the agent provides a value to modify.
  it('fails when instances are matched but no change is requested', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 1,
    });
    const [created] = getInstances(testScene);

    const result = await editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      args: {
        scene_name: 'TestScene',
        object_name: 'Player',
        layer_name: '',
        brush_kind: 'none',
        existing_instance_ids: created.id,
      },
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        'Matched 1 existing instance but no change was requested'
      )
    );
    // Nothing was created or changed.
    const [instance] = getInstances(testScene);
    expect(instance.x).toBe(100);
    expect(instance.y).toBe(200);
    expect(getInstances(testScene)).toHaveLength(1);
  });

  // A trailing comma used to leave an empty id in the list, and
  // `uuid.startsWith('')` matches every instance: erasing "abc," would wipe
  // the whole scene instead of the single targeted instance.
  it('ignores empty entries in existing_instance_ids instead of matching every instance', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 2,
    });
    const [first, second] = getInstances(testScene);

    const result = await putInstances({
      brush_kind: 'erase',
      existing_instance_ids: `${first.id},`,
    });

    expect(result.message).toEqual(
      expect.stringContaining('Erased 1 instance')
    );
    // Only the targeted instance was erased, not the whole scene.
    const remaining = getInstances(testScene);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(second.id);
  });

  it('accepts spaces after the commas in existing_instance_ids', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 2,
    });
    const [first, second] = getInstances(testScene);

    const result = await putInstances({
      brush_kind: 'erase',
      existing_instance_ids: `${first.id}, ${second.id}`,
    });

    expect(result.message).toEqual(
      expect.stringContaining('Erased 2 instances')
    );
    expect(getInstances(testScene)).toHaveLength(0);
  });

  // An instance created without an object name would be a corrupted, invisible
  // orphan: the call must fail instead of creating it and reporting a success.
  it('fails to create instances when object_name is missing', async () => {
    const result = await editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      args: {
        scene_name: 'TestScene',
        layer_name: '',
        brush_kind: 'point',
        brush_position: '100,200',
        new_instances_count: 2,
      },
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        'Cannot create 2 new instance(s) without `object_name`.'
      )
    );
    expect(getInstances(testScene)).toHaveLength(0);
  });

  // Without a radius, the random brush would silently stack every instance
  // at the exact brush position.
  it('fails when using the random_in_circle brush without a brush_size', async () => {
    const result = await editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      args: {
        scene_name: 'TestScene',
        object_name: 'Player',
        layer_name: '',
        brush_kind: 'random_in_circle',
        brush_position: '100,200',
        new_instances_count: 3,
      },
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        'The "random_in_circle" brush requires a positive `brush_size`'
      )
    );
    expect(getInstances(testScene)).toHaveLength(0);
  });

  it('fails on a negative new_instances_count', async () => {
    const result = await editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      args: {
        scene_name: 'TestScene',
        object_name: 'Player',
        layer_name: '',
        brush_kind: 'point',
        brush_position: '100,200',
        new_instances_count: -3,
      },
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        '`new_instances_count` must be 0 or a positive integer (got -3).'
      )
    );
    expect(getInstances(testScene)).toHaveLength(0);
  });

  // The creation loop runs a whole number of times: a fractional count must
  // be normalized so the reported count matches what was created.
  it('rounds a fractional new_instances_count', async () => {
    const result = await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 2.4,
    });

    expect(result.message).toEqual(
      expect.stringContaining('Created 2 new instances')
    );
    expect(getInstances(testScene)).toHaveLength(2);
  });

  it('moves existing instances along a line with the line brush', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 2,
    });
    const created = getInstances(testScene);
    expect(created).toHaveLength(2);

    const result = await putInstances({
      brush_kind: 'line',
      brush_position: '0,50',
      brush_end_position: '300,50',
      existing_instance_ids: created.map(instance => instance.id).join(','),
    });

    expect(result.message).toEqual(
      expect.stringContaining(
        'Repositioned 2 instances of "Player" using line brush.'
      )
    );
    // No new instance is created; the 2 existing ones are spread on the line.
    const positions = getInstances(testScene)
      .map(({ x, y }) => ({ x, y }))
      .sort((a, b) => a.x - b.x || a.y - b.y);
    expect(positions).toEqual([{ x: 0, y: 50 }, { x: 300, y: 50 }]);
  });
});

describe('put_2d_instances (instances_hidden)', () => {
  let project: gdProject;
  let testScene: gdLayout;

  beforeEach(() => {
    // $FlowFixMe[invalid-constructor]
    project = new gd.ProjectHelper.createNewGDJSProject();
    testScene = project.insertNewLayout('TestScene', 0);
    testScene.getObjects().insertNewObject(project, 'Sprite', 'Player', 0);
  });

  afterEach(() => {
    project.delete();
  });

  const getRawInstances = (scene: gdLayout): Array<gdInitialInstance> => {
    const instances = [];
    const functor = new gd.InitialInstanceJSFunctor();
    // $FlowFixMe[cannot-write]
    functor.invoke = instancePtr => {
      const instance: gdInitialInstance = gd.wrapPointer(
        // $FlowFixMe[incompatible-type]
        instancePtr,
        gd.InitialInstance
      );
      instances.push(instance);
    };
    // $FlowFixMe[incompatible-type]
    scene.getInitialInstances().iterateOverInstances(functor);
    functor.delete();
    return instances;
  };

  const putInstances = async (args: any) =>
    editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      args: {
        scene_name: 'TestScene',
        object_name: 'Player',
        layer_name: '',
        ...args,
      },
    });

  it('creates instances hidden at start', async () => {
    const result = await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 1,
      instances_hidden: true,
    });

    expect(result.success).toBe(true);
    expect(result.message).toEqual(expect.stringContaining('hidden at start'));
    const [created] = getRawInstances(testScene);
    expect(created.isHidden()).toBe(true);
  });

  it('hides then shows an existing instance with the none brush', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 1,
    });
    const [created] = getRawInstances(testScene);
    expect(created.isHidden()).toBe(false);
    const id = created.getPersistentUuid().slice(0, 10);

    const hideResult = await putInstances({
      brush_kind: 'none',
      existing_instance_ids: id,
      instances_hidden: true,
    });
    expect(hideResult.success).toBe(true);
    expect(hideResult.message).toEqual(
      expect.stringContaining(
        'Marked 1 instance of "Player" as hidden at start'
      )
    );
    expect(created.isHidden()).toBe(true);

    const showResult = await putInstances({
      brush_kind: 'none',
      existing_instance_ids: id,
      instances_hidden: false,
    });
    expect(showResult.success).toBe(true);
    expect(showResult.message).toEqual(
      expect.stringContaining(
        'Marked 1 instance of "Player" as visible at start'
      )
    );
    expect(created.isHidden()).toBe(false);
  });

  it('leaves the hidden flag untouched when instances_hidden is omitted', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 1,
      instances_hidden: true,
    });
    const [created] = getRawInstances(testScene);
    const id = created.getPersistentUuid().slice(0, 10);

    const result = await putInstances({
      brush_kind: 'none',
      existing_instance_ids: id,
      instances_z_order: 5,
    });
    expect(result.success).toBe(true);
    expect(created.isHidden()).toBe(true);
  });

  it('accepts instances_hidden alone as a change on existing instances', async () => {
    await putInstances({
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: 1,
    });
    const [created] = getRawInstances(testScene);

    // instances_hidden must count as a requested mutation (no
    // "no change was requested" failure), even when it is the only parameter.
    const result = await putInstances({
      brush_kind: 'none',
      existing_instance_ids: created.getPersistentUuid().slice(0, 10),
      instances_hidden: true,
    });
    expect(result.success).toBe(true);
    expect(created.isHidden()).toBe(true);
  });
});

describe('put_2d_instances (brush_position_anchor)', () => {
  let project: gdProject;
  let testScene: gdLayout;

  // A custom object whose area is symmetric on X and starts at 0 on Y: its
  // origin is in the middle of its width and at the top of its height.
  beforeEach(() => {
    // $FlowFixMe[invalid-constructor]
    project = new gd.ProjectHelper.createNewGDJSProject();
    const extension = project.insertNewEventsFunctionsExtension('UI', 0);
    const panel = extension.getEventsBasedObjects().insertNew('Panel', 0);
    panel.setAreaMinX(-50);
    panel.setAreaMaxX(50);
    panel.setAreaMinY(0);
    panel.setAreaMaxY(40);
    testScene = project.insertNewLayout('TestScene', 0);
    testScene.getObjects().insertNewObject(project, 'UI::Panel', 'Panel', 0);
    testScene
      .getObjects()
      .insertNewObject(project, 'TextObject::Text', 'Title', 1);
  });

  afterEach(() => {
    project.delete();
  });

  const putInstances = async (args: any) =>
    await editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      args: {
        scene_name: 'TestScene',
        object_name: 'Panel',
        layer_name: '',
        brush_kind: 'point',
        new_instances_count: 1,
        ...args,
      },
    });

  const getPlacedPosition = () => {
    const positions = [];
    const functor = new gd.InitialInstanceJSFunctor();
    // $FlowFixMe[cannot-write]
    functor.invoke = instancePtr => {
      const instance: gdInitialInstance = gd.wrapPointer(
        // $FlowFixMe[incompatible-type]
        instancePtr,
        gd.InitialInstance
      );
      positions.push([instance.getX(), instance.getY()]);
    };
    // $FlowFixMe[incompatible-type]
    testScene.getInitialInstances().iterateOverInstances(functor);
    functor.delete();
    return positions[0];
  };

  it('centers the box of the instances on the position', async () => {
    const result = await putInstances({
      brush_position: '100,100',
      brush_position_anchor: 'center',
    });

    expect(result.success).toBe(true);
    // The origin is already in the middle of the width: only Y moves.
    expect(getPlacedPosition()).toEqual([100, 80]);
    expect(result.message).toEqual(
      expect.stringContaining(
        'anchored by their center on 100, 100, origin at this position, each occupies X 50 to 150, Y 80 to 120'
      )
    );
  });

  it('puts the minimum corner of the box on the position', async () => {
    const result = await putInstances({
      brush_position: '0,0',
      brush_position_anchor: 'min_corner',
    });

    expect(result.success).toBe(true);
    expect(getPlacedPosition()).toEqual([50, 0]);
  });

  // A text is as big as what it displays: nothing knows its box here.
  it('places by the origin, and says so, an object with no size of its own', async () => {
    const placedByOrigin = await putInstances({
      object_name: 'Title',
      brush_position: '100,100',
      brush_position_anchor: 'center',
    });

    expect(placedByOrigin.success).toBe(true);
    expect(placedByOrigin.message).toEqual(
      expect.stringContaining(
        '`brush_position_anchor: "center"` was NOT applied: the box of "Title" is unknown. `brush_position` is where the ORIGIN of the instances is.'
      )
    );
    expect(getPlacedPosition()).toEqual([100, 100]);
  });

  it('applies the anchor of an object with no size of its own once its instances get one', async () => {
    const sized = await putInstances({
      object_name: 'Title',
      brush_position: '100,100',
      brush_position_anchor: 'center',
      instances_size: '200,40',
    });

    expect(sized.success).toBe(true);
    // A text is positioned by the corner of its box: centering it moves it by
    // half the size given to its instances.
    expect(getPlacedPosition()).toEqual([0, 80]);
  });

  describe('with a sprite whose texture is not loaded yet', () => {
    // Like a sprite just installed from the asset store: the editor has not
    // drawn it yet, so its texture is only known once loaded.
    const makeLoaderLoadingTexturesOnDemand = () => {
      const loadedResourceNames = new Set<string>();
      return {
        ...PixiResourcesLoaderMock,
        loadTextures: async (
          project: gdProject,
          resourceNames: Array<string>
        ) => {
          resourceNames.forEach(name => loadedResourceNames.add(name));
        },
        getPIXITexture: (project: gdProject, resourceName: string) =>
          loadedResourceNames.has(resourceName)
            ? { valid: true, width: 64, height: 128 }
            : PixiResourcesLoaderMock.getInvalidPIXITexture(),
      };
    };

    beforeEach(() => {
      const door = testScene
        .getObjects()
        .insertNewObject(project, 'Sprite', 'Door', 0);
      const animation = new gd.Animation();
      animation.setDirectionsCount(1);
      const sprite = new gd.Sprite();
      sprite.setImageName('FreshlyInstalledDoor');
      animation.getDirection(0).addSprite(sprite);
      gd.asSpriteConfiguration(door.getConfiguration())
        .getAnimations()
        .addAnimation(animation);
      sprite.delete();
      animation.delete();
    });

    const putDoor = async (args: any) =>
      await editorFunctions.put_2d_instances.launchFunction({
        ...makeFakeLaunchFunctionOptionsWithProject(project),
        PixiResourcesLoader: makeLoaderLoadingTexturesOnDemand(),
        args: {
          scene_name: 'TestScene',
          object_name: 'Door',
          layer_name: '',
          brush_kind: 'point',
          brush_position: '100,100',
          brush_position_anchor: 'center',
          ...args,
        },
      });

    it('centers it using the size of its texture', async () => {
      const result = await putDoor({});

      expect(result.success).toBe(true);
      expect(getPlacedPosition()).toEqual([68, 36]);
    });

    it('centers it using the size given to its instances', async () => {
      const result = await putDoor({ instances_size: '320,320' });

      expect(result.success).toBe(true);
      expect(getPlacedPosition()).toEqual([-60, -60]);
    });

    it('does not ask for a size already given when its texture cannot be loaded', async () => {
      const result = await editorFunctions.put_2d_instances.launchFunction({
        ...makeFakeLaunchFunctionOptionsWithProject(project),
        PixiResourcesLoader: {
          ...PixiResourcesLoaderMock,
          loadTextures: async () => {},
          getPIXITexture: () => PixiResourcesLoaderMock.getInvalidPIXITexture(),
        },
        args: {
          scene_name: 'TestScene',
          object_name: 'Door',
          layer_name: '',
          brush_kind: 'point',
          brush_position: '100,100',
          brush_position_anchor: 'center',
          instances_size: '320,320',
        },
      });

      expect(result.success).toBe(true);
      expect(result.message).toEqual(
        expect.stringContaining(
          '`brush_position_anchor: "center"` was NOT applied: the position of the origin of "Door" in its box is unknown.'
        )
      );
    });
  });

  it('puts the middle of the bottom of the box on the position, like in 3D', async () => {
    const result = await putInstances({
      brush_position: '100,100',
      brush_position_anchor: 'bottom_center',
    });

    expect(result.success).toBe(true);
    // Y points down: the bottom of the box (40 high) is its maximum Y.
    expect(getPlacedPosition()).toEqual([100, 60]);
  });

  it('refuses an anchor it does not know', async () => {
    const result = await putInstances({
      brush_position: '0,0',
      brush_position_anchor: 'feet',
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        '`brush_position_anchor` must be one of: origin, min_corner, center, bottom_center (got "feet").'
      )
    );
  });
});

// The AI often writes these calls in a script without having read the
// instances: a "none" or "erase" brush naming an object, with no ids nor
// position, targets every instance of that object on the layer.
describe('put_2d_instances (every instance of an object)', () => {
  let project: gdProject;
  let testScene: gdLayout;

  beforeEach(() => {
    // $FlowFixMe[invalid-constructor]
    project = new gd.ProjectHelper.createNewGDJSProject();
    testScene = project.insertNewLayout('TestScene', 0);
    testScene.insertNewLayer('UI', testScene.getLayersCount());
    testScene.getObjects().insertNewObject(project, 'Sprite', 'Wall', 0);
    testScene.getObjects().insertNewObject(project, 'Sprite', 'Coin', 1);
  });

  afterEach(() => {
    project.delete();
  });

  const launchPut2dInstances = (args: any) =>
    editorFunctions.put_2d_instances.launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      args: { scene_name: 'TestScene', ...args },
    });

  const placeInstances = async (
    objectName: string,
    layerName: string,
    count: number
  ) => {
    const result = await launchPut2dInstances({
      object_name: objectName,
      layer_name: layerName,
      brush_kind: 'point',
      brush_position: '100,200',
      new_instances_count: count,
    });
    expect(result.success).toBe(true);
  };

  const getInstances = (): Array<{|
    objectName: string,
    layer: string,
    zOrder: number,
  |}> => {
    const instances = [];
    const functor = new gd.InitialInstanceJSFunctor();
    // $FlowFixMe[cannot-write]
    functor.invoke = instancePtr => {
      const instance: gdInitialInstance = gd.wrapPointer(
        // $FlowFixMe[incompatible-type]
        instancePtr,
        gd.InitialInstance
      );
      instances.push({
        objectName: instance.getObjectName(),
        layer: instance.getLayer(),
        zOrder: instance.getZOrder(),
      });
    };
    // $FlowFixMe[incompatible-type]
    testScene.getInitialInstances().iterateOverInstances(functor);
    functor.delete();
    return instances;
  };

  it('changes every instance of the object on the layer with the none brush', async () => {
    await placeInstances('Wall', '', 3);
    await placeInstances('Wall', 'UI', 1);
    await placeInstances('Coin', '', 1);

    const result = await launchPut2dInstances({
      object_name: 'Wall',
      layer_name: '',
      brush_kind: 'none',
      existing_instance_ids: '',
      instances_z_order: 7,
    });

    expect(result.success).toBe(true);
    expect(result.message).toEqual(
      expect.stringContaining('Changed Z-order of 3 instances of "Wall" to 7.')
    );
    expect(getInstances()).toEqual([
      { objectName: 'Wall', layer: '', zOrder: 7 },
      { objectName: 'Wall', layer: '', zOrder: 7 },
      { objectName: 'Wall', layer: '', zOrder: 7 },
      { objectName: 'Wall', layer: 'UI', zOrder: 0 },
      { objectName: 'Coin', layer: '', zOrder: 0 },
    ]);
  });

  it('erases every instance of the object on the layer with the erase brush', async () => {
    await placeInstances('Wall', '', 2);
    await placeInstances('Wall', 'UI', 1);
    await placeInstances('Coin', '', 1);

    const result = await launchPut2dInstances({
      object_name: 'Wall',
      layer_name: '',
      brush_kind: 'erase',
    });

    expect(result.success).toBe(true);
    expect(result.message).toEqual(
      expect.stringContaining('Erased 2 instances')
    );
    expect(getInstances()).toEqual([
      { objectName: 'Wall', layer: 'UI', zOrder: 0 },
      { objectName: 'Coin', layer: '', zOrder: 0 },
    ]);
  });

  it('fails, naming their layers, when the instances of the object are on other layers', async () => {
    await placeInstances('Wall', 'UI', 2);

    const result = await launchPut2dInstances({
      object_name: 'Wall',
      layer_name: '',
      brush_kind: 'erase',
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        '"Wall" has no instance on the base layer (""): its instances are on layer "UI". Nothing was changed.'
      )
    );
    expect(getInstances()).toHaveLength(2);
  });

  it('erases nothing, successfully, when the object has no instance', async () => {
    const result = await launchPut2dInstances({
      object_name: 'Wall',
      layer_name: '',
      brush_kind: 'erase',
    });

    expect(result.success).toBe(true);
    expect(result.message).toEqual(
      expect.stringContaining(
        '"Wall" has no instance in scene "TestScene": nothing to erase.'
      )
    );
  });

  it('fails to change instances of an object having none', async () => {
    const result = await launchPut2dInstances({
      object_name: 'Wall',
      layer_name: '',
      brush_kind: 'none',
      instances_z_order: 7,
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        '"Wall" has no instance in scene "TestScene", so nothing was changed.'
      )
    );
    expect(getInstances()).toEqual([]);
  });

  it('still fails when no change is requested', async () => {
    await placeInstances('Wall', '', 2);

    const result = await launchPut2dInstances({
      object_name: 'Wall',
      layer_name: '',
      brush_kind: 'none',
      existing_instance_ids: '',
      instances_size: '',
    });

    expect(result.success).toBe(false);
    expect(result.message).toEqual(
      expect.stringContaining(
        'Matched 2 existing instances but no change was requested'
      )
    );
  });

  it('still fails without object_name', async () => {
    await placeInstances('Wall', '', 2);

    const result = await launchPut2dInstances({
      layer_name: '',
      brush_kind: 'none',
      existing_instance_ids: '',
      instances_z_order: 7,
    });

    expect(result.success).toBe(false);
    expect(getInstances()).toEqual([
      { objectName: 'Wall', layer: '', zOrder: 0 },
      { objectName: 'Wall', layer: '', zOrder: 0 },
    ]);
  });
});
