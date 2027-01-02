// @flow
import Clipboard from '../Utils/Clipboard';
import { SafeExtractor } from '../Utils/SafeExtractor';
import {
  type SelectionState,
  getSelectedEvents,
  hasInstructionSelected,
  hasInstructionsListSelected,
  getSelectedInstructionsContexts,
  type InstructionsListContext,
  getLastSelectedEventContext,
  getLastSelectedInstructionContext,
  getLastSelectedInstructionsListsContext,
} from './SelectionHandler';
import {
  serializeToJSObject,
  unserializeFromJSObject,
} from '../Utils/Serializer';
import { throwIfEventsCannotBeRead } from '../Utils/EventScriptStorage';
import { showErrorBox } from '../UI/Messages/MessageBox';

const gd: libGDevelop = global.gd;

export const CLIPBOARD_KIND = 'EventsAndInstructions';

// The first line of the EventScript copied from projects saving their events as
// EventScript, to recognize it.
const EVENTS_HEADER = '# GDevelop events';
const INSTRUCTIONS_HEADER = '# GDevelop conditions and actions';

type ClipboardContent = {|
  eventsList: Array<any>,
  eventsCount: number,
  actionsList: Array<any>,
  actionsCount: number,
  conditionsList: Array<any>,
  conditionsCount: number,
|};

const readEventScript = (text: string): ClipboardContent => {
  const project = gd.ProjectHelper.createNewGDJSProject();
  const eventsList = new gd.EventsList();
  try {
    unserializeFromJSObject(eventsList, text, 'unserializeFrom', project);
    throwIfEventsCannotBeRead(project);
    const events = serializeToJSObject(eventsList);
    // Conditions and actions are copied inside an event.
    const areInstructions = text.trimStart().startsWith(INSTRUCTIONS_HEADER);
    const actions = areInstructions
      ? events.flatMap(event => event.actions || [])
      : [];
    const conditions = areInstructions
      ? events.flatMap(event => event.conditions || [])
      : [];
    return {
      eventsList: areInstructions ? [] : events,
      eventsCount: areInstructions ? 0 : events.length,
      actionsList: actions,
      actionsCount: actions.length,
      conditionsList: conditions,
      conditionsCount: conditions.length,
    };
  } finally {
    eventsList.delete();
    project.delete();
  }
};

// The clipboard is read several times with the same text: to know what can be
// pasted, then to paste it.
let lastReadEventScript: ?{|
  text: string,
  content: ?ClipboardContent,
  error: ?Error,
|} = null;

/** @throws EventsReadingError if the clipboard has EventScript with an error. */
const getClipboardContent = (): any => {
  const text = Clipboard.getText();
  const header = text.trimStart();
  if (
    !header.startsWith(EVENTS_HEADER) &&
    !header.startsWith(INSTRUCTIONS_HEADER)
  )
    return Clipboard.get(CLIPBOARD_KIND);

  let readEventScriptResult = lastReadEventScript;
  if (!readEventScriptResult || readEventScriptResult.text !== text) {
    try {
      readEventScriptResult = {
        text,
        content: readEventScript(text),
        error: null,
      };
    } catch (error) {
      readEventScriptResult = { text, content: null, error };
    }
    lastReadEventScript = readEventScriptResult;
  }
  if (readEventScriptResult.error) throw readEventScriptResult.error;
  return readEventScriptResult.content;
};

const getClipboardContentToPaste = (): any => {
  try {
    return getClipboardContent();
  } catch (error) {
    showErrorBox({
      message: `The copied events can't be pasted because of an error in their text. ${
        error.message
      }`,
      rawError: error,
      errorId: 'paste-event-script-error',
      doNotReport: true,
    });
    return null;
  }
};

const hasClipboardContent = (
  countPropertyName: 'eventsCount' | 'conditionsCount' | 'actionsCount'
): boolean => {
  try {
    const count = SafeExtractor.extractNumberProperty(
      getClipboardContent(),
      countPropertyName
    );
    return count !== null && count > 0;
  } catch (error) {
    // Let the user paste, to see the error.
    return true;
  }
};

export const hasClipboardEvents = (): boolean =>
  hasClipboardContent('eventsCount');

export const hasClipboardConditions = (): boolean =>
  hasClipboardContent('conditionsCount');

export const hasClipboardActions = (): boolean =>
  hasClipboardContent('actionsCount');

