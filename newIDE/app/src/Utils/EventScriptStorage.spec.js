// @flow
import {
  getSerializedExtensionWithJsonEvents,
  throwIfEventsCannotBeRead,
} from './EventScriptStorage';
import {
  serializeToJSObject,
  serializeToJSON,
  unserializeFromJSObject,
} from './Serializer';
import verifyProjectContent from '../ProjectsStorage/ProjectContentChecker';

jest.mock('../UI/Messages/MessageBox', () => ({ showErrorBox: jest.fn() }));

const gd: libGDevelop = global.gd;

const jsonEvents = [
  {
    type: 'BuiltinCommonInstructions::Standard',
    conditions: [],
    actions: [{ type: { value: 'Delete' }, parameters: ['Coin', ''] }],
  },
];
const eventScriptEvents = ['always:', '  Delete(Coin)'];

const makeProject = () => {
  const project = gd.ProjectHelper.createNewGDJSProject();
  unserializeFromJSObject(
    project.insertNewLayout('Scene', 0).getEvents(),
    jsonEvents,
    'unserializeFrom',
    project
  );
  project.setEventsSavedAsEventScript(true);
  return project;
};

// $FlowFixMe[incompatible-type] - only the translations are used.
const i18n: any = { _: message => message };

describe('EventScriptStorage', () => {
  it('saves and opens a project with its events as EventScript', () => {
    const project = makeProject();
    const content = serializeToJSObject(project);
    expect(content.layouts[0].events).toEqual(eventScriptEvents);
    expect(verifyProjectContent(i18n, content)).toBe(true);
    // Not an extension, which also has a version of GDevelop.
    expect(
      verifyProjectContent(i18n, {
        gdevelopVersion: '>=5.5.222',
        eventsFunctions: [],
      })
    ).toBe(false);

    const openedProject = gd.ProjectHelper.createNewGDJSProject();
    unserializeFromJSObject(openedProject, content);
    throwIfEventsCannotBeRead(openedProject);
    expect(serializeToJSON(openedProject)).toBe(serializeToJSON(project));
    openedProject.delete();
    project.delete();
  });

  it('keeps JSON for what is not the whole project (history, clipboard, AI...)', () => {
    const project = makeProject();
    const scene = project.getLayout('Scene');
    expect(serializeToJSObject(scene.getEvents())).toEqual(jsonEvents);
    expect(serializeToJSObject(scene).events).toEqual(jsonEvents);
    project.delete();
  });

  it('refuses events that cannot be read', () => {
    const project = makeProject();
    const content = serializeToJSObject(project);
    content.layouts[0].events[1] = '  Delete(Coin';

    const openedProject = gd.ProjectHelper.createNewGDJSProject();
    unserializeFromJSObject(openedProject, content);
    expect(() => throwIfEventsCannotBeRead(openedProject)).toThrow('Line 2');
    openedProject.delete();
    project.delete();
  });

  it('gives the JSON events of an extension', () => {
    const makeExtension = (events: any): any => ({
      name: 'MyExtension',
      tags: ['tag'],
      eventsFunctions: [
        { name: 'MyFunction', functionType: 'Action', events, parameters: [] },
      ],
      eventsBasedBehaviors: [],
      eventsBasedObjects: [],
    });
    const extension = makeExtension(jsonEvents);
    expect(getSerializedExtensionWithJsonEvents(extension)).toBe(extension);

    const jsonEventsWithEventScriptSubEvents = [
      { ...jsonEvents[0], actions: [], events: eventScriptEvents },
    ];
    expect(
      (getSerializedExtensionWithJsonEvents(
        makeExtension(jsonEventsWithEventScriptSubEvents)
      ): any).eventsFunctions[0].events[0].events
    ).toEqual(jsonEvents);

    [eventScriptEvents, eventScriptEvents.join('\n')].forEach(events => {
      const {
        eventsFunctions,
        tags,
      }: any = getSerializedExtensionWithJsonEvents(makeExtension(events));
      expect(eventsFunctions[0].events).toEqual(jsonEvents);
      expect(tags).toEqual(['tag']);
    });

    expect(() =>
      getSerializedExtensionWithJsonEvents(
        makeExtension(['always:', '  Delete('])
      )
    ).toThrow('Line 2');
  });
});
