// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';

import Dialog, { DialogPrimaryButton } from '../../../UI/Dialog';
import FlatButton from '../../../UI/FlatButton';
import RaisedButton from '../../../UI/RaisedButton';
import SemiControlledTextField from '../../../UI/SemiControlledTextField';
import Text from '../../../UI/Text';
import { ColumnStackLayout, LineStackLayout } from '../../../UI/Layout';
import { Column, Line } from '../../../UI/Grid';
import Paper from '../../../UI/Paper';
import CheckeredBackground from '../../../ResourcesList/CheckeredBackground';
import ScrollView, { type ScrollViewInterface } from '../../../UI/ScrollView';
import { useTheme } from '@material-ui/core/styles';
import GDevelopThemeContext from '../../../UI/Theme/GDevelopThemeContext';
import EditorMosaic, {
  type Editor,
  type EditorMosaicNode,
} from '../../../UI/EditorMosaic';
import { useResponsiveWindowSize } from '../../../UI/Responsive/ResponsiveWindowMeasurer';
import ResourcesLoader from '../../../ResourcesLoader';
import { SpritesheetAnimationListContext } from './SpritesheetAnimationListContext';
import EmptyMessage from '../../../UI/EmptyMessage';
import Add from '../../../UI/CustomSvgIcons/Add';
import Trash from '../../../UI/CustomSvgIcons/Trash';
import ImagePreview, {
  DisabledZoomToolbar,
  isProjectImageResourceSmooth,
} from '../../../ResourcesList/ResourcePreview/ImagePreview';
import {
  type SpritesheetGrid,
  type SpritesheetGridFrame,
  getGridFrames,
  guessGridForImage,
  makeGridFromFrameCounts,
  makeGridFromFrameSize,
  areGridsEqual,
  findGridSpritesheetResourceName,
  getUsedGridFrameIndexes,
  getNonEmptyGridRows,
  getFrameSizeFromImageName,
} from './SpritesheetData';
import {
  findEmptyFrameIndexes,
  getFrameIndexesInRange,
  toggleFrameIndex,
} from './SpritesheetFramesSelection';

const gd: libGDevelop = global.gd;

/** Below this displayed size (in pixels), the order of selected frames is not written in them. */
const MIN_FRAME_SIZE_TO_DISPLAY_ORDER = 18;
// Tint of the frames already used by an animation of the object.
const usedFrameColor = 'rgba(76, 175, 80, 0.22)';

const styles = {
  emptyCanvas: {
    position: 'relative',
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageChoiceWindow: {
    // Above the checkered background.
    position: 'relative',
    padding: 8,
    borderRadius: 8,
  },
  previewContainer: {
    display: 'flex',
    overflow: 'hidden', // Ensure large images are not overflowing the other panel.
    flexDirection: 'column', // Ensure the panel provides a scroll bar if needed.
  },
  propertiesContainer: {
    display: 'flex',
  },
  dialogContent: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
  },
  // The name of the image is centered between the zoom and the button to remove it.
  imageResourceName: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    marginLeft: 8,
    marginRight: 8,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  removeImageButton: {
    flexShrink: 0,
  },
  topBar: {
    display: 'flex',
    alignItems: 'center',
    // Space between the grid fields and the zoom.
    paddingTop: 16,
    paddingBottom: 8,
  },
  mosaicContainer: {
    flex: 1,
  },
  gridOverlay: {
    position: 'absolute',
    overflow: 'visible',
    touchAction: 'none',
    userSelect: 'none',
  },
};

const horizontalMosaicNodes: EditorMosaicNode = {
  direction: 'row',
  first: 'preview',
  second: 'properties',
  splitPercentage: 55,
};

const verticalMosaicNodes: EditorMosaicNode = {
  direction: 'column',
  first: 'preview',
  second: 'properties',
  splitPercentage: 66.67,
};

export type SpritesheetSlicerResult = {|
  /** The image sliced in frames. */
  imageResourceName: string,
  grid: SpritesheetGrid,
  /** The names of the selected frames, in the order they were selected. */
  frameNames: Array<string>,
  /** The index of the animation receiving the frames. */
  animationIndex: number,
  /** True if the frames replace the ones of the animation (instead of being added). */
  shouldReplaceFrames: boolean,
|};

type Props = {|
  project: gdProject,
  /** The image to slice, or null to let the user choose it in the dialog. */
  initialImageResourceName: ?string,
  /** The grid to slice the initial image, if it was already sliced. */
  initialGrid?: ?SpritesheetGrid,
  /** Let the user choose the image, from a new file or from the project resources. */
  onChooseImage: (from: 'file' | 'project-resources') => Promise<?string>,
  /** The animations of the object, one of them receiving the frames. */
  animations: gdSpriteAnimationList,
  currentAnimationIndex: number,
  /**
   * To edit frames already sliced from the image: the grid and the frames
   * (selected at opening) of the animation. The frames will be replaced.
   */
  frameEdition?: ?{|
    grid: SpritesheetGrid,
    frameNames: Array<string>,
  |},
  onApply: (result: SpritesheetSlicerResult) => void,
  /** Add frames to an animation, keeping the dialog opened to add other ones. */
  onAddFrames: (result: SpritesheetSlicerResult) => void,
  onClose: () => void,
|};

type LastEditedDimension = 'frame-counts' | 'frame-size';

/** The grid displayed in the fields before an image is chosen. */
const emptyGrid: SpritesheetGrid = {
  columns: 1,
  rows: 1,
  frameWidth: 0,
  frameHeight: 0,
  offsetX: 0,
  offsetY: 0,
  separationX: 0,
  separationY: 0,
};

