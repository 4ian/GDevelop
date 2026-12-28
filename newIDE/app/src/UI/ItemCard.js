// @flow
import * as React from 'react';
import classNames from 'classnames';
import Text from './Text';
import Paper from './Paper';
import CircledIcon from './CircledIcon';
import classes from './ItemCard.module.css';

type Props = {|
  icon: React.Node,
  title: React.Node,
  /** Set it for a title written by a user, like a name. */
  disableTitleAutoTranslate?: boolean,
  /** Chips shown after the title (`StatusChip`...). */
  chips?: React.Node,
  /** The details shown under the title. */
  children?: React.Node,
  /** A button, shown on the right or below when there is not enough room. */
  action?: React.Node,
  /** Fade the icon and the title, for an item that is not active anymore. */
  faded?: boolean,
|};

/**
 * An outlined card for an item of a short list: an icon, a title followed by
 * chips, details and an action.
 */
const ItemCard = ({
  icon,
  title,
  disableTitleAutoTranslate,
  chips,
  children,
  action,
  faded,
}: Props): React.Node => (
  <Paper background="medium" variant="outlined">
    <div
      className={classNames({ [classes.card]: true, [classes.faded]: faded })}
    >
      <CircledIcon>{icon}</CircledIcon>
      <div className={classes.content}>
        <div className={classes.title}>
          <Text
            noMargin
            allowBrowserAutoTranslate={!disableTitleAutoTranslate}
            style={{ overflowWrap: 'anywhere', fontWeight: 'bold' }}
          >
            {title}
          </Text>
          {chips}
        </div>
        {children}
      </div>
      {action && <div className={classes.action}>{action}</div>}
    </div>
  </Paper>
);

export default ItemCard;
