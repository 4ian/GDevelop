// @flow
import * as React from 'react';
import ResourcesLoader from '../../ResourcesLoader';
import Checkbox from '../../UI/Checkbox';
import { CorsAwareImage } from '../../UI/CorsAwareImage';
import GDevelopThemeContext from '../../UI/Theme/GDevelopThemeContext';
import { useLongTouch } from '../../Utils/UseLongTouch';
import CheckeredBackground from '../CheckeredBackground';
import ImageThumbnail from './ImageThumbnail';
import {
  getSpritesheetFrameStyles,
  type SpritesheetFrameData,
} from '../../ObjectsRendering/Thumbnail';
import { useThumbnail } from '../../ObjectsRendering/useThumbnail';

const styles = {
  spriteThumbnail: {
    position: 'relative',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    textAlign: 'center',
    boxSizing: 'border-box',
    flexShrink: 0,
  },
  checkboxContainer: {
    textAlign: 'initial',
    position: 'absolute',
    width: 34, // Used to position the checkbox near the right border with a proper margin
    height: 25,
    bottom: 0,
    right: 0,
  },
};

type Props = {|
  project: gdProject,
  /**
   * The image of the sprite. Only primitives are given (not a `gdSprite`), as
   * the sprite can be moved or deleted before this component is re-rendered.
   */
  imageResourceName: string,
  /** The spritesheet of the sprite, or an empty string if it uses an image. */
  spritesheetResourceName: string,
  spritesheetFrameName: string,
  resourcesLoader: typeof ResourcesLoader,
  style?: any,
  selectable?: boolean,
  selected?: boolean,
  onSelect?: (checked: boolean) => void,
  onContextMenu?: (x: number, y: number) => void,
  /** The delay of the long press opening the context menu. */
  longTouchDelay?: number,
  size?: number,
|};

const SpritesheetFrameThumbnail = ({
  project,
  spritesheetResourceName,
  spritesheetFrameName,
  style,
  selectable,
  selected,
  onSelect,
  onContextMenu,
  longTouchDelay,
  size = 100,
}: Props): React.Node => {
  const theme = React.useContext(GDevelopThemeContext);
  const thumbnail = React.useMemo(
    () => ({
      thumbnailSrc: '',
      spritesheetFrame: {
        spritesheetResourceName,
        frameName: spritesheetFrameName,
      },
    }),
    [spritesheetResourceName, spritesheetFrameName]
  );
  const { isLoading, frameData } = useThumbnail(project, thumbnail);
  const hasError = !isLoading && !frameData;

  // Allow a long press to show the context menu
  const { contextMenuProps: longTouchForContextMenuProps } = useLongTouch(
    React.useCallback(
      event => {
        if (onContextMenu) onContextMenu(event.clientX, event.clientY);
      },
      [onContextMenu]
    ),
    { delay: longTouchDelay }
  );

  const borderColor = selected
    ? theme.palette.secondary
    : hasError
    ? theme.message.error
    : theme.imagePreview.borderColor;

  const displayName = `${spritesheetResourceName} - ${spritesheetFrameName}`;

  const renderFrame = (loadedFrameData: SpritesheetFrameData) => {
    const {
      containerStyle: frameContainerStyle,
      imageStyle,
    } = getSpritesheetFrameStyles(loadedFrameData, size, size);
    return (
      <div style={frameContainerStyle}>
        <CorsAwareImage
          style={imageStyle}
          alt={displayName}
          src={loadedFrameData.imageSrc}
        />
      </div>
    );
  };

  return (
    <div
      title={displayName}
      style={{
        ...styles.spriteThumbnail,
        width: size,
        height: size,
        border: `1px solid ${borderColor}`,
        borderRadius: 4,
        ...style,
      }}
      onContextMenu={e => {
        // See ImageThumbnail: prevent the default browser context menu.
        e.preventDefault();
        e.stopPropagation();
        if (onContextMenu) onContextMenu(e.clientX, e.clientY);
      }}
      {...longTouchForContextMenuProps}
    >
      <CheckeredBackground borderRadius={4} />
      {frameData && renderFrame(frameData)}
      {selectable && (
        <div style={styles.checkboxContainer}>
          <Checkbox
            checked={!!selected}
            onCheck={(e, check) => onSelect && onSelect(check)}
          />
        </div>
      )}
    </div>
  );
};

/**
 * Display the thumbnail of a sprite (a frame of an animation), which is
 * either an image or a frame of a spritesheet.
 */
const SpriteThumbnail = (props: Props): React.Node => {
  if (props.spritesheetResourceName) {
    return <SpritesheetFrameThumbnail {...props} />;
  }
  return (
    <ImageThumbnail
      project={props.project}
      resourceName={props.imageResourceName}
      resourcesLoader={props.resourcesLoader}
      style={props.style}
      selectable={props.selectable}
      selected={props.selected}
      onSelect={props.onSelect}
      onContextMenu={props.onContextMenu}
      longTouchDelay={props.longTouchDelay}
      size={props.size}
    />
  );
};

export default SpriteThumbnail;
