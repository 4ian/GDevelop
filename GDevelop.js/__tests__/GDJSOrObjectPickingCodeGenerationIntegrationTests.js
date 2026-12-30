const initializeGDevelopJs = require('../../Binaries/embuild/GDevelop.js/libGD.js');
const { makeMinimalGDJSMock } = require('../TestUtils/GDJSMocks');
const {
  generateCompiledEventsFromSerializedEvents,
} = require('../TestUtils/CodeGenerationHelpers.js');

describe('libGD.js - GDJS "Or" object picking integration tests', () => {
  let gd = null;
  beforeAll(async () => {
    gd = await initializeGDevelopJs();
  });

  const objectNames = ['ObjectA', 'ObjectB', 'ObjectC'];

  const makeInstruction = (value, parameters, subInstructions = []) => ({
    type: { value },
    parameters,
    subInstructions,
  });
  /** Picks the instances having the given number as "MyVariable". */
  const pick = (objectName, expression) =>
    makeInstruction('VarObjet', [
      objectName,
      'MyVariable',
      '=',
      String(expression),
    ]);
  const pickNone = (objectName) => pick(objectName, 999);
  const pickAllExcept = (objectName, expression) => {
    const instruction = pick(objectName, expression);
    return { ...instruction, type: { ...instruction.type, inverted: true } };
  };
  const always = makeInstruction('Egal', ['1', '=', '1']);
  const never = makeInstruction('Egal', ['1', '=', '0']);
  const or = (...subInstructions) =>
    makeInstruction('BuiltinCommonInstructions::Or', [], subInstructions);
  const and = (...subInstructions) =>
    makeInstruction('BuiltinCommonInstructions::And', [], subInstructions);
  const not = (...subInstructions) =>
    makeInstruction('BuiltinCommonInstructions::Not', [], subInstructions);
  const touch = (objectName) =>
    makeInstruction('ModVarObjet', [objectName, 'Touched', '+', '1']);
  const touchAll = objectNames.map(touch);

  const makeEvent = (conditions, actions, events = []) => ({
    type: 'BuiltinCommonInstructions::Standard',
    conditions,
    actions,
    events,
  });

  /**
   * Run the events with 3 instances of each object, having 1, 2 and 3 as
   * "MyVariable". For each object, returns how many times each instance was
   * touched: "010" means that only the second one was, once.
   */
  const runEvents = (events, { useDeprecatedOrConditionPicking } = {}) => {
    const serializerElement = gd.Serializer.fromJSObject(events);
    const runCompiledEvents = generateCompiledEventsFromSerializedEvents(
      gd,
      serializerElement,
      {
        parameterTypes: {
          ObjectA: 'object',
          ObjectB: 'object',
          ObjectC: 'object',
        },
      }
    );
    serializerElement.delete();

    const { gdjs, runtimeScene } = makeMinimalGDJSMock();
    gdjs.useDeprecatedOrConditionPicking = !!useDeprecatedOrConditionPicking;
    const instances = objectNames.map((objectName) =>
      [1, 2, 3].map((value) => {
        const object = runtimeScene.createObject(objectName);
        object.getVariables().get('MyVariable').setNumber(value);
        return object;
      })
    );
    const getTouched = () =>
      instances
        .map((objects) =>
          objects
            .map((object) => object.getVariables().get('Touched').getAsNumber())
            .join('')
        )
        .join(' ');
    runCompiledEvents(
      gdjs,
      runtimeScene,
      instances.map((objects, index) => {
        const objectsLists = new gdjs.Hashtable();
        objectsLists.put(objectNames[index], objects.slice());
        return objectsLists;
      })
    );
    return { touched: getTouched(), getTouched, runtimeScene };
  };
  const getTouched = (conditions, options) =>
    runEvents([makeEvent(conditions, touchAll)], options).touched;

  describe('picks what each true sub-condition would pick alone in an event', () => {
    const subConditions = {
      A1: pick('ObjectA', 1),
      A2: pick('ObjectA', 2),
      'no A': pickNone('ObjectA'),
      B2: pick('ObjectB', 2),
      'no B': pickNone('ObjectB'),
      always,
      never,
      'A1 and B1': and(pick('ObjectA', 1), pick('ObjectB', 1)),
      'A1 and no B': and(pick('ObjectA', 1), pickNone('ObjectB')),
      'no A, using B in an expression': pick(
        'ObjectA',
        'ObjectB.Variable(MyVariable) + 998'
      ),
      'A1 or always': or(pick('ObjectA', 1), always),
      'not A1': not(pick('ObjectA', 1)),
    };
    const names = Object.keys(subConditions);

    const mergeTouched = (allTouched) =>
      allTouched.reduce(
        (merged, touched) =>
          merged
            .split('')
            .map((character, index) =>
              character === ' ' ? ' ' : +(character > 0 || touched[index] > 0)
            )
            .join(''),
        '000 000 000'
      );

    [
      ['when nothing was picked before', []],
      ['when objects were picked before', [pickAllExcept('ObjectA', 3)]],
    ].forEach(([description, previousConditions]) => {
      it(description, () => {
        const touchedAlone = {};
        names.forEach((name) => {
          touchedAlone[name] = getTouched([
            ...previousConditions,
            subConditions[name],
          ]);
        });

        const combinations = names.flatMap((name1) => [
          [name1],
          ...names.flatMap((name2) => [
            [name1, name2],
            [name1, name2, 'A2'],
            [name1, name2, 'always'],
          ]),
        ]);
        combinations.forEach((combination) => {
          expect([
            combination,
            getTouched([
              ...previousConditions,
              or(...combination.map((name) => subConditions[name])),
            ]),
          ]).toEqual([
            combination,
            mergeTouched(combination.map((name) => touchedAlone[name])),
          ]);
        });
      });
    });
  });

  it('lets actions and conditions use an object when a true sub-condition does not use it', () => {
    // "Button is clicked OR Escape is pressed", with only the key pressed.
    expect(getTouched([or(pickNone('ObjectA'), always)])).toBe('111 111 111');
    expect(
      getTouched([or(pickNone('ObjectA'), always), pick('ObjectA', 2)])
    ).toBe('010 111 111');
    expect(
      runEvents([
        makeEvent(
          [or(pickNone('ObjectA'), always)],
          [],
          [makeEvent([pick('ObjectA', 2)], [touch('ObjectA')])]
        ),
      ]).touched
    ).toBe('010 000 000');
  });

  it('keeps the objects picked before when a true sub-condition does not use them', () => {
    const previousCondition = pickAllExcept('ObjectA', 3);
    expect(
      getTouched([previousCondition, or(pickNone('ObjectA'), always)])
    ).toBe('110 111 111');
    expect(
      getTouched([previousCondition, or(pick('ObjectA', 1), always)])
    ).toBe('110 111 111');
  });

  it('only picks the objects of the true sub-conditions when all of them use the object', () => {
    expect(getTouched([or(pick('ObjectA', 1), pick('ObjectA', 3))])).toBe(
      '101 111 111'
    );
    expect(getTouched([or(pick('ObjectA', 1), never)])).toBe('100 111 111');
  });

  it('picks all instances of an object not used by the true sub-condition', () => {
    // "Door is touched OR Coin is touched", with only a door touched.
    expect(getTouched([or(pick('ObjectA', 1), pickNone('ObjectB'))])).toBe(
      '100 111 111'
    );
  });

  it('is false when empty or when all sub-conditions are false', () => {
    expect(getTouched([or()])).toBe('000 000 000');
    expect(getTouched([or(pickNone('ObjectA'), never)])).toBe('000 000 000');
  });

  it('keeps picked objects when used in a "Not"', () => {
    expect(
      getTouched([
        pickAllExcept('ObjectA', 3),
        not(or(pickNone('ObjectA'), never)),
      ])
    ).toBe('110 111 111');
  });

  it('gives the picked objects to an asynchronous action', () => {
    const { getTouched, runtimeScene } = runEvents([
      makeEvent(
        [pickAllExcept('ObjectA', 3), or(pickNone('ObjectA'), always)],
        [makeInstruction('Wait', ['1']), touch('ObjectA')]
      ),
    ]);
    expect(getTouched()).toBe('000 000 000');
    runtimeScene.getAsyncTasksManager().markAllFakeAsyncTasksAsFinished();
    runtimeScene.getAsyncTasksManager().processTasks(runtimeScene);
    expect(getTouched()).toBe('110 000 000');
  });

  it('unpicks objects not used by true sub-conditions in projects using the deprecated behavior', () => {
    const options = { useDeprecatedOrConditionPicking: true };
    expect(getTouched([or(pickNone('ObjectA'), always)], options)).toBe(
      '000 111 111'
    );
    expect(
      getTouched([pick('ObjectA', 2), or(pickNone('ObjectA'), always)], options)
    ).toBe('000 111 111');
    expect(
      getTouched([or(pick('ObjectA', 1), pickNone('ObjectB'))], options)
    ).toBe('100 000 111');
    // A false sub-condition after a true one was considered as true.
    expect(
      getTouched(
        [or(always, pick('ObjectA', 'ObjectB.Variable(MyVariable) + 998'))],
        options
      )
    ).toBe('000 111 111');
  });

  describe('project flag', () => {
    const saveAndOpen = (project, changeSerializedProject = () => {}) => {
      const element = new gd.SerializerElement();
      project.serializeTo(element);
      const serializedProject = JSON.parse(gd.Serializer.toJSON(element));
      element.delete();
      changeSerializedProject(serializedProject);

      const newElement = gd.Serializer.fromJSObject(serializedProject);
      const newProject = gd.ProjectHelper.createNewGDJSProject();
      newProject.unserializeFrom(newElement);
      newElement.delete();
      return newProject;
    };

    it('uses the deprecated behavior only for projects from before 5.7.291', () => {
      const project = gd.ProjectHelper.createNewGDJSProject();
      expect(project.getUseDeprecatedOrConditionPicking()).toBe(false);

      const oldProject = saveAndOpen(project, (serializedProject) => {
        delete serializedProject.properties.useDeprecatedOrConditionPicking;
        serializedProject.gdVersion = { major: 5, minor: 7, build: 290 };
      });
      expect(oldProject.getUseDeprecatedOrConditionPicking()).toBe(true);

      const newerProject = saveAndOpen(project, (serializedProject) => {
        delete serializedProject.properties.useDeprecatedOrConditionPicking;
        serializedProject.gdVersion = { major: 5, minor: 7, build: 291 };
      });
      expect(newerProject.getUseDeprecatedOrConditionPicking()).toBe(false);

      [project, oldProject, newerProject].forEach((project) =>
        project.delete()
      );
    });

    it('is kept when a project is saved and opened again', () => {
      const project = gd.ProjectHelper.createNewGDJSProject();
      [false, true].forEach((value) => {
        project.setUseDeprecatedOrConditionPicking(value);
        const openedProject = saveAndOpen(project);
        expect(openedProject.getUseDeprecatedOrConditionPicking()).toBe(value);
        openedProject.delete();
      });
      project.delete();
    });
  });
});
