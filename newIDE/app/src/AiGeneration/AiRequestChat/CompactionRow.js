// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import { ColumnStackLayout } from '../../UI/Layout';
import Text from '../../UI/Text';
import Link from '../../UI/Link';
import { ChatMarkdownText } from './ChatMarkdownText';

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
    <ColumnStackLayout noMargin>
      <Text size="body-small" noMargin color="secondary">
        <Trans>The AI summarized the chat above to keep going.</Trans>{' '}
        <Link
          href="#"
          color="secondary"
          onClick={() => setIsSummaryShown(!isSummaryShown)}
        >
          {isSummaryShown ? (
            <Trans>Hide summary</Trans>
          ) : (
            <Trans>Show summary</Trans>
          )}
        </Link>
      </Text>
      {isSummaryShown && <ChatMarkdownText source={summary} />}
    </ColumnStackLayout>
  );
};
