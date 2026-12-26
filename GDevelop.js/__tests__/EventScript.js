const fs = require('fs');
const path = require('path');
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
    '  Delete(Coin)',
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
    // Versions which can't read EventScript refuse a project without
    // "gdVersion". It's not changed for the other projects.
    expect(jsonContent.gdVersion).toBeDefined();
    expect(jsonContent.gdevelopVersion).toBe(undefined);
    expect(content.gdVersion).toBe(undefined);
    expect(content.gdevelopVersion).toEqual(jsonContent.gdVersion);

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

  it('is read by everything containing events', () => {
    const project = makeProject();
    const jsonContent = serialize(project);
    project.setEventsSavedAsEventScript(true);
    const content = serialize(project);
    const extension = project.getEventsFunctionsExtensionAt(0);
    const getParts = (projectContent) => {
      const extensionContent = projectContent.eventsFunctionsExtensions[0];
      return [
        projectContent.layouts[0].events,
        projectContent.layouts[0],
        projectContent.externalEvents[0],
        extensionContent.eventsFunctions[0],
        extensionContent.eventsBasedBehaviors[0],
        extensionContent.eventsBasedObjects[0],
        extensionContent,
      ];
    };
    const jsonParts = getParts(jsonContent);
    const parts = getParts(content);
    [
      project.getLayoutAt(0).getEvents(),
      project.getLayoutAt(0),
      project.getExternalEventsAt(0),
      extension.getEventsFunctions().getEventsFunctionAt(0),
      extension.getEventsBasedBehaviors().getAt(0),
      extension.getEventsBasedObjects().getAt(0),
      extension,
    ].forEach((item, index) => {
      const element = gd.Serializer.fromJSObject(parts[index]);
      item.unserializeFrom(project, element);
      element.delete();
      expect(serialize(item)).toEqual(jsonParts[index]);
    });
    expect(project.getEventsReadingErrors().size()).toBe(0);
    project.delete();
  });

  describe('hidden parameters', () => {
    const makeEvents = (type, parameters) => [
      {
        type: 'BuiltinCommonInstructions::Standard',
        conditions: [],
        actions: [{ type: { value: type }, parameters }],
      },
    ];
    const write = (type, parameters) => {
      const project = makeProject();
      const events = project.getLayoutAt(0).getEvents();
      const element = gd.Serializer.fromJSObject(makeEvents(type, parameters));
      events.unserializeFrom(project, element);
      element.delete();
      const linesElement = new gd.SerializerElement();
      events.serializeToEventScript(project, linesElement);
      const lines = JSON.parse(gd.Serializer.toJSON(linesElement));
      linesElement.delete();
      project.delete();
      return lines[1].trim();
    };
    const read = (line) => {
      const project = makeProject();
      const events = project.getLayoutAt(0).getEvents();
      const element = gd.Serializer.fromJSObject(['always:', '  ' + line]);
      events.unserializeFrom(project, element);
      element.delete();
      const errors = project.getEventsReadingErrors().toJSArray();
      const parameters =
        errors.length || serialize(events)[0].actions[0].parameters;
      project.delete();
      return errors[0] || parameters;
    };

    it.each([
      // Instructions of GDevelop.
      ['Scene("A", no)', 'Scene', ['', '"A"', 'no']],
      ['Create(Coin, 1, 2)', 'Create', ['', 'Coin', '1', '2', '']],
      ['Delete(Coin)', 'Delete', ['Coin', '']],
      // Functions of extensions, with their metadata not loaded. "Ext" is in
      // the project, the other is missing.
      ['Ext::Function(1, 2)', 'Ext::Function', ['', '1', '2']],
      ['Ext::Behavior::Function(A, B)', 'Ext::Behavior::Function', ['A', 'B']],
      ['Missing::Function(1)', 'Missing::Function', ['', '1']],
      // All the parameters are kept if one could be lost.
      [
        'instruction({"type":{"value":"Missing::A"},"parameters":["1","2"],"allParameters":true})',
        'Missing::A',
        ['1', '2'],
      ],
    ])('writes and reads %s', (line, type, parameters) => {
      expect(write(type, parameters)).toBe(line);
      expect(read(line)).toEqual(parameters);
    });

    it('drops the values that are not used anymore', () => {
      expect(write('Delete', ['Coin', 'old', 'old'])).toBe('Delete(Coin)');
      expect(write('Ext::Function', ['', '1', '', ''])).toBe(
        'Ext::Function(1)'
      );
    });

    it('refuses too many parameters', () => {
      expect(read('Scene(, "A", no)')).toMatch('Too many parameters');
    });

    // Showing or hiding a parameter of an existing instruction moves the next
    // ones in the projects already saved: hide the instruction and add a new one
    // instead. HiddenParameters.json lists the existing instructions. To add new
    // ones to it, run the test with UPDATE=true.
    it('are the same for the instructions already in GDevelop', () => {
      const extensionsPath = path.join(__dirname, '../../Extensions');
      fs.readdirSync(extensionsPath)
        .map((name) => path.join(extensionsPath, name, 'JsExtension.js'))
        .filter((jsExtension) => fs.existsSync(jsExtension))
        .forEach((jsExtension) => {
          const extension = require(jsExtension).createExtension((t) => t, gd);
          gd.JsPlatform.get().addNewExtension(extension);
          extension.delete();
        });

      /** The types of the instructions, by the positions of their hidden parameters. */
      const typesByPositions = {};
      const addAll = (kind, instructions) =>
        instructions
          .keys()
          .toJSArray()
          .forEach((type) => {
            const metadata = instructions.get(type);
            const positions = [];
            for (let i = 0; i < metadata.getParametersCount(); i++)
              if (metadata.getParameter(i).isCodeOnly()) positions.push(i);
            const key = `${kind} ${positions.join()}`;
            (typesByPositions[key] = typesByPositions[key] || []).push(type);
          });
      const extensions = gd.JsPlatform.get().getAllPlatformExtensions();
      for (let i = 0; i < extensions.size(); i++) {
        const extension = extensions.at(i);
        addAll('Actions', extension.getAllActions());
        addAll('Conditions', extension.getAllConditions());
        for (const type of extension.getExtensionObjectsTypes().toJSArray()) {
          addAll('Actions', extension.getAllActionsForObject(type));
          addAll('Conditions', extension.getAllConditionsForObject(type));
        }
        for (const type of extension.getBehaviorsTypes().toJSArray()) {
          addAll('Actions', extension.getAllActionsForBehavior(type));
          addAll('Conditions', extension.getAllConditionsForBehavior(type));
        }
      }

      const file = path.join(__dirname, 'HiddenParameters.json');
      if (process.env.UPDATE) {
        const lines = Object.keys(typesByPositions)
          .sort()
          .map((key) => {
            const types = [...new Set(typesByPositions[key])].sort();
            return `  "${key}": ${JSON.stringify(types)}`;
          });
        fs.writeFileSync(file, `{\n${lines.join(',\n')}\n}\n`);
      }
      const expectedTypes = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const key of Object.keys(expectedTypes))
        expect(typesByPositions[key]).toEqual(
          expect.arrayContaining(expectedTypes[key])
        );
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
