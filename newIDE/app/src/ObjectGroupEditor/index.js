// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';

import { List, ListItem } from '../UI/List';
import ObjectSelector from '../ObjectsList/ObjectSelector';
import { Column } from '../UI/Grid';
import ListIcon from '../UI/ListIcon';
import ObjectsRenderingService from '../ObjectsRendering/ObjectsRenderingService';
import useForceUpdate from '../Utils/UseForceUpdate';
import { useOnResource3DPreviewRendered } from '../ResourcesList/ResourcePreview/Resource3DPreviewContext';
import getObjectByName from '../Utils/GetObjectByName';
import Paper from '../UI/Paper';
import { ColumnStackLayout } from '../UI/Layout';
import AlertMessage from '../UI/AlertMessage';
import { ProjectScopedContainersAccessor } from '../InstructionOrExpression/EventsScope';

const styles = {
  objectSelector: { position: 'sticky', bottom: 0 },
};

type Props = {|
  project: gdProject,
  projectScopedContainersAccessor: ProjectScopedContainersAccessor,
  globalObjectsContainer: gdObjectsContainer | null,
  objectsContainer: gdObjectsContainer,
  groupObjectNames: Array<string>,
  onSizeUpdated?: () => void,
  onObjectGroupUpdated?: () => void,
  onObjectAdded: (objectName: string) => void,
  onObjectRemoved: (objectName: string) => void,
  isObjectListLocked: boolean,
|};

const ObjectGroupEditor = ({
  project,
  projectScopedContainersAccessor,
  globalObjectsContainer,
  objectsContainer,
  groupObjectNames,
  onObjectAdded,
  onObjectRemoved,
  isObjectListLocked,
}: Props): React.Node => {
  useOnResource3DPreviewRendered(useForceUpdate());
  const [objectName, setObjectName] = React.useState<string>('');

  const addObject = React.useCallback(
    (objectName: string) => {
      onObjectAdded(objectName);
      setObjectName('');
    },
    [onObjectAdded]
  );

  const renderExplanation = () => {
    let type = null;
    if (groupObjectNames.length === 0) {
      return null;
    }
    const objectsContainersList = projectScopedContainersAccessor
      .get()
      .getObjectsContainersList();
    for (const objectName of groupObjectNames) {
      const objectType = objectsContainersList.getTypeOfObject(objectName);
      if (type === null || objectType === type) {
        type = objectType;
      } else {
        type = '';
      }
    }

    const message =
      type === '' ? (
        <>
          <Trans>
            This group contains objects of different kinds. You'll only be able
            to use actions and conditions common to all objects with this group.
          </Trans>{' '}
          <Trans>
            Variables declared in all objects of the group will be visible in
            event expressions.
          </Trans>
        </>
      ) : (
        <>
          <Trans>
            This group contains objects of the same kind ({type}). You can use
            actions and conditions related to this kind of objects in events
            with this group.
          </Trans>{' '}
          <Trans>
            Variables declared in all objects of the group will be visible in
            event expressions.
          </Trans>
        </>
      );

    return <AlertMessage kind="info">{message}</AlertMessage>;
  };

  return (
    <ColumnStackLayout noMargin>
      {renderExplanation()}
      <Paper style={styles.objectSelector} background="medium">
        <Column noMargin>
          <ObjectSelector
            project={project}
            projectScopedContainersAccessor={projectScopedContainersAccessor}
            value={objectName}
            excludedObjectOrGroupNames={groupObjectNames}
            onChange={setObjectName}
            onChoose={addObject}
            openOnFocus
            noGroups
            hintText={t`Choose an object to add to the group`}
            fullWidth
            disabled={isObjectListLocked}
          />
        </Column>
      </Paper>
      <List>
        {groupObjectNames.map(objectName => {
          let object = getObjectByName(
            globalObjectsContainer,
            objectsContainer,
            objectName
          );
          const thumbnail =
            project && object
              ? ObjectsRenderingService.getThumbnail(
                  project,
                  object.getConfiguration()
                )
              : null;
          const icon =
            project && object && thumbnail ? (
              <ListIcon
                iconSize={24}
                src={thumbnail.thumbnailSrc}
                thumbnail={thumbnail}
                project={project}
              />
            ) : null;
          return isObjectListLocked ? (
            <ListItem
              key={objectName}
              primaryText={objectName}
              leftIcon={icon}
            />
          ) : (
            <ListItem
              key={objectName}
              primaryText={objectName}
              displayRemoveButton
              onRemove={() => onObjectRemoved(objectName)}
              leftIcon={icon}
            />
          );
        })}
      </List>
    </ColumnStackLayout>
  );
};

export default ObjectGroupEditor;
