// @flow
import { Trans } from '@lingui/macro';
import { t } from '@lingui/macro';
import { I18n } from '@lingui/react';
import { type I18n as I18nType } from '@lingui/core';
import * as React from 'react';
import SpritesList, {
  addAnimationFrame,
  addAnimationFrameFromSpritesheetFrame,
  replaceDirectionSpritesheetFrames,
  applyPointsAndMasksToSpriteIfNecessary,
} from './SpritesList';
import IconButton from '../../../UI/IconButton';
import { mapFor } from '../../../Utils/MapFor';
import SemiControlledTextField from '../../../UI/SemiControlledTextField';
import Text from '../../../UI/Text';
import ResourcesLoader from '../../../ResourcesLoader';
import { Column, Line, Spacer } from '../../../UI/Grid';
import { useForceRecompute } from '../../../Utils/UseForceUpdate';
import { EmptyPlaceholder } from '../../../UI/EmptyPlaceholder';
import { useResponsiveWindowSize } from '../../../UI/Responsive/ResponsiveWindowMeasurer';
import Trash from '../../../UI/CustomSvgIcons/Trash';
import Play from '../../../UI/CustomSvgIcons/Play';
import Repeat from '@material-ui/icons/Repeat';
import RadioButtonUnchecked from '@material-ui/icons/RadioButtonUnchecked';
import CheckCircleFilled from '../../../UI/CustomSvgIcons/CheckCircleFilled';
import DirectionPreviewDialog from './DirectionPreviewDialog';
import { makeDragSourceAndDropTarget } from '../../../UI/DragAndDrop/DragSourceAndDropTarget';
import { useAutoScrollDuringDrag } from '../../../UI/DragAndDrop/UseAutoScrollDuringDrag';
import { DragHandleIcon } from '../../../UI/DragHandle';
import DropIndicator from '../../../UI/SortableVirtualizedItemList/DropIndicator';
import GDevelopThemeContext from '../../../UI/Theme/GDevelopThemeContext';
import useAlertDialog from '../../../UI/Alert/useAlertDialog';
import {
  copySpritePoints,
  copySpritePolygons,
  getCurrentElements,
  getTotalSpritesCount,
  getFirstAnimationFrame,
} from './Utils/SpriteObjectHelper';
import Edit from '../../../UI/CustomSvgIcons/Edit';
import { groupResourcesByAnimations } from './AnimationImportHelper';
import { applyResourceDefaults } from '../../../ResourcesList/ResourceUtils';
import { ExternalEditorOpenedDialog } from '../../../UI/ExternalEditorOpenedDialog';
import {
  type ResourceExternalEditor,
  type EditWithExternalEditorReturn,
} from '../../../ResourcesList/ResourceExternalEditor';
import { showErrorBox } from '../../../UI/Messages/MessageBox';
import { type UnsavedChanges } from '../../../MainFrame/UnsavedChangesContext';
import {
  type ResourceManagementProps,
  type ResourceSource,
} from '../../../ResourcesList/ResourceSource';
import { type ScrollViewInterface } from '../../../UI/ScrollView';
import ThreeDotsMenu from '../../../UI/CustomSvgIcons/ThreeDotsMenu';
import ElementWithMenu from '../../../UI/Menu/ElementWithMenu';
import MountOnFirstVisible from '../../../UI/MountOnFirstVisible';
import { renameObjectAnimationReferences } from '../../../Utils/ObjectAnimationsRefactoring';
import { removeExtensionFromFileName } from '../../../Utils/Filename';
import { type SpritesheetAnimation } from '../Spritesheet/SpritesheetData';
import { useSpritesheetImport } from '../Spritesheet/UseSpritesheetImport';
import { findAnimationsGridSheet } from '../Spritesheet/SpritesheetData';
import {
  SpritesheetAnimationListContext,
  type SpritesheetAnimationListContextValue,
} from '../Spritesheet/SpritesheetAnimationListContext';

const gd: libGDevelop = global.gd;

// $FlowFixMe[underconstrained-implicit-instantiation]
const DragSourceAndDropTarget = makeDragSourceAndDropTarget(
  'sprite-animations-list',
  { touchDragStart: 'immediate' }
);

const styles = {
  rowContainer: {
    display: 'flex',
    flexDirection: 'column',
    marginTop: 5,
  },
  rowContent: {
    display: 'flex',
    flex: 1,
    alignItems: 'center',
  },
  animationLine: {
    // Use a non standard spacing because:
    // - The SortableAnimationsList won't work with <Spacer /> or <LargeSpacer /> between elements.
    // - We need to visually show a difference between animations.
    marginBottom: 16,
  },
};

type AnimationItemRowProps = {|
  animations: gdSpriteAnimationList,
  animationIndex: number,
  animationName: string,
  directionsCount: number,
  isAnimationListLocked: boolean,
  nameError: React.Node,
  animationRef: { current: ?any } | null,
  // Changed when the animation contents change without any other prop
  // changing, so that this memoized row re-renders.
  animationsChangeTrigger: {},
  project: gdProject,
  objectName: string,
  resourceManagementProps: ResourceManagementProps,
  draggedAnimationIndex: { current: number | null },
  startAutoScroll: () => void,
  stopAutoScroll: () => void,
  moveAnimation: (targetIndex: number) => void,
  moveAnimationToIndex: (sourceIndex: number, targetIndex: number) => void,
  changeAnimationName: (animationIndex: number, newName: string) => void,
  removeAnimation: (animationIndex: number, i18n: I18nType) => Promise<void>,
  editDirectionWith: (
    i18n: I18nType,
    externalEditor: ResourceExternalEditor,
    animationIndex: number,
    directionIndex: number
  ) => Promise<void>,
  replaceDirection: (
    animationIndex: number,
    directionIndex: number,
    newDirection: gdDirection
  ) => void,
  onSpriteAdded: (sprite: gdSprite) => void,
  addAnimations: (resourcesByAnimation: Map<string, Array<gdResource>>) => void,
  addSpritesheetAnimations: (
    spritesheetResourceName: string,
    spritesheetAnimations: Array<SpritesheetAnimation>
  ) => void,
  addSpritesheetFramesToAnimation: (
    spritesheetResourceName: string,
    animationIndex: number,
    frameNames: Array<string>,
    timeBetweenFrames: ?number,
    shouldReplaceFrames: boolean
  ) => void,
  onObjectUpdated?: () => void,
  adaptCollisionMaskIfNeeded: () => void,
  /** In the spritesheet dialog: the animation whose frames are selected in the sheet. */
  isSelected: boolean,
  onSelect: ?(animationIndex: number) => void,
|};

