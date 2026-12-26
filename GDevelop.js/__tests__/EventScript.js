const initializeGDevelopJs = require('../../Binaries/embuild/GDevelop.js/libGD.js');

describe('Events saved as EventScript', () => {
  let gd = null;
  beforeAll(async () => {
    gd = await initializeGDevelopJs();
  });

  const serialize = (serializable) => {
    const element = new gd.SerializerElement();
    serializable.serializeTo(element);
    const content = JSON.parse(gd.Serializer.toJSON(element));
    element.delete();
    return content;
  };
  const readProject = (content) => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const element = gd.Serializer.fromJSObject(content);
    project.unserializeFrom(element);
    element.delete();
    return project;
  };

  const jsonEvents = [
    {
      type: 'BuiltinCommonInstructions::Standard',
      conditions: [],
      actions: [{ type: { value: 'Delete' }, parameters: ['Coin', ''] }],
      events: [
        {
          folded: true,
          type: 'BuiltinCommonInstructions::JsCode',
          inlineCode: ['', '', 'a();', ''],
          parameterObjects: '',
          useStrict: true,
          eventsSheetExpanded: false,
        },
      ],
    },
  ];
  const eventScriptEvents = [
    'always:',
    '  Delete(Coin, )',
    '  js """ @folded',
    '',
    '',
    '  a();',
    '',
    '  """',
  ];

  /** A project with the same events everywhere they can be. */
  const makeProject = () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const extension = project.insertNewEventsFunctionsExtension('Ext', 0);
    const element = gd.Serializer.fromJSObject(jsonEvents);
    [
      project.insertNewLayout('Scene', 0),
      project.insertNewExternalEvents('External events', 0),
      extension.getEventsFunctions().insertNewEventsFunction('Function', 0),
      extension
        .getEventsBasedBehaviors()
        .insertNew('Behavior', 0)
        .getEventsFunctions()
        .insertNewEventsFunction('Function', 0),
      extension
        .getEventsBasedObjects()
        .insertNew('Object', 0)
        .getEventsFunctions()
        .insertNewEventsFunction('Function', 0),
    ].forEach((item) => item.getEvents().unserializeFrom(project, element));
    element.delete();
    return project;
  };
  const getAllEvents = (content) => {
    const extension = content.eventsFunctionsExtensions[0];
    return [
      content.layouts[0].events,
      content.externalEvents[0].events,
      extension.eventsFunctions[0].events,
      extension.eventsBasedBehaviors[0].eventsFunctions[0].events,
      extension.eventsBasedObjects[0].eventsFunctions[0].events,
    ];
  };

  it('writes and reads all the events of a project', () => {
    const project = makeProject();
    const jsonContent = serialize(project);
    expect(getAllEvents(jsonContent)).toEqual(Array(5).fill(jsonEvents));

    project.setEventsSavedAsEventScript(true);
    const content = serialize(project);
    expect(getAllEvents(content)).toEqual(Array(5).fill(eventScriptEvents));
    // Versions which can't read EventScript refuse a project without this.
    expect(content.gdVersion).toBe(undefined);
    expect(content.gdVersionWithEventScript).toEqual(jsonContent.gdVersion);

    const newProject = readProject(content);
    expect(newProject.areEventsSavedAsEventScript()).toBe(true);
    expect(newProject.getEventsReadingErrors().size()).toBe(0);
    newProject.setEventsSavedAsEventScript(false);
    expect(serialize(newProject)).toEqual(jsonContent);

    newProject.delete();
    project.delete();
  });

  it('writes the same EventScript in canonical mode', () => {
    const project = makeProject();
    project.setEventsSavedAsEventScript(true);
    gd.Serializer.setCanonicalMode(true);
    const content = serialize(project);
    expect(gd.Serializer.isCanonicalMode()).toBe(true);
    gd.Serializer.setCanonicalMode(false);
    expect(getAllEvents(content)).toEqual(Array(5).fill(eventScriptEvents));
    project.delete();
  });

  it('writes JSON for everything serialized without its project', () => {
    const project = makeProject();
    project.setEventsSavedAsEventScript(true);
    serialize(project);
    const scene = project.getLayoutAt(0);
    expect(serialize(scene).events).toEqual(jsonEvents);
    expect(serialize(scene.getEvents())).toEqual(jsonEvents);
    project.delete();
  });

  describe('everything containing events, serialized without its project', () => {
    const getEventsOf = {
      EventsList: (content) => content,
      Layout: (content) => content.events,
      ExternalEvents: (content) => content.events,
      EventsFunction: (content) => content.events,
      EventsBasedBehavior: (content) => content.eventsFunctions[0].events,
      EventsBasedObject: (content) => content.eventsFunctions[0].events,
      EventsFunctionsExtension: (content) => content.eventsFunctions[0].events,
    };
    const getItems = (project) => {
      const extension = project.getEventsFunctionsExtensionAt(0);
      return {
        EventsList: project.getLayoutAt(0).getEvents(),
        Layout: project.getLayoutAt(0),
        ExternalEvents: project.getExternalEventsAt(0),
        EventsFunction: extension.getEventsFunctions().getEventsFunctionAt(0),
        EventsBasedBehavior: extension.getEventsBasedBehaviors().getAt(0),
        EventsBasedObject: extension.getEventsBasedObjects().getAt(0),
        EventsFunctionsExtension: extension,
      };
    };

    Object.keys(getEventsOf).forEach((name) => {
      it(`writes and reads both formats (${name})`, () => {
        const project = makeProject();
        const item = getItems(project)[name];
        const jsonContent = serialize(item);
        expect(getEventsOf[name](jsonContent)).toEqual(jsonEvents);

        gd.Serializer.setEventScriptMode(true);
        const content = serialize(item);
        gd.Serializer.setEventScriptMode(false);
        expect(getEventsOf[name](content)).toEqual(eventScriptEvents);

        const element = gd.Serializer.fromJSObject(content);
        item.unserializeFrom(project, element);
        element.delete();
        expect(project.getEventsReadingErrors().size()).toBe(0);
        expect(serialize(item)).toEqual(jsonContent);
        project.delete();
      });
    });

    it('reads the extensions inserted in a project', () => {
      const project = makeProject();
      gd.Serializer.setEventScriptMode(true);
      const content = serialize(project.getEventsFunctionsExtensionAt(0));
      gd.Serializer.setEventScriptMode(false);
      const newProject = gd.ProjectHelper.createNewGDJSProject();
      const element = gd.Serializer.fromJSObject([content]);
      newProject.unserializeAndInsertExtensionsFrom(element);
      element.delete();
      expect(serialize(newProject.getEventsFunctionsExtensionAt(0))).toEqual(
        serialize(project.getEventsFunctionsExtensionAt(0))
      );
      newProject.delete();
      project.delete();
    });
  });

  it('reads a single string', () => {
    const project = makeProject();
    const content = serialize(project);
    content.layouts[0].events = eventScriptEvents.join('\r\n') + '\r\n';
    content.externalEvents[0].events = '';
    const newProject = readProject(content);
    expect(getAllEvents(serialize(newProject)).slice(0, 3)).toEqual([
      jsonEvents,
      [],
      jsonEvents,
    ]);
    newProject.delete();
    project.delete();
  });

  it('reports, and keeps in a comment, what cannot be read', () => {
    const project = makeProject();
    const content = serialize(project);
    [
      [['always:', '  Delete(Coin'], 'Line 2'],
      [['always:', ...jsonEvents], 'mixed'],
      [[...jsonEvents, 'always:'], 'mixed'],
    ].forEach(([events, expectedError]) => {
      content.layouts[0].events = events;
      const newProject = readProject(content);
      const errors = newProject.getEventsReadingErrors().toJSArray();
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatch(expectedError);

      const newContent = serialize(newProject);
      const [commentEvent] = newContent.layouts[0].events;
      expect(commentEvent.type).toBe('BuiltinCommonInstructions::Comment');
      expect(commentEvent.comment).toBe(
        [
          errors[0],
          ...events.map((event) =>
            typeof event === 'string' ? event : JSON.stringify(event)
          ),
        ].join('\n')
      );

      // The errors are the ones of the last content read.
      const element = gd.Serializer.fromJSObject(newContent);
      newProject.unserializeFrom(element);
      element.delete();
      expect(newProject.getEventsReadingErrors().size()).toBe(0);
      expect(serialize(newProject)).toEqual(newContent);
      newProject.delete();
    });
    project.delete();
  });
});
