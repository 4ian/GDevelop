// @flow
import { t, Trans } from '@lingui/macro';
import { type I18n as I18nType } from '@lingui/core';
import React from 'react';
import { I18n } from '@lingui/react';
import Timer from '@material-ui/icons/Timer';
import TextButton from '../../../UI/TextButton';
import InlineCheckbox from '../../../UI/InlineCheckbox';
import SemiControlledTextField from '../../../UI/SemiControlledTextField';
import DirectionPreviewDialog from './DirectionPreviewDialog';
import ResourcesLoader from '../../../ResourcesLoader';
import { type ResourceExternalEditor } from '../../../ResourcesList/ResourceExternalEditor';
import { useResponsiveWindowSize } from '../../../UI/Responsive/ResponsiveWindowMeasurer';
import useForceUpdate from '../../../Utils/UseForceUpdate';
import { LineStackLayout, ResponsiveLineStackLayout } from '../../../UI/Layout';
import Tooltip from '@material-ui/core/Tooltip';
import Text from '../../../UI/Text';
import Edit from '../../../UI/CustomSvgIcons/Edit';
import Play from '../../../UI/CustomSvgIcons/Play';
import { toFixedWithoutTrailingZeros } from '../../../Utils/Mathematics';
import GDevelopThemeContext from '../../../UI/Theme/GDevelopThemeContext';

const styles = {
  container: {
    paddingLeft: 12,
    paddingRight: 12,
    display: 'flex',
    alignItems: 'center',
  },
  timeField: {
    width: 75,
    fontSize: 14,
  },
  timeIcon: {
    paddingLeft: 6,
    paddingRight: 6,
  },
  spacer: {
    width: 16,
  },
};

type Props = {|
  animationName: string,
  direction: gdDirection,
  resourcesLoader: typeof ResourcesLoader,
  project: gdProject,
  resourceExternalEditors: Array<ResourceExternalEditor>,
  onEditWith: (i18n: I18nType, ResourceExternalEditor) => Promise<void>,
  /** If set, a button lets the user choose the frames from a sprite sheet. */
  onEditFromSheet?: () => void,
  onDirectionUpdated?: () => void,
|};

const DirectionTools = ({
  animationName,
  direction,
  resourcesLoader,
  project,
  resourceExternalEditors,
  onEditWith,
  onEditFromSheet,
  onDirectionUpdated,
}: Props): React.Node => {
  const forceUpdate = useForceUpdate();
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const currentTimeBetweenFrames = direction.getTimeBetweenFrames();
  const timeBetweenFramesFormatted = toFixedWithoutTrailingZeros(
    direction.getTimeBetweenFrames(),
    6
  );
  const hasNoSprites = direction.getSpritesCount() === 0;
  const gdevelopTheme = React.useContext(GDevelopThemeContext);

  // $FlowFixMe[missing-local-annot]
  const saveTimeBetweenFrames = newTimeBetweenFramesString => {
    if (!newTimeBetweenFramesString) return;
    const newTimeBetweenFrames = Math.max(
      parseFloat(newTimeBetweenFramesString),
      0.00001
    );
    if (currentTimeBetweenFrames === newTimeBetweenFrames) return;

    const newTimeIsValid = !isNaN(newTimeBetweenFrames);

    if (newTimeIsValid) {
      direction.setTimeBetweenFrames(newTimeBetweenFrames);
      if (onDirectionUpdated) onDirectionUpdated();
      forceUpdate();
    }
  };

  const setLooping = (check: boolean) => {
    direction.setLoop(!!check);
    forceUpdate();

    if (onDirectionUpdated) onDirectionUpdated();
  };

  const openPreview = (open: boolean) => {
    setPreviewOpen(open);
  };

  const imageResourceExternalEditors = resourceExternalEditors.filter(
    ({ kind }) => kind === 'image'
  );

  const hasSprites = direction.getSpritesCount();
  const { isMobile } = useResponsiveWindowSize();

  return (
    <I18n>
      {({ i18n }) => (
        <>
          <ResponsiveLineStackLayout
            alignItems="center"
            justifyContent="flex-end"
            noColumnMargin
            noResponsiveLandscape
          >
            <LineStackLayout noMargin>
              {!!imageResourceExternalEditors.length && (
                <TextButton
                  label={i18n._(
                    isMobile
                      ? hasSprites
                        ? t`Edit`
                        : t`Create`
                      : hasSprites
                      ? imageResourceExternalEditors[0].editDisplayName
                      : imageResourceExternalEditors[0].createDisplayName
                  )}
                  icon={<Edit />}
                  onClick={() =>
                    onEditWith(i18n, imageResourceExternalEditors[0])
                  }
                />
              )}
              {onEditFromSheet && (
                <TextButton
                  id="edit-animation-from-sheet"
                  label={<Trans>Edit from sheet</Trans>}
                  icon={<Edit />}
                  onClick={onEditFromSheet}
                />
              )}
              <TextButton
                label={<Trans>Preview</Trans>}
                icon={<Play />}
                onClick={() => openPreview(true)}
                disabled={hasNoSprites}
              />
            </LineStackLayout>
            <LineStackLayout noMargin alignItems="center">
              <Tooltip title={<Trans>Time between frames</Trans>}>
                <Timer
                  style={{
                    ...styles.timeIcon,
                    color: hasNoSprites
                      ? gdevelopTheme.text.color.disabled
                      : gdevelopTheme.text.color.primary,
                  }}
                />
              </Tooltip>
              <SemiControlledTextField
                id="direction-time-between-frames"
                margin="none"
                style={styles.timeField}
                type="number"
                step={0.005}
                precision={2}
                min={0.01}
                max={5}
                commitOnBlur
                value={timeBetweenFramesFormatted}
                onChange={saveTimeBetweenFrames}
                disabled={hasNoSprites}
              />
              <InlineCheckbox
                checked={direction.isLooping()}
                label={
                  <Text
                    size="body-small"
                    color="primary"
                    style={{
                      opacity: hasNoSprites ? 0.5 : 1,
                    }}
                  >
                    <Trans>Loop</Trans>
                  </Text>
                }
                onCheck={(e, check) => setLooping(check)}
                disabled={hasNoSprites}
              />
            </LineStackLayout>
          </ResponsiveLineStackLayout>
          {previewOpen && (
            <DirectionPreviewDialog
              animationName={animationName}
              direction={direction}
              resourcesLoader={resourcesLoader}
              project={project}
              onDirectionUpdated={() => {
                if (onDirectionUpdated) onDirectionUpdated();
                forceUpdate();
              }}
              onClose={() => openPreview(false)}
            />
          )}
        </>
      )}
    </I18n>
  );
};

export default DirectionTools;
