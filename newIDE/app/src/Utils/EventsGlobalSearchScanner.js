// @flow
import { renderInstructionSentenceAsPlainText } from '../EventsSheet/EventsTree/TextRenderer';
import type { EventPath } from './EventPath';

import { mapFor } from './MapFor';
import type { SearchFilterParams } from './Search';

const gd: libGDevelop = global.gd;

export type GlobalSearchMatchContext = {|
  conditionText: string,
  actionText: string,
  otherText: string,
|};

export type GlobalSearchMatch = {|
  id: string,
  eventPath: EventPath,
  positionInList: number,
  eventType: string,
  context: GlobalSearchMatchContext,
|};

type BaseGroup = {|
  id: string,
  label: string,
  matches: Array<GlobalSearchMatch>,
|};

export type LayoutSearchGroup = {|
  ...BaseGroup,
  targetType: 'layout',
  name: string,
|};

export type ExternalEventsSearchGroup = {|
  ...BaseGroup,
  targetType: 'external-events',
  name: string,
|};

export type ExtensionSearchGroup = {|
  ...BaseGroup,
  targetType: 'extension',
  extensionName: string,
  functionName: string,
  behaviorName: ?string,
  objectName: ?string,
|};

export type GlobalSearchGroup =
  | LayoutSearchGroup
  | ExternalEventsSearchGroup
  | ExtensionSearchGroup;

export type GlobalSearchInputs = {|
  searchText: string,
  searchFilterParams: Required<SearchFilterParams>,
  /** Only events of these types are returned. Empty for any type. */
  eventTypes: Array<string>,
|};

export type EventsCountByType = { [eventType: string]: number };

const buildEventPtrToPathMap = (
  eventsList: gdEventsList,
  parentPath: EventPath = []
): Map<number, EventPath> => {
  const map = new Map<number, EventPath>();
  mapFor(0, eventsList.getEventsCount(), index => {
    const event = eventsList.getEventAt(index);
    const currentPath = [...parentPath, index];
    map.set(event.ptr, currentPath);

    if (event.canHaveSubEvents()) {
      const subEventsMap = buildEventPtrToPathMap(
        event.getSubEvents(),
        currentPath
      );
      subEventsMap.forEach((path, ptr) => map.set(ptr, path));
    }
  });
  return map;
};

const getEventAtPath = (
  eventsList: gdEventsList,
  path: EventPath
): ?gdBaseEvent => {
  let currentList = eventsList;
  for (let i = 0; i < path.length; i++) {
    const index = path[i];
    if (index >= currentList.getEventsCount()) return null;
    const event = currentList.getEventAt(index);
    if (i === path.length - 1) return event;
    if (!event.canHaveSubEvents()) return null;
    currentList = event.getSubEvents();
  }
  return null;
};

const listEventPathsOfTypes = (
  eventsList: gdEventsList,
  eventTypes: Array<string>,
  parentPath: EventPath = []
): Array<EventPath> => {
  const eventPaths: Array<EventPath> = [];
  mapFor(0, eventsList.getEventsCount(), index => {
    const event = eventsList.getEventAt(index);
    const eventPath = [...parentPath, index];
    if (eventTypes.includes(event.getType())) eventPaths.push(eventPath);
    if (event.canHaveSubEvents()) {
      eventPaths.push(
        ...listEventPathsOfTypes(event.getSubEvents(), eventTypes, eventPath)
      );
    }
  });
  return eventPaths;
};

type RawSearchResult = {|
  eventPath: EventPath,
  positionInList: number,
|};

