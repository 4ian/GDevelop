// @flow
import * as React from 'react';

import paperDecorator from '../../PaperDecorator';
import FixedWidthFlexContainer from '../../FixedWidthFlexContainer';
import RadioCardGroup, {
  type RadioCardOption,
} from '../../../UI/RadioCardGroup';
import { ColumnStackLayout } from '../../../UI/Layout';

export default {
  title: 'UI Building Blocks/RadioCardGroup',
  component: RadioCardGroup,
  decorators: [paperDecorator],
};

const options: Array<RadioCardOption<string>> = [
  {
    value: 'private',
    label: 'Private',
    description: 'Only you can see and play the game.',
  },
  {
    value: 'unlisted',
    label: 'Unlisted',
    description: 'Anyone with the link can play the game.',
  },
  {
    value: 'public',
    label: 'Public',
    description: 'The game is listed on gd.games and can be found by anyone.',
  },
];

const StatefulRadioCardGroup = ({
  options,
  initialValue,
  disabled,
}: {|
  options: Array<RadioCardOption<string>>,
  initialValue: string,
  disabled?: boolean,
|}) => {
  const [value, setValue] = React.useState(initialValue);
  return (
    <RadioCardGroup
      ariaLabel="Visibility"
      options={options}
      value={value}
      onChange={setValue}
      disabled={disabled}
    />
  );
};

// Focus a card with Tab, then choose with the arrow keys.
export const Default = (): React.Node => (
  <StatefulRadioCardGroup options={options} initialValue="private" />
);

export const LastOptionSelected = (): React.Node => (
  <StatefulRadioCardGroup options={options} initialValue="public" />
);

export const Disabled = (): React.Node => (
  <StatefulRadioCardGroup options={options} initialValue="unlisted" disabled />
);

// The arrow keys skip the disabled option.
export const WithADisabledOption = (): React.Node => (
  <StatefulRadioCardGroup
    options={options.map(option => ({
      ...option,
      disabled: option.value === 'unlisted',
    }))}
    initialValue="private"
  />
);

export const WithoutDescriptions = (): React.Node => (
  <StatefulRadioCardGroup
    options={options.map(({ value, label }) => ({ value, label }))}
    initialValue="private"
  />
);

const optionsWithLongTexts: Array<RadioCardOption<string>> = [
  {
    value: 'short',
    label: 'A short option',
    description: 'With a short description.',
  },
  {
    value: 'long',
    label:
      'An option with a very long title, which is wrapped on several lines when the group is not wide enough to display it',
    description:
      'And a very long description, explaining in many words what is going to happen when this option is chosen, so that it wraps too: AVeryLongWordWithoutAnySpaceThatMustBeBrokenToFitInTheCard.',
  },
];

export const LongTexts = (): React.Node => (
  <StatefulRadioCardGroup options={optionsWithLongTexts} initialValue="long" />
);

export const InANarrowContainer = (): React.Node => (
  <FixedWidthFlexContainer width={240}>
    <ColumnStackLayout noMargin expand>
      <StatefulRadioCardGroup options={options} initialValue="private" />
      <StatefulRadioCardGroup
        options={optionsWithLongTexts}
        initialValue="short"
      />
    </ColumnStackLayout>
  </FixedWidthFlexContainer>
);
