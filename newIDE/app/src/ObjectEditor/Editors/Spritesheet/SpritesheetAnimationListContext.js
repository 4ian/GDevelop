// @flow
import * as React from 'react';
import { type ScrollViewInterface } from '../../../UI/ScrollView';

/** What the spritesheet dialog needs to display the animations of the edited object. */
export type SpritesheetAnimationListRenderProps = {|
  /** Gives access to `addAnimation` and `forceUpdate` of the displayed list. */
  animationListRef: {
    current: ?{ +addAnimation: () => void, +forceUpdate: () => void },
  },
  scrollView: { current: ?ScrollViewInterface },
  /**
   * The animation whose frames are selected in the sheet, if any: changing the
   * selection changes its frames.
   */
  selectedAnimationIndex: ?number,
  onSelectAnimation: (animationIndex: number) => void,
  /** Called after an animation was removed from the list. */
  onAnimationRemoved: (removedAnimationIndex: number) => void,
  /** Called after the animations were changed in the list (frames removed...). */
  onAnimationsEdited: () => void,
|};

export type SpritesheetAnimationListContextValue = {|
  /**
   * Render the animation list of the sprite editor (the same component,
   * editing the same animations), to add frames to the animations.
   */
  renderAnimationList: (
    props: SpritesheetAnimationListRenderProps
  ) => React.Node,
  /** To be called after the animations were changed from the dialog. */
  onAnimationsChanged: () => void,
  /**
   * Open the sprite sheet dialog from the animation list (and not from an
   * animation, which can be removed while the dialog is opened).
   */
  openSpritesheetSlicer: () => void,
|};

/**
 * Provided by the animation list of the sprite editor, so that the spritesheet
 * dialogs opened from it can display the same list.
 */
export const SpritesheetAnimationListContext: React.Context<?SpritesheetAnimationListContextValue> = React.createContext<?SpritesheetAnimationListContextValue>(
  null
);