type NumberFieldProps = {|
  id: string,
  disabled: boolean,
  label: React.Node,
  value: number,
  min: number,
  onChange: number => void,
|};

const NumberField = ({
  id,
  disabled,
  label,
  value,
  min,
  onChange,
}: NumberFieldProps) => (
  <SemiControlledTextField
    id={id}
    disabled={disabled}
    fullWidth
    floatingLabelText={label}
    type="number"
    min={min}
    step={1}
    value={value.toString(10)}
    onChange={newValue => {
      const parsedValue = parseInt(newValue, 10);
      if (Number.isFinite(parsedValue)) onChange(Math.max(min, parsedValue));
    }}
  />
);

/**
 * Slice an image into a grid of frames and choose the frames to add, in the
 * order they will be played (like the "Select frames" dialog of Godot).
 */
const SpritesheetSlicerDialog = ({
  project,
  initialImageResourceName,
  initialGrid,
  onChooseImage,
  animations,
  currentAnimationIndex,
  frameEdition,
  onApply,
  onAddFrames,
  onClose,
}: Props): React.Node => {
  const [imageSize, setImageSize] = React.useState<?{|
    width: number,
    height: number,
  |}>(null);
  const [imageResourceName, setImageResourceName] = React.useState<?string>(
    initialImageResourceName
  );
  const [grid, setGrid] = React.useState<?SpritesheetGrid>(
    frameEdition ? frameEdition.grid : initialGrid || null
  );
  const [
    lastEditedDimension,
    setLastEditedDimension,
  ] = React.useState<LastEditedDimension>('frame-counts');
  const [selectedFrameIndexes, setSelectedFrameIndexes] = React.useState<
    Array<number>
  >(() =>
    // Frames of a grid are named by their index.
    frameEdition
      ? frameEdition.frameNames
          .map(frameName => parseInt(frameName, 10))
          .filter(frameIndex => Number.isFinite(frameIndex))
      : []
  );
  const [
    zoomToolbarContainer,
    setZoomToolbarContainer,
  ] = React.useState<?HTMLElement>(null);
  const [emptyFrameIndexes, setEmptyFrameIndexes] = React.useState<Set<number>>(
    new Set()
  );
  // The animation whose frames are selected in the sheet, to adjust them.
  const [
    selectedAnimationIndex,
    setSelectedAnimationIndex,
  ] = React.useState<?number>(frameEdition ? currentAnimationIndex : null);
  const [
    targetAnimationIndex,
    setTargetAnimationIndex,
  ] = React.useState<number>(
    Math.min(currentAnimationIndex, animations.getAnimationsCount() - 1)
  );
  // The animation list of the sprite editor, displayed in this dialog.
  const animationListContext = React.useContext(
    SpritesheetAnimationListContext
  );
  const gdevelopTheme = React.useContext(GDevelopThemeContext);
  const muiTheme = useTheme();
  const animationListRef = React.useRef<?{
    +addAnimation: () => void,
    +forceUpdate: () => void,
  }>(null);
  const propertiesScrollViewRef = React.useRef<?ScrollViewInterface>(null);
  // Animations can be changed in this dialog: the sprite editor must display
  // the changes once it's closed.
  const animationListContextRef = React.useRef(animationListContext);
  animationListContextRef.current = animationListContext;
  // Animations are edited live in this dialog: keep a copy of them, to restore
  // them if the dialog is cancelled.
  const animationsAtOpeningRef = React.useRef<?gdSpriteAnimationList>(null);
  if (!animationsAtOpeningRef.current) {
    const animationsAtOpening = new gd.SpriteAnimationList();
    for (
      let animationIndex = 0;
      animationIndex < animations.getAnimationsCount();
      animationIndex++
    ) {
      animationsAtOpening.addAnimation(animations.getAnimation(animationIndex));
    }
    animationsAtOpeningRef.current = animationsAtOpening;
  }
  React.useEffect(() => {
    return () => {
      if (animationsAtOpeningRef.current) {
        animationsAtOpeningRef.current.delete();
        animationsAtOpeningRef.current = null;
      }
      if (animationListContextRef.current)
        animationListContextRef.current.onAnimationsChanged();
    };
  }, []);
  const imagePixelsRef = React.useRef<?ImageData>(null);
  // The last frame clicked, to select ranges with Shift.
  const lastClickedFrameIndexRef = React.useRef<?number>(null);
  // While dragging, frames are added to (or removed from) the selection.
  const dragRef = React.useRef<?{|
    isSelecting: boolean,
    visitedFrameIndexes: Set<number>,
  |}>(null);

  // Keep panes vertical for small screens, side-by-side for large screens
  const { isMobile } = useResponsiveWindowSize();

  const imageUrl = React.useMemo(
    () =>
      imageResourceName
        ? ResourcesLoader.getResourceFullUrl(project, imageResourceName, {})
        : '',
    [project, imageResourceName]
  );
  const isImageSmooth = React.useMemo(
    () =>
      !!imageResourceName &&
      isProjectImageResourceSmooth(project, imageResourceName),
    [project, imageResourceName]
  );

  const frames: Array<SpritesheetGridFrame> = React.useMemo(
    () => (grid ? getGridFrames(grid) : []),
    [grid]
  );

  const onImageSize = React.useCallback(
    ([width, height]: [number, number]) => {
      setImageSize(currentImageSize =>
        currentImageSize &&
        currentImageSize.width === width &&
        currentImageSize.height === height
          ? currentImageSize
          : { width, height }
      );
      // The frame size can be written in the name of the resource, or in the
      // name of its file (when the resource was renamed).
      const resourcesManager = project.getResourcesManager();
      const imageFile =
        imageResourceName && resourcesManager.hasResource(imageResourceName)
          ? resourcesManager.getResource(imageResourceName).getFile()
          : '';
      const nameWithFrameSize = [imageResourceName || '', imageFile].find(
        name => !!getFrameSizeFromImageName(name, width, height)
      );
      setGrid(
        currentGrid =>
          currentGrid ||
          guessGridForImage(
            width,
            height,
            nameWithFrameSize || imageResourceName || ''
          )
      );
      // A frame size read in the name (or edited) is kept when the spacing is changed.
      if (frameEdition || initialGrid || nameWithFrameSize)
        setLastEditedDimension('frame-size');
    },
    [project, imageResourceName, frameEdition, initialGrid]
  );

  // Read the image pixels (if the browser allows it) to find empty frames.
  React.useEffect(
    () => {
      if (!imageUrl) return;
      let isCancelled = false;
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        if (isCancelled) return;
        try {
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d');
          if (!context) return;
          context.drawImage(image, 0, 0);
          imagePixelsRef.current = context.getImageData(
            0,
            0,
            canvas.width,
            canvas.height
          );
          setGrid(currentGrid => (currentGrid ? { ...currentGrid } : null));
        } catch (error) {
          // The image can't be read (cross-origin): empty frames are not detected.
          imagePixelsRef.current = null;
        }
      };
      image.src = imageUrl;
      return () => {
        isCancelled = true;
      };
    },
    [imageUrl]
  );

  React.useEffect(
    () => {
      const imagePixels = imagePixelsRef.current;
      setEmptyFrameIndexes(
        imagePixels ? findEmptyFrameIndexes(imagePixels, frames) : new Set()
      );
    },
    [frames]
  );

  const updateGrid = React.useCallback(
    (newGrid: SpritesheetGrid, editedDimension: ?LastEditedDimension) => {
      if (editedDimension) setLastEditedDimension(editedDimension);
      // A field can be committed without any change (when it loses the focus).
      if (grid && areGridsEqual(grid, newGrid)) return;
      setGrid(newGrid);
      // Frames are other parts of the image after a change of the grid.
      setSelectedFrameIndexes([]);
      lastClickedFrameIndexRef.current = null;
    },
    [grid]
  );

  const changeFrameCounts = (columns: number, rows: number) => {
    if (!grid || !imageSize) return;
    updateGrid(
      makeGridFromFrameCounts({
        imageWidth: imageSize.width,
        imageHeight: imageSize.height,
        columns,
        rows,
        offsetX: grid.offsetX,
        offsetY: grid.offsetY,
        separationX: grid.separationX,
        separationY: grid.separationY,
      }),
      'frame-counts'
    );
  };

  const changeFrameSize = (frameWidth: number, frameHeight: number) => {
    if (!grid || !imageSize) return;
    updateGrid(
      makeGridFromFrameSize({
        imageWidth: imageSize.width,
        imageHeight: imageSize.height,
        frameWidth,
        frameHeight,
        offsetX: grid.offsetX,
        offsetY: grid.offsetY,
        separationX: grid.separationX,
        separationY: grid.separationY,
      }),
      'frame-size'
    );
  };

  const changeSpacing = (spacing: {|
    offsetX: number,
    offsetY: number,
    separationX: number,
    separationY: number,
  |}) => {
    if (!grid || !imageSize) return;
    // Keep what the user chose last (frame counts or frame size).
    updateGrid(
      lastEditedDimension === 'frame-size'
        ? makeGridFromFrameSize({
            imageWidth: imageSize.width,
            imageHeight: imageSize.height,
            frameWidth: grid.frameWidth,
            frameHeight: grid.frameHeight,
            ...spacing,
          })
        : makeGridFromFrameCounts({
            imageWidth: imageSize.width,
            imageHeight: imageSize.height,
            columns: grid.columns,
            rows: grid.rows,
            ...spacing,
          }),
      null
    );
  };

  const getFrameIndexAtPointer = (event: PointerEvent): ?number => {
    if (!grid || !imageSize) return null;
    const svgElement = event.currentTarget;
    if (!(svgElement instanceof Element)) return null;
    const boundingRectangle = svgElement.getBoundingClientRect();
    if (!boundingRectangle.width || !boundingRectangle.height) return null;
    const imageX =
      ((event.clientX - boundingRectangle.left) / boundingRectangle.width) *
      imageSize.width;
    const imageY =
      ((event.clientY - boundingRectangle.top) / boundingRectangle.height) *
      imageSize.height;
    const frame = frames.find(
      gridFrame =>
        imageX >= gridFrame.x &&
        imageX < gridFrame.x + gridFrame.width &&
        imageY >= gridFrame.y &&
        imageY < gridFrame.y + gridFrame.height
    );
    return frame ? frame.index : null;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const frameIndex = getFrameIndexAtPointer(event);
    if (frameIndex === null || frameIndex === undefined) return;
    const svgElement = event.currentTarget;
    if (svgElement instanceof Element) {
      try {
        // Keep receiving the events when dragging outside of the grid.
        svgElement.setPointerCapture(event.pointerId);
      } catch (error) {
        // The selection by dragging works without it, inside the grid.
      }
    }

    const lastClickedFrameIndex = lastClickedFrameIndexRef.current;
    if (
      event.shiftKey &&
      lastClickedFrameIndex !== null &&
      lastClickedFrameIndex !== undefined
    ) {
      const rangeFrameIndexes = getFrameIndexesInRange(
        lastClickedFrameIndex,
        frameIndex
      );
      changeSelectedFrameIndexes(currentIndexes => [
        ...currentIndexes,
        ...rangeFrameIndexes.filter(index => !currentIndexes.includes(index)),
      ]);
      lastClickedFrameIndexRef.current = frameIndex;
      return;
    }

    const isSelecting = !selectedFrameIndexes.includes(frameIndex);
    dragRef.current = {
      isSelecting,
      visitedFrameIndexes: new Set([frameIndex]),
    };
    lastClickedFrameIndexRef.current = frameIndex;
    changeSelectedFrameIndexes(currentIndexes =>
      toggleFrameIndex(currentIndexes, frameIndex, isSelecting)
    );
  };

  const onPointerMove = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const frameIndex = getFrameIndexAtPointer(event);
    if (
      frameIndex === null ||
      frameIndex === undefined ||
      drag.visitedFrameIndexes.has(frameIndex)
    )
      return;
    drag.visitedFrameIndexes.add(frameIndex);
    lastClickedFrameIndexRef.current = frameIndex;
    changeSelectedFrameIndexes(currentIndexes =>
      toggleFrameIndex(currentIndexes, frameIndex, drag.isSelecting)
    );
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const selectAllFrames = () => {
    changeSelectedFrameIndexes(currentIndexes => [
      ...currentIndexes,
      ...frames
        .map(frame => frame.index)
        .filter(
          index =>
            !emptyFrameIndexes.has(index) && !currentIndexes.includes(index)
        ),
    ]);
  };

  const clearSelection = () => {
    changeSelectedFrameIndexes(() => []);
    lastClickedFrameIndexRef.current = null;
  };

  // The selection can be changed by several events before a render.
  const selectedFrameIndexesRef = React.useRef<Array<number>>(
    selectedFrameIndexes
  );
  selectedFrameIndexesRef.current = selectedFrameIndexes;
  const setSelection = (frameIndexes: Array<number>) => {
    selectedFrameIndexesRef.current = frameIndexes;
    setSelectedFrameIndexes(frameIndexes);
  };

  // When creating animations, the selected animation follows the frames
  // selected in the sheet (the order of the numbers is the order of its frames).
  const activeAnimationIndex =
    !frameEdition &&
    selectedAnimationIndex !== null &&
    selectedAnimationIndex !== undefined &&
    selectedAnimationIndex < animations.getAnimationsCount()
      ? selectedAnimationIndex
      : null;

  const removeSheetFramesFromAnimation = (
    animationIndex: number,
    frameIndexes: Array<number>
  ) => {
    if (!grid || !imageResourceName) return;
    const spritesheetResourceName = findGridSpritesheetResourceName(
      project,
      imageResourceName,
      grid
    );
    const animation = animations.getAnimation(animationIndex);
    if (!spritesheetResourceName || !animation.getDirectionsCount()) return;
    const direction = animation.getDirection(0);
    for (
      let spriteIndex = direction.getSpritesCount() - 1;
      spriteIndex >= 0;
      spriteIndex--
    ) {
      const sprite = direction.getSprite(spriteIndex);
      if (
        sprite.usesSpritesheetFrame() &&
        sprite.getSpritesheetResourceName() === spritesheetResourceName &&
        frameIndexes.includes(parseInt(sprite.getSpritesheetFrameName(), 10))
      ) {
        direction.removeSprite(spriteIndex);
      }
    }
  };

  /**
   * Change the frames selected in the sheet. If an animation is selected, its
   * frames are updated: the unselected frames are removed from it, the new ones
   * are added at its end.
   */
  const changeSelectedFrameIndexes = (
    getNewFrameIndexes: (currentIndexes: Array<number>) => Array<number>
  ) => {
    const previousFrameIndexes = selectedFrameIndexesRef.current;
    const requestedFrameIndexes = getNewFrameIndexes(previousFrameIndexes);
    if (activeAnimationIndex === null || !grid || !imageResourceName) {
      setSelection(requestedFrameIndexes);
      return;
    }
    const removedFrameIndexes = previousFrameIndexes.filter(
      index => !requestedFrameIndexes.includes(index)
    );
    const addedFrameIndexes = requestedFrameIndexes.filter(
      index => !previousFrameIndexes.includes(index)
    );
    if (removedFrameIndexes.length)
      removeSheetFramesFromAnimation(activeAnimationIndex, removedFrameIndexes);
    if (addedFrameIndexes.length) {
      onAddFrames({
        grid,
        imageResourceName,
        frameNames: addedFrameIndexes.map(index => frames[index].frameName),
        animationIndex: activeAnimationIndex,
        shouldReplaceFrames: false,
      });
    }
    // The frames kept, then the added ones: the order of the animation.
    setSelection([
      ...previousFrameIndexes.filter(index =>
        requestedFrameIndexes.includes(index)
      ),
      ...addedFrameIndexes,
    ]);
    if (animationListRef.current) animationListRef.current.forceUpdate();
  };

  // Checked at each render: the animation can be deleted in the animation
  // list of the dialog.
  const hasTargetAnimation =
    targetAnimationIndex >= 0 &&
    targetAnimationIndex < animations.getAnimationsCount();

  /** Add an empty animation to the object, and return its index. */
  const addEmptyAnimation = (): number => {
    if (animationListRef.current) {
      animationListRef.current.addAnimation();
    } else {
      // The list is not displayed yet, as the object has no animation.
      const animation = new gd.Animation();
      animation.setDirectionsCount(1);
      animations.addAnimation(animation);
      animation.delete();
    }
    const newAnimationIndex = animations.getAnimationsCount() - 1;
    setTargetAnimationIndex(newAnimationIndex);
    return newAnimationIndex;
  };

  const addAnimation = () => {
    const newAnimationIndex = addEmptyAnimation();
    if (frameEdition) {
      // The selected frames go in the new animation.
      if (selectedFrameIndexes.length)
        addSelectionToAnimation(newAnimationIndex);
      return;
    }
    // The selected frames go in the new animation.
    const frameIndexes = selectedFrameIndexesRef.current;
    if (frameIndexes.length && grid && imageResourceName) {
      onAddFrames({
        grid,
        imageResourceName,
        frameNames: frameIndexes.map(index => frames[index].frameName),
        animationIndex: newAnimationIndex,
        shouldReplaceFrames: false,
      });
      // Ready to select the frames of another animation: no animation is
      // selected, so that the next selection does not change one.
      setSelectedAnimationIndex(null);
      setSelection([]);
    } else {
      // An empty animation is selected: selecting frames fills it.
      setSelectedAnimationIndex(newAnimationIndex);
      setSelection([]);
    }
    lastClickedFrameIndexRef.current = null;
    if (animationListRef.current) animationListRef.current.forceUpdate();
  };

  // Most sheets have an animation per row: create them all at once.
  const createAnimationPerRow = () => {
    if (!grid || !imageResourceName) return;
    for (const rowFrameIndexes of getNonEmptyGridRows(
      grid,
      emptyFrameIndexes
    )) {
      const newAnimationIndex = addEmptyAnimation();
      onAddFrames({
        imageResourceName,
        grid,
        frameNames: rowFrameIndexes.map(index => frames[index].frameName),
        animationIndex: newAnimationIndex,
        shouldReplaceFrames: false,
      });
    }
    setSelection([]);
    if (!frameEdition) setSelectedAnimationIndex(null);
    lastClickedFrameIndexRef.current = null;
    if (animationListRef.current) animationListRef.current.forceUpdate();
  };

  /** Select the frames of an animation in the sheet, to adjust them. */
  const selectAnimation = (animationIndex: number) => {
    if (!frameEdition && animationIndex === selectedAnimationIndex) {
      setSelectedAnimationIndex(null);
      setSelection([]);
      lastClickedFrameIndexRef.current = null;
      return;
    }
    setSelectedAnimationIndex(animationIndex);
    setTargetAnimationIndex(animationIndex);
    lastClickedFrameIndexRef.current = null;
    setSelection(getAnimationSheetFrameIndexes(animationIndex));
  };

  /** The frames of the sheet (with this grid) used by an animation, in order. */
  const getAnimationSheetFrameIndexes = (
    animationIndex: number
  ): Array<number> => {
    const spritesheetResourceName =
      grid && imageResourceName
        ? findGridSpritesheetResourceName(project, imageResourceName, grid)
        : null;
    const animation =
      animationIndex < animations.getAnimationsCount()
        ? animations.getAnimation(animationIndex)
        : null;
    const direction =
      animation && animation.getDirectionsCount()
        ? animation.getDirection(0)
        : null;
    if (!spritesheetResourceName || !direction) return [];
    // Only the frames of this sheet (with this grid) can be selected.
    const frameIndexes = [];
    for (let index = 0; index < direction.getSpritesCount(); index++) {
      const sprite = direction.getSprite(index);
      if (
        !sprite.usesSpritesheetFrame() ||
        sprite.getSpritesheetResourceName() !== spritesheetResourceName
      )
        continue;
      const frameIndex = parseInt(sprite.getSpritesheetFrameName(), 10);
      if (Number.isFinite(frameIndex)) frameIndexes.push(frameIndex);
    }
    return frameIndexes;
  };

  // The frames of the sheet already used by the animations of the object.
  const usedSpritesheetResourceName =
    grid && imageResourceName
      ? findGridSpritesheetResourceName(project, imageResourceName, grid)
      : null;
  const usedFrameIndexes = usedSpritesheetResourceName
    ? getUsedGridFrameIndexes(animations, usedSpritesheetResourceName)
    : new Set<number>();

  const addSelectionToAnimation = (animationIndex: number) => {
    if (!grid || !imageResourceName || !selectedFrameIndexes.length) return;
    onAddFrames({
      grid,
      imageResourceName,
      frameNames: selectedFrameIndexes.map(index => frames[index].frameName),
      animationIndex,
      shouldReplaceFrames: !!frameEdition,
    });
    // Ready to select the frames of another animation.
    setSelectedFrameIndexes([]);
    lastClickedFrameIndexRef.current = null;
    setTargetAnimationIndex(animationIndex);
    if (animationListRef.current) animationListRef.current.forceUpdate();
  };

  // The animation rows are memoized: give them callbacks that stay the same
  // across renders (selecting frames must not re-render every row).
  // Keep the selection on the same animation when another one is removed,
  // and unselect its frames when it is removed.
  // Bumped when the animations are changed in the list (frames removed...).
  const [animationsEditionCount, setAnimationsEditionCount] = React.useState(0);
  /** Select the frames of the selected animation, if they were changed in the list. */
  const selectFramesOfChangedAnimation = () => {
    if (activeAnimationIndex === null) return;
    const frameIndexes = getAnimationSheetFrameIndexes(activeAnimationIndex);
    const currentFrameIndexes = selectedFrameIndexesRef.current;
    const isSameSelection =
      frameIndexes.length === currentFrameIndexes.length &&
      frameIndexes.every(
        (frameIndex, index) => frameIndex === currentFrameIndexes[index]
      );
    if (!isSameSelection) setSelection(frameIndexes);
  };
  const handleAnimationRemoved = (removedAnimationIndex: number) => {
    if (
      selectedAnimationIndex !== null &&
      selectedAnimationIndex !== undefined
    ) {
      if (removedAnimationIndex === selectedAnimationIndex) {
        setSelectedAnimationIndex(null);
        setSelection([]);
        lastClickedFrameIndexRef.current = null;
      } else if (removedAnimationIndex < selectedAnimationIndex) {
        setSelectedAnimationIndex(selectedAnimationIndex - 1);
      }
    }
    if (removedAnimationIndex < targetAnimationIndex) {
      setTargetAnimationIndex(targetAnimationIndex - 1);
    }
  };

  const latestAnimationCallbacksRef = React.useRef({
    selectAnimation,
    handleAnimationRemoved,
    selectFramesOfChangedAnimation,
  });
  latestAnimationCallbacksRef.current = {
    selectAnimation,
    handleAnimationRemoved,
    selectFramesOfChangedAnimation,
  };
  // Read the animation after the other changes (like the selected animation
  // index, when one is removed) were applied.
  React.useEffect(
    () => {
      if (animationsEditionCount)
        latestAnimationCallbacksRef.current.selectFramesOfChangedAnimation();
    },
    [animationsEditionCount]
  );
  const onAnimationsEdited = React.useCallback(
    () => setAnimationsEditionCount(count => count + 1),
    []
  );
  const onSelectAnimation = React.useCallback(
    (animationIndex: number) =>
      latestAnimationCallbacksRef.current.selectAnimation(animationIndex),
    []
  );
  const onAnimationRemoved = React.useCallback(
    (removedAnimationIndex: number) =>
      latestAnimationCallbacksRef.current.handleAnimationRemoved(
        removedAnimationIndex
      ),
    []
  );

  const cancel = () => {
    const animationsAtOpening = animationsAtOpeningRef.current;
    if (animationsAtOpening) {
      animations.removeAllAnimations();
      for (
        let animationIndex = 0;
        animationIndex < animationsAtOpening.getAnimationsCount();
        animationIndex++
      ) {
        animations.addAnimation(
          animationsAtOpening.getAnimation(animationIndex)
        );
      }
    }
    onClose();
  };

  // Forget the image (the resource stays in the project), to choose another one.
  const removeImage = () => {
    setImageResourceName(null);
    setImageSize(null);
    setGrid(null);
    setLastEditedDimension('frame-counts');
    setSelectedFrameIndexes([]);
    setEmptyFrameIndexes(new Set());
    imagePixelsRef.current = null;
    lastClickedFrameIndexRef.current = null;
  };

  const chooseImage = (from: 'file' | 'project-resources') => async () => {
    const chosenImageResourceName = await onChooseImage(from);
    if (chosenImageResourceName) setImageResourceName(chosenImageResourceName);
  };

  const canApply =
    !!grid && !!selectedFrameIndexes.length && hasTargetAnimation;
  const apply = () => {
    if (!grid || !imageResourceName || !canApply) return;
    onApply({
      grid,
      imageResourceName,
      frameNames: selectedFrameIndexes.map(index => frames[index].frameName),
      animationIndex: targetAnimationIndex,
      shouldReplaceFrames: !!frameEdition,
    });
  };

  const renderGridSettings = () => {
    // Displayed (disabled) before an image is chosen.
    const displayedGrid = grid || emptyGrid;
    const isDisabled = !grid || !imageSize;
    return (
      <LineStackLayout noMargin>
        <NumberField
          disabled={isDisabled}
          id="spritesheet-slicer-columns"
          label={<Trans>Horizontal frames</Trans>}
          value={displayedGrid.columns}
          min={1}
          onChange={columns => changeFrameCounts(columns, grid.rows)}
        />
        <NumberField
          disabled={isDisabled}
          id="spritesheet-slicer-rows"
          label={<Trans>Vertical frames</Trans>}
          value={displayedGrid.rows}
          min={1}
          onChange={rows => changeFrameCounts(grid.columns, rows)}
        />
        <NumberField
          disabled={isDisabled}
          id="spritesheet-slicer-frame-width"
          label={<Trans>Frame width</Trans>}
          value={displayedGrid.frameWidth}
          min={1}
          onChange={frameWidth => changeFrameSize(frameWidth, grid.frameHeight)}
        />
        <NumberField
          disabled={isDisabled}
          id="spritesheet-slicer-frame-height"
          label={<Trans>Frame height</Trans>}
          value={displayedGrid.frameHeight}
          min={1}
          onChange={frameHeight =>
            changeFrameSize(grid.frameWidth, frameHeight)
          }
        />
        <NumberField
          disabled={isDisabled}
          id="spritesheet-slicer-offset-x"
          label={<Trans>Offset X</Trans>}
          value={displayedGrid.offsetX}
          min={0}
          onChange={offsetX =>
            changeSpacing({
              offsetX,
              offsetY: grid.offsetY,
              separationX: grid.separationX,
              separationY: grid.separationY,
            })
          }
        />
        <NumberField
          disabled={isDisabled}
          id="spritesheet-slicer-offset-y"
          label={<Trans>Offset Y</Trans>}
          value={displayedGrid.offsetY}
          min={0}
          onChange={offsetY =>
            changeSpacing({
              offsetX: grid.offsetX,
              offsetY,
              separationX: grid.separationX,
              separationY: grid.separationY,
            })
          }
        />
        <NumberField
          disabled={isDisabled}
          id="spritesheet-slicer-separation-x"
          label={<Trans>Separation X</Trans>}
          value={displayedGrid.separationX}
          min={0}
          onChange={separationX =>
            changeSpacing({
              offsetX: grid.offsetX,
              offsetY: grid.offsetY,
              separationX,
              separationY: grid.separationY,
            })
          }
        />
        <NumberField
          disabled={isDisabled}
          id="spritesheet-slicer-separation-y"
          label={<Trans>Separation Y</Trans>}
          value={displayedGrid.separationY}
          min={0}
          onChange={separationY =>
            changeSpacing({
              offsetX: grid.offsetX,
              offsetY: grid.offsetY,
              separationX: grid.separationX,
              separationY,
            })
          }
        />
      </LineStackLayout>
    );
  };

  const renderGridOverlay = ({
    imageOffsetTop,
    imageOffsetLeft,
    imageZoomFactor,
    deactivateControls,
  }: {
    imageOffsetTop: number,
    imageOffsetLeft: number,
    imageZoomFactor: number,
    deactivateControls?: boolean,
  }) => {
    if (!grid || !imageSize) return null;
    const zoom = imageZoomFactor;
    const canDisplayOrder =
      grid.frameWidth * zoom >= MIN_FRAME_SIZE_TO_DISPLAY_ORDER &&
      grid.frameHeight * zoom >= MIN_FRAME_SIZE_TO_DISPLAY_ORDER;
    return (
      <svg
        width={imageSize.width * zoom}
        height={imageSize.height * zoom}
        style={{
          ...styles.gridOverlay,
          top: imageOffsetTop || 0,
          left: imageOffsetLeft || 0,
          // Let the preview be moved (with Space) without selecting frames.
          pointerEvents: deactivateControls ? 'none' : undefined,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <defs>
          <pattern
            id="spritesheet-empty-frame"
            width={8}
            height={8}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width={8} height={8} fill="rgba(0, 0, 0, 0.35)" />
            <line
              x1={0}
              y1={0}
              x2={0}
              y2={8}
              stroke="rgba(255, 255, 255, 0.35)"
              strokeWidth={3}
            />
          </pattern>
        </defs>
        {frames.map(frame => {
          const selectionOrder = selectedFrameIndexes.indexOf(frame.index);
          const isSelected = selectionOrder !== -1;
          const isEmpty = emptyFrameIndexes.has(frame.index);
          const isUsed = usedFrameIndexes.has(frame.index);
          const x = frame.x * zoom;
          const y = frame.y * zoom;
          const width = frame.width * zoom;
          const height = frame.height * zoom;
          // The order is written in a badge growing with the frame size.
          const badgeHeight = Math.max(
            MIN_FRAME_SIZE_TO_DISPLAY_ORDER,
            Math.min(32, Math.min(width, height) / 4)
          );
          const badgeText = String(selectionOrder + 1);
          const badgeWidth = badgeHeight * (0.45 + 0.55 * badgeText.length);
          return (
            <g key={frame.index} style={{ cursor: 'pointer' }}>
              <rect
                x={x + 0.5}
                y={y + 0.5}
                width={Math.max(0, width - 1)}
                height={Math.max(0, height - 1)}
                fill={
                  isEmpty
                    ? 'url(#spritesheet-empty-frame)'
                    : isUsed && !isSelected
                    ? usedFrameColor
                    : 'transparent'
                }
                stroke="rgba(255, 255, 255, 0.7)"
                strokeWidth={1}
              />
              {isSelected && (
                <>
                  {/* Same selection color as the frame thumbnails of the sprite editor,
                  with a light tint and a soft dark edge to stay visible on any image. */}
                  <rect
                    x={x + 1}
                    y={y + 1}
                    width={Math.max(0, width - 2)}
                    height={Math.max(0, height - 2)}
                    rx={2}
                    fill={gdevelopTheme.palette.secondary}
                    fillOpacity={0.12}
                    stroke="rgba(0, 0, 0, 0.45)"
                    strokeWidth={1}
                  />
                  <rect
                    x={x + 2}
                    y={y + 2}
                    width={Math.max(0, width - 4)}
                    height={Math.max(0, height - 4)}
                    rx={2}
                    fill="none"
                    stroke={gdevelopTheme.palette.secondary}
                    strokeWidth={2}
                  />
                </>
              )}
              {isSelected && canDisplayOrder && (
                <>
                  <rect
                    x={x + 4}
                    y={y + 4}
                    width={badgeWidth}
                    height={badgeHeight}
                    rx={badgeHeight / 2}
                    fill={gdevelopTheme.palette.secondary}
                    stroke="rgba(0, 0, 0, 0.25)"
                    strokeWidth={1}
                  />
                  <text
                    x={x + 4 + badgeWidth / 2}
                    y={y + 4 + badgeHeight / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontFamily={muiTheme.typography.fontFamily}
                    fontSize={badgeHeight * 0.6}
                    fontWeight={600}
                    fill={gdevelopTheme.palette.canvasColor}
                    pointerEvents="none"
                  >
                    {badgeText}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    );
  };

  const editors: { [string]: Editor | null } = {
    preview: {
      type: 'primary',
      noTitleBar: true,
      noSoftKeyboardAvoidance: true,
      renderEditor: () => (
        <Paper background="medium" style={styles.previewContainer} square>
          <Column noMargin expand useFullHeight>
            {imageResourceName ? (
              <ImagePreview
                zoomToolbarContainer={zoomToolbarContainer}
                resourceName={imageResourceName}
                imageResourceSource={imageUrl}
                isImageResourceSmooth={isImageSmooth}
                onImageSize={onImageSize}
                renderOverlay={renderGridOverlay}
              />
            ) : (
              <div style={styles.emptyCanvas}>
                <CheckeredBackground />
                <Paper
                  background="light"
                  elevation={4}
                  style={styles.imageChoiceWindow}
                >
                  <ColumnStackLayout alignItems="center">
                    <Text>
                      <Trans>Choose the sprite sheet image to slice.</Trans>
                    </Text>
                    <LineStackLayout noMargin>
                      <RaisedButton
                        id="spritesheet-slicer-import-from-file"
                        primary
                        icon={<Add />}
                        label={<Trans>Import from a file</Trans>}
                        onClick={chooseImage('file')}
                      />
                      <FlatButton
                        id="spritesheet-slicer-use-resource"
                        label={<Trans>Use a resource</Trans>}
                        onClick={chooseImage('project-resources')}
                      />
                    </LineStackLayout>
                  </ColumnStackLayout>
                </Paper>
              </div>
            )}
          </Column>
        </Paper>
      ),
    },
    properties: {
      type: 'secondary',
      noTitleBar: true,
      noSoftKeyboardAvoidance: true,
      renderEditor: () => (
        <Paper background="medium" style={styles.propertiesContainer} square>
          <ScrollView ref={propertiesScrollViewRef}>
            <Line>
              <Column expand noOverflowParent>
                <ColumnStackLayout noMargin>
                  <Text size="sub-title" noMargin>
                    <Trans>Add the frames to</Trans>
                  </Text>
                  {animationListContext &&
                  animations.getAnimationsCount() > 0 ? (
                    animationListContext.renderAnimationList({
                      animationListRef,
                      scrollView: propertiesScrollViewRef,
                      selectedAnimationIndex,
                      onSelectAnimation,
                      onAnimationRemoved,
                      onAnimationsEdited,
                    })
                  ) : (
                    <EmptyMessage>
                      <Trans>
                        Select frames in the sheet, then add an animation with
                        them.
                      </Trans>
                    </EmptyMessage>
                  )}
                  <Line alignItems="center" justifyContent="center">
                    <RaisedButton
                      id="spritesheet-slicer-add-animation"
                      primary
                      icon={<Add />}
                      label={
                        selectedFrameIndexes.length ? (
                          <Trans>
                            Add an animation with the{' '}
                            {selectedFrameIndexes.length} frame(s)
                          </Trans>
                        ) : (
                          <Trans>Add an animation</Trans>
                        )
                      }
                      onClick={addAnimation}
                    />
                  </Line>
                </ColumnStackLayout>
              </Column>
            </Line>
          </ScrollView>
        </Paper>
      ),
    },
  };

  return (
    <Dialog
      title={
        frameEdition ? (
          <Trans>Edit frames from a sprite sheet</Trans>
        ) : (
          <Trans>Create animations from a sprite sheet</Trans>
        )
      }
      open
      maxWidth="lg"
      flexBody
      fullHeight
      onRequestClose={onClose}
      onApply={frameEdition ? (canApply ? apply : undefined) : onClose}
      secondaryActions={[
        !frameEdition ? (
          <FlatButton
            key="animation-per-row"
            id="spritesheet-slicer-animation-per-row"
            label={<Trans>One animation per row</Trans>}
            onClick={createAnimationPerRow}
            disabled={!grid || !imageResourceName}
          />
        ) : null,
        <FlatButton
          key="select-all"
          label={<Trans>Select all</Trans>}
          onClick={selectAllFrames}
          disabled={!frames.length}
        />,
        <FlatButton
          key="clear-selection"
          label={<Trans>Clear selection</Trans>}
          onClick={clearSelection}
          disabled={!selectedFrameIndexes.length}
        />,
      ]}
      actions={
        frameEdition
          ? [
              <FlatButton
                key="cancel"
                label={<Trans>Cancel</Trans>}
                onClick={cancel}
              />,
              <DialogPrimaryButton
                key="apply"
                primary
                id="spritesheet-slicer-apply"
                label={
                  canApply ? (
                    <Trans>
                      Use these {selectedFrameIndexes.length} frame(s)
                    </Trans>
                  ) : (
                    <Trans>Select frames to use</Trans>
                  )
                }
                disabled={!canApply}
                onClick={apply}
              />,
            ]
          : [
              <FlatButton
                key="cancel"
                id="spritesheet-slicer-cancel"
                label={<Trans>Cancel</Trans>}
                onClick={cancel}
              />,
              // Frames and animations are added immediately.
              <DialogPrimaryButton
                key="done"
                primary
                id="spritesheet-slicer-done"
                label={<Trans>Done</Trans>}
                onClick={onClose}
              />,
            ]
      }
    >
      <div style={styles.dialogContent}>
        {renderGridSettings()}
        <div style={styles.topBar}>
          {/* The zoom of the image preview is displayed here. */}
          <div ref={setZoomToolbarContainer} />
          {!imageResourceName && <DisabledZoomToolbar />}
          {imageResourceName && (
            <Text noMargin style={styles.imageResourceName}>
              {imageResourceName}
            </Text>
          )}
          {imageResourceName && (
            <div style={styles.removeImageButton}>
              <FlatButton
                id="spritesheet-slicer-remove-image"
                leftIcon={<Trash />}
                label={<Trans>Remove the sheet</Trans>}
                onClick={removeImage}
              />
            </div>
          )}
        </div>
        <div style={styles.mosaicContainer}>
          <EditorMosaic
            editors={editors}
            initialNodes={
              isMobile ? verticalMosaicNodes : horizontalMosaicNodes
            }
            centralNodeId=""
          />
        </div>
      </div>
    </Dialog>
  );
};

export default SpritesheetSlicerDialog;
