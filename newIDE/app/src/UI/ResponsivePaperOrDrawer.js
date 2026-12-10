// @flow
import * as React from 'react';
import Paper from './Paper';
import { useResponsiveWindowSize } from './Responsive/ResponsiveWindowMeasurer';
import Drawer from '@material-ui/core/Drawer';

const styles = {
  paper: {
    display: 'flex',
    width: 250,
  },
  drawerPaper: {
    display: 'flex',
    maxWidth: '80%', // Ensure it can always be closed on small screens.
  },
  drawerContent: {
    display: 'flex',
    flex: 1,
    minHeight: 0,
  },
};

// The drawer is displayed on top of the app, so it must avoid by itself
// the notch/status bar on mobile devices (like the other drawers).
const drawerPaperProps = {
  style: styles.drawerPaper,
  className: 'safe-area-aware-right-container',
};

const drawerModalProps = {
  keepMounted: true,
};

/**
 * Display a Paper element, for medium/large screens, or a Drawer on small screens.
 */
export const ResponsivePaperOrDrawer = ({
  open,
  onClose,
  children,
}: {|
  open: boolean,
  onClose: () => void,
  children: React.Node,
|}): null | React.Node => {
  const { isMobile } = useResponsiveWindowSize();
  if (!isMobile) {
    if (!open) return null;
    return (
      <Paper style={styles.paper} background="medium">
        {children}
      </Paper>
    );
  }

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={drawerPaperProps}
      ModalProps={drawerModalProps}
    >
      <div style={styles.drawerContent} className="safe-area-aware-top-margin">
        {children}
      </div>
    </Drawer>
  );
};
