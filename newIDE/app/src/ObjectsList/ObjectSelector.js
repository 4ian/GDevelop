// @flow
import * as React from 'react';
import { t, Trans } from '@lingui/macro';
import { I18n } from '@lingui/react';
import { enumerateObjectsAndGroups } from './EnumerateObjects';
import { type FieldFocusFunction } from '../EventsSheet/ParameterFields/ParameterFieldCommons';
import SemiControlledAutoComplete, {
  type DataSource,
  type SemiControlledAutoCompleteInterface,
} from '../UI/SemiControlledAutoComplete';
import ListIcon from '../UI/ListIcon';
import ObjectsRenderingService from '../ObjectsRendering/ObjectsRenderingService';
import useForceUpdate from '../Utils/UseForceUpdate';
import { useOnResource3DPreviewRendered } from '../ResourcesList/ResourcePreview/Resource3DPreviewContext';
import { type MessageDescriptor } from '../Utils/i18n/MessageDescriptor.flow';
import { useShouldAutofocusInput } from '../UI/Responsive/ScreenTypeMeasurer';
import SelectField from '../UI/SelectField';
import SelectOption from '../UI/SelectOption';
import { ProjectScopedContainersAccessor } from '../InstructionOrExpression/EventsScope';

const gd: libGDevelop = global.gd;

type Props = {|
  project: gdProject,
  projectScopedContainersAccessor: ProjectScopedContainersAccessor,

  /** If specified, only this object type should be allowed to be selected. */
  allowedObjectType?: ?string,
  /**
   * If specified, an object without these behaviors won't be selectable.
   * Note that groups with at least 1 incompatible object won't be shown.
   */
  requiredCapabilitiesBehaviorTypes?: Array<string>,
  /**
   * If specified, an object without these behaviors will show an error.
   */
  requiredVisibleBehaviorTypes?: Array<string>,

  noGroups?: boolean,

  /** A list of object names to exclude from the autocomplete list (for example if they have already been selected). */
  excludedObjectOrGroupNames?: Array<string>,

  requireCustomObject?: boolean,

  onChoose?: string => void,
  onChange: string => void,
  onRequestClose?: () => void,
  onApply?: () => void,
  value: string,
  errorTextIfInvalid?: React.Node,
  disabled?: boolean,

  fullWidth?: boolean,
  floatingLabelText?: React.Node,
  helperMarkdownText?: ?string,
  hintText?: MessageDescriptor | string,
  openOnFocus?: boolean,
  margin?: 'none' | 'dense',

  id?: ?string,
|};

const iconSize = 24;

export const getObjectsAndGroupsDataSource = ({
  project,
  objectsContainersList,
  noGroups,
  allowedObjectType,
  requiredCapabilitiesBehaviorTypes,
  excludedObjectOrGroupNames,
  requireCustomObject,
}: {|
  project: gdProject,
  objectsContainersList: gdObjectsContainersList,
  noGroups: ?boolean,
  allowedObjectType: ?string,
  requiredCapabilitiesBehaviorTypes?: Array<string>,
  excludedObjectOrGroupNames: ?Array<string>,
  requireCustomObject: ?boolean,
|}): DataSource => {
  let { allObjectsList, allGroupsList } = enumerateObjectsAndGroups(
    objectsContainersList,
    allowedObjectType || undefined,
    requiredCapabilitiesBehaviorTypes || []
  );

  allObjectsList = requireCustomObject
    ? allObjectsList.filter(({ object }) =>
        project.hasEventsBasedObject(object.getType())
      )
    : allObjectsList;

  const objects = allObjectsList.map(({ object }) => {
    const thumbnail = project
      ? ObjectsRenderingService.getThumbnail(project, object.getConfiguration())
      : null;
    return {
      text: object.getName(),
      value: object.getName(),
      renderIcon:
        project && thumbnail
          ? () => (
              <ListIcon
                iconSize={iconSize}
                src={thumbnail.thumbnailSrc}
                thumbnail={thumbnail}
                project={project}
              />
            )
          : undefined,
    };
  });
  const groups = noGroups
    ? []
    : allGroupsList.map(({ group }) => {
        return {
          text: group.getName(),
          value: group.getName(),
        };
      });

  let fullList =
    groups.length === 0
      ? objects
      : [...objects, { type: 'separator' }, ...groups];

  fullList = excludedObjectOrGroupNames
    ? fullList.filter(
        //$FlowFixMe[incompatible-type]
        ({ value }) => !excludedObjectOrGroupNames.includes(value)
      )
    : fullList;

  // $FlowFixMe[incompatible-type]
  return fullList;
};

export const checkHasRequiredBehaviors = ({
  objectsContainersList,
  requiredBehaviorTypes,
  objectName,
}: {|
  objectsContainersList: gdObjectsContainersList,
  objectName: string,
  requiredBehaviorTypes?: Array<string>,
|}): boolean =>
  getMissingBehaviors({
    objectsContainersList,
    requiredBehaviorTypes,
    objectName,
  }).length === 0;