const AnimationItemRow = React.memo<AnimationItemRowProps>(
  ({
    animations,
    animationIndex,
    animationName,
    directionsCount,
    isAnimationListLocked,
    nameError,
    animationRef,
    animationsChangeTrigger,
    project,
    objectName,
    resourceManagementProps,
    draggedAnimationIndex,
    startAutoScroll,
    stopAutoScroll,
    moveAnimation,
    moveAnimationToIndex,
    changeAnimationName,
    removeAnimation,
    editDirectionWith,
    replaceDirection,
    onSpriteAdded,
    addAnimations,
    addSpritesheetAnimations,
    addSpritesheetFramesToAnimation,
    onObjectUpdated,
    adaptCollisionMaskIfNeeded,
    isSelected,
    onSelect,
  }: AnimationItemRowProps) => {
    const gdevelopTheme = React.useContext(GDevelopThemeContext);
    const [isPreviewOpen, setIsPreviewOpen] = React.useState(false);
    // Resolved at each render: the C++ direction can be reallocated.
    const getFirstDirection = (): ?gdDirection =>
      animationIndex < animations.getAnimationsCount() &&
      animations.getAnimation(animationIndex).getDirectionsCount()
        ? animations.getAnimation(animationIndex).getDirection(0)
        : null;
    const getFirstDirectionSpritesCount = () => {
      const direction = getFirstDirection();
      return direction ? direction.getSpritesCount() : 0;
    };
    const previewedDirection = isPreviewOpen ? getFirstDirection() : null;
    // The row is memoized: re-render it when the loop is toggled.
    const [, setLoopToggleCount] = React.useState(0);
    const isFirstDirectionLooping = () => {
      const direction = getFirstDirection();
      return !!direction && direction.isLooping();
    };
    const toggleFirstDirectionLoop = () => {
      const direction = getFirstDirection();
      if (!direction) return;
      direction.setLoop(!direction.isLooping());
      setLoopToggleCount(count => count + 1);
      if (onObjectUpdated) onObjectUpdated();
    };

    return (
      <I18n>
        {({ i18n }) => (
          <DragSourceAndDropTarget
            beginDrag={() => {
              draggedAnimationIndex.current = animationIndex;
              startAutoScroll();
              return {};
            }}
            endDrag={stopAutoScroll}
            // In the spritesheet dialog, animations are selected instead of reordered.
            canDrag={() => !onSelect}
            canDrop={() => !onSelect}
            drop={() => {
              moveAnimation(animationIndex);
            }}
          >
            {({ connectDragSource, connectDropTarget, isOver, canDrop }) =>
              connectDropTarget(
                <div style={styles.rowContainer}>
                  {isAnimationListLocked && (
                    <Column expand noMargin>
                      <Text size="block-title">{animationName}</Text>
                    </Column>
                  )}
                  {!isAnimationListLocked && isOver && (
                    <DropIndicator canDrop={canDrop} />
                  )}
                  {!isAnimationListLocked && (
                    <div
                      ref={animationRef}
                      style={{
                        ...styles.rowContent,
                        backgroundColor: isSelected
                          ? gdevelopTheme.listItem.selectedBackgroundColor
                          : gdevelopTheme.list.itemsBackgroundColor,
                      }}
                    >
                      <Line noMargin expand alignItems="center">
                        {onSelect ? (
                          // Only this button selects the animation: the other
                          // buttons and fields of the row keep their own action.
                          <IconButton
                            size="small"
                            tooltip={t`Select the frames of this animation in the sheet`}
                            onClick={() => onSelect(animationIndex)}
                          >
                            {isSelected ? (
                              <CheckCircleFilled
                                htmlColor={
                                  gdevelopTheme.iconButton
                                    .selectedBackgroundColor
                                }
                              />
                            ) : (
                              <RadioButtonUnchecked color="disabled" />
                            )}
                          </IconButton>
                        ) : (
                          connectDragSource(
                            <span>
                              <Column>
                                <DragHandleIcon />
                              </Column>
                            </span>
                          )
                        )}
                        <Text noMargin noShrink>
                          <Trans>Animation #{animationIndex}</Trans>
                        </Text>
                        <Spacer />
                        <SemiControlledTextField
                          margin="none"
                          commitOnBlur
                          errorText={nameError}
                          translatableHintText={t`Optional animation name`}
                          value={animationName}
                          onChange={newName =>
                            changeAnimationName(animationIndex, newName)
                          }
                          fullWidth
                        />
                        {onSelect && (
                          <IconButton
                            size="small"
                            tooltip={t`Loop`}
                            selected={isFirstDirectionLooping()}
                            disabled={!getFirstDirection()}
                            onClick={toggleFirstDirectionLoop}
                          >
                            <Repeat />
                          </IconButton>
                        )}
                        {onSelect && (
                          // In the spritesheet dialog, the direction tools (and
                          // their preview) are hidden: preview from here.
                          <IconButton
                            size="small"
                            tooltip={t`Preview`}
                            disabled={!getFirstDirectionSpritesCount()}
                            onClick={() => setIsPreviewOpen(true)}
                          >
                            <Play />
                          </IconButton>
                        )}
                        {isPreviewOpen && previewedDirection && (
                          <DirectionPreviewDialog
                            animationName={animationName}
                            direction={previewedDirection}
                            resourcesLoader={ResourcesLoader}
                            project={project}
                            onDirectionUpdated={onObjectUpdated}
                            onClose={() => setIsPreviewOpen(false)}
                          />
                        )}
                        <IconButton
                          size="small"
                          onClick={() => removeAnimation(animationIndex, i18n)}
                        >
                          <Trash />
                        </IconButton>
                        {/* In the spritesheet dialog, animations are not reordered. */}
                        {!onSelect && (
                          <ElementWithMenu
                            key="menu"
                            element={
                              <IconButton size="small">
                                <ThreeDotsMenu />
                              </IconButton>
                            }
                            buildMenuTemplate={(i18n: I18nType) => {
                              // Read the count when the menu is opened, so that
                              // rows don't have to be re-rendered when animations
                              // are added or removed.
                              const animationsCount = animations.getAnimationsCount();
                              return mapFor(0, animationsCount, index => {
                                let label;
                                if (index === 0) {
                                  label = t`Move to top`;
                                } else if (index === animationsCount - 1) {
                                  label = t`Move to bottom`;
                                } else {
                                  label = t`Move to position ${index}`;
                                }

                                return {
                                  label: i18n._(label),
                                  click: () =>
                                    moveAnimationToIndex(animationIndex, index),
                                  enabled: index !== animationIndex,
                                };
                              });
                            }}
                          />
                        )}
                      </Line>
                      <Spacer />
                    </div>
                  )}
                  <div style={styles.animationLine}>
                    <Column expand noMargin>
                      {mapFor(0, directionsCount, directionIndex => (
                        <MountOnFirstVisible
                          key={directionIndex}
                          placeholderHeight={150}
                        >
                          {() => (
                            <SpritesList
                              animations={animations}
                              animationIndex={animationIndex}
                              directionIndex={directionIndex}
                              animationsChangeTrigger={animationsChangeTrigger}
                              project={project}
                              resourcesLoader={ResourcesLoader}
                              resourceManagementProps={resourceManagementProps}
                              editDirectionWith={(i18n, externalEditor) =>
                                editDirectionWith(
                                  i18n,
                                  externalEditor,
                                  animationIndex,
                                  directionIndex
                                )
                              }
                              onReplaceByDirection={newDirection =>
                                replaceDirection(
                                  animationIndex,
                                  directionIndex,
                                  newDirection
                                )
                              }
                              objectName={objectName}
                              animationName={animationName}
                              onChangeName={newName =>
                                changeAnimationName(animationIndex, newName)
                              }
                              onSpriteUpdated={onObjectUpdated}
                              onFirstSpriteUpdated={
                                // If the first sprite of the first animation is updated,
                                // we update the automatic collision mask of the object,
                                // if the option is enabled.
                                animationIndex === 0
                                  ? adaptCollisionMaskIfNeeded
                                  : undefined
                              }
                              onSpriteAdded={onSpriteAdded}
                              addAnimations={addAnimations}
                              addSpritesheetAnimations={
                                addSpritesheetAnimations
                              }
                              addSpritesheetFramesToAnimation={
                                addSpritesheetFramesToAnimation
                              }
                              // In the spritesheet dialog, frames are added from the sheet.
                              hideSpriteAdditionTools={!!onSelect}
                            />
                          )}
                        </MountOnFirstVisible>
                      ))}
                    </Column>
                  </div>
                </div>
              )
            }
          </DragSourceAndDropTarget>
        )}
      </I18n>
    );
  }
);

