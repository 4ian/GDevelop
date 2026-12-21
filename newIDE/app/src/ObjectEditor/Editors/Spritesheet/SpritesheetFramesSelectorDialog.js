// @flow
import * as React from 'react';
import { Trans, t } from '@lingui/macro';

import Dialog, { DialogPrimaryButton } from '../../../UI/Dialog';
import FlatButton from '../../../UI/FlatButton';
import AlertMessage from '../../../UI/AlertMessage';
import { ColumnStackLayout, LineStackLayout } from '../../../UI/Layout';
import Text from '../../../UI/Text';
import Checkbox from '../../../UI/Checkbox';
import SearchBar from '../../../UI/SearchBar';
import PixiResourcesLoader from '../../../ObjectsRendering/PixiResourcesLoader';
import { type SpritesheetOrLoadingError } from '../../../ObjectsRendering/PixiResourcesLoader';
import { CorsAwareImage } from '../../../UI/CorsAwareImage';
import { useTheme } from '@material-ui/core/styles';
import GDevelopThemeContext from '../../../UI/Theme/GDevelopThemeContext';
import CheckeredBackground from '../../../ResourcesList/CheckeredBackground';
import ScrollView from '../../../UI/ScrollView';
import { List, ListItem } from '../../../UI/List';
import {
  getSpritesheetFrameStyles,
  type SpritesheetFrameData,
} from '../../../ObjectsRendering/Thumbnail';
import {
  type SpritesheetAnimation,
  getSpritesheetAnimations,
  isSpritesheetResourceSmooth,
} from './SpritesheetData';
import { toggleFrameIndex } from './SpritesheetFramesSelection';

const FRAME_SIZE = 80;

const styles = {
  framesGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
  },
  frameThumbnail: {
    position: 'relative',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    textAlign: 'center',
    boxSizing: 'border-box',
    flexShrink: 0,
    width: FRAME_SIZE,
    height: FRAME_SIZE + 24, // Extra space for the label
    flexDirection: 'column',
    cursor: 'pointer',
  },
  frameImageContainer: {
    position: 'relative',
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 4,
    overflow: 'hidden',
  },
  frameImage: {
    position: 'relative',
    pointerEvents: 'none',
    maxWidth: FRAME_SIZE,
    maxHeight: FRAME_SIZE,
  },
  frameLabel: {
    fontSize: 10,
    marginTop: 4,
    maxWidth: FRAME_SIZE,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  checkboxContainer: {
    position: 'absolute',
    bottom: 0,
    right: 0,
  },
  selectionOrderBadge: {
    position: 'absolute',
    top: 2,
    left: 2,
    minWidth: 18,
    height: 18,
    padding: '0 4px',
    borderRadius: 9,
    fontSize: 11,
    fontWeight: 600,
    lineHeight: '18px',
    boxSizing: 'border-box',
  },
};

type FrameThumbnailProps = {|
  frameName: string,
  texture: any, // PIXI.Texture
  /** The position of the frame in the selection (starting at 0), or -1 if not selected. */
  selectionOrder: number,
  isSmooth: boolean,
  onSelect: (selected: boolean) => void,
|};

