// @flow

import * as React from 'react';
import { LineStackLayout } from '../UI/Layout';
import CompactFieldLabel from '../UI/CompactFieldLabel';

const styles = {
  leftColumn: { flex: 2, minWidth: 0, maxWidth: 150 },
  rightColumn: { flex: 3, minWidth: 25 },
};
type Props = {|
  label: string,
  markdownDescription?: ?string,
  field: React.Node,
  labelColor?: 'primary' | 'secondary',
  labelMaxWidth?: number,
|};

const CompactPropertiesEditorRowField = (props: Props): React.Node => {
  return (
    <LineStackLayout noMargin alignItems="center" expand>
      <div
        style={
          props.labelMaxWidth
            ? { ...styles.leftColumn, maxWidth: props.labelMaxWidth }
            : styles.leftColumn
        }
      >
        <CompactFieldLabel
          label={props.label}
          markdownDescription={props.markdownDescription}
          labelColor={props.labelColor}
        />
      </div>
      <div style={styles.rightColumn}>{props.field}</div>
    </LineStackLayout>
  );
};

export default CompactPropertiesEditorRowField;