export const getMissingBehaviors = ({
  objectsContainersList,
  requiredBehaviorTypes,
  objectName,
}: {|
  objectsContainersList: gdObjectsContainersList,
  objectName: string,
  requiredBehaviorTypes?: Array<string>,
|}): Array<string> => {
  if (!requiredBehaviorTypes || requiredBehaviorTypes.length === 0) {
    return [];
  }

  if (!objectsContainersList.hasObjectOrGroupNamed(objectName)) {
    // The parser already gives errors for objects which don't exist.
    return [];
  }
  return requiredBehaviorTypes.filter(
    behaviorType =>
      objectsContainersList
        .getBehaviorNamesInObjectOrGroup(
          objectName,
          behaviorType,
          /** searchInGroups = */ true
        )
        .size() === 0
  );
};

export type ObjectSelectorInterface = {| focus: FieldFocusFunction |};

const ObjectSelector: React.ComponentType<{
  ...Props,
  +ref?: React.RefSetter<ObjectSelectorInterface>,
}> = React.forwardRef<Props, ObjectSelectorInterface>((props, ref) => {
  const fieldRef = React.useRef<?SemiControlledAutoCompleteInterface>(null);

  const focus: FieldFocusFunction = options => {
    if (fieldRef.current) fieldRef.current.focus(options);
  };
  const shouldAutofocusInput = useShouldAutofocusInput();

  React.useImperativeHandle(ref, () => ({ focus }));

  const {
    value,
    onChange,
    onChoose,
    project,
    projectScopedContainersAccessor,
    allowedObjectType,
    noGroups,
    errorTextIfInvalid,
    margin,
    onRequestClose,
    onApply,
    id,
    excludedObjectOrGroupNames,
    requireCustomObject,
    hintText,
    requiredCapabilitiesBehaviorTypes,
    requiredVisibleBehaviorTypes,
    disabled,
    ...otherProps
  } = props;
  useOnResource3DPreviewRendered(useForceUpdate());

  const objectsContainersList = projectScopedContainersAccessor
    .get()
    .getObjectsContainersList();

  const objectAndGroups = getObjectsAndGroupsDataSource({
    project,
    objectsContainersList,
    noGroups,
    allowedObjectType,
    requiredCapabilitiesBehaviorTypes,
    excludedObjectOrGroupNames,
    requireCustomObject,
  });

  const hasValidChoice =
    objectAndGroups.filter(
      choice => choice.text !== undefined && value === choice.text
    ).length !== 0;

  const hasObjectWithRequiredCapability = checkHasRequiredBehaviors({
    objectsContainersList,
    objectName: value,
    requiredBehaviorTypes: requiredCapabilitiesBehaviorTypes,
  });
  const missingVisibleBehaviors = getMissingBehaviors({
    objectsContainersList,
    objectName: value,
    requiredBehaviorTypes: requiredVisibleBehaviorTypes,
  });
  const errorText = !hasObjectWithRequiredCapability ? (
    <Trans>This object exists, but can't be used here.</Trans>
  ) : missingVisibleBehaviors.length > 0 ? (
    <Trans>
      This object misses some behaviors:{' '}
      {missingVisibleBehaviors
        .map(
          behaviorTypeName =>
            gd.MetadataProvider.getBehaviorMetadata(
              gd.JsPlatform.get(),
              behaviorTypeName
            ).getFullName() || behaviorTypeName
        )
        .join(', ')}
    </Trans>
  ) : !hasValidChoice ? (
    errorTextIfInvalid
  ) : (
    undefined
  );

  return disabled ? null : shouldAutofocusInput ? (
    <SemiControlledAutoComplete
      margin={margin}
      hintText={hintText || t`Choose an object`}
      value={value}
      onChange={onChange}
      onChoose={onChoose}
      onRequestClose={onRequestClose}
      onApply={onApply}
      dataSource={objectAndGroups}
      errorText={errorText}
      ref={fieldRef}
      id={id}
      {...otherProps}
    />
  ) : (
    <I18n>
      {({ i18n }) => (
        <SelectField
          margin={margin}
          value={value}
          onChange={(e, i, newValue) => {
            onChange(newValue);
            if (onChoose) onChoose(newValue);
            if (onApply) onApply();
          }}
          translatableHintText={hintText || t`Choose an object`}
          style={{ flex: otherProps.fullWidth ? 1 : undefined }}
          errorText={errorText}
          helperMarkdownText={otherProps.helperMarkdownText}
          floatingLabelText={otherProps.floatingLabelText}
          id={id}
        >
          {objectAndGroups.map((option, index) =>
            option.type === 'separator' ? (
              <optgroup key={`group-divider`} label={i18n._(t`Groups`)} />
            ) : (
              <SelectOption
                key={option.value}
                label={option.value}
                value={option.value}
                shouldNotTranslate
              />
            )
          )}
        </SelectField>
      )}
    </I18n>
  );
});

export default ObjectSelector;