const FrameThumbnail = ({
  frameName,
  texture,
  selectionOrder,
  isSmooth,
  onSelect,
}: FrameThumbnailProps) => {
  const theme = React.useContext(GDevelopThemeContext);
  const muiTheme = useTheme();
  const selected = selectionOrder !== -1;
  const borderColor = selected
    ? theme.palette.secondary
    : theme.imagePreview.borderColor;

  // Get the image source from the texture
  const imageSrc = React.useMemo(
    () => {
      if (!texture || !texture.baseTexture || !texture.baseTexture.resource) {
        return '';
      }
      const source = texture.baseTexture.resource.source;
      if (source instanceof HTMLImageElement) {
        return source.src;
      }
      return '';
    },
    [texture]
  );

  const frameData = React.useMemo<?SpritesheetFrameData>(
    () => {
      if (!texture || !texture.frame || !texture.orig || !imageSrc) {
        return null;
      }
      return {
        imageSrc,
        frame: {
          x: texture.frame.x,
          y: texture.frame.y,
          width: texture.frame.width,
          height: texture.frame.height,
        },
        originalSize: {
          width: texture.orig.width,
          height: texture.orig.height,
        },
        isSmooth,
      };
    },
    [texture, imageSrc, isSmooth]
  );

  const frameStyles = React.useMemo(
    () =>
      frameData
        ? getSpritesheetFrameStyles(frameData, FRAME_SIZE, FRAME_SIZE)
        : null,
    [frameData]
  );

  return (
    <div
      style={styles.frameThumbnail}
      onClick={() => onSelect(!selected)}
      title={frameName}
    >
      <div
        style={{
          ...styles.frameImageContainer,
          border: `${selected ? 2 : 1}px solid ${borderColor}`,
        }}
      >
        <CheckeredBackground borderRadius={4} />
        {frameStyles && (
          <div style={frameStyles.containerStyle}>
            <CorsAwareImage
              style={{ ...styles.frameImage, ...frameStyles.imageStyle }}
              alt={frameName}
              src={imageSrc}
            />
          </div>
        )}
        {selected && (
          <span
            style={{
              ...styles.selectionOrderBadge,
              backgroundColor: theme.palette.secondary,
              color: theme.palette.canvasColor,
              fontFamily: muiTheme.typography.fontFamily,
            }}
          >
            {selectionOrder + 1}
          </span>
        )}
        <div
          style={styles.checkboxContainer}
          onClick={e => e.stopPropagation()}
        >
          <Checkbox
            checked={selected}
            onCheck={(e, checked) => {
              onSelect(checked);
            }}
          />
        </div>
      </div>
      <span style={styles.frameLabel}>{frameName}</span>
    </div>
  );
};

export type SpritesheetSelectionResult = {|
  /** The names of the selected frames, in the order they were selected. */
  frameNames: Array<string>,
  /** The animation of the spritesheet, if all its frames were selected by choosing it. */
  animation: ?SpritesheetAnimation,
|};

type Props = {|
  project: gdProject,
  spritesheetResourceName: string,
  onSelect: (selection: SpritesheetSelectionResult) => void,
  /** If set, allows to create an animation for each animation of the spritesheet. */
  onImportAllAnimations?: (animations: Array<SpritesheetAnimation>) => void,
  onRequestClose: () => void,
|};

