// @flow
import { type SerializedExtension } from './GDevelopServices/Extension';
import { serializeToJSObject, unserializeFromJSObject } from './Serializer';

const gd: libGDevelop = global.gd;

/**
 * The events of a project are EventScript that can't be read: hand-written
 * with a mistake, or written by a newer version of GDevelop. The project must
 * not be used, otherwise it could be saved without these events.
 */
export class EventsReadingError extends Error {
  constructor(errors: Array<string>) {
    // There can be an error for each function, quoting a line of any length.
    super(
      errors
        .slice(0, 3)
        .map(error => (error.length > 300 ? error.slice(0, 300) + '…' : error))
        .join('\n')
    );
    this.name = 'EventsReadingError';
  }
}

export const throwIfEventsCannotBeRead = (project: gdProject) => {
  const errors = project.getEventsReadingErrors().toJSArray();
  if (errors.length > 0) throw new EventsReadingError(errors);
};

const hasEventScript = (serializedContent: any): boolean =>
  !!serializedContent &&
  typeof serializedContent === 'object' &&
  Object.keys(serializedContent).some(key => {
    const value = serializedContent[key];
    const isEventScript =
      key === 'events' &&
      (typeof value === 'string' ||
        (Array.isArray(value) && value.some(line => typeof line === 'string')));
    return isEventScript || hasEventScript(value);
  });

/**
 * Get an extension with its events as JSON objects, to look at them, compare
 * them, or be sure that they can be read before replacing an extension (events
 * can be EventScript in the files of extensions).
 *
 * @throws EventsReadingError
 */
export const getSerializedExtensionWithJsonEvents = (
  serializedExtension: SerializedExtension
): SerializedExtension => {
  if (!hasEventScript(serializedExtension)) return serializedExtension;

  const project = gd.ProjectHelper.createNewGDJSProject();
  try {
    const extension = project.insertNewEventsFunctionsExtension(
      serializedExtension.name,
      0
    );
    unserializeFromJSObject(
      extension,
      serializedExtension,
      'unserializeFrom',
      project
    );
    throwIfEventsCannotBeRead(project);
    const {
      eventsFunctions,
      eventsBasedBehaviors,
      eventsBasedObjects,
    } = serializeToJSObject(extension);
    return {
      ...serializedExtension,
      eventsFunctions,
      eventsBasedBehaviors,
      eventsBasedObjects,
    };
  } finally {
    project.delete();
  }
};
