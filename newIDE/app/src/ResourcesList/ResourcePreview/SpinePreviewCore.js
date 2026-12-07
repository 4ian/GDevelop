// @flow

export type SpineLoadingErrorReason =
  | 'invalid-spine-resource'
  | 'missing-texture-atlas-name'
  | 'spine-resource-loading-error'
  | 'invalid-atlas-resource'
  | 'missing-texture-resources'
  | 'atlas-resource-loading-error'
  | 'spine-instantiation-error'
  | 'renderer-creation-error';

export type SpineAnimationFact = {|
  name: string,
  duration: number,
|};

export type SpinePreviewFacts = {|
  version: ?string,
  animations: Array<SpineAnimationFact>,
  skins: Array<string>,
  defaultSkin: ?string,
|};

export type SpinePreviewTick = {|
  animation: ?string,
  skin: ?string,
  time: number,
  duration: number,
  playing: boolean,
  loop: boolean,
  speed: number,
|};

export type SpinePreviewController = {|
  setAnimation: (name: string) => void,
  setSkin: (name: string) => void,
  play: () => void,
  pause: () => void,
  setLoop: (loop: boolean) => void,
  setSpeed: (speed: number) => void,
  seek: (seconds: number) => void,
  fit: () => void,
  zoomBy: (factor: number, at?: {| x: number, y: number |}) => void,
  panBy: (dx: number, dy: number) => void,
  resize: (width: number, height: number) => void,
  setSurfaceVisible: (visible: boolean) => void,
  getTick: () => SpinePreviewTick,
  subscribe: (listener: (tick: SpinePreviewTick) => void) => () => void,
  dispose: () => void,
|};

export type SpinePreviewMountResult =
  | {|
      status: 'ready',
      facts: SpinePreviewFacts,
      controller: SpinePreviewController,
    |}
  | {|
      status: 'failed',
      loadingErrorReason: ?SpineLoadingErrorReason,
      errorDetail: ?string,
    |}
  | {|
      status: 'cancelled',
    |};

export type PreviewRect = {|
  x: number,
  y: number,
  width: number,
  height: number,
|};

export type PreviewViewTransform = {|
  scale: number,
  x: number,
  y: number,
|};

export type SpineSkinLike = {
  +name: string,
  +getAttachments?: () => $ReadOnlyArray<mixed>,
  ...
};

export type SpineTrackEntryLike = {
  trackTime: number,
  loop: boolean,
  ...
};

export type SpineLike = {
  autoUpdate: boolean,
  +skeleton: {
    +data: {
      +version: ?string,
      +width: number,
      +height: number,
      +animations: $ReadOnlyArray<{ +name: string, +duration: number, ... }>,
      +skins: $ReadOnlyArray<SpineSkinLike>,
      +defaultSkin: ?SpineSkinLike,
      ...
    },
    setSkinByName: (name: string) => void,
    setSlotsToSetupPose: () => void,
    ...
  },
  +state: {
    setAnimation: (
      trackIndex: number,
      animationName: string,
      loop: boolean
    ) => SpineTrackEntryLike,
    ...
  },
  update: (deltaSeconds: number) => void,
  getLocalBounds: () => {
    +x: number,
    +y: number,
    +width: number,
    +height: number,
    ...
  },
  destroy: (options: {|
    children: boolean,
    texture: boolean,
    baseTexture: boolean,
  |}) => void,
  ...
};

export type ContainerLike = {
  +scale: { set: (x: number, y?: number) => void, ... },
  +position: { set: (x: number, y: number) => void, ... },
  addChild: (child: any) => any,
  removeChild: (child: any) => any,
  destroy: () => void,
  ...
};

export type RendererLike = {
  +view: any,
  resize: (width: number, height: number) => void,
  render: (root: any) => void,
  destroy: (removeView: boolean) => void,
  ...
};

export type SpineDataResultLike = {
  +aliases: ?{
    +skeletonAlias: string,
    +atlasAlias: string,
    ...
  },
  +loadingError: ?Error,
  +loadingErrorReason: ?SpineLoadingErrorReason,
  ...
};

export type SpinePreviewEnvironment<TSource> = {|
  +getSpineData: (
    source: TSource,
    spineResourceName: string
  ) => Promise<SpineDataResultLike>,
  +createSpine: (
    source: TSource,
    spineResourceName: string
  ) => Promise<?SpineLike>,
  +createRenderer: (width: number, height: number) => RendererLike,
  +createContainer: () => ContainerLike,
  +requestFrame: (callback: (now: number) => void) => AnimationFrameID,
  +cancelFrame: (handle: AnimationFrameID) => void,
  +isDocumentHidden: () => boolean,
|};

