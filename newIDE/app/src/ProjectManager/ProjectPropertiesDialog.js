// @flow
import { Trans } from '@lingui/macro';
import { t } from '@lingui/macro';
import { type I18n as I18nType } from '@lingui/core';

import * as React from 'react';
import FlatButton from '../UI/FlatButton';
import Checkbox from '../UI/Checkbox';
import SelectField from '../UI/SelectField';
import SelectOption from '../UI/SelectOption';
import Dialog, { DialogPrimaryButton } from '../UI/Dialog';
import SemiControlledTextField from '../UI/SemiControlledTextField';
import {
  getProjectPropertiesErrors,
  displayProjectErrorsBox,
  validatePackageName,
} from '../Utils/ProjectErrorsChecker';
import DismissableAlertMessage from '../UI/DismissableAlertMessage';
import HelpButton from '../UI/HelpButton';
import { ResponsiveLineStackLayout, ColumnStackLayout } from '../UI/Layout';
import Text from '../UI/Text';
import ExtensionsProperties from './ExtensionsProperties';
import { useSerializableObjectCancelableEditor } from '../Utils/SerializableObjectCancelableEditor';
import RaisedButton from '../UI/RaisedButton';
import Window from '../Utils/Window';
import { I18n } from '@lingui/react';
import AlertMessage from '../UI/AlertMessage';
import { Tabs } from '../UI/Tabs';
import { LoadingScreenEditor } from './LoadingScreenEditor';
import { type ResourceManagementProps } from '../ResourcesList/ResourceSource';
import { type HotReloadPreviewButtonProps } from '../HotReload/HotReloadPreviewButton';
import PublicGameProperties from '../GameDashboard/PublicGameProperties';
import PreviewIcon from '../UI/CustomSvgIcons/Preview';
import { useResponsiveWindowSize } from '../UI/Responsive/ResponsiveWindowMeasurer';
import ErrorBoundary from '../UI/ErrorBoundary';
import PlatformSpecificAssets, {
  androidIconSizes,
  desktopIconSizes,
  iosIconSizes,
} from '../PlatformSpecificAssetsEditor/PlatformSpecificAssets';
import { ProjectScopedContainersAccessor } from '../InstructionOrExpression/EventsScope';

type ProjectPropertiesTab = 'properties' | 'loading-screen' | 'icons';

type Props = {|
  project: gdProject,
  open: boolean,
  initialTab: ProjectPropertiesTab,
  onClose: () => void,
  onApply: (options: { newName?: string }) => Promise<boolean>,
  onPropertiesApplied: (options: { newName?: string }) => void,
  hotReloadPreviewButtonProps?: ?HotReloadPreviewButtonProps,
  i18n: I18nType,
  projectScopedContainersAccessor: ProjectScopedContainersAccessor,

  // For resources:
  resourceManagementProps: ResourceManagementProps,
|};

type ProjectProperties = {|
  gameResolutionWidth: number,
  gameResolutionHeight: number,
  adaptGameResolutionAtRuntime: boolean,
  startDesktopAppInFullscreen: boolean,
  name: string,
  description: string,
  author: string,
  authorIds: string[],
  authorUsernames: string[],
  version: string,
  packageName: string,
  orientation: string,
  scaleMode: string,
  pixelsRounding: boolean,
  sizeOnStartupMode: string,
  antialiasingMode: string,
  isAntialisingEnabledOnMobile: boolean,
  minFPS: number,
  maxFPS: number,
  isFolderProject: boolean,
  areMetricsEnabled: boolean,
  useDeprecatedZeroAsDefaultZOrder: boolean,
  useDeprecatedZeroAsDefaultStringVariable: boolean,
  useDeprecatedOrConditionPicking: boolean,
  desktopIconResourceNames: Array<string>,
  androidIconResourceNames: Array<string>,
  androidWindowSplashScreenAnimatedIconResourceName: string,
  iosIconResourceNames: Array<string>,
  sceneResourcesPreloading: string,
  sceneResourcesUnloading: string,
|};

