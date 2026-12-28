// @flow
import { getProjectBuildProblems } from './ProjectBuildCheck';
import { type I18n as I18nType } from '@lingui/core';
import { type BuildType } from '../Utils/GDevelopServices/Build';

// The editor of icons loads the storage of projects, which does not load in
// tests.
jest.mock('../PlatformSpecificAssetsEditor/PlatformSpecificAssets', () => ({
  androidIconSizes: [192, 36],
  desktopIconSizes: [512],
}));

const gd: libGDevelop = global.gd;

describe('ProjectBuildCheck', () => {
  let project: gdProject;

  beforeEach(() => {
    // $FlowFixMe[invalid-constructor]
    project = new gd.ProjectHelper.createNewGDJSProject();
    project.setName('My game');
    project.setVersion('1.0.0');
    project.setPackageName('com.mystudio.mygame');
  });

  afterEach(() => {
    project.delete();
  });

  // $FlowFixMe[incompatible-type]
  const i18n: I18nType = {
    _: (message: any) =>
      message.id.replace(/\{(\w+)\}/g, (match, name) => message.values[name]),
  };
  const getProblems = (buildTypes: Array<BuildType>) =>
    getProjectBuildProblems({ project, i18n, buildTypes });

  it('finds nothing wrong in a project ready for the web', () => {
    expect(getProblems(['web-build'])).toEqual([]);
  });

  it('warns about the default package name and the missing icon of an Android build only', () => {
    project.setPackageName('com.example.mygame');

    expect(getProblems(['web-build'])).toEqual([]);
    const problems = getProblems(['cordova-build']);
    expect(problems.map(({ severity }) => severity)).toEqual([
      'warning',
      'warning',
    ]);
    expect(problems[0].problem).toContain('com.example');
    expect(problems[0].fix).toContain('change_project_properties_resources');
    expect(problems[1].problem).toContain('no Android icon');
    // An iOS build needs the package name, not the Android icon.
    expect(getProblems(['cordova-ios-build'])).toHaveLength(1);

    const iconResource = new gd.ImageResource();
    iconResource.setName('Icon.png');
    iconResource.setFile('Icon.png');
    project.getResourcesManager().addResource(iconResource);
    iconResource.delete();
    project.getPlatformSpecificAssets().set('android', 'icon-36', 'Icon.png');
    project.setPackageName('com.mystudio.mygame');
    expect(getProblems(['cordova-build'])).toEqual([]);
  });

  it('gives as errors the properties stopping a build', () => {
    project.setVersion('1.0');

    const problems = getProblems(['web-build']);

    expect(problems).toHaveLength(1);
    expect(problems[0].severity).toBe('error');
    expect(problems[0].fix).toContain('change_project_properties_resources');
  });

  it('finds a resource used by an object which has no file in the project', () => {
    const layout = project.insertNewLayout('Scene', 0);
    const object = layout
      .getObjects()
      .insertNewObject(project, 'Sprite', 'Player', 0);
    const spriteConfiguration = gd.asSpriteConfiguration(
      object.getConfiguration()
    );
    const animation = new gd.Animation();
    animation.setDirectionsCount(1);
    const sprite = new gd.Sprite();
    sprite.setImageName('Missing.png');
    animation.getDirection(0).addSprite(sprite);
    spriteConfiguration.getAnimations().addAnimation(animation);

    const problems = getProblems(['web-build']);

    expect(problems).toEqual([
      expect.objectContaining({
        severity: 'warning',
        problem: expect.stringContaining('"Missing.png"'),
        fix: expect.stringContaining('change_project_properties_resources'),
      }),
    ]);
  });

  it('finds an action of the events which does not exist', () => {
    const layout = project.insertNewLayout('Scene', 0);
    const event = layout
      .getEvents()
      .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
    const action = new gd.Instruction();
    action.setType('NotInstalled::DoSomething');
    gd.asStandardEvent(event)
      .getActions()
      .insert(action, 0);
    action.delete();

    const problems = getProblems(['web-build']);

    expect(problems).toEqual([
      {
        severity: 'warning',
        problem: expect.stringContaining('"NotInstalled::DoSomething"'),
        fix: 'Read these events and correct or delete this action.',
      },
    ]);
  });
});