const SpritesheetFramesSelectorDialog = ({
  project,
  spritesheetResourceName,
  onSelect,
  onImportAllAnimations,
  onRequestClose,
}: Props): React.Node => {
  const [
    spritesheetData,
    setSpritesheetData,
  ] = React.useState<SpritesheetOrLoadingError | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  // Frames are kept in the order they were selected.
  const [selectedFrames, setSelectedFrames] = React.useState<Array<string>>([]);
  const [
    selectedAnimation,
    setSelectedAnimation,
  ] = React.useState<?SpritesheetAnimation>(null);
  const [searchText, setSearchText] = React.useState<string>('');

  React.useEffect(
    () => {
      let isCancelled = false;
      (async () => {
        setIsLoading(true);
        const result = await PixiResourcesLoader.getSpritesheet(
          project,
          spritesheetResourceName
        );
        if (isCancelled) return;
        setSpritesheetData(result);
        setIsLoading(false);
      })();
      return () => {
        isCancelled = true;
      };
    },
    [project, spritesheetResourceName]
  );

  const frames = React.useMemo(
    () => {
      if (!spritesheetData || !spritesheetData.spritesheet) return {};
      return spritesheetData.spritesheet.textures || {};
    },
    [spritesheetData]
  );
  const frameNames = React.useMemo(() => Object.keys(frames), [frames]);

  const animations: Array<SpritesheetAnimation> = React.useMemo(
    () =>
      spritesheetData && spritesheetData.spritesheet
        ? getSpritesheetAnimations(spritesheetData.spritesheet.data)
        : [],
    [spritesheetData]
  );

  const displayedFrameNames = React.useMemo(
    () => {
      const lowerCaseSearchText = searchText.trim().toLowerCase();
      return lowerCaseSearchText
        ? frameNames.filter(frameName =>
            frameName.toLowerCase().includes(lowerCaseSearchText)
          )
        : frameNames;
    },
    [frameNames, searchText]
  );

  const handleFrameSelect = React.useCallback(
    (frameName: string, selected: boolean) => {
      // The selection is no longer exactly an animation of the spritesheet.
      setSelectedAnimation(null);
      setSelectedFrames(previouslySelectedFrames => {
        const frameIndexes = toggleFrameIndex(
          previouslySelectedFrames.map(name => frameNames.indexOf(name)),
          frameNames.indexOf(frameName),
          selected
        );
        return frameIndexes.map(index => frameNames[index]);
      });
    },
    [frameNames]
  );

  const handleAnimationSelect = React.useCallback(
    (animation: SpritesheetAnimation) => {
      if (selectedAnimation && selectedAnimation.name === animation.name) {
        setSelectedAnimation(null);
        setSelectedFrames([]);
        return;
      }
      setSelectedAnimation(animation);
      setSelectedFrames(
        animation.frameNames.filter(frameName => !!frames[frameName])
      );
    },
    [selectedAnimation, frames]
  );

  const hasSelection = selectedFrames.length > 0;

  const handleConfirm = React.useCallback(
    () => {
      if (!hasSelection) return;
      onSelect({
        frameNames: selectedFrames,
        animation: selectedAnimation,
      });
    },
    [hasSelection, onSelect, selectedFrames, selectedAnimation]
  );

  const isSmooth = React.useMemo(
    () => isSpritesheetResourceSmooth(project, spritesheetResourceName),
    [project, spritesheetResourceName]
  );

  const renderError = () => {
    if (!spritesheetData) return null;
    const { loadingError, loadingErrorReason } = spritesheetData;
    if (loadingErrorReason) {
      let errorMessage;
      switch (loadingErrorReason) {
        case 'invalid-spritesheet-resource':
          errorMessage = (
            <Trans>The sprite sheet resource could not be found.</Trans>
          );
          break;
        case 'spritesheet-json-loading-error':
          errorMessage = (
            <Trans>
              Failed to load the spritesheet JSON file. Verify that it is a
              spritesheet exported in JSON format (PixiJS, TexturePacker,
              Aseprite, Phaser, Godot or Unity).
            </Trans>
          );
          break;
        case 'missing-spritesheet-image-field':
          errorMessage = (
            <Trans>
              The sprite sheet file is missing the reference to its image.
            </Trans>
          );
          break;
        case 'invalid-spritesheet-image-resource':
          errorMessage = (
            <Trans>The sprite sheet image could not be loaded.</Trans>
          );
          break;
        case 'spritesheet-pixi-loading-error':
          errorMessage = (
            <Trans>
              An error occurred while parsing the spritesheet.
              {loadingError ? ` ${loadingError.message}` : ''}
            </Trans>
          );
          break;
        default:
          errorMessage = (
            <Trans>
              An unknown error occurred.
              {loadingError ? ` ${loadingError.message}` : ''}
            </Trans>
          );
      }
      return <AlertMessage kind="error">{errorMessage}</AlertMessage>;
    }
    return null;
  };

  return (
    <Dialog
      title={<Trans>Add frames from a sprite sheet</Trans>}
      subtitle={spritesheetResourceName}
      open
      maxWidth="md"
      fullHeight
      actions={[
        <FlatButton
          key="cancel"
          label={<Trans>Cancel</Trans>}
          onClick={onRequestClose}
        />,
        <DialogPrimaryButton
          key="select"
          id="spritesheet-frames-selector-apply"
          label={
            hasSelection ? (
              <Trans>Add {selectedFrames.length} frame(s)</Trans>
            ) : (
              <Trans>Select frames to add</Trans>
            )
          }
          primary
          onClick={handleConfirm}
          disabled={!hasSelection}
        />,
      ]}
      secondaryActions={[
        onImportAllAnimations && animations.length > 0 ? (
          <FlatButton
            key="import-all-animations"
            label={<Trans>Create the {animations.length} animation(s)</Trans>}
            onClick={() => onImportAllAnimations(animations)}
          />
        ) : null,
      ]}
      onRequestClose={onRequestClose}
      onApply={hasSelection ? handleConfirm : undefined}
    >
      <ColumnStackLayout noMargin expand>
        {isLoading && (
          <Text>
            <Trans>Loading the sprite sheet...</Trans>
          </Text>
        )}
        {!isLoading && renderError()}
        {!isLoading && spritesheetData && spritesheetData.spritesheet && (
          <ScrollView>
            <ColumnStackLayout noMargin>
              {animations.length > 0 && (
                <>
                  <Text size="sub-title">
                    <Trans>Animations</Trans>
                  </Text>
                  <Text color="secondary" size="body-small" noMargin>
                    <Trans>
                      Choose an animation to select all its frames, in order.
                    </Trans>
                  </Text>
                  <List>
                    {animations.map(animation => (
                      <ListItem
                        key={animation.name}
                        primaryText={animation.name}
                        secondaryText={
                          <Trans>{animation.frameNames.length} frames</Trans>
                        }
                        onClick={() => handleAnimationSelect(animation)}
                        selected={
                          !!selectedAnimation &&
                          selectedAnimation.name === animation.name
                        }
                      />
                    ))}
                  </List>
                </>
              )}
              {frameNames.length > 0 && (
                <>
                  <LineStackLayout
                    noMargin
                    alignItems="center"
                    justifyContent="space-between"
                  >
                    <Text size="sub-title">
                      <Trans>Frames</Trans>
                    </Text>
                    <LineStackLayout noMargin>
                      <FlatButton
                        label={<Trans>Select all</Trans>}
                        onClick={() => {
                          setSelectedAnimation(null);
                          setSelectedFrames(displayedFrameNames);
                        }}
                      />
                      <FlatButton
                        label={<Trans>Clear selection</Trans>}
                        disabled={!hasSelection}
                        onClick={() => {
                          setSelectedAnimation(null);
                          setSelectedFrames([]);
                        }}
                      />
                    </LineStackLayout>
                  </LineStackLayout>
                  <Text color="secondary" size="body-small" noMargin>
                    <Trans>
                      Frames are added in the order they are selected.
                    </Trans>
                  </Text>
                  {frameNames.length > 12 && (
                    <SearchBar
                      value={searchText}
                      onChange={setSearchText}
                      onRequestSearch={() => {}}
                      placeholder={t`Filter frames by name`}
                    />
                  )}
                  <div style={styles.framesGrid}>
                    {displayedFrameNames.map(frameName => (
                      <FrameThumbnail
                        key={frameName}
                        frameName={frameName}
                        texture={frames[frameName]}
                        selectionOrder={selectedFrames.indexOf(frameName)}
                        isSmooth={isSmooth}
                        onSelect={selected =>
                          handleFrameSelect(frameName, selected)
                        }
                      />
                    ))}
                  </div>
                </>
              )}
              {frameNames.length === 0 && animations.length === 0 && (
                <AlertMessage kind="info">
                  <Trans>
                    No frames or animations found in this spritesheet.
                  </Trans>
                </AlertMessage>
              )}
            </ColumnStackLayout>
          </ScrollView>
        )}
      </ColumnStackLayout>
    </Dialog>
  );
};

export default SpritesheetFramesSelectorDialog;
