// @flow
import * as React from 'react';
import GDevelopThemeContext from './Theme/GDevelopThemeContext';

const styles = {
  bar: {
    display: 'flex',
    height: 14,
    width: '100%',
    borderRadius: 3,
    overflow: 'hidden',
  },
};

export type ProportionBarSegment = {|
  key: string,
  percent: number,
  color: string,
|};

type Props = {|
  /** From the left. The rest of the bar is empty. */
  segments: Array<ProportionBarSegment>,
|};

/**
 * A horizontal bar split in parts, to compare proportions between several lines.
 * What it shows must also be written next to it.
 */
const ProportionBar = ({ segments }: Props): React.Node => {
  const gdevelopTheme = React.useContext(GDevelopThemeContext);
  return (
    <div
      aria-hidden
      style={{
        ...styles.bar,
        backgroundColor: gdevelopTheme.paper.backgroundColor.light,
      }}
    >
      {segments.map(({ key, percent, color }) => (
        <div
          key={key}
          style={{
            width: `${percent}%`,
            backgroundColor: color,
            flexShrink: 0,
          }}
        />
      ))}
    </div>
  );
};

export default ProportionBar;
