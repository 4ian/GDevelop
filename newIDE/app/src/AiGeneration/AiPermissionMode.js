// @flow
import * as React from 'react';
import PreferencesContext from '../MainFrame/Preferences/PreferencesContext';

/**
 * What the AI of GDevelop does without asking the user, for a project:
 * - 'ask-before-edits': nothing, each edit of the project is asked.
 * - 'auto-edit': it edits the project. Publishing or deleting something
 *   online is asked.
 * - 'allow-all': it also publishes and deletes online.
 * Whatever the mode, what uses credits or loses unsaved changes is asked.
 */
export type AiPermissionMode = 'ask-before-edits' | 'auto-edit' | 'allow-all';

export const useAiPermissionMode = (
  projectId: ?string
): {|
  aiPermissionMode: AiPermissionMode,
  setAiPermissionMode: (aiPermissionMode: AiPermissionMode) => void,
|} => {
  const {
    values: {
      automaticallyApplyAiRequestEditsByProjectId,
      automaticallyAllowAiOnlineActionsByProjectId,
    },
    setAutomaticallyApplyAiRequestEditsForProjectId,
    setAutomaticallyAllowAiOnlineActionsForProjectId,
  } = React.useContext(PreferencesContext);

  // Without a project there is nowhere to save a choice: the default applies.
  const aiPermissionMode =
    projectId == null
      ? 'auto-edit'
      : automaticallyApplyAiRequestEditsByProjectId[projectId] === false
      ? 'ask-before-edits'
      : automaticallyAllowAiOnlineActionsByProjectId[projectId] === true
      ? 'allow-all'
      : 'auto-edit';

  const setAiPermissionMode = React.useCallback(
    (newAiPermissionMode: AiPermissionMode) => {
      if (projectId == null) return;
      setAutomaticallyApplyAiRequestEditsForProjectId(
        projectId,
        newAiPermissionMode !== 'ask-before-edits'
      );
      setAutomaticallyAllowAiOnlineActionsForProjectId(
        projectId,
        newAiPermissionMode === 'allow-all'
      );
    },
    [
      projectId,
      setAutomaticallyApplyAiRequestEditsForProjectId,
      setAutomaticallyAllowAiOnlineActionsForProjectId,
    ]
  );

  return { aiPermissionMode, setAiPermissionMode };
};
