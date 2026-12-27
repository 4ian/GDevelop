// @flow
import * as React from 'react';
import { type FileMetadataAndStorageProviderName } from '../ProjectsStorage';
import { type MessageDescriptor } from '../Utils/i18n/MessageDescriptor.flow';

/**
 * Opens a project in the editor, in place of the opened one if any. Null
 * outside of the editor.
 */
export type OpenProject = (
  fileMetadataAndStorageProviderName: FileMetadataAndStorageProviderName,
  options: ?{|
    openAllScenes?: boolean,
    ignoreUnsavedChanges?: boolean,
    ignoreAutoSave?: boolean,
    openingMessage?: ?MessageDescriptor,
    forceOpenAskAiEditor?: boolean,
  |}
) => Promise<void>;

const OpenProjectContext: React.Context<OpenProject | null> = React.createContext<OpenProject | null>(
  null
);

export default OpenProjectContext;
