// @flow
import * as React from 'react';
import Paper from '../../UI/Paper';
import Text from '../../UI/Text';
import { useResponsiveWindowSize } from '../../UI/Responsive/ResponsiveWindowMeasurer';

const styles = {
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 8px 8px 12px',
  },
  rowOnMobile: { flexDirection: 'column', alignItems: 'stretch' },
  texts: { flex: 1, minWidth: 0 },
  title: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4,
    marginBottom: 2,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    flexShrink: 0,
  },
};

type Props = {|
  /** Can be written by a player: always shown as plain text. */
  title: string,
  chips?: React.Node,
  details: React.Node,
  actions: React.Node,
|};

/** An item, a counter or a player, with what the creator can do with it. */
const OnlineDataRow = ({
  title,
  chips,
  details,
  actions,
}: Props): React.Node => {
  const { isMobile } = useResponsiveWindowSize();
  return (
    <Paper background="medium">
      <div style={{ ...styles.row, ...(isMobile ? styles.rowOnMobile : {}) }}>
        <div style={styles.texts}>
          <div style={styles.title}>
            <Text
              noMargin
              allowSelection
              allowBrowserAutoTranslate={false}
              style={{ fontWeight: 'bold', overflowWrap: 'anywhere' }}
            >
              {title}
            </Text>
            {chips}
          </div>
          <Text size="body-small" color="secondary" noMargin>
            {details}
          </Text>
        </div>
        <div style={styles.actions}>{actions}</div>
      </div>
    </Paper>
  );
};

export default OnlineDataRow;
