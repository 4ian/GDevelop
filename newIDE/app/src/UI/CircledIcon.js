// @flow
import * as React from 'react';
import classNames from 'classnames';
import classes from './CircledIcon.module.css';

type Props = {|
  children: React.Node,
  size?: 'default' | 'large',
|};

/**
 * An icon in a discreet circle, saying what a card, a row or an empty state is
 * about.
 */
const CircledIcon = ({ children, size }: Props): React.Node => (
  <span
    className={classNames({
      [classes.circle]: true,
      [classes.large]: size === 'large',
    })}
  >
    {children}
  </span>
);

export default CircledIcon;