const addAllSubEvents = (
  event: gdBaseEvent,
  events: Set<gdBaseEvent>
): void => {
  const subEvents = event.getSubEvents();
  for (let i = 0; i < subEvents.getEventsCount(); i++) {
    const subEvent = subEvents.getEventAt(i);
    events.add(subEvent);
    addAllSubEvents(subEvent, events);
  }
};

const excludeEventsChildren = (
  events: Array<gdBaseEvent>
): Array<gdBaseEvent> => {
  const filteredEvents: Array<gdBaseEvent> = [];
  const allChildren = new Set<gdBaseEvent>();
  // Children may come first because the selection is ordered by selection time.
  for (const event of events) {
    if (!allChildren.has(event)) {
      addAllSubEvents(event, allChildren);
    }
  }
  for (const event of events) {
    if (!allChildren.has(event)) {
      filteredEvents.push(event);
    }
  }
  return filteredEvents;
};

/**
 * @returns false if some events can't be written as EventScript.
 */
const copyAsEventScript = (
  project: gdProject,
  header: string,
  eventsList: gdEventsList
): boolean => {
  const element = new gd.SerializerElement();
  try {
    eventsList.serializeToEventScript(project, element);
    const lines = JSON.parse(gd.Serializer.toJSON(element));
    if (lines.some(line => typeof line !== 'string')) return false;
    Clipboard.setText([header, ...lines].join('\n') + '\n');
    return true;
  } finally {
    element.delete();
  }
};

const copyInstructionsAsEventScript = (
  project: gdProject,
  conditionsList: gdInstructionsList,
  actionsList: gdInstructionsList
) => {
  const eventsList = new gd.EventsList();
  const event = gd.asStandardEvent(
    eventsList.insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0)
  );
  event
    .getConditions()
    .insertInstructions(conditionsList, 0, conditionsList.size(), 0);
  event.getActions().insertInstructions(actionsList, 0, actionsList.size(), 0);
  const isCopied = copyAsEventScript(project, INSTRUCTIONS_HEADER, eventsList);
  eventsList.delete();
  return isCopied;
};

export const copySelectionToClipboard = (
  project: gdProject,
  selection: SelectionState,
  getIndexes: (Array<gdBaseEvent>) => Array<number>
) => {
  const eventsList = new gd.EventsList();
  const actionsList = new gd.InstructionsList();
  const conditionsList = new gd.InstructionsList();

  const unorderedEvents = excludeEventsChildren(getSelectedEvents(selection));
  const eventIndexes = getIndexes(unorderedEvents);
  const sortedEvents = unorderedEvents
    .map((event, i) => ({ event, index: eventIndexes[i] }))
    .sort((a, b) => a.index - b.index);

  for (const { event } of sortedEvents) {
    eventsList.insertEvent(event, eventsList.getEventsCount());
  }

  getSelectedInstructionsContexts(selection).forEach(instructionContext => {
    if (instructionContext.isCondition) {
      conditionsList.insert(
        instructionContext.instruction,
        conditionsList.size()
      );
    } else {
      actionsList.insert(instructionContext.instruction, actionsList.size());
    }
  });

  const hasEvents = eventsList.getEventsCount() > 0;
  const hasInstructions = conditionsList.size() > 0 || actionsList.size() > 0;
  const isCopiedAsEventScript =
    project.areEventsSavedAsEventScript() &&
    // Both can't be in the same script.
    hasEvents !== hasInstructions &&
    (hasEvents
      ? copyAsEventScript(project, EVENTS_HEADER, eventsList)
      : copyInstructionsAsEventScript(project, conditionsList, actionsList));

  if (!isCopiedAsEventScript) {
    Clipboard.set(CLIPBOARD_KIND, {
      eventsList: serializeToJSObject(eventsList),
      eventsCount: eventsList.getEventsCount(),
      actionsList: serializeToJSObject(actionsList),
      actionsCount: actionsList.size(),
      conditionsList: serializeToJSObject(conditionsList),
      conditionsCount: conditionsList.size(),
    });
  }

  eventsList.delete();
  actionsList.delete();
  conditionsList.delete();
};