const loadPropertiesFromProject = (project: gdProject): ProjectProperties => {
  const platformSpecificAssets = project.getPlatformSpecificAssets();
  return {
    gameResolutionWidth: project.getGameResolutionWidth(),
    gameResolutionHeight: project.getGameResolutionHeight(),
    adaptGameResolutionAtRuntime: project.getAdaptGameResolutionAtRuntime(),
    startDesktopAppInFullscreen: project.getStartDesktopAppInFullscreen(),
    name: project.getName(),
    description: project.getDescription(),
    author: project.getAuthor(),
    authorIds: project.getAuthorIds().toJSArray(),
    authorUsernames: project.getAuthorUsernames().toJSArray(),
    version: project.getVersion(),
    packageName: project.getPackageName(),
    orientation: project.getOrientation(),
    scaleMode: project.getScaleMode(),
    pixelsRounding: project.getPixelsRounding(),
    sizeOnStartupMode: project.getSizeOnStartupMode(),
    antialiasingMode: project.getAntialiasingMode(),
    isAntialisingEnabledOnMobile: project.isAntialisingEnabledOnMobile(),
    minFPS: project.getMinimumFPS(),
    maxFPS: project.getMaximumFPS(),
    isFolderProject: project.isFolderProject(),
    areMetricsEnabled: project.areMetricsEnabled(),
    useDeprecatedZeroAsDefaultZOrder: project.getUseDeprecatedZeroAsDefaultZOrder(),
    useDeprecatedZeroAsDefaultStringVariable: project.getUseDeprecatedZeroAsDefaultStringVariable(),
    useDeprecatedOrConditionPicking: project.getUseDeprecatedOrConditionPicking(),
    desktopIconResourceNames: desktopIconSizes.map(size =>
      platformSpecificAssets.get('desktop', `icon-${size}`)
    ),
    androidIconResourceNames: androidIconSizes.map(size =>
      platformSpecificAssets.get('android', `icon-${size}`)
    ),
    androidWindowSplashScreenAnimatedIconResourceName: platformSpecificAssets.get(
      'android',
      `windowSplashScreenAnimatedIcon`
    ),
    iosIconResourceNames: iosIconSizes.map(size =>
      platformSpecificAssets.get('ios', `icon-${size}`)
    ),
    sceneResourcesPreloading: project.getSceneResourcesPreloading(),
    sceneResourcesUnloading: project.getSceneResourcesUnloading(),
  };
};

function applyPropertiesToProject(
  project: gdProject,
  i18n: I18nType,
  newProperties: ProjectProperties
) {
  const {
    gameResolutionWidth,
    gameResolutionHeight,
    adaptGameResolutionAtRuntime,
    startDesktopAppInFullscreen,
    name,
    description,
    authorIds,
    authorUsernames,
    author,
    version,
    packageName,
    orientation,
    scaleMode,
    pixelsRounding,
    sizeOnStartupMode,
    antialiasingMode,
    isAntialisingEnabledOnMobile,
    minFPS,
    maxFPS,
    isFolderProject,
    areMetricsEnabled,
    useDeprecatedZeroAsDefaultZOrder,
    useDeprecatedZeroAsDefaultStringVariable,
    useDeprecatedOrConditionPicking,
    desktopIconResourceNames,
    androidIconResourceNames,
    androidWindowSplashScreenAnimatedIconResourceName,
    iosIconResourceNames,
    sceneResourcesPreloading,
    sceneResourcesUnloading,
  } = newProperties;
  project.setGameResolutionSize(gameResolutionWidth, gameResolutionHeight);
  project.setAdaptGameResolutionAtRuntime(adaptGameResolutionAtRuntime);
  project.setStartDesktopAppInFullscreen(startDesktopAppInFullscreen);
  project.setName(name);
  project.setDescription(description);
  const projectAuthorIds = project.getAuthorIds();
  projectAuthorIds.clear();
  authorIds.forEach(authorId => projectAuthorIds.push_back(authorId));
  const projectAuthorUsernames = project.getAuthorUsernames();
  projectAuthorUsernames.clear();
  authorUsernames.forEach(authorUsername =>
    projectAuthorUsernames.push_back(authorUsername)
  );
  project.setAuthor(author);
  project.setVersion(version);
  project.setPackageName(packageName);
  project.setOrientation(orientation);
  project.setScaleMode(scaleMode);
  project.setPixelsRounding(pixelsRounding);
  project.setSizeOnStartupMode(sizeOnStartupMode);
  project.setAntialiasingMode(antialiasingMode);
  project.setAntialisingEnabledOnMobile(isAntialisingEnabledOnMobile);
  project.setMinimumFPS(minFPS);
  project.setMaximumFPS(maxFPS);
  project.setFolderProject(isFolderProject);
  project.setMetricsEnabled(areMetricsEnabled);
  project.setUseDeprecatedZeroAsDefaultZOrder(useDeprecatedZeroAsDefaultZOrder);
  project.setUseDeprecatedZeroAsDefaultStringVariable(
    useDeprecatedZeroAsDefaultStringVariable
  );
  project.setUseDeprecatedOrConditionPicking(useDeprecatedOrConditionPicking);
  project.setSceneResourcesPreloading(sceneResourcesPreloading);
  project.setSceneResourcesUnloading(sceneResourcesUnloading);

  const platformSpecificAssets = project.getPlatformSpecificAssets();
  desktopIconSizes.forEach((size, index) => {
    const resourceName = desktopIconResourceNames[index];
    platformSpecificAssets.set('desktop', `icon-${size}`, resourceName);
  });
  androidIconSizes.forEach((size, index) => {
    const resourceName = androidIconResourceNames[index];
    platformSpecificAssets.set('android', `icon-${size}`, resourceName);
  });
  platformSpecificAssets.set(
    'android',
    `windowSplashScreenAnimatedIcon`,
    androidWindowSplashScreenAnimatedIconResourceName
  );
  iosIconSizes.forEach((size, index) => {
    const resourceName = iosIconResourceNames[index];
    platformSpecificAssets.set('ios', `icon-${size}`, resourceName);
  });

  return displayProjectErrorsBox(
    i18n,
    getProjectPropertiesErrors(i18n, project)
  );
}

