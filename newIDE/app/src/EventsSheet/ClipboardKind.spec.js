// @flow
import {
  copySelectionToClipboard,
  hasClipboardActions,
  hasClipboardConditions,
  hasClipboardEvents,
  pasteEventsFromClipboardInSelection,
  pasteInstructionsFromClipboardInInstructionsList,
} from './ClipboardKind';
import {
  getInitialSelection,
  selectEvent,
  selectInstruction,
} from './SelectionHandler';
import Clipboard from '../Utils/Clipboard';
import {
  serializeToJSObject,
  unserializeFromJSObject,
} from '../Utils/Serializer';
import { ProjectScopedContainersAccessor } from '../InstructionOrExpression/EventsScope';
import { showErrorBox } from '../UI/Messages/MessageBox';

jest.mock('../UI/Messages/MessageBox', () => ({ showErrorBox: jest.fn() }));

const gd: libGDevelop = global.gd;

const jsonEvents = [
  {
    type: 'BuiltinCommonInstructions::Standard',
    conditions: [
      { type: { value: 'CollisionNP' }, parameters: ['A', 'B', '', '', ''] },
    ],
    actions: [
      { type: { value: 'Delete' }, parameters: ['A', ''] },
      { type: { value: 'Scene' }, parameters: ['', '"Level 2"', 'no'] },
    ],
  },
  { type: 'BuiltinCommonInstructions::Else', conditions: [], actions: [] },
];

describe('Copy and paste of events and instructions', () => {
  let project: gdProject;
  let events: gdEventsList;
  let otherProject: gdProject;
  let otherEvents: gdEventsList;

  beforeEach(() => {
    // $FlowFixMe[prop-missing]
    showErrorBox.mockClear();
    project = gd.ProjectHelper.createNewGDJSProject();
    events = project.insertNewLayout('Scene', 0).getEvents();
    unserializeFromJSObject(events, jsonEvents, 'unserializeFrom', project);
    otherProject = gd.ProjectHelper.createNewGDJSProject();
    otherEvents = otherProject.insertNewLayout('Scene', 0).getEvents();
    otherEvents.insertNewEvent(
      otherProject,
      'BuiltinCommonInstructions::Standard',
      0
    );
  });
  afterEach(() => {
    project.delete();
    otherProject.delete();
  });

  const makeEventContext = (
    ofProject: gdProject,
    eventsList: gdEventsList,
    index: number
  ) => ({
    eventsList,
    event: eventsList.getEventAt(index),
    indexInList: index,
    projectScopedContainersAccessor: new ProjectScopedContainersAccessor({
      project: ofProject,
      layout: ofProject.getLayoutAt(0),
    }),
  });

  const copyEvents = () => {
    let selection = getInitialSelection();
    [0, 1].forEach(index => {
      selection = selectEvent(
        selection,
        makeEventContext(project, events, index),
        true
      );
    });
    copySelectionToClipboard(project, selection, () => [0, 1]);
  };

  const copyInstructions = () => {
    const eventContext = makeEventContext(project, events, 0);
    const standardEvent = gd.asStandardEvent(eventContext.event);
    let selection = getInitialSelection();
    [
      { isCondition: true, list: standardEvent.getConditions(), index: 0 },
      { isCondition: false, list: standardEvent.getActions(), index: 1 },
    ].forEach(({ isCondition, list, index }) => {
      selection = selectInstruction(
        eventContext,
        selection,
        {
          isCondition,
          instrsList: list,
          instruction: list.get(index),
          indexInList: index,
        },
        true
      );
    });
    copySelectionToClipboard(project, selection, () => []);
  };

  const pasteEvents = () =>
    pasteEventsFromClipboardInSelection(
      otherProject,
      selectEvent(
        getInitialSelection(),
        makeEventContext(otherProject, otherEvents, 0)
      )
    );

  [false, true].forEach(isEventScript => {
    describe(isEventScript ? 'as EventScript' : 'as JSON', () => {
      beforeEach(() => project.setEventsSavedAsEventScript(isEventScript));

      // Pasting does not depend on the format used by the project.
      it('copies and pastes events in another project', () => {
        copyEvents();
        expect(Clipboard.getText().startsWith('# GDevelop events')).toBe(
          isEventScript
        );
        expect(hasClipboardEvents()).toBe(true);
        expect(hasClipboardConditions()).toBe(false);
        expect(hasClipboardActions()).toBe(false);
        expect(pasteEvents()).toBe(true);
        expect(serializeToJSObject(otherEvents).slice(0, 2)).toEqual(
          jsonEvents
        );
      });

      it('copies and pastes conditions and actions in another project', () => {
        copyInstructions();
        expect(
          Clipboard.getText().startsWith('# GDevelop conditions and actions')
        ).toBe(isEventScript);
        expect(hasClipboardEvents()).toBe(false);
        expect(hasClipboardConditions()).toBe(true);
        expect(hasClipboardActions()).toBe(true);

        const event = gd.asStandardEvent(otherEvents.getEventAt(0));
        [
          { isCondition: true, instrsList: event.getConditions() },
          { isCondition: false, instrsList: event.getActions() },
        ].forEach(instructionsListContext => {
          pasteInstructionsFromClipboardInInstructionsList(
            otherProject,
            instructionsListContext
          );
        });
        expect(serializeToJSObject(otherEvents)).toEqual([
          {
            type: 'BuiltinCommonInstructions::Standard',
            conditions: [jsonEvents[0].conditions[0]],
            actions: [jsonEvents[0].actions[1]],
          },
        ]);
      });
    });
  });

  it('copies a readable text, that can be changed before being pasted', () => {
    project.setEventsSavedAsEventScript(true);
    copyEvents();
    expect(Clipboard.getText()).toMatchInlineSnapshot(`
"# GDevelop events (all the parameters are written: the hidden ones are empty, keep them)
if CollisionNP(A, B, , , ):
  Delete(A, )
  Scene(, \\"Level 2\\", no)
else:
  pass
"
`);

    Clipboard.setText(
      '\n' +
        Clipboard.getText()
          .replace('Level 2', 'Level 3')
          .replace(/\n/g, '\r\n')
    );
    expect(pasteEvents()).toBe(true);
    expect(serializeToJSObject(otherEvents)[0].actions[1].parameters[1]).toBe(
      '"Level 3"'
    );
  });

  it('explains why a text with a mistake is not pasted', () => {
    Clipboard.setText('# GDevelop events\nif A(:\n');
    expect(hasClipboardEvents()).toBe(true);
    expect(pasteEvents()).toBe(false);
    expect(showErrorBox).toHaveBeenCalledTimes(1);
    expect(otherEvents.getEventsCount()).toBe(1);
    expect(otherProject.getEventsReadingErrors().size()).toBe(0);
  });

  it('ignores any other text', () => {
    Clipboard.setText('always:\n  Delete(A, )');
    expect(hasClipboardEvents()).toBe(false);
    expect(pasteEvents()).toBe(false);
    expect(showErrorBox).not.toHaveBeenCalled();
  });
});
