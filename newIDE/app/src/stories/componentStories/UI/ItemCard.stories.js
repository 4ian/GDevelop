// @flow
import * as React from 'react';
import { action } from '@storybook/addon-actions';

import paperDecorator from '../../PaperDecorator';
import FixedWidthFlexContainer from '../../FixedWidthFlexContainer';
import ItemCard from '../../../UI/ItemCard';
import StatusChip from '../../../UI/StatusChip';
import DotSeparatedList from '../../../UI/DotSeparatedList';
import FlatButton from '../../../UI/FlatButton';
import Text from '../../../UI/Text';
import { ColumnStackLayout } from '../../../UI/Layout';
import Key from '../../../UI/CustomSvgIcons/Key';

export default {
  title: 'UI Building Blocks/ItemCard',
  component: ItemCard,
  decorators: [paperDecorator],
};

const details = (
  <Text noMargin size="body-small" color="secondary">
    <DotSeparatedList>
      {['Added on Mar 4, 2026', 'Last used: 2 hours ago', 'Never renewed']}
    </DotSeparatedList>
  </Text>
);
const removeButton = <FlatButton label="Remove" onClick={action('remove')} />;

export const Default = (): React.Node => (
  <ItemCard
    icon={<Key />}
    title="Laptop key"
    chips={<StatusChip size="small" tone="success" label="Active" />}
    action={removeButton}
  >
    {details}
  </ItemCard>
);

export const TitleOnly = (): React.Node => (
  <ItemCard icon={<Key />} title="Laptop key" />
);

export const Faded = (): React.Node => (
  <ItemCard
    icon={<Key />}
    title="Old key"
    faded
    chips={<StatusChip size="small" tone="error" label="Expired" />}
    action={removeButton}
  >
    {details}
  </ItemCard>
);

const longTitle =
  'A key with a very long name to check how it is wrapped, with AVeryLongWordWithoutAnySpaceThatMustBeBroken';

export const LongTitleAndSeveralChips = (): React.Node => (
  <ItemCard
    icon={<Key />}
    title={longTitle}
    chips={
      <>
        <StatusChip size="small" tone="info" label="Read and write" />
        <StatusChip size="small" tone="warning" label="Expires soon" />
      </>
    }
    action={removeButton}
  >
    {details}
  </ItemCard>
);

// The action goes below the content, on the right.
export const InANarrowContainer = (): React.Node => (
  <FixedWidthFlexContainer width={300}>
    <ColumnStackLayout noMargin expand>
      <ItemCard
        icon={<Key />}
        title="Laptop key"
        chips={<StatusChip size="small" tone="success" label="Active" />}
        action={removeButton}
      >
        {details}
      </ItemCard>
      <ItemCard
        icon={<Key />}
        title={longTitle}
        chips={<StatusChip size="small" tone="info" label="Read and write" />}
        action={removeButton}
      >
        {details}
      </ItemCard>
    </ColumnStackLayout>
  </FixedWidthFlexContainer>
);