const searchTextInEventsList = (
  eventsList: gdEventsList,
  inputs: GlobalSearchInputs
): Array<RawSearchResult> => {
  const eventPtrToPathMap = buildEventPtrToPathMap(eventsList);
  const eventsSearchResults = gd.EventsRefactorer.searchInEvents(
    gd.JsPlatform.get(),
    eventsList,
    inputs.searchText,
    inputs.searchFilterParams.matchCase,
    inputs.searchFilterParams.searchInConditions,
    inputs.searchFilterParams.searchInActions,
    inputs.searchFilterParams.searchInEventStrings,
    inputs.searchFilterParams.searchInEventSentences,
    inputs.searchFilterParams.searchInInstructionNames
  ).clone();

  // Extract paths and positions from the C++ search results,
  // then free the C++ vector promptly.
  const rawSearchResults: Array<RawSearchResult> = mapFor(
    0,
    eventsSearchResults.size(),
    index => {
      const eventsSearchResult = eventsSearchResults.at(index);
      if (!eventsSearchResult.isEventValid()) return null;

      const eventPath = eventPtrToPathMap.get(
        eventsSearchResult.getEvent().ptr
      );
      if (!eventPath) return null;

      return {
        eventPath,
        positionInList: eventsSearchResult.getPositionInList(),
      };
    }
  ).filter(Boolean);
  eventsSearchResults.delete();

  return rawSearchResults;
};

const searchInEventsList = (
  eventsList: gdEventsList,
  inputs: GlobalSearchInputs
): Array<GlobalSearchMatch> => {
  const rawSearchResults = inputs.searchText.trim()
    ? searchTextInEventsList(eventsList, inputs)
    : listEventPathsOfTypes(eventsList, inputs.eventTypes).map(eventPath => ({
        eventPath,
        positionInList: eventPath[eventPath.length - 1],
      }));

  // Build rich context (instruction sentences, metadata) from the raw
  // results — doing more calls to C++ here to complete the context.
  return rawSearchResults
    .map((rawSearchResult, index) => {
      const { eventPath, positionInList } = rawSearchResult;
      const event = getEventAtPath(eventsList, eventPath);
      if (!event) return null;

      const eventType = event.getType();
      if (
        inputs.eventTypes.length > 0 &&
        !inputs.eventTypes.includes(eventType)
      )
        return null;

      return {
        id: `${eventPath.join('-')}-${positionInList}-${index}`,
        eventPath,
        positionInList,
        eventType,
        context: getEventContext(
          event,
          inputs.searchText,
          inputs.searchFilterParams.matchCase
        ),
      };
    })
    .filter(Boolean);
};

const getInstructionSentence = (
  instruction: gdInstruction,
  isCondition: boolean
): string => {
  const instructionType = instruction.getType();

  const metadata = isCondition
    ? gd.MetadataProvider.getConditionMetadata(
        gd.JsPlatform.get(),
        instructionType
      )
    : gd.MetadataProvider.getActionMetadata(
        gd.JsPlatform.get(),
        instructionType
      );

  return renderInstructionSentenceAsPlainText(instruction, metadata);
};

const getFirstInstructionSentence = (
  instructionsList: gdInstructionsList,
  isCondition: boolean
): string => {
  if (instructionsList.size() === 0) return '';
  return getInstructionSentence(instructionsList.get(0), isCondition);
};

const findMatchingInstructionSentence = (
  instructionsList: gdInstructionsList,
  isCondition: boolean,
  searchText: string,
  matchCase: boolean
): string => {
  const needle = matchCase ? searchText : searchText.toLowerCase();
  const count = instructionsList.size();
  for (let i = 0; i < count; i++) {
    const sentence = getInstructionSentence(
      instructionsList.get(i),
      isCondition
    );
    const haystack = matchCase ? sentence : sentence.toLowerCase();
    if (haystack.includes(needle)) {
      return sentence;
    }
  }
  return '';
};

const getEventContextFromConditionsAndActions = (
  conditions: gdInstructionsList,
  actions: gdInstructionsList,
  searchText: string,
  matchCase: boolean
): GlobalSearchMatchContext => {
  const conditionSentence =
    findMatchingInstructionSentence(conditions, true, searchText, matchCase) ||
    getFirstInstructionSentence(conditions, true);
  const actionSentence =
    findMatchingInstructionSentence(actions, false, searchText, matchCase) ||
    getFirstInstructionSentence(actions, false);

  return {
    conditionText: conditionSentence,
    actionText: actionSentence,
    otherText: '',
  };
};

const otherContext = (text: string): GlobalSearchMatchContext => ({
  conditionText: '',
  actionText: '',
  otherText: text,
});