export const SPINE_FIT_MARGIN = 0.1;
export const SPINE_BOUNDS_SAMPLES = 10;
export const SPINE_MIN_ZOOM = 0.1;
export const SPINE_MAX_ZOOM = 20;
export const SPINE_UI_TICK_INTERVAL_MS = 50;
export const SPINE_SPEED_OPTIONS: Array<number> = [0.25, 0.5, 1, 2];

const SEEK_END_EPSILON = 1e-4;
const MAX_FRAME_SECONDS = 0.1;

/**
 * Destroy options that leave shared textures untouched.
 * Atlas page textures sit in PixiResourcesLoader / PIXI.Assets and may be
 * actively rendered by open SceneEditors.
 */
export const SPINE_DESTROY_OPTIONS: {|
  children: boolean,
  texture: boolean,
  baseTexture: boolean,
|} = {
  children: true,
  texture: false,
  baseTexture: false,
};

const isUsableRect = (
  rect: ?{
    +x: number,
    +y: number,
    +width: number,
    +height: number,
    ...
  }
): boolean =>
  !!rect &&
  Number.isFinite(rect.x) &&
  Number.isFinite(rect.y) &&
  Number.isFinite(rect.width) &&
  Number.isFinite(rect.height) &&
  rect.width > 0 &&
  rect.height > 0;

export const unionPreviewRects = (
  rects: $ReadOnlyArray<?{
    +x: number,
    +y: number,
    +width: number,
    +height: number,
    ...
  }>
): ?PreviewRect => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const rect of rects) {
    if (!rect || !isUsableRect(rect)) {
      continue;
    }
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }

  if (minX === Infinity) {
    return null;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
};

export const computeSpineFit = (
  bounds: ?PreviewRect,
  width: number,
  height: number,
  margin: number = SPINE_FIT_MARGIN
): PreviewViewTransform => {
  if (!bounds || width <= 0 || height <= 0) {
    return { scale: 1, x: width / 2, y: height / 2 };
  }
  const padding = 1 + 2 * margin;
  const scale = Math.min(
    width / (bounds.width * padding),
    height / (bounds.height * padding)
  );
  return {
    scale,
    x: width / 2 - (bounds.x + bounds.width / 2) * scale,
    y: height / 2 - (bounds.y + bounds.height / 2) * scale,
  };
};

export const zoomPreviewViewTransform = (
  view: PreviewViewTransform,
  factor: number,
  at: {| x: number, y: number |},
  fittedScale: number
): PreviewViewTransform => {
  const base = fittedScale > 0 ? fittedScale : 1;
  const scale = Math.min(
    base * SPINE_MAX_ZOOM,
    Math.max(base * SPINE_MIN_ZOOM, view.scale * factor)
  );
  const ratio = scale / view.scale;
  return {
    scale,
    x: at.x - (at.x - view.x) * ratio,
    y: at.y - (at.y - view.y) * ratio,
  };
};

const skinHasAttachments = (skin: ?SpineSkinLike): boolean => {
  if (!skin || typeof skin.getAttachments !== 'function') {
    return true;
  }
  try {
    return skin.getAttachments().length > 0;
  } catch (error) {
    return true;
  }
};

/**
 * Selects the initial skin to display. Prefers `defaultSkin` unless multiple
 * skins exist and `defaultSkin` is an empty placeholder (common when all art
 * lives inside named skins), in which case the first skin with attachments is
 * chosen so the skeleton is immediately visible.
 */
export const selectInitialSpineSkin = (
  skins: $ReadOnlyArray<SpineSkinLike>,
  defaultSkin: ?SpineSkinLike
): ?string => {
  if (skins.length === 0) {
    return defaultSkin ? defaultSkin.name : null;
  }
  if (skins.length === 1) {
    return defaultSkin ? defaultSkin.name : skins[0].name;
  }
  if (defaultSkin && skinHasAttachments(defaultSkin)) {
    return defaultSkin.name;
  }
  const firstPopulatedSkin = skins.find(skin => skinHasAttachments(skin));
  if (firstPopulatedSkin) {
    return firstPopulatedSkin.name;
  }
  return defaultSkin ? defaultSkin.name : skins[0].name;
};

