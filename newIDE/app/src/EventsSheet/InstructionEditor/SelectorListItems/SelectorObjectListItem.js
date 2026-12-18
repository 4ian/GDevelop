// @flow
import * as React from 'react';
import { ListItem } from '../../../UI/List';
import ListIcon from '../../../UI/ListIcon';
import ObjectsRenderingService from '../../../ObjectsRendering/ObjectsRenderingService';
import type { ObjectWithContext } from '../../../ObjectsList/EnumerateObjects';
import {
  getObjectOrObjectGroupListItemValue,
  getObjectListItemKey,
} from './Keys';
import HighlightedText from '../../../UI/Search/HighlightedText';
import { styles } from '../InstructionOrObjectSelector';
import { type HTMLDataset } from '../../../Utils/HTMLDataset';

type Props = {|
  project: gdProject,
  objectWithContext: ObjectWithContext,
  iconSize: number,
  onClick: () => void,
  selectedValue: ?string,
  matchesCoordinates: number[][],
  id?: ?string,
  data?: HTMLDataset,
  withIndent?: boolean,
  keyPrefix?: string,
|};

export const renderObjectListItem = ({
  project,
  objectWithContext,
  iconSize,
  onClick,
  selectedValue,
  matchesCoordinates,
  id,
  data,
  withIndent,
  keyPrefix,
}: Props): React.Node => {
  const objectName: string = objectWithContext.object.getName();
  return (
    // $FlowFixMe[incompatible-type]
    <ListItem
      id={id}
      data={data}
      key={(keyPrefix || '') + getObjectListItemKey(objectWithContext)}
      selected={
        selectedValue === getObjectOrObjectGroupListItemValue(objectName)
      }
      style={withIndent ? styles.indentedListItem : undefined}
      primaryText={
        <HighlightedText
          text={objectName}
          matchesCoordinates={matchesCoordinates}
        />
      }
      leftIcon={(() => {
        const thumbnail = ObjectsRenderingService.getThumbnail(
          project,
          objectWithContext.object.getConfiguration()
        );
        return (
          <ListIcon
            iconSize={iconSize}
            src={thumbnail.thumbnailSrc}
            thumbnail={thumbnail}
            project={project}
          />
        );
      })()}
      onClick={onClick}
      disableAutoTranslate
    />
  );
};
