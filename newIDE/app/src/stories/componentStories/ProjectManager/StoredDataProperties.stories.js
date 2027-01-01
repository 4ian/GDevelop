// @flow
import * as React from 'react';
import paperDecorator from '../../PaperDecorator';
import StoredDataProperties from '../../../ProjectManager/StoredDataProperties';

export default {
  title: 'Project Creation/StoredDataProperties',
  component: StoredDataProperties,
  decorators: [paperDecorator],
};

const StoredDataPropertiesStory = ({
  isInitiallyEnabled,
  isInitiallyShared,
}: {|
  isInitiallyEnabled: boolean,
  isInitiallyShared: boolean,
|}) => {
  const [areCloudSavesEnabled, setAreCloudSavesEnabled] = React.useState(
    isInitiallyEnabled
  );
  const [deviceOnlyStorageNames, setDeviceOnlyStorageNames] = React.useState(
    ''
  );
  const [
    isStorageSharedWithOtherGames,
    setIsStorageSharedWithOtherGames,
  ] = React.useState(isInitiallyShared);
  return (
    <StoredDataProperties
      areCloudSavesEnabled={areCloudSavesEnabled}
      onChangeCloudSavesEnabled={setAreCloudSavesEnabled}
      deviceOnlyStorageNames={deviceOnlyStorageNames}
      onChangeDeviceOnlyStorageNames={setDeviceOnlyStorageNames}
      isStorageSharedWithOtherGames={isStorageSharedWithOtherGames}
      onChangeStorageSharedWithOtherGames={setIsStorageSharedWithOtherGames}
    />
  );
};

export const CloudSavesEnabled = (): React.Node => (
  <StoredDataPropertiesStory isInitiallyEnabled isInitiallyShared={false} />
);
export const CloudSavesDisabled = (): React.Node => (
  <StoredDataPropertiesStory
    isInitiallyEnabled={false}
    isInitiallyShared={false}
  />
);
export const SharedWithOtherGames = (): React.Node => (
  <StoredDataPropertiesStory isInitiallyEnabled isInitiallyShared />
);
