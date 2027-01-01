// @flow
import * as React from 'react';
import { action } from '@storybook/addon-actions';
import paperDecorator from '../../../PaperDecorator';
import SharedCounterDialog from '../../../../GameDashboard/OnlineDataAdmin/SharedCounterDialog';
import SharedItemCollectionDialog from '../../../../GameDashboard/OnlineDataAdmin/SharedItemCollectionDialog';
import { createFakeSharedCounter, fakeGameId } from './OnlineDataFixtures';

export default {
  title: 'GameDashboard/OnlineData/Dialogs',
  component: SharedCounterDialog,
  decorators: [paperDecorator],
};

const onSaveCounter = async (counter: {|
  name: string,
  value: number,
  maximumIncrement: number,
|}): Promise<void> => {
  action('onSave')(counter);
};

export const AddCounter = (): React.Node => (
  <SharedCounterDialog
    sharedCounter={null}
    onSave={onSaveCounter}
    onClose={action('onClose')}
  />
);

export const EditCounter = (): React.Node => (
  <SharedCounterDialog
    sharedCounter={createFakeSharedCounter({})}
    onSave={onSaveCounter}
    onClose={action('onClose')}
  />
);

export const CollectionSettings = (): React.Node => (
  <SharedItemCollectionDialog
    initialCollectionName="levels"
    knownCollectionNames={['characters', 'levels']}
    sharedItemCollections={[
      {
        gameId: fakeGameId,
        name: 'levels',
        isApprovalRequired: true,
        isClosed: false,
        itemsCount: 2140,
      },
    ]}
    onSave={async (name, settings) => action('onSave')(name, settings)}
    onClose={action('onClose')}
  />
);

export const CollectionSettingsWithoutSelectedCollection = (): React.Node => (
  <SharedItemCollectionDialog
    initialCollectionName=""
    knownCollectionNames={['characters', 'levels']}
    sharedItemCollections={[]}
    onSave={async (name, settings) => action('onSave')(name, settings)}
    onClose={action('onClose')}
  />
);
