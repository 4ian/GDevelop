// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import ButtonBase from '@material-ui/core/ButtonBase';
import Menu from '@material-ui/core/Menu';
import MenuItem from '@material-ui/core/MenuItem';
import ListSubheader from '@material-ui/core/ListSubheader';
import Paper from '../../UI/Paper';
import Text from '../../UI/Text';
import ChevronArrowBottom from '../../UI/CustomSvgIcons/ChevronArrowBottom';
import Check from '../../UI/CustomSvgIcons/Check';
import { type AiPermissionMode } from '../AiPermissionMode';
import classes from './AiPermissionModeSelector.module.css';

type Props = {|
  aiPermissionMode: AiPermissionMode,
  onChoose: (aiPermissionMode: AiPermissionMode) => void,
  disabled?: boolean,
|};

const styles = {
  paper: { borderRadius: 8, display: 'flex' },
  button: {
    padding: '4px 4px 4px 6px',
    fontSize: 12,
    fontFamily: 'var(--gdevelop-modern-font-family)',
    color: 'inherit',
    whiteSpace: 'nowrap',
    display: 'flex',
    alignItems: 'center',
    gap: 2,
  },
  chevronIcon: { fontSize: 20 },
  subheader: { lineHeight: '20px', paddingTop: 4, paddingBottom: 4 },
  menuItem: { whiteSpace: 'normal', maxWidth: 320 },
  menuItemContent: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 16,
  },
  checkIcon: { fontSize: 20, flexShrink: 0 },
};

const modes: Array<{|
  aiPermissionMode: AiPermissionMode,
  name: React.Node,
  description: React.Node,
  pillClassName: string,
|}> = [
  {
    aiPermissionMode: 'ask-before-edits',
    name: <Trans>Ask</Trans>,
    description: <Trans>The AI asks before each change to your game.</Trans>,
    pillClassName: classes.pillAsk,
  },
  {
    aiPermissionMode: 'auto-edit',
    name: <Trans>Auto edit</Trans>,
    description: (
      <Trans>
        The AI edits your game, and asks before publishing or deleting something
        online.
      </Trans>
    ),
    pillClassName: classes.pillAuto,
  },
  {
    aiPermissionMode: 'allow-all',
    name: <Trans>Allow all</Trans>,
    description: (
      <Trans>
        The AI also publishes and deletes online without asking. It still asks
        before using credits or losing unsaved changes.
      </Trans>
    ),
    pillClassName: classes.pillAll,
  },
];

const AiPermissionModeSelector = ({
  aiPermissionMode,
  onChoose,
  disabled,
}: Props): React.Node => {
  const [anchorEl, setAnchorEl] = React.useState(null);
  const currentMode =
    modes.find(mode => mode.aiPermissionMode === aiPermissionMode) || modes[1];

  return (
    <>
      <Paper
        background="light"
        style={{ ...styles.paper, opacity: disabled ? 0.5 : 1 }}
      >
        <ButtonBase
          id="ask-ai-permission-mode-button"
          data-ai-permission-mode={aiPermissionMode}
          onClick={event => setAnchorEl(event.currentTarget)}
          disabled={disabled}
          style={styles.button}
        >
          <span className={`${classes.pill} ${currentMode.pillClassName}`}>
            {currentMode.name}
          </span>
          <ChevronArrowBottom style={styles.chevronIcon} />
        </ButtonBase>
      </Paper>
      <Menu
        anchorEl={anchorEl}
        open={!!anchorEl}
        onClose={() => setAnchorEl(null)}
        MenuListProps={{ dense: true }}
      >
        <ListSubheader disableSticky style={styles.subheader}>
          <Trans>For this game:</Trans>
        </ListSubheader>
        {modes.map(mode => (
          <MenuItem
            key={mode.aiPermissionMode}
            id={`ask-ai-permission-mode-${mode.aiPermissionMode}`}
            selected={mode.aiPermissionMode === aiPermissionMode}
            style={styles.menuItem}
            onClick={() => {
              onChoose(mode.aiPermissionMode);
              setAnchorEl(null);
            }}
          >
            <div style={styles.menuItemContent}>
              <div>
                <Text noMargin>{mode.name}</Text>
                <Text noMargin size="body-small" color="secondary">
                  {mode.description}
                </Text>
              </div>
              {mode.aiPermissionMode === aiPermissionMode ? (
                <Check style={styles.checkIcon} />
              ) : (
                <span style={styles.checkIcon} />
              )}
            </div>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

export default AiPermissionModeSelector;
