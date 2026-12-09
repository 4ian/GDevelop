// @flow
import * as React from 'react';
import CompactFieldLabel from '../CompactFieldLabel';
import classes from './CompactToggleField.module.css';
import classNames from 'classnames';

type Props = {|
  /** The label displayed next to the toggle. Empty to display the toggle alone. */
  label: string,
  markdownDescription?: ?string,
  id?: string,
  /** The id of the checkbox itself, to be targeted by an external label. */
  inputId?: string,
  /** The id of the element labelling the toggle, when `label` is empty. */
  ariaLabelledBy?: string,
  checked: boolean,
  onCheck: (newValue: boolean) => void,
  disabled?: boolean,
  fullWidth?: boolean,
  hideTooltip?: boolean,
  labelColor?: 'primary' | 'secondary',
|};

export const CompactToggleField = (props: Props): React.MixedElement => {
  return (
    <label
      className={classNames({
        [classes.container]: true,
        [classes.fullWidth]: props.fullWidth,
      })}
      id={props.id}
    >
      <div className={classes.toggleSwitch}>
        <input
          type="checkbox"
          id={props.inputId}
          aria-labelledby={props.ariaLabelledBy}
          className={classes.checkbox}
          onChange={() => props.onCheck(!props.checked)}
          disabled={props.disabled}
        />
        <span
          className={classNames({
            [classes.slider]: true,
            [classes.checked]: props.checked,
            [classes.disabled]: props.disabled,
          })}
        >
          <span
            className={classNames({
              [classes.handleContainer]: true,
              [classes.checked]: props.checked,
              [classes.disabled]: props.disabled,
            })}
          >
            <span
              className={classNames({
                [classes.handle]: true,
                [classes.checked]: props.checked,
                [classes.disabled]: props.disabled,
              })}
            />
          </span>
        </span>
      </div>
      {props.label && (
        <CompactFieldLabel
          label={props.label}
          markdownDescription={props.markdownDescription}
          labelColor={props.labelColor}
          hideTooltip={props.hideTooltip}
        />
      )}
    </label>
  );
};