const ProjectPropertiesDialog = (props: Props) => {
  const { project, hotReloadPreviewButtonProps } = props;
  const platformSpecificAssets = project.getPlatformSpecificAssets();

  const initialProperties = React.useMemo(
    () => loadPropertiesFromProject(project),
    [project]
  );
  let [name, setName] = React.useState(initialProperties.name);
  let [description, setDescription] = React.useState(
    initialProperties.description
  );
  let [authorIds, setAuthorIds] = React.useState(initialProperties.authorIds);
  let [authorUsernames, setAuthorUsernames] = React.useState(
    initialProperties.authorUsernames
  );
  let [gameResolutionWidth, setGameResolutionWidth] = React.useState(
    initialProperties.gameResolutionWidth
  );
  let [gameResolutionHeight, setGameResolutionHeight] = React.useState(
    initialProperties.gameResolutionHeight
  );
  let [
    adaptGameResolutionAtRuntime,
    setAdaptGameResolutionAtRuntime,
  ] = React.useState(initialProperties.adaptGameResolutionAtRuntime);
  let [
    startDesktopAppInFullscreen,
    setStartDesktopAppInFullscreen,
  ] = React.useState(initialProperties.startDesktopAppInFullscreen);
  let [author, setAuthor] = React.useState(initialProperties.author);
  let [version, setVersion] = React.useState(initialProperties.version);
  let [packageName, setPackageName] = React.useState(
    initialProperties.packageName
  );
  let [orientation, setOrientation] = React.useState(
    initialProperties.orientation
  );
  let [scaleMode, setScaleMode] = React.useState(initialProperties.scaleMode);
  let [pixelsRounding, setPixelsRounding] = React.useState(
    initialProperties.pixelsRounding
  );
  let [sizeOnStartupMode, setSizeOnStartupMode] = React.useState(
    initialProperties.sizeOnStartupMode
  );
  let [antialiasingMode, setAntialiasingMode] = React.useState(
    initialProperties.antialiasingMode
  );
  let [
    isAntialisingEnabledOnMobile,
    setAntialisingEnabledOnMobile,
  ] = React.useState(initialProperties.isAntialisingEnabledOnMobile);
  let [minFPS, setMinFPS] = React.useState(initialProperties.minFPS);
  let [maxFPS, setMaxFPS] = React.useState(initialProperties.maxFPS);
  let [isFolderProject, setIsFolderProject] = React.useState(
    initialProperties.isFolderProject
  );
  let [areMetricsEnabled, setAreMetricsEnabled] = React.useState(
    initialProperties.areMetricsEnabled
  );
  let [
    useDeprecatedZeroAsDefaultZOrder,
    setUseDeprecatedZeroAsDefaultZOrder,
  ] = React.useState(initialProperties.useDeprecatedZeroAsDefaultZOrder);
  let [
    useDeprecatedZeroAsDefaultStringVariable,
    setUseDeprecatedZeroAsDefaultStringVariable,
  ] = React.useState(
    initialProperties.useDeprecatedZeroAsDefaultStringVariable
  );
  const [
    useDeprecatedOrConditionPicking,
    setUseDeprecatedOrConditionPicking,
  ] = React.useState(initialProperties.useDeprecatedOrConditionPicking);
  const [
    desktopIconResourceNames,
    setDesktopIconResourceNames,
  ] = React.useState<Array<string>>(
    desktopIconSizes.map(size =>
      platformSpecificAssets.get('desktop', `icon-${size}`)
    )
  );
  const [
    androidIconResourceNames,
    setAndroidIconResourceNames,
  ] = React.useState<Array<string>>(
    androidIconSizes.map(size =>
      platformSpecificAssets.get('android', `icon-${size}`)
    )
  );
  const [
    androidWindowSplashScreenAnimatedIconResourceName,
    setAndroidWindowSplashScreenAnimatedIconResourceName,
  ] = React.useState<string>(
    platformSpecificAssets.get('android', `windowSplashScreenAnimatedIcon`)
  );
  const [iosIconResourceNames, setIosIconResourceNames] = React.useState<
    Array<string>
  >(
    iosIconSizes.map(size => platformSpecificAssets.get('ios', `icon-${size}`))
  );
  const [
    sceneResourcesPreloading,
    setSceneResourcesPreloading,
  ] = React.useState<string>(initialProperties.sceneResourcesPreloading);
  const [
    sceneResourcesUnloading,
    setSceneResourcesUnloading,
  ] = React.useState<string>(initialProperties.sceneResourcesUnloading);

  const { isMobile } = useResponsiveWindowSize();

  const defaultPackageName = 'com.example.mygame';
  const defaultVersion = '1.0.0';

  const [currentTab, setCurrentTab] = React.useState<
    'properties' | 'loading-screen' | 'icons'
  >(props.initialTab);

  const {
    onCancelChanges: onCancelLoadingScreenChanges,
    notifyOfChange: notifyOfLoadingScreenChange,
  } = useSerializableObjectCancelableEditor({
    serializableObject: project.getLoadingScreen(),
    onCancel: props.onClose,
  });
  const {
    onCancelChanges,
    notifyOfChange,
  } = useSerializableObjectCancelableEditor({
    serializableObject: project.getExtensionProperties(),
    onCancel: onCancelLoadingScreenChanges,
  });

  const onApply = async () => {
    const specialPropertiesChanged =
      name !== initialProperties.name ? { newName: name } : {};

    // $FlowFixMe[incompatible-type]
    const proceed = await props.onApply(specialPropertiesChanged);
    if (!proceed) return;

    const wasProjectPropertiesApplied = applyPropertiesToProject(
      project,
      props.i18n,
      {
        gameResolutionWidth,
        gameResolutionHeight,
        adaptGameResolutionAtRuntime,
        startDesktopAppInFullscreen,
        name,
        description,
        author,
        authorIds,
        authorUsernames,
        version,
        packageName,
        orientation,
        scaleMode,
        pixelsRounding,
        antialiasingMode,
        isAntialisingEnabledOnMobile,
        sizeOnStartupMode,
        minFPS,
        maxFPS,
        isFolderProject,
        areMetricsEnabled,
        useDeprecatedZeroAsDefaultZOrder,
        useDeprecatedZeroAsDefaultStringVariable,
        useDeprecatedOrConditionPicking,
        desktopIconResourceNames,
        androidIconResourceNames,
        androidWindowSplashScreenAnimatedIconResourceName,
        iosIconResourceNames,
        sceneResourcesPreloading,
        sceneResourcesUnloading,
      }
    );

    if (wasProjectPropertiesApplied) {
      // $FlowFixMe[incompatible-type]
      props.onPropertiesApplied(specialPropertiesChanged);
    }
  };

  return (
    <I18n>
      {({ i18n }) => (
        <React.Fragment>
          <Dialog
            id="project-properties-dialog"
            title={<Trans>Game properties</Trans>}
            actions={[
              <FlatButton
                label={<Trans>Cancel</Trans>}
                primary={false}
                onClick={onCancelChanges}
                key="cancel"
              />,
              <DialogPrimaryButton
                id="apply-button"
                label={<Trans>Apply</Trans>}
                primary={true}
                onClick={onApply}
                key="apply"
              />,
            ]}
            secondaryActions={[
              <HelpButton
                helpPagePath="/interface/project-manager/properties"
                key="help"
              />,
              hotReloadPreviewButtonProps ? (
                <FlatButton
                  key="hot-reload-preview-button"
                  leftIcon={<PreviewIcon />}
                  label={
                    isMobile ? (
                      <Trans>Preview</Trans>
                    ) : (
                      <Trans>Run a preview (with loading & branding)</Trans>
                    )
                  }
                  onClick={
                    hotReloadPreviewButtonProps.launchProjectWithLoadingScreenPreview
                  }
                />
              ) : null,
            ]}
            onRequestClose={onCancelChanges}
            onApply={onApply}
            open={props.open}
            fullHeight
            maxWidth="md"
            fixedContent={
              <Tabs
                value={currentTab}
                onChange={setCurrentTab}
                options={[
                  { label: <Trans>Properties</Trans>, value: 'properties' },
                  {
                    label: <Trans>Branding and Loading screen</Trans>,
                    value: 'loading-screen',
                  },
                  {
                    label: <Trans>Icons</Trans>,
                    value: 'icons',
                  },
                ]}
              />
            }
          >
            {currentTab === 'properties' && (
              <ColumnStackLayout expand noMargin>
                <Text size="block-title">
                  <Trans>Game Info</Trans>
                </Text>
                <PublicGameProperties
                  gameId={project.getProjectUuid()}
                  name={name}
                  setName={newName => {
                    if (newName.trim() === name) {
                      return;
                    }
                    setName(newName.trim());
                    notifyOfChange();
                  }}
                  description={description}
                  setDescription={newDescription => {
                    if (newDescription === description) {
                      return;
                    }
                    setDescription(newDescription.trim());
                    notifyOfChange();
                  }}
                  authorIds={authorIds}
                  setAuthorIds={newAuthorIds => {
                    setAuthorIds(newAuthorIds);
                    notifyOfChange();
                  }}
                  setAuthorUsernames={newAuthorUsernames => {
                    setAuthorUsernames(newAuthorUsernames);
                    notifyOfChange();
                  }}
                  orientation={orientation}
                  setOrientation={newOrientation => {
                    if (newOrientation === orientation) {
                      return;
                    }
                    setOrientation(newOrientation);
                    notifyOfChange();
                  }}
                />
                <Text size="block-title">
                  <Trans>Packaging</Trans>
                </Text>
                <SemiControlledTextField
                  floatingLabelText={
                    <Trans>Package name (for iOS and Android)</Trans>
                  }
                  fullWidth
                  hintText={defaultPackageName}
                  type="text"
                  value={packageName}
                  onChange={newPackageName => {
                    if (newPackageName === packageName) {
                      return;
                    }
                    setPackageName(newPackageName);
                    notifyOfChange();
                  }}
                  errorText={
                    validatePackageName(packageName) ? (
                      undefined
                    ) : (
                      <Trans>
                        The package name is containing invalid characters or not
                        following the convention "xxx.yyy.zzz" (numbers allowed
                        after a letter only).
                      </Trans>
                    )
                  }
                />
                <SemiControlledTextField
                  floatingLabelText={<Trans>Version number (X.Y.Z)</Trans>}
                  fullWidth
                  hintText={defaultVersion}
                  type="text"
                  value={version}
                  onChange={newVersion => {
                    if (newVersion === version) {
                      return;
                    }
                    setVersion(newVersion);
                    notifyOfChange();
                  }}
                />
                <SemiControlledTextField
                  floatingLabelText={<Trans>Publisher name</Trans>}
                  fullWidth
                  translatableHintText={t`Your name`}
                  helperMarkdownText={i18n._(
                    t`This will be used when packaging and submitting your application to the stores.`
                  )}
                  type="text"
                  value={author}
                  onChange={newAuthor => {
                    if (newAuthor === author) {
                      return;
                    }
                    setAuthor(newAuthor);
                    notifyOfChange();
                  }}
                />
                {useDeprecatedOrConditionPicking ? (
                  <React.Fragment>
                    <Text size="block-title">
                      <Trans>Objects picked by "Or" conditions</Trans>
                    </Text>
                    <AlertMessage kind="info">
                      <Trans>
                        "Or" conditions now keep the objects that are not used
                        by the sub-conditions which are true. This game was
                        created before this change, so GDevelop maintains the
                        old behavior: these objects are unpicked, and actions on
                        them do nothing. It's recommended that you switch to the
                        new behavior and check the events using "Or" with
                        different objects.
                      </Trans>
                    </AlertMessage>
                    <RaisedButton
                      onClick={() => {
                        const answer = Window.showConfirmDialog(
                          i18n._(
                            t`Make sure to verify your events using "Or" conditions with different objects: their actions could now apply to more objects. Do you want to continue (recommended)?`
                          )
                        );
                        if (!answer) return;

                        setUseDeprecatedOrConditionPicking(false);
                        notifyOfChange();
                      }}
                      label={<Trans>Switch to the new behavior of "Or"</Trans>}
                    />
                  </React.Fragment>
                ) : null}
                {useDeprecatedZeroAsDefaultStringVariable ? (
                  <React.Fragment>
                    <Text size="block-title">
                      <Trans>Default value of string variables</Trans>
                    </Text>
                    <AlertMessage kind="info">
                      <Trans>
                        String variables with no value set now default to an
                        empty string ("") instead of "0". This game was created
                        before this change, so GDevelop maintains the old
                        behavior: unset string variables default to "0". It's
                        recommended that you switch to the new behavior and
                        update any variables or conditions relying on "0" as a
                        default.
                      </Trans>
                    </AlertMessage>
                    <RaisedButton
                      onClick={() => {
                        const answer = Window.showConfirmDialog(
                          i18n._(
                            t`Make sure to verify your events and variables that may rely on string variables defaulting to "0". Do you want to continue (recommended)?`
                          )
                        );
                        if (!answer) return;

                        setUseDeprecatedZeroAsDefaultStringVariable(false);
                        notifyOfChange();
                      }}
                      label={
                        <Trans>
                          Switch to empty string ("") as default for string
                          variables
                        </Trans>
                      }
                    />
                  </React.Fragment>
                ) : null}
                {useDeprecatedZeroAsDefaultZOrder ? (
                  <React.Fragment>
                    <Text size="block-title">
                      <Trans>Z Order of objects created from events</Trans>
                    </Text>
                    <AlertMessage kind="info">
                      <Trans>
                        When you create an object using an action, GDevelop now
                        sets the Z order of the object to the maximum value that
                        was found when starting the scene for each layer. This
                        allow to make sure that objects that you create are in
                        front of others. This game was created before this
                        change, so GDevelop maintains the old behavior: newly
                        created objects Z order is set to 0. It's recommended
                        that you switch to the new behavior by clicking the
                        following button.
                      </Trans>
                    </AlertMessage>
                    <RaisedButton
                      onClick={() => {
                        const answer = Window.showConfirmDialog(
                          i18n._(
                            t`Make sure to verify all your events creating objects, and optionally add an action to set the Z order back to 0 if it's important for your game. Do you want to continue (recommended)?`
                          )
                        );
                        if (!answer) return;

                        setUseDeprecatedZeroAsDefaultZOrder(false);
                        notifyOfChange();
                      }}
                      label={
                        <Trans>
                          Switch to create objects with the highest Z order of
                          the layer
                        </Trans>
                      }
                    />
                  </React.Fragment>
                ) : null}
                <Text size="block-title">
                  <Trans>Resolution and rendering</Trans>
                </Text>
                <ResponsiveLineStackLayout noMargin noResponsiveLandscape>
                  <SemiControlledTextField
                    id="game-resolution-width"
                    floatingLabelText={<Trans>Game resolution width</Trans>}
                    fullWidth
                    type="number"
                    value={'' + gameResolutionWidth}
                    onChange={value => {
                      const newResolutionWidth = Math.max(
                        1,
                        parseInt(value, 10) || 0
                      );
                      if (newResolutionWidth === gameResolutionWidth) {
                        return;
                      }
                      setGameResolutionWidth(newResolutionWidth);
                      notifyOfChange();
                    }}
                  />
                  <SemiControlledTextField
                    id="game-resolution-height"
                    floatingLabelText={<Trans>Game resolution height</Trans>}
                    fullWidth
                    type="number"
                    value={'' + gameResolutionHeight}
                    onChange={value => {
                      const newResolutionHeight = Math.max(
                        1,
                        parseInt(value, 10) || 0
                      );
                      if (newResolutionHeight === gameResolutionHeight) {
                        return;
                      }
                      setGameResolutionHeight(newResolutionHeight);
                      notifyOfChange();
                    }}
                  />
                </ResponsiveLineStackLayout>
                <SelectField
                  id="game-resolution-resize-mode"
                  fullWidth
                  floatingLabelText={
                    <Trans>
                      Game resolution resize mode (fullscreen or window)
                    </Trans>
                  }
                  value={sizeOnStartupMode}
                  onChange={(e, i, newSizeOnStartupMode: string) => {
                    if (newSizeOnStartupMode === sizeOnStartupMode) {
                      return;
                    }
                    setSizeOnStartupMode(newSizeOnStartupMode);
                    notifyOfChange();
                  }}
                >
                  <SelectOption
                    value=""
                    label={t`No changes to the game size`}
                  />
                  <SelectOption
                    value="scaleOuter"
                    label={t`Extend width or height to fill screen (without cropping the game area)`}
                  />
                  <SelectOption
                    value="adaptWidth"
                    label={t`Adjust width to fill screen (extend or crop)`}
                  />
                  <SelectOption
                    value="adaptHeight"
                    label={t`Adjust height to fill screen (extend or crop)`}
                  />
                </SelectField>
                <Checkbox
                  label={
                    <Trans>
                      Update resolution during the game to fit the screen or
                      window size
                    </Trans>
                  }
                  disabled={sizeOnStartupMode === ''}
                  checked={adaptGameResolutionAtRuntime}
                  onCheck={(e, checked) => {
                    setAdaptGameResolutionAtRuntime(checked);
                    notifyOfChange();
                  }}
                />
                <Checkbox
                  label={
                    <Trans>
                      Start in fullscreen on desktop (Windows, macOS, Linux)
                    </Trans>
                  }
                  checked={startDesktopAppInFullscreen}
                  onCheck={(e, checked) => {
                    setStartDesktopAppInFullscreen(checked);
                    notifyOfChange();
                  }}
                />
                <ResponsiveLineStackLayout noMargin noResponsiveLandscape>
                  <SemiControlledTextField
                    floatingLabelText={<Trans>Minimum FPS</Trans>}
                    fullWidth
                    type="number"
                    value={'' + minFPS}
                    onChange={value => {
                      const newMinFPS = Math.max(0, parseInt(value, 10) || 0);
                      if (newMinFPS === minFPS) {
                        return;
                      }
                      setMinFPS(newMinFPS);
                      notifyOfChange();
                    }}
                  />
                  <SemiControlledTextField
                    floatingLabelText={
                      <Trans>Maximum FPS (0 for unlimited)</Trans>
                    }
                    fullWidth
                    type="number"
                    value={'' + maxFPS}
                    onChange={value => {
                      const newMaxFPS = Math.max(0, parseInt(value, 10) || 0);
                      if (newMaxFPS === maxFPS) {
                        return;
                      }
                      setMaxFPS(newMaxFPS);
                      notifyOfChange();
                    }}
                  />
                </ResponsiveLineStackLayout>
                {maxFPS > 0 && maxFPS < 60 && (
                  <DismissableAlertMessage
                    identifier="maximum-fps-too-low"
                    kind="warning"
                  >
                    <Trans>
                      Most monitors have a refresh rate of 60 FPS. Setting a
                      maximum number of FPS under 60 will force the game to skip
                      frames, and the real number of FPS will be way below 60,
                      making the game laggy and impacting the gameplay
                      negatively. Consider putting 60 or more for the maximum
                      number or FPS, or disable it by setting 0.
                    </Trans>
                  </DismissableAlertMessage>
                )}
                {minFPS < 20 && (
                  <DismissableAlertMessage
                    identifier="minimum-fps-too-low"
                    kind="warning"
                  >
                    <Trans>
                      Setting the minimum number of FPS below 20 will increase a
                      lot the time that is allowed between the simulation of two
                      frames of the game. If case of a sudden slowdown, or on
                      slow computers, this can create buggy behaviors like
                      objects passing beyond a wall. Consider setting 20 as the
                      minimum FPS.
                    </Trans>
                  </DismissableAlertMessage>
                )}
                <SelectField
                  fullWidth
                  floatingLabelText={
                    <Trans>Scale mode (also called "Sampling")</Trans>
                  }
                  value={scaleMode}
                  onChange={(e, i, newScaleMode: string) => {
                    if (newScaleMode === scaleMode) {
                      return;
                    }
                    setScaleMode(newScaleMode);
                    notifyOfChange();
                  }}
                >
                  <SelectOption
                    value="linear"
                    label={t`Linear (antialiased rendering, good for most games)`}
                  />
                  <SelectOption
                    value="nearest"
                    label={t`Nearest (no antialiasing, good for pixel perfect games)`}
                  />
                </SelectField>
                <Checkbox
                  label={
                    <Trans>
                      Round pixels when rendering, useful for pixel perfect
                      games.
                    </Trans>
                  }
                  checked={pixelsRounding}
                  onCheck={(e, checked) => {
                    setPixelsRounding(checked);
                    notifyOfChange();
                  }}
                />
                {scaleMode === 'nearest' && (
                  <DismissableAlertMessage
                    identifier="use-non-smoothed-textures"
                    kind="info"
                  >
                    <Trans>
                      To obtain the best pixel-perfect effect possible, go in
                      the resources editor and disable the Smoothing for all
                      images of your game. It will be done automatically for new
                      images added from now.
                    </Trans>
                  </DismissableAlertMessage>
                )}
                {pixelsRounding && (
                  <DismissableAlertMessage
                    identifier="use-pixel-rounding"
                    kind="info"
                  >
                    <Trans>
                      To avoid flickering on objects followed by the camera, use
                      sprites with even dimensions.
                    </Trans>
                  </DismissableAlertMessage>
                )}
                <SelectField
                  fullWidth
                  floatingLabelText={<Trans>Antialising for 3D</Trans>}
                  value={
                    antialiasingMode === 'none'
                      ? 'never'
                      : isAntialisingEnabledOnMobile
                      ? 'always'
                      : 'notOnMobile'
                  }
                  onChange={(e, i, newScaleMode: string) => {
                    if (newScaleMode === scaleMode) {
                      return;
                    }
                    setAntialiasingMode(
                      newScaleMode === 'never' ? 'none' : 'MSAA'
                    );
                    setAntialisingEnabledOnMobile(newScaleMode === 'always');
                    notifyOfChange();
                  }}
                >
                  <SelectOption value="notOnMobile" label={t`Not on mobile`} />
                  <SelectOption value="always" label={t`Always`} />
                  <SelectOption value="never" label={t`Never`} />
                </SelectField>

                <Text size="block-title">
                  <Trans>Player metrics</Trans>
                </Text>
                <Checkbox
                  label={
                    <Trans>
                      Send anonymous metrics when the game is played (players,
                      play time, loading time, scenes and levels reached)
                    </Trans>
                  }
                  checked={areMetricsEnabled}
                  onCheck={(e, checked) => {
                    setAreMetricsEnabled(checked);
                    notifyOfChange();
                  }}
                />
                {!areMetricsEnabled && (
                  <AlertMessage kind="info">
                    <Trans>
                      No metrics are sent until the action "Enable (or disable)
                      metrics collection" enables them, for example once a
                      player gave their consent. The analytics of the game only
                      count the players for whom they are enabled.
                    </Trans>
                  </AlertMessage>
                )}
                <Text size="block-title">
                  <Trans>Project files</Trans>
                </Text>
                <SelectField
                  fullWidth
                  floatingLabelText={<Trans>Project file type</Trans>}
                  value={isFolderProject ? 'folder-project' : 'single-file'}
                  onChange={(e, i, value: string) => {
                    const newIsFolderProject = value === 'folder-project';
                    if (newIsFolderProject === isFolderProject) {
                      return;
                    }
                    setIsFolderProject(newIsFolderProject);
                    notifyOfChange();
                  }}
                  helperMarkdownText={i18n._(
                    t`Note that this option will only have an effect when saving your project on your computer's filesystem from the desktop app. Read about [using Git or GitHub with projects in multiple files](https://wiki.gdevelop.io/gdevelop5/tutorials/using-github-desktop/).`
                  )}
                >
                  <SelectOption
                    value={'single-file'}
                    label={t`Single file (default)`}
                  />
                  <SelectOption
                    value={'folder-project'}
                    label={t`Multiple files, saved in folder next to the main file`}
                  />
                </SelectField>
                <Text size="block-title">
                  <Trans>Resources loading</Trans>
                </Text>
                <SelectField
                  fullWidth
                  floatingLabelText={
                    <Trans>Background preloading of scene resources</Trans>
                  }
                  value={sceneResourcesPreloading}
                  onChange={e => setSceneResourcesPreloading(e.target.value)}
                  helperMarkdownText={i18n._(
                    t`This can be customized for each scene in the scene properties dialog.`
                  )}
                >
                  <SelectOption
                    value="at-startup"
                    label={t`Preload at startup (default)`}
                  />
                  <SelectOption value="never" label={t`Don't preload`} />
                </SelectField>
                <SelectField
                  fullWidth
                  floatingLabelText={
                    <Trans>Unloading of scene resources</Trans>
                  }
                  value={sceneResourcesUnloading}
                  onChange={e => setSceneResourcesUnloading(e.target.value)}
                >
                  <SelectOption
                    value="never"
                    label={t`Never unload (default)`}
                  />
                  <SelectOption
                    value="at-scene-exit"
                    label={t`Unload at scene exit`}
                  />
                </SelectField>
                <ExtensionsProperties project={project} />
              </ColumnStackLayout>
            )}
            {currentTab === 'loading-screen' && (
              <LoadingScreenEditor
                loadingScreen={project.getLoadingScreen()}
                watermark={project.getWatermark()}
                onLoadingScreenUpdated={notifyOfLoadingScreenChange}
                onChangeSubscription={onCancelChanges}
                project={project}
                resourceManagementProps={props.resourceManagementProps}
                projectScopedContainersAccessor={
                  props.projectScopedContainersAccessor
                }
              />
            )}
            {currentTab === 'icons' && (
              <PlatformSpecificAssets
                project={project}
                resourceManagementProps={props.resourceManagementProps}
                projectScopedContainersAccessor={
                  props.projectScopedContainersAccessor
                }
                desktopIconResourceNames={desktopIconResourceNames}
                onDesktopIconResourceNamesChanged={setDesktopIconResourceNames}
                androidIconResourceNames={androidIconResourceNames}
                onAndroidIconResourceNamesChanged={setAndroidIconResourceNames}
                androidWindowSplashScreenAnimatedIconResourceName={
                  androidWindowSplashScreenAnimatedIconResourceName
                }
                onAndroidWindowSplashScreenAnimatedIconResourceNameChanged={
                  setAndroidWindowSplashScreenAnimatedIconResourceName
                }
                iosIconResourceNames={iosIconResourceNames}
                onIosIconResourceNamesChanged={setIosIconResourceNames}
              />
            )}
          </Dialog>
        </React.Fragment>
      )}
    </I18n>
  );
};

const ProjectPropertiesDialogWithErrorBoundary = (props: Props): React.Node => (
  <ErrorBoundary
    componentTitle={<Trans>Project properties</Trans>}
    scope="project-properties"
    onClose={props.onClose}
    showOnTop
  >
    <ProjectPropertiesDialog {...props} />
  </ErrorBoundary>
);

export default ProjectPropertiesDialogWithErrorBoundary;
