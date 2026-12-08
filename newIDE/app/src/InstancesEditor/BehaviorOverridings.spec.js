// @flow
import {
  getPropertyValue,
  updateBehaviorOverridingsFromInGameEditor,
} from './BehaviorOverridings';
import {
  reloadProjectEventsFunctionsExtensionMetadata,
  type EventsFunctionCodeWriter,
} from '../EventsFunctionsExtensionsLoader';
import { makeFakeI18n } from '../EditorFunctions/TestHelpers';

const gd: libGDevelop = global.gd;

const fakeEventsFunctionCodeWriter: EventsFunctionCodeWriter = {
  getIncludeFileFor: (functionName: string) => `fake-${functionName}.js`,
  writeFunctionCode: () => Promise.resolve(),
  writeBehaviorCode: () => Promise.resolve(),
  writeObjectCode: () => Promise.resolve(),
};

describe('updateBehaviorOverridingsFromInGameEditor', () => {
  let project: gdProject;
  let object: gdObject;
  let instance: gdInitialInstance;

  beforeEach(async () => {
    // $FlowFixMe[invalid-constructor]
    project = new gd.ProjectHelper.createNewGDJSProject();
    const extension = project.insertNewEventsFunctionsExtension('MyExt', 0);
    const eventsBasedBehavior = extension
      .getEventsBasedBehaviors()
      .insertNew('MyBehavior', 0);
    const properties = eventsBasedBehavior.getPropertyDescriptors();
    properties
      .insertNew('Enabled', 0)
      .setType('Boolean')
      .setValue('false');
    properties
      .insertNew('Speed', 1)
      .setType('Number')
      .setValue('100');
    properties
      .insertNew('Counter', 2)
      .setType('Number')
      .setValue('0')
      .setHidden(true);
    await reloadProjectEventsFunctionsExtensionMetadata(
      project,
      extension,
      fakeEventsFunctionCodeWriter,
      makeFakeI18n()
    );

    const layout = project.insertNewLayout('Scene', 0);
    object = layout.getObjects().insertNewObject(project, 'Sprite', 'Enemy', 0);
    object.addNewBehavior(project, 'MyExt::MyBehavior', 'MyBehavior');
    instance = layout.getInitialInstances().insertNewInitialInstance();
    instance.setObjectName('Enemy');
  });

  afterEach(() => {
    project.delete();
  });

  const update = ({
    Enabled,
    Speed,
    Counter,
  }: {|
    Enabled: boolean,
    Speed: number,
    Counter: number,
  |}) =>
    updateBehaviorOverridingsFromInGameEditor(project, object, instance, [
      {
        name: 'MyBehavior',
        type: 'MyExt::MyBehavior',
        Enabled,
        Speed,
        Counter,
      },
    ]);

  const getValue = (propertyName: string) =>
    getPropertyValue(object.getBehavior('MyBehavior'), propertyName, instance);

  it('overrides the properties that differ from the object', () => {
    update({ Enabled: true, Speed: 250, Counter: 0 });

    expect(getValue('Enabled')).toBe('true');
    expect(getValue('Speed')).toBe('250');
  });

  it('removes an override when the value goes back to the object one', () => {
    update({ Enabled: false, Speed: 250, Counter: 0 });
    update({ Enabled: false, Speed: 100, Counter: 0 });

    expect(instance.hasBehaviorOverridingNamed('MyBehavior')).toBe(false);
  });

  it('adds no override when nothing differs from the object', () => {
    update({ Enabled: false, Speed: 100, Counter: 0 });

    expect(instance.hasBehaviorOverridingNamed('MyBehavior')).toBe(false);
  });

  it('overrides no hidden property', () => {
    update({ Enabled: false, Speed: 100, Counter: 5 });

    expect(instance.hasBehaviorOverridingNamed('MyBehavior')).toBe(false);
  });
});
