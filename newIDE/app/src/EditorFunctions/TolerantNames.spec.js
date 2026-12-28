// @flow
import { editorFunctions, type EditorFunctionGenericOutput } from './index';
import { makeFakeLaunchFunctionOptionsWithProject } from './TestHelpers';

const gd: libGDevelop = global.gd;

const PLATFORMER_TYPE = 'PlatformBehavior::PlatformerObjectBehavior';

describe('names written differently by the AI', () => {
  let project: gdProject;
  let player: gdObject;

  beforeEach(() => {
    // $FlowFixMe[invalid-constructor]
    project = new gd.ProjectHelper.createNewGDJSProject();
    const scene = project.insertNewLayout('Game', 0);
    player = scene.getObjects().insertNewObject(project, 'Sprite', 'Player', 0);
    scene.getObjects().insertNewObject(project, 'Sprite', 'Enemy', 1);
    scene.getObjects().insertNewObject(project, 'Sprite', 'enemy', 2);
    player.addNewBehavior(project, PLATFORMER_TYPE, 'PlatformerObject');
  });

  afterEach(() => {
    project.delete();
  });

  const launch = (
    functionName: string,
    args: any
  ): Promise<EditorFunctionGenericOutput> =>
    editorFunctions[functionName].launchFunction({
      ...makeFakeLaunchFunctionOptionsWithProject(project),
      toolsVersion: 'v25',
      args,
    });

  it('uses the only scene and object written with another case, and says so', async () => {
    const result = await launch('inspect_object_properties_effects', {
      scene_name: 'game',
      object_name: 'player',
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain(
      'Note: Scene "game" does not exist: used "Game". Object "player" does not exist: used "Player".'
    );
  });

  it('lists the existing objects instead of choosing between several', async () => {
    const result = await launch('inspect_object_properties_effects', {
      scene_name: 'Game',
      object_name: 'ENEMY',
    });

    expect(result.success).toBe(false);
    expect(result.message).toBe(
      'Object not found: "ENEMY" in scene "Game" nor globally. Existing objects and groups: "Player", "Enemy", "enemy".'
    );
  });

  it('reads a behavior type, or a part of it, as the behavior of this type on the object', async () => {
    const byType = await launch('inspect_behavior_properties', {
      scene_name: 'Game',
      object_name: 'Player',
      behavior_name: PLATFORMER_TYPE,
    });
    const byExtensionName = await launch('change_behavior_property', {
      scene_name: 'Game',
      object_name: 'Player',
      behavior_name: 'PlatformBehavior',
      changed_properties: [{ property_name: 'MaxSpeed', new_value: '321' }],
    });

    expect(byType.success).toBe(true);
    expect(byType.message).toContain(
      `Behavior name "${PLATFORMER_TYPE}" does not exist: used "PlatformerObject".`
    );
    expect(byExtensionName.success).toBe(true);
    expect(
      player
        .getBehavior('PlatformerObject')
        .getProperties()
        .get('MaxSpeed')
        .getValue()
    ).toBe('321');
  });

  it('lists the behaviors of the object for a behavior it does not have', async () => {
    const result = await launch('inspect_behavior_properties', {
      scene_name: 'Game',
      object_name: 'Player',
      behavior_name: 'Health',
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain(
      `Behavior "Health" not on "Player". Behaviors of "Player": "PlatformerObject" (type "${PLATFORMER_TYPE}")`
    );
  });

  it('adds the behavior whose name is given in place of its type', async () => {
    const result = await launch('add_behavior', {
      scene_name: 'Game',
      object_name: 'Enemy',
      behavior_type: 'PlatformerObject',
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain(
      `Behavior type "PlatformerObject" does not exist: used "${PLATFORMER_TYPE}".`
    );
    expect(
      project
        .getLayout('Game')
        .getObjects()
        .getObject('Enemy')
        .getBehavior('PlatformerObject')
        .getTypeName()
    ).toBe(PLATFORMER_TYPE);
  });

  it('gives the closest behavior types for a type that does not exist', async () => {
    const result = await launch('add_behavior', {
      scene_name: 'Game',
      object_name: 'Enemy',
      behavior_type: 'Platformer',
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain(
      'Behavior type "Platformer" does not exist. Closest existing types: '
    );
    expect(result.message).toContain(`"${PLATFORMER_TYPE}"`);
  });

  it('takes a variable without `variable_scope` as the one of what the call names', async () => {
    const result = await launch('add_or_edit_variable', {
      scene_name: 'Game',
      object_name: 'Player',
      variable_name_or_path: 'Health',
      value: '3',
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain(
      '`variable_scope` was missing: "object" was used.'
    );
    expect(player.getVariables().has('Health')).toBe(true);
  });

  it('takes a variable without `variable_scope` on the project scope as a global one', async () => {
    const result = await launch('add_or_edit_variable', {
      scope: { type: 'project' },
      variable_name_or_path: 'BestScore',
      value: '0',
    });

    expect(result.success).toBe(true);
    expect(project.getVariables().has('BestScore')).toBe(true);
  });
});