export const pasteEventsFromClipboardInSelection = (
  project: gdProject,
  selection: SelectionState
): boolean => {
  const lastSelectEventContext = getLastSelectedEventContext(selection);
  if (!lastSelectEventContext || !hasClipboardEvents()) return false;

  const clipboardContent = getClipboardContentToPaste();
  const eventsListContent = SafeExtractor.extractArrayProperty(
    clipboardContent,
    'eventsList'
  );
  if (!eventsListContent) return false;

  const eventsList = new gd.EventsList();
  unserializeFromJSObject(
    eventsList,
    eventsListContent,
    'unserializeFrom',
    project
  );

  lastSelectEventContext.eventsList.insertEvents(
    eventsList,
    0,
    eventsList.getEventsCount(),
    lastSelectEventContext.indexInList
  );
  eventsList.delete();

  return true;
};

export const pasteInstructionsFromClipboardInSelection = (
  project: gdProject,
  selection: SelectionState
): boolean => {
  if (
    (!hasInstructionSelected(selection) &&
      !hasInstructionsListSelected(selection)) ||
    (!hasClipboardConditions() && !hasClipboardActions())
  )
    return false;

  const clipboardContent = getClipboardContentToPaste();
  const actionsListContent = SafeExtractor.extractArrayProperty(
    clipboardContent,
    'actionsList'
  );
  const conditionsListContent = SafeExtractor.extractArrayProperty(
    clipboardContent,
    'conditionsList'
  );
  if (!actionsListContent || !conditionsListContent) return false;

  const actionsList = new gd.InstructionsList();
  const conditionsList = new gd.InstructionsList();
  unserializeFromJSObject(
    actionsList,
    actionsListContent,
    'unserializeFrom',
    project
  );
  unserializeFromJSObject(
    conditionsList,
    conditionsListContent,
    'unserializeFrom',
    project
  );

  const lastSelectedInstructionContext = getLastSelectedInstructionContext(
    selection
  );
  if (lastSelectedInstructionContext) {
    if (lastSelectedInstructionContext.isCondition) {
      lastSelectedInstructionContext.instrsList.insertInstructions(
        conditionsList,
        0,
        conditionsList.size(),
        lastSelectedInstructionContext.indexInList
      );
    } else {
      lastSelectedInstructionContext.instrsList.insertInstructions(
        actionsList,
        0,
        actionsList.size(),
        lastSelectedInstructionContext.indexInList
      );
    }
  }
  const lastSelectedInstructionsListsContext = getLastSelectedInstructionsListsContext(
    selection
  );
  if (lastSelectedInstructionsListsContext) {
    if (lastSelectedInstructionsListsContext.isCondition) {
      lastSelectedInstructionsListsContext.instrsList.insertInstructions(
        conditionsList,
        0,
        conditionsList.size(),
        lastSelectedInstructionsListsContext.instrsList.size()
      );
    } else {
      lastSelectedInstructionsListsContext.instrsList.insertInstructions(
        actionsList,
        0,
        actionsList.size(),
        lastSelectedInstructionsListsContext.instrsList.size()
      );
    }
  }
  conditionsList.delete();
  actionsList.delete();

  return true;
};

export const pasteInstructionsFromClipboardInInstructionsList = (
  project: gdProject,
  instructionsListContext: InstructionsListContext
): void | boolean => {
  if (!hasClipboardConditions() && !hasClipboardActions()) return false;

  const clipboardContent = getClipboardContentToPaste();
  const actionsListContent = SafeExtractor.extractArrayProperty(
    clipboardContent,
    'actionsList'
  );
  const conditionsListContent = SafeExtractor.extractArrayProperty(
    clipboardContent,
    'conditionsList'
  );
  if (!actionsListContent || !conditionsListContent) return;

  const actionsList = new gd.InstructionsList();
  const conditionsList = new gd.InstructionsList();
  unserializeFromJSObject(
    actionsList,
    actionsListContent,
    'unserializeFrom',
    project
  );
  unserializeFromJSObject(
    conditionsList,
    conditionsListContent,
    'unserializeFrom',
    project
  );

  if (instructionsListContext.isCondition) {
    instructionsListContext.instrsList.insertInstructions(
      conditionsList,
      0,
      conditionsList.size(),
      instructionsListContext.instrsList.size()
    );
  } else {
    instructionsListContext.instrsList.insertInstructions(
      actionsList,
      0,
      actionsList.size(),
      instructionsListContext.instrsList.size()
    );
  }
  conditionsList.delete();
  actionsList.delete();

  return true;
};
