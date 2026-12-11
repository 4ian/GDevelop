// @flow
import * as React from 'react';
import SceneIcon from '../../../UI/CustomSvgIcons/Scene';
import ExternalEventsIcon from '../../../UI/CustomSvgIcons/ExternalEvents';
import ExtensionIcon from '../../../UI/CustomSvgIcons/Extension';
import type {
  EventsCountByType,
  GlobalSearchGroup,
  GlobalSearchMatch,
} from '../../../Utils/EventsGlobalSearchScanner';
import type { EventPath } from '../../../Utils/EventPath';
import { enumerateEventsMetadata } from '../../../EventsSheet/EnumerateEventsMetadata';

export const getEventPathLabel = (path: EventPath): string =>
  path.length ? path.map(index => index + 1).join(' > ') : '-';

export const deduplicateEventPaths = (
  matches: Array<GlobalSearchMatch>
): Array<EventPath> => {
  const uniquePathByKey = new Map<string, EventPath>();
  matches.forEach(match => {
    const key = match.eventPath.join('.');
    if (!uniquePathByKey.has(key)) {
      uniquePathByKey.set(key, match.eventPath);
    }
  });
  return [...uniquePathByKey.values()];
};

export const getGroupIcon = (group: GlobalSearchGroup): React.Node => {
  switch (group.targetType) {
    case 'layout':
      return <SceneIcon />;
    case 'external-events':
      return <ExternalEventsIcon />;
    case 'extension':
      return <ExtensionIcon />;
    default:
      return null;
  }
};

export const filterGroupsByEventTypes = (
  groups: Array<GlobalSearchGroup>,
  eventTypes: Array<string>
): Array<GlobalSearchGroup> =>
  eventTypes.length === 0
    ? groups
    : groups
        .map(group => ({
          ...group,
          matches: group.matches.filter(match =>
            eventTypes.includes(match.eventType)
          ),
        }))
        .filter(group => group.matches.length > 0);

export const getMatchesCountByEventType = (
  groups: Array<GlobalSearchGroup>
): EventsCountByType => {
  const matchesCountByEventType: EventsCountByType = {};
  groups.forEach(group =>
    group.matches.forEach(match => {
      matchesCountByEventType[match.eventType] =
        (matchesCountByEventType[match.eventType] || 0) + 1;
    })
  );
  return matchesCountByEventType;
};

export type EventTypeFilter = {| eventType: string, label: string |};

/** The filters for the types of the events existing in the project. */
export const getEventTypeFilters = (
  projectEventsCountByType: EventsCountByType
): Array<EventTypeFilter> => {
  const eventsMetadata = enumerateEventsMetadata();
  const knownEventTypes = new Set(eventsMetadata.map(({ type }) => type));
  return [
    ...eventsMetadata.map(({ type, fullName }) => ({
      eventType: type,
      label: fullName,
    })),
    // Events of an extension which is not loaded have no metadata.
    ...Object.keys(projectEventsCountByType)
      .filter(eventType => !knownEventTypes.has(eventType))
      .map(eventType => ({ eventType, label: eventType })),
  ].filter(({ eventType }) => !!projectEventsCountByType[eventType]);
};
