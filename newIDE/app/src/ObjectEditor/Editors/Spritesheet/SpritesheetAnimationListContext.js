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
  /** The number of frames selected in the sheet. */
  selectedFramesCount: number,
  /** Add the frames selected in the sheet to an animation. */
  onAddSelectedFrames: (animationIndex: number) => void,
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
|};

/**
 * Provided by the animation list of the sprite editor, so that the spritesheet
 * dialogs opened from it can display the same list.
 */
export const SpritesheetAnimationListContext: React.Context<?SpritesheetAnimationListContextValue> = React.createContext<?SpritesheetAnimationListContextValue>(
  null
);