export const formatSpineTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.00s';
  return `${seconds.toFixed(2)}s`;
};

export const isSpinePlaybackShortcut = ({
  key,
  target,
  defaultPrevented,
  repeat,
}: {|
  key: string,
  target: ?EventTarget,
  defaultPrevented: boolean,
  repeat: boolean,
|}): boolean => {
  if (defaultPrevented || repeat) return false;
  if (key !== ' ' && key !== 'Spacebar') return false;
  if (target && target instanceof HTMLElement) {
    const tagName = target.tagName;
    if (
      tagName === 'INPUT' ||
      tagName === 'SELECT' ||
      tagName === 'TEXTAREA' ||
      tagName === 'BUTTON' ||
      target.getAttribute('role') === 'slider' ||
      target.isContentEditable
    ) {
      return false;
    }
  }
  return true;
};

const extractErrorMessage = (error: mixed): ?string => {
  if (error == null) return null;
  if (error instanceof Error) {
    return error.message || String(error);
  }
  const text = String(error);
  return text.length > 0 ? text : null;
};

const safeDestroySpine = (spine: SpineLike) => {
  try {
    spine.destroy({ ...SPINE_DESTROY_OPTIONS });
  } catch (error) {
    // Ignore errors when cleaning up an incomplete Spine instance.
  }
};

const extractSpineAnimationFacts = (data: {
  +animations: $ReadOnlyArray<{ +name: string, +duration: number, ... }>,
  ...
}): Array<SpineAnimationFact> =>
  data.animations.map(animation => ({
    name: animation.name,
    duration: animation.duration,
  }));