export type AnimationListInterface = {|
  forceUpdate: () => void,
  addAnimation: () => void,
  /** Open the sprite sheet dialog, with the sheet already used by the object if any. */
  openSpritesheetSlicer: () => void,
|};

type AnimationListProps = {|
  project: gdProject,
  /**
   * The layout is used to adapt events when an identifier is renamed
   * (for instance, an object animation or a layer name).
   */
  layout: gdLayout | null,
  eventsFunctionsExtension: gdEventsFunctionsExtension | null,
  /**
   * The event-based object is used to adapt events when an identifier is
   * renamed (for instance, an object animation or a layer name).
   */
  eventsBasedObject: gdEventsBasedObject | null,
  /**
   * The edited object. It can be undefined for sub-ObjectConfiguration of
   * custom object. There is no event to refactor in this case.
   */
  object?: gdObject,
  /**
   * The object name used to build default file name for Piskel.
   * For custom objects, the children names are appended.
   */
  objectName: string,
  resourceManagementProps: ResourceManagementProps,
  onSizeUpdated: () => void,
  onObjectUpdated?: () => void,
  unsavedChanges?: UnsavedChanges,
  animations: gdSpriteAnimationList,
  isAnimationListLocked?: boolean,
  scrollView: { current: ?ScrollViewInterface },
  onCreateMatchingSpriteCollisionMask: () => Promise<void>,
  /** In the spritesheet dialog: the animation whose frames are selected in the sheet. */
  selectedAnimationIndex?: ?number,
  onSelectAnimation?: (animationIndex: number) => void,
  /** Called after an animation was removed by the user. */
  onAnimationRemoved?: (removedAnimationIndex: number) => void,
|};

