// @flow
import * as React from 'react';
import GDevelopThemeContext from '../UI/Theme/GDevelopThemeContext';
import { useShortcutMap } from '../KeyboardShortcuts';
import {
  getCommandNamesHandledByInGameEditor,
  type CommandName,
} from '../CommandPalette/CommandsList';
import PreferencesContext from '../MainFrame/Preferences/PreferencesContext';

export type InGameEditorSettings = {
  theme: {
    iconButtonSelectedBackgroundColor: string,
    iconButtonSelectedColor: string,
    toolbarBackgroundColor: string,
    toolbarSeparatorColor: string,
    textColorPrimary: string,
  },
  /**
   * The shortcuts handled by the in-game editor, by command name, in the same
   * format as the IDE shortcuts (for example "Shift+KeyW"). An empty string
   * means that the command has no shortcut.
   */
  shortcuts: { [CommandName]: string },
  isRealTime2DEditorEnabled: boolean,
};

const commandNamesHandledByInGameEditor = getCommandNamesHandledByInGameEditor();

/**
 * Generate the settings sent to the in-game editor, either at preview launch
 * or when there is a change in the settings.
 */
export const useInGameEditorSettings = (): InGameEditorSettings => {
  const gdevelopTheme = React.useContext(GDevelopThemeContext);
  const iconButtonSelectedBackgroundColor =
    gdevelopTheme.iconButton.selectedBackgroundColor;
  const iconButtonSelectedColor = gdevelopTheme.iconButton.selectedColor;
  const toolbarBackgroundColor = gdevelopTheme.toolbar.backgroundColor;
  const toolbarSeparatorColor = gdevelopTheme.toolbar.separatorColor;
  const textColorPrimary = gdevelopTheme.text.color.primary;

  const shortcutMap = useShortcutMap();
  const shortcuts = React.useMemo(
    () =>
      commandNamesHandledByInGameEditor.reduce(
        (shortcuts: { [CommandName]: string }, commandName) => {
          shortcuts[commandName] = shortcutMap[commandName] || '';
          return shortcuts;
        },
        {}
      ),
    [shortcutMap]
  );

  const { getUseRealTime2DEditor } = React.useContext(PreferencesContext);
  const useRealTime2DEditor = getUseRealTime2DEditor();

  const inGameEditorSettings = React.useMemo<InGameEditorSettings>(
    () => ({
      theme: {
        iconButtonSelectedBackgroundColor,
        iconButtonSelectedColor,
        toolbarBackgroundColor,
        toolbarSeparatorColor,
        textColorPrimary,
      },
      shortcuts,
      isRealTime2DEditorEnabled: useRealTime2DEditor,
    }),
    [
      iconButtonSelectedBackgroundColor,
      iconButtonSelectedColor,
      toolbarBackgroundColor,
      toolbarSeparatorColor,
      textColorPrimary,
      shortcuts,
      useRealTime2DEditor,
    ]
  );

  return inGameEditorSettings;
};