const getEventContext = (
  event: gdBaseEvent,
  searchText: string,
  matchCase: boolean
): GlobalSearchMatchContext => {
  const eventType = event.getType();
  switch (eventType) {
    case 'BuiltinCommonInstructions::Comment': {
      const comment = gd
        .asCommentEvent(event)
        .getComment()
        .trim();
      return otherContext(comment);
    }
    case 'BuiltinCommonInstructions::Group': {
      const groupName = gd
        .asGroupEvent(event)
        .getName()
        .trim();
      return otherContext(groupName ? `Group: ${groupName}` : 'Group');
    }
    case 'BuiltinCommonInstructions::JsCode': {
      const inlineCode = gd
        .asJsCodeEvent(event)
        .getInlineCode()
        .trim();
      return otherContext(
        inlineCode ? `JavaScript: ${inlineCode}` : 'JavaScript event'
      );
    }
    case 'BuiltinCommonInstructions::Link': {
      const target = gd
        .asLinkEvent(event)
        .getTarget()
        .trim();
      return otherContext(target ? `Link to: ${target}` : 'Link event');
    }
    case 'BuiltinCommonInstructions::Standard': {
      const standartEvent = gd.asStandardEvent(event);
      return getEventContextFromConditionsAndActions(
        standartEvent.getConditions(),
        standartEvent.getActions(),
        searchText,
        matchCase
      );
    }
    case 'BuiltinCommonInstructions::Else': {
      const elseEvent = gd.asElseEvent(event);
      return getEventContextFromConditionsAndActions(
        elseEvent.getConditions(),
        elseEvent.getActions(),
        searchText,
        matchCase
      );
    }
    case 'BuiltinCommonInstructions::While': {
      const whileEvent = gd.asWhileEvent(event);
      return getEventContextFromConditionsAndActions(
        whileEvent.getConditions(),
        whileEvent.getActions(),
        searchText,
        matchCase
      );
    }
    case 'BuiltinCommonInstructions::Repeat': {
      const repeatEvent = gd.asRepeatEvent(event);
      return getEventContextFromConditionsAndActions(
        repeatEvent.getConditions(),
        repeatEvent.getActions(),
        searchText,
        matchCase
      );
    }
    case 'BuiltinCommonInstructions::ForEach': {
      const forEachEvent = gd.asForEachEvent(event);
      return getEventContextFromConditionsAndActions(
        forEachEvent.getConditions(),
        forEachEvent.getActions(),
        searchText,
        matchCase
      );
    }
    case 'BuiltinCommonInstructions::ForEachChildVariable': {
      const forEachChildVariableEvent = gd.asForEachChildVariableEvent(event);
      return getEventContextFromConditionsAndActions(
        forEachChildVariableEvent.getConditions(),
        forEachChildVariableEvent.getActions(),
        searchText,
        matchCase
      );
    }
    default:
      return otherContext(`Event type: ${eventType}`);
  }
};

type CreateGlobalSearchGroup = (
  matches: Array<GlobalSearchMatch>
) => GlobalSearchGroup;

type EventsListVisitor = (
  eventsList: gdEventsList,
  createGroup: CreateGlobalSearchGroup
) => void;

const visitEventsListsOfFunctionsContainer = ({
  functionsContainer,
  behaviorName,
  objectName,
  extensionName,
  extensionFullName,
  visitEventsList,
}: {|
  functionsContainer: gdEventsFunctionsContainer,
  behaviorName: ?string,
  objectName: ?string,
  extensionName: string,
  extensionFullName: string,
  visitEventsList: EventsListVisitor,
|}) => {
  mapFor(0, functionsContainer.getEventsFunctionsCount(), functionIndex => {
    const eventsFunction = functionsContainer.getEventsFunctionAt(
      functionIndex
    );
    const functionName = eventsFunction.getName();

    visitEventsList(eventsFunction.getEvents(), matches => ({
      id: `extension:${extensionName}:${behaviorName || ''}:${objectName ||
        ''}:${functionName}`,
      label: behaviorName
        ? `${extensionFullName} / ${behaviorName} / ${functionName}`
        : objectName
        ? `${extensionFullName} / ${objectName} / ${functionName}`
        : `${extensionFullName} / ${functionName}`,
      targetType: 'extension',
      extensionName,
      functionName,
      behaviorName,
      objectName,
      matches,
    }));
  });
};