export const createSpinePreviewSession = <TSource>({
  env,
  spine,
  renderer,
  root,
  width: initialWidth,
  height: initialHeight,
}: {|
  env: SpinePreviewEnvironment<TSource>,
  spine: SpineLike,
  renderer: RendererLike,
  root: ContainerLike,
  width: number,
  height: number,
|}): SpinePreviewController => {
  const data = spine.skeleton.data;
  const animations = extractSpineAnimationFacts(data);

  let width = initialWidth;
  let height = initialHeight;
  let animation: ?string = null;
  let duration = 0;
  let entry: ?SpineTrackEntryLike = null;
  let skin: ?string = selectInitialSpineSkin(data.skins, data.defaultSkin);
  let playing = false;
  let loop = true;
  let speed = 1;
  let surfaceVisible = true;
  let view: PreviewViewTransform = { scale: 1, x: width / 2, y: height / 2 };
  let fitted: PreviewViewTransform = view;
  let isFitted = true;
  let animationBounds: ?PreviewRect = null;
  let frameHandle: ?AnimationFrameID = null;
  let lastFrameAt: ?number = null;
  let lastUiEmitAt: ?number = null;
  let disposed = false;
  const listeners: Set<(tick: SpinePreviewTick) => void> = new Set();

  // Drive updates strictly through our own rAF loop so nothing in the shared
  // PIXI ticker mutates this instance behind our back.
  spine.autoUpdate = false;
  root.addChild(spine);
  if (skin) {
    spine.skeleton.setSkinByName(skin);
    spine.skeleton.setSlotsToSetupPose();
  }
  spine.update(0);
  let setupBounds = spine.getLocalBounds();

  const getAnimationTime = (): number => {
    if (!entry || duration <= 0) {
      return 0;
    }
    return loop
      ? entry.trackTime % duration
      : Math.min(entry.trackTime, duration);
  };

  const getTick = (): SpinePreviewTick => ({
    animation,
    skin,
    time: getAnimationTime(),
    duration,
    playing,
    loop,
    speed,
  });

  const emitNow = (nowMs?: number) => {
    if (nowMs !== undefined) {
      lastUiEmitAt = nowMs;
    } else {
      lastUiEmitAt = null;
    }
    const tick = getTick();
    listeners.forEach(listener => listener(tick));
  };

  const applyView = () => {
    root.scale.set(view.scale, view.scale);
    root.position.set(view.x, view.y);
  };

  const render = () => {
    if (!surfaceVisible) return;
    applyView();
    renderer.render(root);
  };

  const sampleAnimationBounds = (): ?PreviewRect => {
    const currentEntry = entry;
    if (!currentEntry || duration <= 0) {
      return unionPreviewRects([setupBounds, spine.getLocalBounds()]);
    }
    const restoreTime = currentEntry.trackTime;
    const samples = [setupBounds];
    for (let index = 0; index < SPINE_BOUNDS_SAMPLES; index++) {
      currentEntry.trackTime = (duration * index) / (SPINE_BOUNDS_SAMPLES - 1);
      spine.update(0);
      samples.push(spine.getLocalBounds());
    }
    currentEntry.trackTime = restoreTime;
    spine.update(0);
    return unionPreviewRects(samples);
  };

  const fit = () => {
    fitted = computeSpineFit(animationBounds, width, height);
    view = fitted;
    isFitted = true;
  };

  const cancelScheduledFrame = () => {
    if (frameHandle != null) {
      env.cancelFrame(frameHandle);
      frameHandle = null;
    }
    lastFrameAt = null;
  };

  let schedule: () => void = () => {};

  const tickFrame = (now: number) => {
    frameHandle = null;
    if (disposed || !playing || !surfaceVisible) {
      lastFrameAt = null;
      return;
    }
    if (env.isDocumentHidden()) {
      lastFrameAt = null;
      schedule();
      return;
    }
    const seconds =
      lastFrameAt == null
        ? 0
        : Math.min(MAX_FRAME_SECONDS, Math.max(0, (now - lastFrameAt) / 1000));
    lastFrameAt = now;
    const currentEntry = entry;
    if (currentEntry) {
      spine.update(seconds * speed);
      if (!loop && currentEntry.trackTime >= duration) {
        currentEntry.trackTime = duration;
        spine.update(0);
        playing = false;
      }
      render();
      if (
        !playing ||
        lastUiEmitAt == null ||
        now - lastUiEmitAt >= SPINE_UI_TICK_INTERVAL_MS
      ) {
        emitNow(now);
      }
    }
    schedule();
  };

  schedule = () => {
    if (!disposed && playing && surfaceVisible && frameHandle == null) {
      frameHandle = env.requestFrame(tickFrame);
    }
  };

  const controller: SpinePreviewController = {
    setAnimation(name: string) {
      if (disposed) return;
      const targetAnimation = animations.find(item => item.name === name);
      if (!targetAnimation) return;

      const nextEntry = spine.state.setAnimation(0, name, loop);
      nextEntry.trackTime = 0;
      entry = nextEntry;
      animation = name;
      duration = targetAnimation.duration;
      spine.update(0);
      animationBounds = sampleAnimationBounds();
      fit();
      playing = true;
      lastFrameAt = null;
      emitNow();
      render();
      schedule();
    },
    setSkin(name: string) {
      if (disposed) return;
      // Preserve entry.trackTime so switching skins continues smoothly at the
      // current pose.
      spine.skeleton.setSkinByName(name);
      spine.skeleton.setSlotsToSetupPose();
      spine.update(0);
      setupBounds = spine.getLocalBounds();
      skin = name;
      animationBounds = sampleAnimationBounds();
      if (isFitted) {
        fit();
      }
      emitNow();
      render();
    },
    play() {
      if (disposed) return;
      if (entry && !loop && entry.trackTime >= duration) {
        entry.trackTime = 0;
        spine.update(0);
      }
      playing = entry != null;
      lastFrameAt = null;
      emitNow();
      render();
      schedule();
    },
    pause() {
      if (disposed) return;
      playing = false;
      cancelScheduledFrame();
      emitNow();
      render();
    },
    setLoop(nextLoop: boolean) {
      if (disposed) return;
      if (entry) {
        if (!nextLoop && duration > 0) {
          entry.trackTime = entry.trackTime % duration;
        }
        entry.loop = nextLoop;
      }
      loop = nextLoop;
      emitNow();
    },
    setSpeed(nextSpeed: number) {
      if (disposed || !(nextSpeed > 0)) return;
      speed = nextSpeed;
      emitNow();
    },
    seek(seconds: number) {
      const currentEntry = entry;
      if (disposed || !currentEntry) return;
      const end = loop ? Math.max(0, duration - SEEK_END_EPSILON) : duration;
      currentEntry.trackTime = Math.min(Math.max(0, seconds), end);
      spine.update(0);
      emitNow();
      render();
    },
    fit() {
      if (disposed) return;
      fit();
      render();
    },
    zoomBy(factor: number, at?: {| x: number, y: number |}) {
      if (disposed || !(factor > 0)) return;
      view = zoomPreviewViewTransform(
        view,
        factor,
        at || { x: width / 2, y: height / 2 },
        fitted.scale
      );
      isFitted = false;
      render();
    },
    panBy(dx: number, dy: number) {
      if (disposed) return;
      view = {
        scale: view.scale,
        x: view.x + dx,
        y: view.y + dy,
      };
      isFitted = false;
      render();
    },
    resize(nextWidth: number, nextHeight: number) {
      if (disposed || nextWidth <= 0 || nextHeight <= 0) return;
      width = nextWidth;
      height = nextHeight;
      renderer.resize(width, height);
      if (isFitted) {
        fit();
      }
      render();
    },
    setSurfaceVisible(visible: boolean) {
      if (disposed || surfaceVisible === visible) return;
      surfaceVisible = visible;
      if (!visible) {
        cancelScheduledFrame();
        return;
      }
      lastFrameAt = null;
      render();
      schedule();
    },
    getTick,
    subscribe(listener: (tick: SpinePreviewTick) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      cancelScheduledFrame();
      root.removeChild(spine);
      spine.destroy({ ...SPINE_DESTROY_OPTIONS });
      root.destroy();
      renderer.destroy(true);
    },
  };

  const firstAnimation = animations[0] ? animations[0].name : null;
  if (firstAnimation) {
    controller.setAnimation(firstAnimation);
  } else {
    animationBounds = sampleAnimationBounds();
    fit();
    render();
  }

  return controller;
};