const AnimationList: React.ComponentType<{
  ...AnimationListProps,
  +ref?: React.RefSetter<AnimationListInterface>,
}> = React.forwardRef<AnimationListProps, AnimationListInterface>(
  (
    {
      animations,
      project,
      layout,
      eventsFunctionsExtension,
      eventsBasedObject,
      object,
      objectName,
      resourceManagementProps,
      onSizeUpdated,
      onObjectUpdated,
      isAnimationListLocked = false,
      scrollView,
      onCreateMatchingSpriteCollisionMask,
      selectedAnimationIndex,
      onSelectAnimation,
      onAnimationRemoved,
    },
    ref
  ) => {
    const [externalEditorOpened, setExternalEditorOpened] = React.useState(
      false
    );
    const abortControllerRef = React.useRef<?AbortController>(null);
    const { isMobile } = useResponsiveWindowSize();
    const { showConfirmation } = useAlertDialog();
    const animationsCount = animations.getAnimationsCount();

    const [
      justAddedAnimationName,
      setJustAddedAnimationName,
    ] = React.useState<?string>(null);
    const justAddedAnimationElement = React.useRef<?any>(null);

    React.useEffect(
      () => {
        if (
          scrollView.current &&
          justAddedAnimationElement.current &&
          justAddedAnimationName
        ) {
          scrollView.current.scrollTo(justAddedAnimationElement.current);
          setJustAddedAnimationName(null);
          justAddedAnimationElement.current = null;
        }
      },
      [justAddedAnimationName, scrollView]
    );
    const { showDeleteConfirmation } = useAlertDialog();

    const draggedAnimationIndex = React.useRef<number | null>(null);
    const getScrollViewElement = React.useCallback(
      () => (scrollView.current ? scrollView.current.getDomElement() : null),
      [scrollView]
    );
    const { startAutoScroll, stopAutoScroll } = useAutoScrollDuringDrag(
      getScrollViewElement
    );

    const [nameErrors, setNameErrors] = React.useState<{
      [number]: React.Node,
    }>({});

    // The animation rows are memoized, and a change made to the animations is
    // invisible to their props (`animations` is the same object in memory):
    // `animationsChangeTrigger`, passed to the rows, is what makes them
    // re-render.
    // Every change to the animations must go through
    // `notifyAnimationsChanged`: it re-renders this component (like a force
    // update) and changes `animationsChangeTrigger`, so the memoized rows
    // can't silently keep outdated content.
    const [
      animationsChangeTrigger,
      notifyAnimationsChanged,
    ] = useForceRecompute();

    const onApplyFirstSpriteCollisionMaskToSprite = React.useCallback(
      (sprite: gdSprite) => {
        const firstSprite = getFirstAnimationFrame(animations);
        if (!firstSprite) {
          return;
        }
        sprite.setFullImageCollisionMask(
          firstSprite.isFullImageCollisionMask()
        );
        sprite.setCustomCollisionMask(firstSprite.getCustomCollisionMask());

        notifyAnimationsChanged();
      },
      [animations, notifyAnimationsChanged]
    );

    const moveAnimationToIndex = React.useCallback(
      (sourceIndex: number, targetIndex: number) => {
        setNameErrors({});

        animations.moveAnimation(sourceIndex, targetIndex);
        if (
          (sourceIndex === 0 || targetIndex === 0) &&
          animations.adaptCollisionMaskAutomatically()
        ) {
          // If the first animation is changed and the collision mask is adapted automatically,
          // then we need to recompute it.
          onCreateMatchingSpriteCollisionMask();
        }
        notifyAnimationsChanged();
      },
      [animations, onCreateMatchingSpriteCollisionMask, notifyAnimationsChanged]
    );

    const moveAnimation = React.useCallback(
      (targetIndex: number) => {
        const draggedIndex = draggedAnimationIndex.current;
        if (draggedIndex === null) return;

        moveAnimationToIndex(
          draggedIndex,
          targetIndex > draggedIndex ? targetIndex - 1 : targetIndex
        );
      },
      [moveAnimationToIndex]
    );

    const onSpriteAdded = React.useCallback(
      (sprite: gdSprite) => {
        // If a sprite is added, we want to ensure it gets the automatic
        // collision mask of the object, if the option is enabled.
        if (animations.adaptCollisionMaskAutomatically()) {
          onApplyFirstSpriteCollisionMaskToSprite(sprite);
        }
      },
      [onApplyFirstSpriteCollisionMaskToSprite, animations]
    );

    const addAnimations = React.useCallback(
      (resourcesByAnimation: Map<string, Array<gdResource>>) => {
        setNameErrors({});

        for (const [name, resources] of resourcesByAnimation) {
          const animation = new gd.Animation();
          animation.setName(name);
          animation.setDirectionsCount(1);
          const direction = animation.getDirection(0);
          for (const resource of resources) {
            addAnimationFrame(animations, direction, resource, onSpriteAdded);
          }
          animations.addAnimation(animation);
          animation.delete();
        }
        notifyAnimationsChanged();
        onSizeUpdated();
        if (onObjectUpdated) onObjectUpdated();
      },
      [
        notifyAnimationsChanged,
        onObjectUpdated,
        onSizeUpdated,
        onSpriteAdded,
        animations,
      ]
    );

    const addSpritesheetAnimations = React.useCallback(
      (
        spritesheetResourceName: string,
        spritesheetAnimations: Array<SpritesheetAnimation>
      ) => {
        setNameErrors({});

        for (const spritesheetAnimation of spritesheetAnimations) {
          const animation = new gd.Animation();
          animation.setName(spritesheetAnimation.name);
          animation.setDirectionsCount(1);
          const direction = animation.getDirection(0);
          direction.setLoop(true);
          if (spritesheetAnimation.timeBetweenFrames) {
            direction.setTimeBetweenFrames(
              spritesheetAnimation.timeBetweenFrames
            );
          }
          for (const frameName of spritesheetAnimation.frameNames) {
            addAnimationFrameFromSpritesheetFrame(
              animations,
              direction,
              spritesheetResourceName,
              frameName,
              onSpriteAdded
            );
          }
          animations.addAnimation(animation);
          animation.delete();
        }
        notifyAnimationsChanged();
        onSizeUpdated();
        if (onObjectUpdated) onObjectUpdated();
        // The spritesheet may not be loaded yet by the game running the
        // real-time editors: they must load the resources used by the object.
        resourceManagementProps.onResourceUsageChanged();
      },
      [
        notifyAnimationsChanged,
        onObjectUpdated,
        onSizeUpdated,
        onSpriteAdded,
        animations,
        resourceManagementProps,
      ]
    );

    const addAnimation = React.useCallback(
      () => {
        setNameErrors({});

        const emptyAnimation = new gd.Animation();
        emptyAnimation.setDirectionsCount(1);
        animations.addAnimation(emptyAnimation);
        emptyAnimation.delete();
        notifyAnimationsChanged();
        onSizeUpdated();
        if (onObjectUpdated) onObjectUpdated();

        // Scroll to the bottom of the list.
        // Ideally, we'd wait for the list to be updated to scroll, but
        // to simplify the code, we just wait a few ms for a new render
        // to be done.
        setTimeout(() => {
          if (scrollView.current) {
            scrollView.current.scrollToBottom();
          }
        }, 100); // A few ms is enough for a new render to be done.
      },
      [
        animations,
        notifyAnimationsChanged,
        onSizeUpdated,
        onObjectUpdated,
        scrollView,
      ]
    );

    React.useImperativeHandle(ref, () => ({
      // Exposed as `forceUpdate` for the callers, which use it after changing
      // the animations - so it must also invalidate the memoized rows.
      forceUpdate: notifyAnimationsChanged,
      addAnimation,
      openSpritesheetSlicer: () =>
        openSpritesheetSlicer(findAnimationsGridSheet(project, animations)),
    }));

    const removeAnimation = React.useCallback(
      async (index: number, i18n: I18nType) => {
        const totalSpritesCount = getTotalSpritesCount(animations);
        const isDeletingLastSprites =
          animations
            .getAnimation(index)
            .getDirection(0)
            .getSpritesCount() === totalSpritesCount;
        const firstSpriteInAnimationDeleted = getCurrentElements(
          animations,
          index,
          0,
          0
        ).sprite;
        const isUsingCustomCollisionMask =
          !animations.adaptCollisionMaskAutomatically() &&
          firstSpriteInAnimationDeleted &&
          !firstSpriteInAnimationDeleted.isFullImageCollisionMask();
        const shouldWarnBecauseLosingCustomCollisionMask =
          isDeletingLastSprites && isUsingCustomCollisionMask;

        const message = shouldWarnBecauseLosingCustomCollisionMask
          ? t`Are you sure you want to remove this animation? You will lose the custom collision mask you have set for this object.`
          : t`Are you sure you want to remove this animation?`;
        const deleteAnswer = await showDeleteConfirmation({
          title: t`Remove the animation`,
          message,
          confirmButtonLabel: t`Remove`,
          dismissButtonLabel: t`Cancel`,
        });
        if (!deleteAnswer) return;

        setNameErrors({});

        animations.removeAnimation(index);
        notifyAnimationsChanged();
        onSizeUpdated();
        if (index === 0 && animations.adaptCollisionMaskAutomatically()) {
          // If the first animation is removed and the collision mask is
          // automatically adapted, then recompute it.
          onCreateMatchingSpriteCollisionMask();
        }
        if (shouldWarnBecauseLosingCustomCollisionMask) {
          // The user has deleted the last custom collision mask, so revert to automatic
          // collision mask adaptation.
          animations.setAdaptCollisionMaskAutomatically(true);
        }
        if (onObjectUpdated) onObjectUpdated();
        if (onAnimationRemoved) onAnimationRemoved(index);
      },
      [
        notifyAnimationsChanged,
        onObjectUpdated,
        onSizeUpdated,
        showDeleteConfirmation,
        animations,
        onCreateMatchingSpriteCollisionMask,
        onAnimationRemoved,
      ]
    );

    const changeAnimationName = React.useCallback(
      (changedAnimationIndex: number, newName: string) => {
        const animation = animations.getAnimation(changedAnimationIndex);
        const currentName = animation.getName();
        if (currentName === newName) return;

        setNameErrors({});

        const otherNames = mapFor(0, animations.getAnimationsCount(), index => {
          return index === changedAnimationIndex
            ? undefined // Don't check the current animation name as we're changing it.
            : animations.getAnimation(index).getName();
        }).filter(Boolean);

        if (newName !== '' && otherNames.some(name => name === newName)) {
          // The indexes can be used as a key because errors are cleared when
          // animations are moved.
          setNameErrors(previousNameErrors => ({
            ...previousNameErrors,
            [changedAnimationIndex]: (
              <Trans>The animation name {newName} is already taken</Trans>
            ),
          }));
          return;
        }

        animation.setName(newName);
        if (object) {
          renameObjectAnimationReferences(
            {
              project,
              object,
              layout,
              eventsFunctionsExtension,
              eventsBasedObject,
            },
            currentName,
            newName
          );
        }
        notifyAnimationsChanged();
        if (onObjectUpdated) onObjectUpdated();
      },
      [
        animations,
        layout,
        object,
        eventsFunctionsExtension,
        eventsBasedObject,
        notifyAnimationsChanged,
        onObjectUpdated,
        project,
      ]
    );

    const replaceDirection = React.useCallback(
      // $FlowFixMe[missing-local-annot]
      (animationId, directionId, newDirection) => {
        animations
          .getAnimation(animationId)
          .setDirection(newDirection, directionId);
        notifyAnimationsChanged();
        if (onObjectUpdated) onObjectUpdated();
      },
      [notifyAnimationsChanged, onObjectUpdated, animations]
    );

    const storageProvider = resourceManagementProps.getStorageProvider();
    const resourceSources = resourceManagementProps.resourceSources
      .filter(source => source.kind === 'image')
      .filter(
        ({ onlyForStorageProvider }) =>
          !onlyForStorageProvider ||
          onlyForStorageProvider === storageProvider.internalName
      );

    const adaptCollisionMaskIfNeeded = React.useCallback(
      () => {
        if (animations.adaptCollisionMaskAutomatically()) {
          onCreateMatchingSpriteCollisionMask();
        }
      },
      [onCreateMatchingSpriteCollisionMask, animations]
    );

    const addSpritesheetFramesToAnimation = React.useCallback(
      (
        spritesheetResourceName: string,
        animationIndex: number,
        frameNames: Array<string>,
        timeBetweenFrames: ?number,
        shouldReplaceFrames: boolean
      ) => {
        if (animationIndex >= animations.getAnimationsCount()) return;
        const animation = animations.getAnimation(animationIndex);
        if (!animation.getDirectionsCount()) animation.setDirectionsCount(1);
        const direction = animation.getDirection(0);
        const wasDirectionEmpty = direction.getSpritesCount() === 0;
        if (shouldReplaceFrames) {
          replaceDirectionSpritesheetFrames(
            animations,
            direction,
            spritesheetResourceName,
            frameNames,
            onSpriteAdded
          );
        } else {
          for (const frameName of frameNames) {
            addAnimationFrameFromSpritesheetFrame(
              animations,
              direction,
              spritesheetResourceName,
              frameName,
              onSpriteAdded
            );
          }
        }
        if (timeBetweenFrames)
          direction.setTimeBetweenFrames(timeBetweenFrames);
        // Frames of a spritesheet are almost always a looping animation.
        if (wasDirectionEmpty) direction.setLoop(true);

        notifyAnimationsChanged();
        onSizeUpdated();
        if (animationIndex === 0 && wasDirectionEmpty) {
          adaptCollisionMaskIfNeeded();
        }
        if (onObjectUpdated) onObjectUpdated();
        // The spritesheet may not be loaded yet by the game running the
        // real-time editors: they must load the resources used by the object.
        resourceManagementProps.onResourceUsageChanged();
      },
      [
        animations,
        onSpriteAdded,
        notifyAnimationsChanged,
        onSizeUpdated,
        adaptCollisionMaskIfNeeded,
        onObjectUpdated,
        resourceManagementProps,
      ]
    );

    const {
      getResourceSources: getSpritesheetImportResourceSources,
      openSpritesheetSlicer,
      openSpritesheetFileFramesSelector,
      renderSpritesheetDialogs,
    } = useSpritesheetImport({
      project,
      resourceManagementProps,
      animations,
      currentAnimationIndex: 0,
      onSlicingApplied: (
        spritesheetResourceName,
        { frameNames, animationIndex, shouldReplaceFrames }
      ) => {
        addSpritesheetFramesToAnimation(
          spritesheetResourceName,
          animationIndex,
          frameNames,
          null,
          shouldReplaceFrames
        );
      },
      onFramesSelected: (spritesheetResourceName, { frameNames, animation }) =>
        addSpritesheetAnimations(spritesheetResourceName, [
          {
            name: animation ? animation.name : '',
            frameNames,
            timeBetweenFrames: animation ? animation.timeBetweenFrames : null,
          },
        ]),
      onImportAllAnimations: addSpritesheetAnimations,
    });

    const importImages = React.useCallback(
      async (initialResourceSource: ResourceSource) => {
        const {
          selectedResources,
          selectedSourceName,
        } = await resourceManagementProps.onChooseResource({
          initialSourceName: initialResourceSource.name,
          multiSelection: true,
          resourceKind: 'image',
        });

        if (!selectedResources.length) return;
        const selectedResourceSource = resourceSources.find(
          source => source.name === selectedSourceName
        );
        if (!selectedResourceSource) return;

        if (selectedResourceSource.shouldCreateResource) {
          let hasCreatedAnyResource = false;
          selectedResources.forEach(resource => {
            applyResourceDefaults(project, resource);
            const hasCreatedResource = project
              .getResourcesManager()
              .addResource(resource);
            hasCreatedAnyResource = hasCreatedAnyResource || hasCreatedResource;
          });

          const resourcesByAnimation = selectedResourceSource.shouldGuessAnimationsFromName
            ? groupResourcesByAnimations(selectedResources)
            : new Map<string, Array<gdResource>>();
          addAnimations(resourcesByAnimation);

          // Important, we are responsible for deleting the resources that were given to us.
          // Otherwise we have a memory leak, as calling addResource is making a copy of the resource.
          selectedResources.forEach(resource => resource.delete());

          if (hasCreatedAnyResource) {
            await resourceManagementProps.onFetchNewlyAddedResources();
            resourceManagementProps.onNewResourcesAdded();
          }
        } else {
          const resourcesByAnimation = new Map<string, Array<gdResource>>();
          resourcesByAnimation.set('default', selectedResources);
          addAnimations(resourcesByAnimation);
        }

        notifyAnimationsChanged();

        adaptCollisionMaskIfNeeded();
        if (onObjectUpdated) onObjectUpdated();
      },
      [
        resourceManagementProps,
        addAnimations,
        notifyAnimationsChanged,
        adaptCollisionMaskIfNeeded,
        onObjectUpdated,
        project,
        resourceSources,
      ]
    );

    const editDirectionWith = React.useCallback(
      async (
        i18n: I18nType,
        externalEditor: ResourceExternalEditor,
        animationIndex: number,
        directionIndex: number
      ) => {
        const direction = getCurrentElements(
          animations,
          animationIndex,
          directionIndex,
          0
        ).direction;
        if (!direction) return;
        abortControllerRef.current = new AbortController();
        const { signal } = abortControllerRef.current;
        const resourceNames = mapFor(0, direction.getSpritesCount(), i => {
          return direction.getSprite(i).getImageName();
        });
        const timeBetweenFrames = direction.getTimeBetweenFrames();
        const isLooping = direction.isLooping();
        const existingMetadata = direction.getMetadata();
        const animationName = animations.getAnimation(animationIndex).getName();

        try {
          setExternalEditorOpened(true);
          const editResult: EditWithExternalEditorReturn | null = await externalEditor.edit(
            {
              project,
              i18n,
              getStorageProvider: resourceManagementProps.getStorageProvider,
              resourceManagementProps,
              resourceNames,
              extraOptions: {
                singleFrame: false,
                fps: timeBetweenFrames > 0 ? 1 / timeBetweenFrames : 1,
                name:
                  animationName ||
                  (resourceNames[0] &&
                    removeExtensionFromFileName(resourceNames[0])) ||
                  objectName,
                isLooping,
                existingMetadata,
              },
              signal,
            }
          );

          setExternalEditorOpened(false);
          if (!editResult) return;

          // Resolve the direction again: the animations could have been
          // changed while the external editor was opened.
          const directionAfterEdit = getCurrentElements(
            animations,
            animationIndex,
            directionIndex,
            0
          ).direction;
          if (!directionAfterEdit) return;

          const { resources, newMetadata, newName } = editResult;

          const newDirection = new gd.Direction();
          newDirection.setTimeBetweenFrames(timeBetweenFrames);
          newDirection.setLoop(isLooping);
          resources.forEach(resource => {
            const sprite = new gd.Sprite();
            sprite.setImageName(resource.name);
            // Restore collision masks and points
            const { originalIndex } = resource;
            const originalSprite =
              originalIndex !== undefined &&
              originalIndex !== null &&
              originalIndex < directionAfterEdit.getSpritesCount()
                ? directionAfterEdit.getSprite(originalIndex)
                : null;
            if (originalSprite) {
              // The sprite existed before, so we can copy its points and collision masks.
              copySpritePoints(originalSprite, sprite);
              copySpritePolygons(originalSprite, sprite);
            } else {
              // The sprite is new, apply points & collision masks if necessary.
              applyPointsAndMasksToSpriteIfNecessary(
                animations,
                directionAfterEdit,
                sprite
              );
            }
            onSpriteAdded(sprite); // Call the callback before `addSprite`, as `addSprite` will store a copy of it.
            newDirection.addSprite(sprite);
            sprite.delete();
          });

          // Set metadata on the direction to allow editing again in the future.
          if (newMetadata) {
            newDirection.setMetadata(JSON.stringify(newMetadata));
          }

          // Burst the ResourcesLoader cache to force images to be reloaded (and not cached by the browser).
          ResourcesLoader.burstUrlsCacheForResources(project, resourceNames);
          replaceDirection(animationIndex, directionIndex, newDirection);

          // If a name was specified in the external editor, use it for the animation.
          if (newName) {
            changeAnimationName(animationIndex, newName);
          }
          newDirection.delete();

          if (onObjectUpdated) onObjectUpdated();
          // If an external editor is used to edit the sprites, we assume the first sprite was edited.
          if (animationIndex === 0) {
            adaptCollisionMaskIfNeeded();
          }
        } catch (error) {
          if (error.name !== 'UserCancellationError') {
            console.error(
              'An exception was thrown when launching or reading resources from the external editor:',
              error
            );
            showErrorBox({
              message:
                'There was an error while using the external editor. Try with another resource and if this persists, please report this as a bug.',
              rawError: error,
              errorId: 'external-editor-error',
            });
          }
          setExternalEditorOpened(false);
        } finally {
          abortControllerRef.current = null;
        }
      },
      [
        animations,
        project,
        resourceManagementProps,
        objectName,
        replaceDirection,
        onObjectUpdated,
        onSpriteAdded,
        changeAnimationName,
        adaptCollisionMaskIfNeeded,
      ]
    );

    const cancelEditingWithExternalEditor = React.useCallback(
      async () => {
        const shouldContinue = await showConfirmation({
          title: t`Cancel editing`,
          message: t`You will lose any progress made with the external editor. Do you wish to cancel?`,
          confirmButtonLabel: t`Cancel edition`,
          dismissButtonLabel: t`Continue editing`,
        });
        if (!shouldContinue) return;
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        } else {
          console.error(
            'Cannot cancel editing with external editor, abort controller is missing.'
          );
        }
      },
      [showConfirmation]
    );

    const createAnimationWith = React.useCallback(
      async (i18n: I18nType, externalEditor: ResourceExternalEditor) => {
        addAnimation();
        await editDirectionWith(i18n, externalEditor, 0, 0);
      },
      [addAnimation, editDirectionWith]
    );

    const imageResourceExternalEditors = resourceManagementProps.resourceExternalEditors.filter(
      ({ kind }) => kind === 'image'
    );

    const spritesheetAnimationListContextValue: SpritesheetAnimationListContextValue = React.useMemo(
      () => ({
        renderAnimationList: ({
          animationListRef,
          scrollView: dialogScrollView,
          selectedAnimationIndex: dialogSelectedAnimationIndex,
          onSelectAnimation: onSelectDialogAnimation,
          onAnimationRemoved,
          onAnimationsEdited,
        }) => (
          <AnimationList
            // $FlowFixMe[incompatible-type] - Only addAnimation is used.
            ref={animationListRef}
            animations={animations}
            project={project}
            layout={layout}
            eventsFunctionsExtension={eventsFunctionsExtension}
            eventsBasedObject={eventsBasedObject}
            object={object}
            objectName={objectName}
            resourceManagementProps={resourceManagementProps}
            onSizeUpdated={onSizeUpdated}
            onObjectUpdated={() => {
              if (onObjectUpdated) onObjectUpdated();
              onAnimationsEdited();
            }}
            scrollView={dialogScrollView}
            onCreateMatchingSpriteCollisionMask={
              onCreateMatchingSpriteCollisionMask
            }
            selectedAnimationIndex={dialogSelectedAnimationIndex}
            onSelectAnimation={onSelectDialogAnimation}
            onAnimationRemoved={onAnimationRemoved}
          />
        ),
        onAnimationsChanged: notifyAnimationsChanged,
        openSpritesheetSlicer: () =>
          openSpritesheetSlicer(findAnimationsGridSheet(project, animations)),
      }),
      [
        animations,
        project,
        layout,
        eventsFunctionsExtension,
        eventsBasedObject,
        object,
        objectName,
        resourceManagementProps,
        onSizeUpdated,
        onObjectUpdated,
        onCreateMatchingSpriteCollisionMask,
        notifyAnimationsChanged,
        openSpritesheetSlicer,
      ]
    );

    return (
      <SpritesheetAnimationListContext.Provider
        value={spritesheetAnimationListContextValue}
      >
        <I18n>
          {({ i18n }) => (
            <>
              {animationsCount === 0 &&
              // The event-based object editor gives an empty list.
              imageResourceExternalEditors.length > 0 ? (
                <Column noMargin expand justifyContent="center">
                  <EmptyPlaceholder
                    title={<Trans>Add your first animation</Trans>}
                    description={
                      <Trans>Animations are a sequence of images.</Trans>
                    }
                    actionLabel={<Trans>Import images</Trans>}
                    secondaryActionLabel={i18n._(
                      isMobile
                        ? t`Draw`
                        : imageResourceExternalEditors[0].createDisplayName
                    )}
                    secondaryActionIcon={<Edit />}
                    helpPagePath="/objects/sprite"
                    tutorialId="intermediate-changing-animations"
                    onAction={() => {
                      importImages(resourceSources[0]);
                    }}
                    actionBuildSplitMenuTemplate={
                      resourceSources.length < 2
                        ? undefined
                        : i18n =>
                            resourceSources.map(resourceSource => ({
                              label: i18n._(resourceSource.displayName),
                              click: () => importImages(resourceSource),
                            }))
                    }
                    onSecondaryAction={() => {
                      createAnimationWith(
                        i18n,
                        imageResourceExternalEditors[0]
                      );
                    }}
                    extraActionLabel={<Trans>Import a sprite sheet</Trans>}
                    onExtraAction={() => {
                      openSpritesheetSlicer();
                    }}
                    extraActionBuildSplitMenuTemplate={i18n => {
                      const spritesheetResourceSources = getSpritesheetImportResourceSources(
                        'spritesheet'
                      );
                      return [
                        {
                          label: i18n._(
                            t`From a spritesheet file (TexturePacker, Aseprite)...`
                          ),
                          click: () =>
                            openSpritesheetFileFramesSelector(
                              spritesheetResourceSources[0]
                            ),
                          enabled: spritesheetResourceSources.length > 0,
                        },
                      ];
                    }}
                  />
                </Column>
              ) : (
                <>
                  {mapFor(0, animationsCount, animationIndex => {
                    const animation = animations.getAnimation(animationIndex);
                    const animationName = animation.getName();

                    const animationRef =
                      justAddedAnimationName === animationName
                        ? justAddedAnimationElement
                        : null;

                    return (
                      <AnimationItemRow
                        isSelected={selectedAnimationIndex === animationIndex}
                        onSelect={onSelectAnimation}
                        key={animationIndex}
                        animations={animations}
                        animationIndex={animationIndex}
                        animationName={animationName}
                        directionsCount={animation.getDirectionsCount()}
                        isAnimationListLocked={isAnimationListLocked}
                        nameError={nameErrors[animationIndex]}
                        animationRef={animationRef}
                        animationsChangeTrigger={animationsChangeTrigger}
                        project={project}
                        objectName={objectName}
                        resourceManagementProps={resourceManagementProps}
                        draggedAnimationIndex={draggedAnimationIndex}
                        startAutoScroll={startAutoScroll}
                        stopAutoScroll={stopAutoScroll}
                        moveAnimation={moveAnimation}
                        moveAnimationToIndex={moveAnimationToIndex}
                        changeAnimationName={changeAnimationName}
                        removeAnimation={removeAnimation}
                        editDirectionWith={editDirectionWith}
                        replaceDirection={replaceDirection}
                        onSpriteAdded={onSpriteAdded}
                        addAnimations={addAnimations}
                        addSpritesheetAnimations={addSpritesheetAnimations}
                        addSpritesheetFramesToAnimation={
                          addSpritesheetFramesToAnimation
                        }
                        onObjectUpdated={onObjectUpdated}
                        adaptCollisionMaskIfNeeded={adaptCollisionMaskIfNeeded}
                      />
                    );
                  })}
                </>
              )}
              {renderSpritesheetDialogs()}
              {externalEditorOpened && (
                <ExternalEditorOpenedDialog
                  onClose={cancelEditingWithExternalEditor}
                />
              )}
            </>
          )}
        </I18n>
      </SpritesheetAnimationListContext.Provider>
    );
  }
);

export default AnimationList;