const visitEventsListsOfProject = (
  project: gdProject,
  includeStoreExtensions: boolean,
  visitEventsList: EventsListVisitor
) => {
  mapFor(0, project.getLayoutsCount(), index => {
    const layout = project.getLayoutAt(index);
    const name = layout.getName();
    visitEventsList(layout.getEvents(), matches => ({
      id: `layout:${name}`,
      label: name,
      targetType: 'layout',
      name,
      matches,
    }));
  });

  mapFor(0, project.getExternalEventsCount(), index => {
    const externalEvents = project.getExternalEventsAt(index);
    const name = externalEvents.getName();
    visitEventsList(externalEvents.getEvents(), matches => ({
      id: `external-events:${name}`,
      label: name,
      targetType: 'external-events',
      name,
      matches,
    }));
  });

  mapFor(0, project.getEventsFunctionsExtensionsCount(), extensionIndex => {
    const extension = project.getEventsFunctionsExtensionAt(extensionIndex);
    if (
      !includeStoreExtensions &&
      extension.getOriginName() === 'gdevelop-extension-store'
    ) {
      return;
    }
    const extensionName = extension.getName();
    const extensionFullName = extension.getFullName() || extensionName;

    visitEventsListsOfFunctionsContainer({
      functionsContainer: extension.getEventsFunctions(),
      behaviorName: null,
      objectName: null,
      extensionFullName,
      extensionName,
      visitEventsList,
    });

    const eventsBasedBehaviors = extension.getEventsBasedBehaviors();
    mapFor(0, eventsBasedBehaviors.getCount(), behaviorIndex => {
      const behavior = eventsBasedBehaviors.getAt(behaviorIndex);
      visitEventsListsOfFunctionsContainer({
        functionsContainer: behavior.getEventsFunctions(),
        behaviorName: behavior.getName(),
        objectName: null,
        extensionFullName,
        extensionName,
        visitEventsList,
      });
    });

    const eventsBasedObjects = extension.getEventsBasedObjects();
    mapFor(0, eventsBasedObjects.getCount(), objectIndex => {
      const object = eventsBasedObjects.getAt(objectIndex);
      visitEventsListsOfFunctionsContainer({
        functionsContainer: object.getEventsFunctions(),
        behaviorName: null,
        objectName: object.getName(),
        extensionFullName,
        extensionName,
        visitEventsList,
      });
    });
  });
};

/**
 * Search the events of the project. Without a search text, all the events
 * of the given types are returned (and none if no type is given).
 */
export const scanProjectForGlobalEventsSearch = (
  project: gdProject,
  inputs: GlobalSearchInputs
): Array<GlobalSearchGroup> => {
  const groups: Array<GlobalSearchGroup> = [];

  if (!inputs.searchText.trim() && inputs.eventTypes.length === 0)
    return groups;

  visitEventsListsOfProject(
    project,
    inputs.searchFilterParams.includeStoreExtensions,
    (eventsList, createGroup) => {
      const matches = searchInEventsList(eventsList, inputs);
      if (matches.length > 0) groups.push(createGroup(matches));
    }
  );

  return groups;
};

const addEventsCountByType = (
  eventsList: gdEventsList,
  eventsCountByType: EventsCountByType
) => {
  mapFor(0, eventsList.getEventsCount(), index => {
    const event = eventsList.getEventAt(index);
    const eventType = event.getType();
    eventsCountByType[eventType] = (eventsCountByType[eventType] || 0) + 1;
    if (event.canHaveSubEvents()) {
      addEventsCountByType(event.getSubEvents(), eventsCountByType);
    }
  });
};

export const getEventsCountByTypeOfProject = (
  project: gdProject,
  includeStoreExtensions: boolean
): EventsCountByType => {
  const eventsCountByType: EventsCountByType = {};
  visitEventsListsOfProject(project, includeStoreExtensions, eventsList =>
    addEventsCountByType(eventsList, eventsCountByType)
  );
  return eventsCountByType;
};
