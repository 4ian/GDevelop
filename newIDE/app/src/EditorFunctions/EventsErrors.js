// @flow
import {
  scanEventsForValidationErrors,
  type ValidationError,
} from '../Utils/EventsValidationScanner';
import { type EventPath } from '../Utils/EventPath';
import {
  makeScopeProjectScopedContainersAccessor,
  type ResolvedScope,
} from './Scope';

const MAX_LISTED_EVENTS_ERRORS = 10;

export const getEventId = (eventPath: EventPath): string =>
  `event-${eventPath.join('.')}`;

const renderEventsError = ({
  type,
  isCondition,
  instructionType,
  eventPath,
  parameterIndex,
  parameterValue,
  message,
  isReplacedByDefaultValue,
}: ValidationError): string => {
  const location = `${getEventId(eventPath)}, ${
    isCondition ? 'condition' : 'action'
  } ${instructionType}`;
  if (type === 'missing-instruction') {
    return `${location}: does not exist.`;
  }
  const parameterText =
    type === 'missing-parameter'
      ? `parameter ${(parameterIndex || 0) + 1} is missing.`
      : `invalid parameter \`${parameterValue || ''}\`.`;
  return [
    `${location}: ${parameterText}`,
    message,
    isReplacedByDefaultValue
      ? 'The game uses a default value (0 or an empty text) instead.'
      : '',
  ]
    .filter(Boolean)
    .join(' ');
};

/**
 * The errors that the events sheet underlines in red, as one line per error.
 * Only the errors of the events with one of the given ids, or of their
 * sub-events, are listed.
 */
export const getEventsErrors = ({
  project,
  resolvedScope,
  eventsFunction,
  eventsList,
  eventIds,
}: {|
  project: gdProject,
  resolvedScope: ResolvedScope,
  eventsFunction: gdEventsFunction | null,
  eventsList: gdEventsList,
  eventIds: Array<string>,
|}): Array<string> => {
  // External events used by no scene: there are no objects nor variables to
  // check them against.
  if (resolvedScope.externalEvents && !resolvedScope.layout) return [];
  // The errors of an extension of the store can't be fixed in the project.
  if (resolvedScope.readOnlyReason) return [];

  const { accessor, dispose } = makeScopeProjectScopedContainersAccessor(
    project,
    resolvedScope,
    eventsFunction
  );
  let validationErrors;
  try {
    validationErrors = scanEventsForValidationErrors(
      eventsList,
      accessor.get()
    );
  } catch (error) {
    // Never fail the call: the events may have just been applied, and would be
    // added a second time by a retry.
    console.error('Error while scanning events for errors:', error);
    return [];
  } finally {
    dispose();
  }

  const eventIdsSet = new Set(eventIds);
  const eventsErrors = [
    // The same mistake can be repeated in an event.
    ...new Set(
      validationErrors
        .filter(({ eventPath }) =>
          eventPath.some((_, index) =>
            eventIdsSet.has(getEventId(eventPath.slice(0, index + 1)))
          )
        )
        .map(renderEventsError)
    ),
  ];
  return eventsErrors.length > MAX_LISTED_EVENTS_ERRORS
    ? [
        ...eventsErrors.slice(0, MAX_LISTED_EVENTS_ERRORS),
        `... and ${eventsErrors.length -
          MAX_LISTED_EVENTS_ERRORS} more errors, not listed.`,
      ]
    : eventsErrors;
};
