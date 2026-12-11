// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import Chip from '../../../UI/Chip';
import Text from '../../../UI/Text';
import { enumerateEventsMetadata } from '../../../EventsSheet/EnumerateEventsMetadata';
import type { EventsCountByType } from '../../../Utils/EventsGlobalSearchScanner';
import { styles } from './styles';

type EventTypeFiltersProps = {|
  /** The types of the events existing in the project. */
  projectEventsCountByType: EventsCountByType,
  /** The count displayed for each type: the events matching the search. */
  eventsCountByType: EventsCountByType,
  selectedEventTypes: Array<string>,
  onToggleEventType: (eventType: string) => void,
|};

export const EventTypeFilters = ({
  projectEventsCountByType,
  eventsCountByType,
  selectedEventTypes,
  onToggleEventType,
}: EventTypeFiltersProps): React.Node => {
  const eventsMetadata = React.useMemo(enumerateEventsMetadata, []);

  const eventTypeFilters = React.useMemo(
    () => {
      const knownEventTypes = new Set(eventsMetadata.map(({ type }) => type));
      return [
        ...eventsMetadata.map(({ type, fullName }) => ({
          type,
          label: fullName,
        })),
        // Events of an extension which is not loaded have no metadata.
        ...Object.keys(projectEventsCountByType)
          .filter(type => !knownEventTypes.has(type))
          .map(type => ({ type, label: type })),
      ].filter(({ type }) => !!projectEventsCountByType[type]);
    },
    [eventsMetadata, projectEventsCountByType]
  );

  if (eventTypeFilters.length === 0) return null;

  return (
    <div style={styles.eventTypeFilters}>
      <Text noMargin size="body-small" color="secondary">
        <Trans>Event types:</Trans>
      </Text>
      {eventTypeFilters.map(({ type, label }) => {
        const isSelected = selectedEventTypes.includes(type);
        const eventsCount = eventsCountByType[type] || 0;
        return (
          <Chip
            key={type}
            size="small"
            variant={isSelected ? 'default' : 'outlined'}
            color={isSelected ? 'primary' : 'default'}
            style={
              eventsCount === 0 && !isSelected
                ? styles.eventTypeFilterWithoutEvents
                : undefined
            }
            label={
              <>
                {label}
                <span style={styles.eventTypeFilterCount}>{eventsCount}</span>
              </>
            }
            onClick={() => onToggleEventType(type)}
          />
        );
      })}
    </div>
  );
};