export const mountSpinePreviewWith = async <TSource>({
  env,
  canvasHost,
  source,
  spineResourceName,
  isCancelled,
}: {|
  env: SpinePreviewEnvironment<TSource>,
  canvasHost: HTMLElement,
  source: TSource,
  spineResourceName: string,
  isCancelled?: () => boolean,
|}): Promise<SpinePreviewMountResult> => {
  const checkCancelled = () => (isCancelled ? isCancelled() : false);

  let data: SpineDataResultLike;
  try {
    data = await env.getSpineData(source, spineResourceName);
  } catch (error) {
    if (checkCancelled()) return { status: 'cancelled' };
    return {
      status: 'failed',
      loadingErrorReason: 'spine-resource-loading-error',
      errorDetail: extractErrorMessage(error),
    };
  }

  if (checkCancelled()) {
    return { status: 'cancelled' };
  }

  if (!data.aliases) {
    return {
      status: 'failed',
      loadingErrorReason: data.loadingErrorReason || null,
      errorDetail: extractErrorMessage(data.loadingError),
    };
  }

  let spine: ?SpineLike = null;
  try {
    spine = await env.createSpine(source, spineResourceName);
  } catch (error) {
    if (checkCancelled()) return { status: 'cancelled' };
    return {
      status: 'failed',
      loadingErrorReason: 'spine-instantiation-error',
      errorDetail: extractErrorMessage(error),
    };
  }

  if (checkCancelled()) {
    if (spine) safeDestroySpine(spine);
    return { status: 'cancelled' };
  }

  if (!spine) {
    return {
      status: 'failed',
      loadingErrorReason: 'spine-instantiation-error',
      errorDetail: null,
    };
  }

  const width = Math.max(1, canvasHost.clientWidth || 0);
  const height = Math.max(1, canvasHost.clientHeight || 0);
  let renderer: RendererLike;
  try {
    renderer = env.createRenderer(width, height);
  } catch (error) {
    safeDestroySpine(spine);
    return {
      status: 'failed',
      loadingErrorReason: 'renderer-creation-error',
      errorDetail: extractErrorMessage(error),
    };
  }

  const skeletonData = spine.skeleton.data;
  const facts: SpinePreviewFacts = {
    version: skeletonData.version || null,
    animations: extractSpineAnimationFacts(skeletonData),
    skins: skeletonData.skins.map(skinItem => skinItem.name),
    defaultSkin: skeletonData.defaultSkin
      ? skeletonData.defaultSkin.name
      : null,
  };

  try {
    canvasHost.appendChild((renderer.view: any));
    const controller = createSpinePreviewSession({
      env,
      spine,
      renderer,
      root: env.createContainer(),
      width,
      height,
    });
    return {
      status: 'ready',
      facts,
      controller,
    };
  } catch (error) {
    safeDestroySpine(spine);
    try {
      renderer.destroy(true);
    } catch (destroyError) {
      // Ignore cleanup errors.
    }
    return {
      status: 'failed',
      loadingErrorReason: 'renderer-creation-error',
      errorDetail: extractErrorMessage(error),
    };
  }
};
