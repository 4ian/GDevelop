// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import classNames from 'classnames';
import ChevronArrowBottom from '../../UI/CustomSvgIcons/ChevronArrowBottom';
import { ChatMarkdownText } from './ChatMarkdownText';
import classes from './CompactionRow.module.css';

type Props = {|
  summary: string,
|};

/**
 * Shown where the conversation was compacted: the AI now reads the summary
 * instead of the messages above, which stay displayed.
 */
export const CompactionRow = ({ summary }: Props): React.Node => {
  const [isSummaryShown, setIsSummaryShown] = React.useState(false);

  return (
    <div className={classes.container}>
      <div className={classes.divider}>
        <button
          type="button"
          className={classes.toggle}
          aria-expanded={isSummaryShown}
          onClick={() => setIsSummaryShown(!isSummaryShown)}
        >
          <Trans>Chat summarized</Trans>
          <span
            className={classNames(classes.chevron, {
              [classes.chevronExpanded]: isSummaryShown,
            })}
          >
            <ChevronArrowBottom fontSize="inherit" />
          </span>
        </button>
      </div>
      {isSummaryShown && (
        <div className={classes.summary}>
          <p className={classes.caption}>
            <Trans>
              The chat was getting long: the AI continues from this summary of
              the messages above.
            </Trans>
          </p>
          <ChatMarkdownText source={summary} />
        </div>
      )}
    </div>
  );
};
