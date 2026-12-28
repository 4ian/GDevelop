// @flow
import * as React from 'react';
import classes from './DotSeparatedList.module.css';

type Props = {|
  children: React.Node,
|};

/**
 * Short pieces of text shown one after the other, separated by a dot. They
 * wrap on several lines when there is not enough room, without a dot at the
 * start of a line. To be used inside a `Text`.
 */
const DotSeparatedList = ({ children }: Props): React.Node => (
  <span className={classes.list}>
    {React.Children.toArray(children).map((child, index) => (
      <span key={index} className={classes.item}>
        {child}
      </span>
    ))}
  </span>
);

export default DotSeparatedList;
