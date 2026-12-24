// @flow
import { t, Trans } from '@lingui/macro';
import * as React from 'react';
import SubscriptionChecker, {
  type SubscriptionCheckerInterface,
} from '../Profile/Subscription/SubscriptionChecker';
import Checkbox from '../UI/Checkbox';
import ColorField from '../UI/ColorField';
import { I18n } from '@lingui/react';
import { Line, Column } from '../UI/Grid';
import SemiControlledTextField from '../UI/SemiControlledTextField';
import { ColumnStackLayout, ResponsiveLineStackLayout } from '../UI/Layout';
import {
  hexNumberToRGBString,
  rgbStringToHexNumber,
} from '../Utils/ColorTransformer';
import useForceUpdate from '../Utils/UseForceUpdate';
import ResourceSelectorWithThumbnail from '../ResourcesList/ResourceSelectorWithThumbnail';
import { type ResourceManagementProps } from '../ResourcesList/ResourceSource';
import SelectField from '../UI/SelectField';
import SelectOption from '../UI/SelectOption';
import Text from '../UI/Text';
import AlertMessage from '../UI/AlertMessage';
import GetSubscriptionCard from '../Profile/Subscription/GetSubscriptionCard';
import AuthenticatedUserContext from '../Profile/AuthenticatedUserContext';
import { hasValidSubscriptionPlan } from '../Utils/GDevelopServices/Usage';
import { ProjectScopedContainersAccessor } from '../InstructionOrExpression/EventsScope';

type Props = {|
  loadingScreen: gdLoadingScreen,
  watermark: gdWatermark,
  onLoadingScreenUpdated: () => void,
  onChangeSubscription: () => Promise<void> | void,

  // For resources:
  project: gdProject,
  resourceManagementProps: ResourceManagementProps,
  projectScopedContainersAccessor: ProjectScopedContainersAccessor,
|};

type TimeSettings = {|
  minDuration: number,
  logoAndProgressFadeInDuration: number,
  logoAndProgressLogoFadeInDelay: number,
|};

const forcedLogo: TimeSettings = {
  minDuration: 2,
  logoAndProgressFadeInDuration: 0.2,
  logoAndProgressLogoFadeInDelay: 0,
};

const watermarkPlacementOptions = [
  { value: 'top', label: t`Top` },
  { value: 'top-left', label: t`Top left corner` },
  { value: 'top-right', label: t`Top right corner` },
  { value: 'bottom', label: t`Bottom` },
  { value: 'bottom-left', label: t`Bottom left corner` },
  { value: 'bottom-right', label: t`Bottom right corner` },
];

