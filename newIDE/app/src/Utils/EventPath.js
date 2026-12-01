// @flow
import { mapFor } from './MapFor';

/**
 * Path to an event in the events tree: indices from root to the event.
 * Used for eventPaths, focusedEventPath, highlightedEventPaths, etc.
 */
export type EventPath = Array<number>;

/**
 * Map each event (identified by its C++ pointer) of an events list, including
 * sub-events, to its path. Useful for C++ workers that visit events without
 * giving their position.
 */
export const buildEventPtrToPathMap = (
  eventsList: gdEventsList,
  parentPath: EventPath = []
): Map<number, EventPath> => {
  const map = new Map<number, EventPath>();
  mapFor(0, eventsList.getEventsCount(), index => {
    const event = eventsList.getEventAt(index);
    const currentPath = [...parentPath, index];
    // $FlowFixMe[incompatible-type] - ptr is a number identifying the C++ object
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
