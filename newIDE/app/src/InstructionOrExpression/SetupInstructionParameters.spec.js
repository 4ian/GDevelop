// @flow
import {
  enumerateObjectAndBehaviorsInstructions,
  enumerateFreeInstructions,
} from './EnumerateInstructions';
import { setupInstructionParameters } from './SetupInstructionParameters';
import { ProjectScopedContainersAccessor } from '../InstructionOrExpression/EventsScope';

const gd: libGDevelop = global.gd;

// $FlowFixMe[incompatible-type]
// $FlowFixMe[missing-local-annot]
// $FlowFixMe[cannot-resolve-name]
const makeFakeI18n = (fakeI18n): I18nType => ({
  ...fakeI18n,
  _: message => message.id,
});

describe('setupInstructionParameters', () => {
  it('sets the proper number of parameters', () => {
    // $FlowFixMe[invalid-constructor]
    const project = new gd.ProjectHelper.createNewGDJSProject();
    const layout = project.insertNewLayout('Scene', 0);
    const objectName = 'MySpriteObject';
    layout.getObjects().insertNewObject(project, 'Sprite', objectName, 0);
    const projectScopedContainersAccessor = new ProjectScopedContainersAccessor(
      {
        project,
        layout,
      }
    );

    // Simulate that we select an instruction
    const enumeratedInstructions = enumerateFreeInstructions(
      false,
      project,
      makeFakeI18n()
    );
    const playMusicInstruction = enumeratedInstructions.find(
      enumeratedInstruction => enumeratedInstruction.type === 'PlayMusic'
    );

    if (!playMusicInstruction) {
      throw new Error('PlayMusic action was not found');
    }

    const instruction = new gd.Instruction();
    setupInstructionParameters(
      project,
      projectScopedContainersAccessor,
      instruction,
      playMusicInstruction.metadata
    );

    // Check that parameters were created
    expect(instruction.getParametersCount()).toBe(5);
    expect(instruction.getParameter(0).getPlainString()).toBe('');
    expect(instruction.getParameter(1).getPlainString()).toBe('');
    expect(instruction.getParameter(2).getPlainString()).toBe('');
    expect(instruction.getParameter(3).getPlainString()).toBe('');
    expect(instruction.getParameter(4).getPlainString()).toBe('');
  });

  it('sets the proper number of parameters and the object name', () => {
    // $FlowFixMe[invalid-constructor]
    const project = new gd.ProjectHelper.createNewGDJSProject();
    const layout = project.insertNewLayout('Scene', 0);
    const objectName = 'MySpriteObject';
    const behaviorName = 'Animation';
    layout.getObjects().insertNewObject(project, 'Sprite', objectName, 0);
    const projectScopedContainersAccessor = new ProjectScopedContainersAccessor(
      {
        project,
        layout,
      }
    );

    // Simulate that we select an instruction for the object
    const enumeratedInstructions = enumerateObjectAndBehaviorsInstructions(
      false,
      project.getObjects(),
      layout.getObjects(),
      objectName,
      project,
      makeFakeI18n()
    );
    const setAnimationNameInstruction = enumeratedInstructions.find(
      enumeratedInstruction =>
        enumeratedInstruction.type ===
        'AnimatableCapability::AnimatableBehavior::SetName'
    );

    if (!setAnimationNameInstruction) {
      throw new Error('SetAnimationName action was not found');
    }

    const instruction = new gd.Instruction();
    setupInstructionParameters(
      project,
      projectScopedContainersAccessor,
      instruction,
      setAnimationNameInstruction.metadata,
      objectName
    );

    // Check that parameters were created and the object name set
    expect(instruction.getParametersCount()).toBe(4);
    expect(instruction.getParameter(0).getPlainString()).toBe(objectName);
    expect(instruction.getParameter(1).getPlainString()).toBe(behaviorName);
    // Operator - defaults to '=' when not set
    expect(instruction.getParameter(2).getPlainString()).toBe('=');
    // Operand
    expect(instruction.getParameter(3).getPlainString()).toBe('');
  });

  it('sets the proper parameters for a behavior', () => {
    // $FlowFixMe[invalid-constructor]
    const project = new gd.ProjectHelper.createNewGDJSProject();
    const layout = project.insertNewLayout('Scene', 0);
    const objectName = 'MySpriteObject';
    const object = layout
      .getObjects()
      .insertNewObject(project, 'Sprite', objectName, 0);
    object.addNewBehavior(
      project,
      'PlatformBehavior::PlatformerObjectBehavior',
      'PlatformerObject'
    );
    const projectScopedContainersAccessor = new ProjectScopedContainersAccessor(
      {
        project,
        layout,
      }
    );

    // Simulate that we select an instruction of the object behavior
    const enumeratedInstructions = enumerateObjectAndBehaviorsInstructions(
      false,
      project.getObjects(),
      layout.getObjects(),
      objectName,
      project,
      makeFakeI18n()
    );
    const jumpSpeedInstruction = enumeratedInstructions.find(
      enumeratedInstruction =>
        enumeratedInstruction.type === 'PlatformBehavior::JumpSpeed'
    );

    if (!jumpSpeedInstruction) {
      throw new Error('PlatformBehavior::JumpSpeed action was not found');
    }

    const instruction = new gd.Instruction();
    setupInstructionParameters(
      project,
      projectScopedContainersAccessor,
      instruction,
      jumpSpeedInstruction.metadata,
      objectName
    );

    // Check that parameters were created, the object name and behavior set
    expect(instruction.getParametersCount()).toBe(4);
    expect(instruction.getParameter(0).getPlainString()).toBe(objectName);
    expect(instruction.getParameter(1).getPlainString()).toBe(
      'PlatformerObject'
    );
    expect(instruction.getParameter(2).getPlainString()).toBe('='); // Operator defaults to '='
    expect(instruction.getParameter(3).getPlainString()).toBe('');
  });

  it('sets the proper parameters for a behavior, selecting the first behavior if multiple', () => {
    // $FlowFixMe[invalid-constructor]
    const project = new gd.ProjectHelper.createNewGDJSProject();
    const layout = project.insertNewLayout('Scene', 0);
    const objectName = 'MySpriteObject';
    const object = layout
      .getObjects()
      .insertNewObject(project, 'Sprite', objectName, 0);
    object.addNewBehavior(
      project,
      'PlatformBehavior::PlatformerObjectBehavior',
      'FirstPlatformerObject'
    );
    object.addNewBehavior(
      project,
      'PlatformBehavior::PlatformerObjectBehavior',
      'OtherPlatformerObject'
    );
    const projectScopedContainersAccessor = new ProjectScopedContainersAccessor(
      {
        project,
        layout,
      }
    );

    // Simulate that we select an instruction of the object behavior
    const enumeratedInstructions = enumerateObjectAndBehaviorsInstructions(
      false,
      project.getObjects(),
      layout.getObjects(),
      objectName,
      project,
      makeFakeI18n()
    );
    const jumpSpeedInstruction = enumeratedInstructions.find(
      enumeratedInstruction =>
        enumeratedInstruction.type === 'PlatformBehavior::JumpSpeed'
    );

    if (!jumpSpeedInstruction) {
      throw new Error('PlatformBehavior::JumpSpeed action was not found');
    }

    const instruction = new gd.Instruction();
    setupInstructionParameters(
      project,
      projectScopedContainersAccessor,
      instruction,
      jumpSpeedInstruction.metadata,
      objectName
    );

    // Check that parameters were created, the object name and behavior set
    expect(instruction.getParametersCount()).toBe(4);
    expect(instruction.getParameter(0).getPlainString()).toBe(objectName);
    expect(instruction.getParameter(1).getPlainString()).toBe(
      'FirstPlatformerObject'
    );
  });

  it('sets the proper parameters for a behavior, changing it if a wrong behavior name is entered', () => {
    // $FlowFixMe[invalid-constructor]
    const project = new gd.ProjectHelper.createNewGDJSProject();
    const layout = project.insertNewLayout('Scene', 0);
    const objectName = 'MySpriteObject';
    const object = layout
      .getObjects()
      .insertNewObject(project, 'Sprite', objectName, 0);
    object.addNewBehavior(
      project,
      'PlatformBehavior::PlatformerObjectBehavior',
      'FirstPlatformerObject'
    );
    object.addNewBehavior(
      project,
      'PlatformBehavior::PlatformerObjectBehavior',
      'OtherPlatformerObject'
    );
    const projectScopedContainersAccessor = new ProjectScopedContainersAccessor(
      {
        project,
        layout,
      }
    );

    // Simulate that we select an instruction of the object behavior
    const enumeratedInstructions = enumerateObjectAndBehaviorsInstructions(
      false,
      project.getObjects(),
      layout.getObjects(),
      objectName,
      project,
      makeFakeI18n()
    );
    const jumpSpeedInstruction = enumeratedInstructions.find(
      enumeratedInstruction =>
        enumeratedInstruction.type === 'PlatformBehavior::JumpSpeed'
    );

    if (!jumpSpeedInstruction) {
      throw new Error('PlatformBehavior::JumpSpeed action was not found');
    }

    const instruction = new gd.Instruction();
    instruction.setParametersCount(4);
    instruction.setParameter(0, objectName);
    instruction.setParameter(1, 'WrongName');
    setupInstructionParameters(
      project,
      projectScopedContainersAccessor,
      instruction,
      jumpSpeedInstruction.metadata,
      objectName
    );

    // Check that parameters were created, the object name and behavior set
    expect(instruction.getParametersCount()).toBe(4);
    expect(instruction.getParameter(0).getPlainString()).toBe(objectName);
    expect(instruction.getParameter(1).getPlainString()).toBe(
      'FirstPlatformerObject'
    );
  });

  it('sets the proper parameters for a behavior, letting an existing behavior name if it is valid', () => {
    // $FlowFixMe[invalid-constructor]
    const project = new gd.ProjectHelper.createNewGDJSProject();
    const layout = project.insertNewLayout('Scene', 0);
    const objectName = 'MySpriteObject';
    const object = layout
      .getObjects()
      .insertNewObject(project, 'Sprite', objectName, 0);
    object.addNewBehavior(
      project,
      'PlatformBehavior::PlatformerObjectBehavior',
      'FirstPlatformerObject'
    );
    object.addNewBehavior(
      project,
      'PlatformBehavior::PlatformerObjectBehavior',
      'OtherPlatformerObject'
    );
    const projectScopedContainersAccessor = new ProjectScopedContainersAccessor(
      {
        project,
        layout,
      }
    );

    // Simulate that we select an instruction of the object behavior
    const enumeratedInstructions = enumerateObjectAndBehaviorsInstructions(
      false,
      project.getObjects(),
      layout.getObjects(),
      objectName,
      project,
      makeFakeI18n()
    );
    const jumpSpeedInstruction = enumeratedInstructions.find(
      enumeratedInstruction =>
        enumeratedInstruction.type === 'PlatformBehavior::JumpSpeed'
    );

    if (!jumpSpeedInstruction) {
      throw new Error('PlatformBehavior::JumpSpeed action was not found');
    }

    const instruction = new gd.Instruction();
    instruction.setParametersCount(4);
    instruction.setParameter(0, objectName);
    instruction.setParameter(1, 'OtherPlatformerObject');
    setupInstructionParameters(
      project,
      projectScopedContainersAccessor,
      instruction,
      jumpSpeedInstruction.metadata,
      objectName
    );

    // Check that parameters were created, the object name and behavior set
    expect(instruction.getParametersCount()).toBe(4);
    expect(instruction.getParameter(0).getPlainString()).toBe(objectName);
    expect(instruction.getParameter(1).getPlainString()).toBe(
      'OtherPlatformerObject'
    );
  });

  describe('parameters left by a previous instruction type', () => {
    const setUpInstruction = ({
      isCondition,
      type,
      parameters,
    }: {|
      isCondition: boolean,
      type: string,
      parameters: Array<string>,
    |}): gdInstruction => {
      // $FlowFixMe[invalid-constructor]
      const project = new gd.ProjectHelper.createNewGDJSProject();
      const layout = project.insertNewLayout('Scene', 0);
      layout.getVariables().insertNew('MyVariable', 0);
      const projectScopedContainersAccessor = new ProjectScopedContainersAccessor(
        { project, layout }
      );
      const instructionMetadata = isCondition
        ? gd.MetadataProvider.getConditionMetadata(
            project.getCurrentPlatform(),
            type
          )
        : gd.MetadataProvider.getActionMetadata(
            project.getCurrentPlatform(),
            type
          );

      const instruction = new gd.Instruction();
      instruction.setType(type);
      instruction.setParametersCount(parameters.length);
      parameters.forEach((parameter, index) =>
        instruction.setParameter(index, parameter)
      );
      setupInstructionParameters(
        project,
        projectScopedContainersAccessor,
        instruction,
        instructionMetadata
      );
      return instruction;
    };

    it('replaces an operator where a true/false value is expected by false', () => {
      const instruction = setUpInstruction({
        isCondition: true,
        type: 'BooleanVariable',
        parameters: ['MyVariable', '='],
      });

      expect(instruction.getParameter(1).getPlainString()).toBe('False');
    });

    it('keeps true/false values', () => {
      const instruction = setUpInstruction({
        isCondition: true,
        type: 'BooleanVariable',
        parameters: ['MyVariable', 'True'],
      });

      expect(instruction.getParameter(1).getPlainString()).toBe('True');
    });

    it('replaces an operator not supported by the value type', () => {
      const instruction = setUpInstruction({
        isCondition: false,
        type: 'SetStringVariable',
        parameters: ['MyVariable', '-', '"Hello"'],
      });

      expect(instruction.getParameter(1).getPlainString()).toBe('=');
      expect(instruction.getParameter(2).getPlainString()).toBe('"Hello"');
    });

    it('replaces a true/false value where a relational operator is expected', () => {
      const instruction = setUpInstruction({
        isCondition: true,
        type: 'StringVariable',
        parameters: ['MyVariable', 'True', '"Hello"'],
      });

      expect(instruction.getParameter(1).getPlainString()).toBe('=');
    });

    it('keeps a relational operator not offered for the value type', () => {
      const instruction = setUpInstruction({
        isCondition: true,
        type: 'StringVariable',
        parameters: ['MyVariable', '<', '"Hello"'],
      });

      expect(instruction.getParameter(1).getPlainString()).toBe('<');
    });
  });
});