export const LoadingScreenEditor = ({
  loadingScreen,
  watermark,
  onLoadingScreenUpdated,
  onChangeSubscription,
  project,
  resourceManagementProps,
  projectScopedContainersAccessor,
}: Props): React.Node => {
  const subscriptionChecker = React.useRef<?SubscriptionCheckerInterface>(null);
  const authenticatedUser = React.useContext(AuthenticatedUserContext);
  const forceUpdate = useForceUpdate();
  const hasValidSubscription = hasValidSubscriptionPlan(
    authenticatedUser.subscription
  );

  const onUpdate = () => {
    forceUpdate();
    onLoadingScreenUpdated();
  };

  /** Remember the settings chosen by users when they are forced to a value */
  const timeSettings = React.useRef<TimeSettings>({
    minDuration: loadingScreen.getMinDuration(),
    logoAndProgressFadeInDuration: loadingScreen.getLogoAndProgressFadeInDuration(),
    logoAndProgressLogoFadeInDelay: loadingScreen.getLogoAndProgressLogoFadeInDelay(),
  });

  return (
    <I18n>
      {({ i18n }) => (
        <ColumnStackLayout expand noMargin>
          <Text size="section-title">
            <Trans>Branding</Trans>
          </Text>
          <ColumnStackLayout noMargin>
            <ResponsiveLineStackLayout noResponsiveLandscape noMargin>
              <Column expand noMargin justifyContent="center">
                <Checkbox
                  label={
                    <Trans>
                      Display GDevelop logo at startup (in exported game)
                    </Trans>
                  }
                  checked={loadingScreen.isGDevelopLogoShownDuringLoadingScreen()}
                  onCheck={(e, checked) => {
                    if (
                      !checked &&
                      !watermark.isGDevelopWatermarkShown() &&
                      subscriptionChecker.current &&
                      !subscriptionChecker.current.checkUserHasSubscription()
                    ) {
                      // If user wants to deactivate GDevelop splash screen although
                      // watermark is hidden, we don't allow it if they have no subscription.
                      return;
                    }
                    loadingScreen.showGDevelopLogoDuringLoadingScreen(checked);
                    onUpdate();
                  }}
                />
              </Column>
              <Column expand noMargin justifyContent="center">
                <SelectField
                  fullWidth
                  floatingLabelText={<Trans>GDevelop logo style</Trans>}
                  value={loadingScreen.getGDevelopLogoStyle()}
                  onChange={(e, i, newGdevelopLogoStyle: string) => {
                    const currentGDevelopLogoStyle = loadingScreen.getGDevelopLogoStyle();
                    if (currentGDevelopLogoStyle === newGdevelopLogoStyle)
                      return;
                    loadingScreen.setGDevelopLogoStyle(newGdevelopLogoStyle);
                    onUpdate();
                  }}
                  disabled={
                    !loadingScreen.isGDevelopLogoShownDuringLoadingScreen()
                  }
                >
                  <SelectOption value="light" label={t`Light (plain)`} />
                  <SelectOption
                    value="light-colored"
                    label={t`Light (colored)`}
                  />
                  <SelectOption value="dark" label={t`Dark (plain)`} />
                  <SelectOption
                    value="dark-colored"
                    label={t`Dark (colored)`}
                  />
                </SelectField>
              </Column>
            </ResponsiveLineStackLayout>

            <ResponsiveLineStackLayout noResponsiveLandscape noMargin>
              <Column expand noMargin justifyContent="center">
                <Checkbox
                  label={
                    <Trans>
                      Display GDevelop watermark after the game is loaded (in
                      exported game)
                    </Trans>
                  }
                  checked={watermark.isGDevelopWatermarkShown()}
                  onCheck={(e, checked) => {
                    if (
                      !checked &&
                      !loadingScreen.isGDevelopLogoShownDuringLoadingScreen() &&
                      subscriptionChecker.current &&
                      !subscriptionChecker.current.checkUserHasSubscription()
                    ) {
                      // If user wants to deactivate watermark although GDevelop splash
                      // screen is hidden, we don't allow it if they have no subscription.
                      return;
                    }
                    watermark.showGDevelopWatermark(checked);
                    if (checked) {
                      loadingScreen.setMinDuration(
                        timeSettings.current.minDuration
                      );
                      loadingScreen.setLogoAndProgressFadeInDuration(
                        timeSettings.current.logoAndProgressFadeInDuration
                      );
                      loadingScreen.setLogoAndProgressLogoFadeInDelay(
                        timeSettings.current.logoAndProgressLogoFadeInDelay
                      );
                    } else if (
                      subscriptionChecker.current &&
                      !subscriptionChecker.current.hasUserSubscription()
                    ) {
                      if (
                        loadingScreen.getMinDuration() < forcedLogo.minDuration
                      ) {
                        loadingScreen.setMinDuration(forcedLogo.minDuration);
                      }
                      if (
                        loadingScreen.getLogoAndProgressFadeInDuration() >
                        forcedLogo.logoAndProgressFadeInDuration
                      ) {
                        loadingScreen.setLogoAndProgressFadeInDuration(
                          forcedLogo.logoAndProgressFadeInDuration
                        );
                      }
                      if (
                        loadingScreen.getLogoAndProgressLogoFadeInDelay() >
                        forcedLogo.logoAndProgressLogoFadeInDelay
                      ) {
                        loadingScreen.setLogoAndProgressLogoFadeInDelay(
                          forcedLogo.logoAndProgressLogoFadeInDelay
                        );
                      }
                    }
                    onUpdate();
                  }}
                />
              </Column>
              <Column expand noMargin justifyContent="center">
                <SelectField
                  fullWidth
                  floatingLabelText={
                    <Trans>GDevelop watermark placement</Trans>
                  }
                  value={watermark.getPlacement()}
                  onChange={(e, i, newPlacement: string) => {
                    const currentGDevelopLogoStyle = loadingScreen.getGDevelopLogoStyle();
                    if (currentGDevelopLogoStyle === newPlacement) return;
                    watermark.setPlacement(newPlacement);
                    onUpdate();
                  }}
                  disabled={!watermark.isGDevelopWatermarkShown()}
                >
                  {watermarkPlacementOptions.map(option => (
                    <SelectOption
                      key={option.value}
                      value={option.value}
                      label={option.label}
                    />
                  ))}
                </SelectField>
              </Column>
            </ResponsiveLineStackLayout>
            {!hasValidSubscription && (
              <GetSubscriptionCard
                subscriptionDialogOpeningReason="Disable GDevelop splash at startup"
                recommendedPlanId="gdevelop_silver"
                placementId="gdevelop-branding"
              >
                <Text>
                  <Trans>
                    Get a silver or gold subscription to disable GDevelop
                    branding.
                  </Trans>
                </Text>
              </GetSubscriptionCard>
            )}
          </ColumnStackLayout>
          <Text size="section-title">
            <Trans>Loading screen</Trans>
          </Text>
          <Text size="block-title">
            <Trans>Background</Trans>
          </Text>
          <Line noMargin>
            <ResourceSelectorWithThumbnail
              floatingLabelText={<Trans>Background image</Trans>}
              project={project}
              resourceManagementProps={resourceManagementProps}
              projectScopedContainersAccessor={projectScopedContainersAccessor}
              resourceKind="image"
              resourceName={loadingScreen.getBackgroundImageResourceName()}
              defaultNewResourceName={'LoadingScreenBackground'}
              onChange={newResourceName => {
                const currentResourceName = loadingScreen.getBackgroundImageResourceName();
                if (currentResourceName === newResourceName) return;
                loadingScreen.setBackgroundImageResourceName(newResourceName);
                onUpdate();
              }}
            />
          </Line>
          <ResponsiveLineStackLayout noResponsiveLandscape noMargin>
            <ColorField
              fullWidth
              floatingLabelText={<Trans>Background color</Trans>}
              disableAlpha
              color={hexNumberToRGBString(loadingScreen.getBackgroundColor())}
              onChange={newColor => {
                const currentBackgroundColor = loadingScreen.getBackgroundColor();
                const newBackgroundColor = rgbStringToHexNumber(newColor);
                if (currentBackgroundColor === newBackgroundColor) return;
                loadingScreen.setBackgroundColor(newBackgroundColor);
                onUpdate();
              }}
            />
            <SemiControlledTextField
              floatingLabelText={
                <Trans>Background fade in duration (in seconds)</Trans>
              }
              step={0.1}
              fullWidth
              type="number"
              value={'' + loadingScreen.getBackgroundFadeInDuration()}
              onChange={newValue => {
                const currentBackgroundFadeInDuration = loadingScreen.getBackgroundFadeInDuration();
                const newBackgroundFadeInDuration = Math.max(
                  0,
                  parseFloat(newValue)
                );
                if (
                  currentBackgroundFadeInDuration ===
                  newBackgroundFadeInDuration
                )
                  return;
                loadingScreen.setBackgroundFadeInDuration(
                  newBackgroundFadeInDuration
                );
                onUpdate();
              }}
            />
          </ResponsiveLineStackLayout>
          <Text size="block-title">
            <Trans>Progress bar</Trans>
          </Text>
          <Checkbox
            label={<Trans>Show progress bar</Trans>}
            checked={loadingScreen.getShowProgressBar()}
            onCheck={(e, checked) => {
              loadingScreen.setShowProgressBar(checked);
              onUpdate();
            }}
          />
          <ResponsiveLineStackLayout noResponsiveLandscape noMargin>
            <SemiControlledTextField
              floatingLabelText={<Trans>Progress bar minimum width</Trans>}
              fullWidth
              type="number"
              value={'' + loadingScreen.getProgressBarMinWidth()}
              onChange={newValue => {
                const currentProgressBarMinWidth = loadingScreen.getProgressBarMinWidth();
                const newProgressBarMinWidth = Math.max(
                  0,
                  parseFloat(newValue) || 0
                );
                if (currentProgressBarMinWidth === newProgressBarMinWidth) {
                  return;
                }
                loadingScreen.setProgressBarMinWidth(newProgressBarMinWidth);
                onUpdate();
              }}
              helperMarkdownText={i18n._(t`In pixels. 0 to ignore.`)}
            />
            <SemiControlledTextField
              floatingLabelText={<Trans>Progress bar width</Trans>}
              fullWidth
              type="number"
              value={'' + loadingScreen.getProgressBarWidthPercent()}
              onChange={newValue => {
                const currentProgressBarWidthPercent = loadingScreen.getProgressBarWidthPercent();
                const newProgressBarWidthPercent = Math.min(
                  100,
                  Math.max(1, parseFloat(newValue) || 0)
                );
                if (
                  currentProgressBarWidthPercent === newProgressBarWidthPercent
                ) {
                  return;
                }

                loadingScreen.setProgressBarWidthPercent(
                  newProgressBarWidthPercent
                );
                onUpdate();
              }}
              helperMarkdownText={i18n._(t`As a percent of the game width.`)}
            />
            <SemiControlledTextField
              floatingLabelText={<Trans>Progress bar maximum width</Trans>}
              fullWidth
              type="number"
              value={'' + loadingScreen.getProgressBarMaxWidth()}
              onChange={newValue => {
                const currentProgressBarMaxWidth = loadingScreen.getProgressBarMaxWidth();
                const newProgressBarMaxWidth = Math.max(
                  0,
                  parseFloat(newValue) || 0
                );
                if (currentProgressBarMaxWidth === newProgressBarMaxWidth) {
                  return;
                }
                loadingScreen.setProgressBarMaxWidth(newProgressBarMaxWidth);
                onUpdate();
              }}
              helperMarkdownText={i18n._(t`In pixels. 0 to ignore.`)}
            />
          </ResponsiveLineStackLayout>
          <ResponsiveLineStackLayout noResponsiveLandscape noMargin>
            <SemiControlledTextField
              floatingLabelText={<Trans>Progress bar height</Trans>}
              fullWidth
              type="number"
              value={'' + loadingScreen.getProgressBarHeight()}
              onChange={newValue => {
                const currentProgressBarHeight = loadingScreen.getProgressBarHeight();
                const newProgressBarHeight = Math.max(
                  1,
                  parseFloat(newValue) || 0
                );
                if (currentProgressBarHeight === newProgressBarHeight) {
                  return;
                }
                loadingScreen.setProgressBarHeight(newProgressBarHeight);
                onUpdate();
              }}
              helperMarkdownText={i18n._(t`In pixels.`)}
            />
            <ColorField
              fullWidth
              floatingLabelText={<Trans>Progress bar color</Trans>}
              disableAlpha
              color={hexNumberToRGBString(loadingScreen.getProgressBarColor())}
              onChange={newColor => {
                const currentProgressBarColor = loadingScreen.getProgressBarColor();
                const newProgressBarColor = rgbStringToHexNumber(newColor);
                if (currentProgressBarColor === newProgressBarColor) {
                  return;
                }
                loadingScreen.setProgressBarColor(newProgressBarColor);
                onUpdate();
              }}
            />
          </ResponsiveLineStackLayout>
          <Text size="block-title">
            <Trans>Duration</Trans>
          </Text>
          <SemiControlledTextField
            floatingLabelText={
              <Trans>Minimum duration of the screen (in seconds)</Trans>
            }
            step={0.1}
            fullWidth
            type="number"
            value={'' + loadingScreen.getMinDuration()}
            onChange={newValue => {
              const newMinDuration = Math.max(0, parseFloat(newValue) || 0);
              if (
                newMinDuration < forcedLogo.minDuration &&
                !watermark.isGDevelopWatermarkShown() &&
                subscriptionChecker.current &&
                !subscriptionChecker.current.checkUserHasSubscription()
              ) {
                // If users want to reduce GDevelop splash screen although
                // watermark is hidden, we don't allow it if they have no subscription.
                return;
              }
              const currentMinDuration = loadingScreen.getMinDuration();
              if (currentMinDuration === newMinDuration) {
                return;
              }
              loadingScreen.setMinDuration(newMinDuration);
              timeSettings.current.minDuration = newMinDuration;
              onUpdate();
            }}
            helperMarkdownText={i18n._(
              t`When previewing the game in the editor, this duration is ignored (the game preview starts as soon as possible).`
            )}
          />
          <ResponsiveLineStackLayout noResponsiveLandscape noMargin>
            <SemiControlledTextField
              floatingLabelText={
                loadingScreen.isGDevelopLogoShownDuringLoadingScreen() ? (
                  <Trans>Logo and progress fade in delay (in seconds)</Trans>
                ) : (
                  <Trans>Progress fade in delay (in seconds)</Trans>
                )
              }
              step={0.1}
              fullWidth
              type="number"
              value={'' + loadingScreen.getLogoAndProgressLogoFadeInDelay()}
              onChange={newValue => {
                const newLogoAndProgressLogoFadeInDelay = Math.max(
                  0,
                  parseFloat(newValue) || 0
                );
                if (
                  newLogoAndProgressLogoFadeInDelay >
                    forcedLogo.logoAndProgressLogoFadeInDelay &&
                  !watermark.isGDevelopWatermarkShown() &&
                  subscriptionChecker.current &&
                  !subscriptionChecker.current.checkUserHasSubscription()
                ) {
                  // If users want to reduce GDevelop splash screen although
                  // watermark is hidden, we don't allow it if they have no subscription.
                  return;
                }
                const currentLogoAndProgressLogoFadeInDelay = loadingScreen.getLogoAndProgressLogoFadeInDelay();
                if (
                  currentLogoAndProgressLogoFadeInDelay ===
                  newLogoAndProgressLogoFadeInDelay
                )
                  return;
                loadingScreen.setLogoAndProgressLogoFadeInDelay(
                  newLogoAndProgressLogoFadeInDelay
                );
                timeSettings.current.logoAndProgressLogoFadeInDelay = newLogoAndProgressLogoFadeInDelay;
                onUpdate();
              }}
            />
            <SemiControlledTextField
              floatingLabelText={
                loadingScreen.isGDevelopLogoShownDuringLoadingScreen() ? (
                  <Trans>Logo and progress fade in duration (in seconds)</Trans>
                ) : (
                  <Trans>Progress fade in duration (in seconds)</Trans>
                )
              }
              step={0.1}
              fullWidth
              type="number"
              value={'' + loadingScreen.getLogoAndProgressFadeInDuration()}
              onChange={newValue => {
                const newLogoAndProgressFadeInDuration = Math.max(
                  0,
                  parseFloat(newValue) || 0
                );
                if (
                  newLogoAndProgressFadeInDuration >
                    forcedLogo.logoAndProgressFadeInDuration &&
                  !watermark.isGDevelopWatermarkShown() &&
                  subscriptionChecker.current &&
                  !subscriptionChecker.current.checkUserHasSubscription()
                ) {
                  // If users want to reduce GDevelop splash screen although
                  // watermark is hidden, we don't allow it if they have no subscription.
                  return;
                }
                const currentLogoAndProgressFadeInDuration = loadingScreen.getLogoAndProgressFadeInDuration();
                if (
                  currentLogoAndProgressFadeInDuration ===
                  newLogoAndProgressFadeInDuration
                )
                  return;
                loadingScreen.setLogoAndProgressFadeInDuration(
                  newLogoAndProgressFadeInDuration
                );
                timeSettings.current.logoAndProgressFadeInDuration = newLogoAndProgressFadeInDuration;
                onUpdate();
              }}
            />
          </ResponsiveLineStackLayout>
          {loadingScreen.isGDevelopLogoShownDuringLoadingScreen() ? (
            <AlertMessage kind="info">
              <Trans>
                Progress bar fade in delay and duration will be applied to
                GDevelop logo.
              </Trans>
            </AlertMessage>
          ) : null}
          <Text size="block-title">
            <Trans>Scenes</Trans>
          </Text>
          <Checkbox
            label={<Trans>Warm up scenes before showing them</Trans>}
            tooltipOrHelperText={
              <Trans>
                Avoids a freeze when a scene with 3D objects starts. The events
                of the first frame are run while the loading screen is still
                displayed.
              </Trans>
            }
            checked={loadingScreen.getWarmUpScenes()}
            onCheck={(e, checked) => {
              loadingScreen.setWarmUpScenes(checked);
              onUpdate();
            }}
          />

          <SubscriptionChecker
            ref={subscriptionChecker}
            onChangeSubscription={onChangeSubscription}
            mode="mandatory"
            id="Disable GDevelop splash at startup"
            title={<Trans>Disable GDevelop splash at startup</Trans>}
            placementId="gdevelop-branding"
          />
        </ColumnStackLayout>
      )}
    </I18n>
  );
};
