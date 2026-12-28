// @flow
import * as React from 'react';
import classNames from 'classnames';
import Text from '../Text';
import classes from './RadioCardGroup.module.css';

export type RadioCardOption<T> = {|
  value: T,
  label: React.Node,
  description?: React.Node,
  disabled?: boolean,
  /** The id of the radio input of the card. */
  id?: string,
|};

type Props<T> = {|
  options: Array<RadioCardOption<T>>,
  value: T,
  onChange: (value: T) => void,
  disabled?: boolean,
  id?: string,
  /** What is chosen, for screen readers. */
  ariaLabel?: string,
|};

/**
 * A choice between a few exclusive options that need an explanation, shown as
 * a column of cards with a title and a description.
 */
const RadioCardGroup = <T>({
  options,
  value,
  onChange,
  disabled,
  id,
  ariaLabel,
}: Props<T>): React.Node => {
  const name = React.useId();

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      className={classes.group}
    >
      {options.map((option, index) => {
        const isDisabled = !!disabled || !!option.disabled;
        return (
          <label
            key={index}
            className={classNames({
              [classes.card]: true,
              [classes.selected]: option.value === value,
              [classes.disabled]: isDisabled,
            })}
          >
            {/* A native input, covering the card: the browser handles the
            focus, the arrow keys and the space key like for any radio. */}
            <input
              type="radio"
              id={option.id}
              name={name}
              className={classes.input}
              checked={option.value === value}
              disabled={isDisabled}
              onChange={() => onChange(option.value)}
            />
            <span className={classes.radio} />
            <span className={classes.texts}>
              <Text noMargin>{option.label}</Text>
              {option.description && (
                <Text noMargin size="body-small" color="secondary">
                  {option.description}
                </Text>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
};

export default RadioCardGroup;
