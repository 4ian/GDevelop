/**
 * @flow
 * @jest-environment jsdom
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { I18nProvider } from '@lingui/react';
import { createMuiTheme, ThemeProvider } from '@material-ui/core/styles';
import PixiResourcesLoader from '../../ObjectsRendering/PixiResourcesLoader';
import { triggerOnResourceExternallyChanged } from '../../MainFrame/ResourcesWatcher';
import SpinePreview, { getRelatedSpineResourceNames } from './SpinePreview';
import {
  computeSpineFit,
  createSpinePreviewSession,
  mountSpinePreviewWith,
  selectInitialSpineSkin,
  SPINE_DESTROY_OPTIONS,
  unionPreviewRects,
  zoomPreviewViewTransform,
  type ContainerLike,
  type RendererLike,
  type SpineLike,
  type SpinePreviewEnvironment,
  type SpineSkinLike,
  type SpineTrackEntryLike,
} from './SpinePreviewCore';

jest.mock('pixi.js-legacy', () => ({
  autoDetectRenderer: jest.fn(),
  Container: jest.fn(),
}));

jest.mock('../../MainFrame/ResourcesWatcher', () => {
  const callbacks: { [string]: Function } = {};
  let nextId = 1;
  return {
    registerOnResourceExternallyChangedCallback: (cb: Function) => {
      const id = String(nextId++);
      callbacks[id] = cb;
      return id;
    },
    unregisterOnResourceExternallyChangedCallback: (id: ?string) => {
      if (id) delete callbacks[id];
    },
    triggerOnResourceExternallyChanged: (info: {| identifier: string |}) => {
      Object.keys(callbacks).forEach(id => callbacks[id](info));
    },
  };
});

jest.mock('../../ObjectsRendering/PixiResourcesLoader', () => ({
  __esModule: true,
  default: {
    getSpineData: jest.fn(),
    createSpine: jest.fn(),
    reloadResource: jest.fn(() => Promise.resolve()),
  },
  readEmbeddedResourcesMapping: (resource: gdResource) => {
    try {
      const metadata = JSON.parse(resource.getMetadata());
      if (
        !metadata.embeddedResourcesMapping ||
        typeof metadata.embeddedResourcesMapping !== 'object'
      ) {
        return null;
      }
      return metadata.embeddedResourcesMapping;
    } catch (error) {
      return null;
    }
  },
}));

const gd: libGDevelop = global.gd;

type FakeHarnessOptions = {|
  version?: ?string,
  animations?: Array<{| name: string, duration: number |}>,
  skins?: Array<{| name: string, attachmentCount?: number |}>,
  defaultSkinName?: ?string,
  boundsAtTime?: (
    time: number,
    skin: ?string
  ) => {|
    x: number,
    y: number,
    width: number,
    height: number,
  |},
|};

const createFakeHarness = (options?: FakeHarnessOptions) => {
  const version =
    options && options.version !== undefined ? options.version : '4.2.22';
  const animations = (options && options.animations) || [
    { name: 'idle', duration: 1.5 },
    { name: 'win', duration: 2.0 },
  ];
  const skinConfigs = (options && options.skins) || [
    { name: 'default', attachmentCount: 3 },
    { name: 'gold', attachmentCount: 3 },
  ];
  const skins: Array<SpineSkinLike> = skinConfigs.map(cfg => ({
    name: cfg.name,
    getAttachments: () =>
      new Array<mixed>(
        cfg.attachmentCount == null ? 1 : cfg.attachmentCount
      ).fill({}),
  }));
  const defaultSkinName =
    options && options.defaultSkinName !== undefined
      ? options.defaultSkinName
      : 'default';
  const defaultSkin = skins.find(skin => skin.name === defaultSkinName) || null;

  let activeSkin: ?string = defaultSkin ? defaultSkin.name : null;
  let activeEntry: ?SpineTrackEntryLike = null;
  const setAnimationCalls: Array<{|
    trackIndex: number,
    name: string,
    loop: boolean,
  |}> = [];
  const setSkinCalls: Array<string> = [];
  const destroySpineCalls: Array<any> = [];
  const destroyRendererCalls: Array<boolean> = [];
  let slotsResetCount = 0;
  let renderCount = 0;
  let hidden = false;

  const frameCallbacks = new Map<number, (now: number) => void>();
  let nextFrameId = 1;

  const spine: SpineLike = {
    autoUpdate: true,
    skeleton: {
      data: {
        version,
        width: 400,
        height: 600,
        animations,
        skins,
        defaultSkin,
      },
      setSkinByName: (name: string) => {
        activeSkin = name;
        setSkinCalls.push(name);
      },
      setSlotsToSetupPose: () => {
        slotsResetCount++;
      },
    },
    state: {
      setAnimation: (trackIndex: number, name: string, loop: boolean) => {
        setAnimationCalls.push({ trackIndex, name, loop });
        const entry: SpineTrackEntryLike = {
          trackTime: 0,
          loop,
        };
        activeEntry = entry;
        return entry;
      },
    },
    update: (deltaSeconds: number) => {
      if (activeEntry) {
        activeEntry.trackTime += deltaSeconds;
      }
    },
    getLocalBounds: () => {
      if (options && options.boundsAtTime) {
        return options.boundsAtTime(
          activeEntry ? activeEntry.trackTime : 0,
          activeSkin
        );
      }
      return { x: -100, y: -200, width: 200, height: 400 };
    },
    destroy: destroyOptions => {
      destroySpineCalls.push(destroyOptions);
    },
  };

  let rootScale = { x: 1, y: 1 };
  let rootPosition = { x: 0, y: 0 };
  let rootDestroyed = false;

  const createContainer = (): ContainerLike => ({
    scale: {
      set: (x: number, y?: number) => {
        rootScale = { x, y: y == null ? x : y };
      },
    },
    position: {
      set: (x: number, y: number) => {
        rootPosition = { x, y };
      },
    },
    addChild: child => child,
    removeChild: child => child,
    destroy: () => {
      rootDestroyed = true;
    },
  });

  const canvasElement = document.createElement('canvas');
  let rendererSize = { width: 0, height: 0 };
  const renderer: RendererLike = {
    view: canvasElement,
    resize: (width: number, height: number) => {
      rendererSize = { width, height };
    },
    render: () => {
      renderCount++;
    },
    destroy: (removeView: boolean) => {
      destroyRendererCalls.push(removeView);
      if (removeView && canvasElement.parentNode) {
        canvasElement.parentNode.removeChild(canvasElement);
      }
    },
  };

  const env: SpinePreviewEnvironment<any> = {
    getSpineData: async () => ({
      aliases: { skeletonAlias: 'hero.json', atlasAlias: 'hero.atlas' },
      loadingError: null,
      loadingErrorReason: null,
    }),
    createSpine: async () => spine,
    createRenderer: (width: number, height: number) => {
      rendererSize = { width, height };
      return renderer;
    },
    createContainer,
    requestFrame: callback => {
      const id = nextFrameId++;
      frameCallbacks.set(id, callback);
      return (id: any);
    },
    cancelFrame: handle => {
      frameCallbacks.delete((handle: any));
    },
    isDocumentHidden: () => hidden,
  };

  const stepFrame = (nowMs: number) => {
    const entries = Array.from(frameCallbacks.entries());
    frameCallbacks.clear();
    entries.forEach(([, cb]) => cb(nowMs));
  };

  return {
    env,
    spine,
    renderer,
    canvasElement,
    stepFrame,
    setDocumentHidden: (value: boolean) => {
      hidden = value;
    },
    getRootScale: () => rootScale,
    getRootPosition: () => rootPosition,
    isRootDestroyed: () => rootDestroyed,
    getRendererSize: () => rendererSize,
    getRenderCount: () => renderCount,
    getSetAnimationCalls: () => setAnimationCalls,
    getSetSkinCalls: () => setSkinCalls,
    getSlotsResetCount: () => slotsResetCount,
    getDestroySpineCalls: () => destroySpineCalls,
    getDestroyRendererCalls: () => destroyRendererCalls,
    getPendingFrameCount: () => frameCallbacks.size,
  };
};

describe('SpinePreviewCore', () => {
  it('computes union bounds across animation samples and fits with margin', () => {
    const harness = createFakeHarness({
      boundsAtTime: time => ({
        // Expands horizontally as animation progresses (e.g. celebratory burst).
        x: -50 - time * 100,
        y: -100,
        width: 100 + time * 200,
        height: 200,
      }),
    });

    const controller = createSpinePreviewSession({
      env: harness.env,
      spine: harness.spine,
      renderer: harness.renderer,
      root: harness.env.createContainer(),
      width: 800,
      height: 600,
    });

    // At t = 1.5s, bounds reach width = 400 (x: -200..200), height = 200.
    // With 10% margin per side (1.2x), scale = min(800 / (400 * 1.2), 600 / (200 * 1.2)) = 800 / 480.
    expect(harness.getRootScale().x).toBeCloseTo(800 / 480, 4);
    expect(harness.getRootPosition().x).toBeCloseTo(400, 4);
    expect(harness.getRootPosition().y).toBeCloseTo(300, 4);

    controller.dispose();
  });

  it('selects the first populated skin when default skin has zero attachments', () => {
    const chosen = selectInitialSpineSkin(
      [
        { name: 'default', getAttachments: () => [] },
        { name: 'bronze', getAttachments: () => [{}] },
        { name: 'gold', getAttachments: () => [{}] },
      ],
      { name: 'default', getAttachments: () => [] }
    );
    expect(chosen).toBe('bronze');

    const chosenWithPopulatedDefault = selectInitialSpineSkin(
      [
        { name: 'default', getAttachments: () => [{}] },
        { name: 'gold', getAttachments: () => [{}] },
      ],
      { name: 'default', getAttachments: () => [{}] }
    );
    expect(chosenWithPopulatedDefault).toBe('default');
  });

  it('switches animations from 0, preserves animation time when switching skins, and handles non-looping playback', () => {
    const harness = createFakeHarness();
    const controller = createSpinePreviewSession({
      env: harness.env,
      spine: harness.spine,
      renderer: harness.renderer,
      root: harness.env.createContainer(),
      width: 400,
      height: 300,
    });

    expect(harness.spine.autoUpdate).toBe(false);
    expect(controller.getTick()).toMatchObject({
      animation: 'idle',
      skin: 'default',
      time: 0,
      duration: 1.5,
      playing: true,
      loop: true,
      speed: 1,
    });

    // Advance two frames (0ms establishes baseline, 600ms advances 0.1s due to MAX_FRAME_SECONDS clamp).
    harness.stepFrame(1000);
    harness.stepFrame(1080);
    expect(controller.getTick().time).toBeCloseTo(0.08, 4);

    // Switching skin keeps current animation position and resets slots to setup pose.
    const slotsBefore = harness.getSlotsResetCount();
    controller.setSkin('gold');
    expect(controller.getTick().skin).toBe('gold');
    expect(controller.getTick().time).toBeCloseTo(0.08, 4);
    expect(harness.getSlotsResetCount()).toBe(slotsBefore + 1);

    // Switching animation restarts from 0.
    controller.setAnimation('win');
    expect(controller.getTick()).toMatchObject({
      animation: 'win',
      duration: 2.0,
      time: 0,
      playing: true,
    });

    // Disable loop, seek near the end, and advance past duration -> holds last frame, pauses, and stops rAF.
    controller.setLoop(false);
    controller.seek(1.95);
    harness.stepFrame(2000);
    harness.stepFrame(2080);
    expect(controller.getTick().playing).toBe(false);
    expect(controller.getTick().time).toBeCloseTo(2.0, 4);
    expect(harness.getPendingFrameCount()).toBe(0);

    // Pressing play after non-looping completion restarts from 0 and schedules rAF again.
    controller.play();
    expect(controller.getTick().playing).toBe(true);
    expect(controller.getTick().time).toBe(0);
    expect(harness.getPendingFrameCount()).toBe(1);

    // Pausing cancels rAF immediately so idle preview consumes zero CPU.
    controller.pause();
    expect(harness.getPendingFrameCount()).toBe(0);
    controller.play();
    expect(harness.getPendingFrameCount()).toBe(1);

    // Hiding the surface (e.g. inactive tab) stops rAF and rendering; showing resumes.
    controller.setSurfaceVisible(false);
    expect(harness.getPendingFrameCount()).toBe(0);
    const rendersWhileHidden = harness.getRenderCount();
    controller.zoomBy(1.2);
    expect(harness.getRenderCount()).toBe(rendersWhileHidden);
    controller.setSurfaceVisible(true);
    expect(harness.getRenderCount()).toBe(rendersWhileHidden + 1);
    expect(harness.getPendingFrameCount()).toBe(1);

    // UI tick subscribers are throttled while WebGL renders on every rAF tick.
    const emittedTimes: Array<number> = [];
    const unsubscribe = controller.subscribe(tick => {
      emittedTimes.push(tick.time);
    });
    const rendersBeforeBurst = harness.getRenderCount();
    harness.stepFrame(3000); // baseline frame (emits at t=3000ms)
    harness.stepFrame(3016); // +16ms -> renders, UI throttled
    harness.stepFrame(3032); // +32ms -> renders, UI throttled
    harness.stepFrame(3055); // +55ms >= 50ms -> renders AND emits UI tick
    expect(harness.getRenderCount() - rendersBeforeBurst).toBe(4);
    expect(emittedTimes.length).toBe(2);
    unsubscribe();

    // Disposing cancels rAF and destroys Spine WITHOUT destroying shared textures.
    controller.dispose();
    expect(harness.getPendingFrameCount()).toBe(0);
    expect(harness.getDestroySpineCalls()).toEqual([SPINE_DESTROY_OPTIONS]);
    expect(harness.getDestroyRendererCalls()).toEqual([true]);
    expect(harness.isRootDestroyed()).toBe(true);
  });

  it('cleans up without leaking if cancelled while createSpine is in flight', async () => {
    let resolveSpine: any = null;
    const harness = createFakeHarness();
    const delayedEnv: SpinePreviewEnvironment<any> = {
      ...harness.env,
      createSpine: () =>
        new Promise(resolve => {
          resolveSpine = resolve;
        }),
    };

    let cancelled = false;
    const host = document.createElement('div');
    const mountPromise = mountSpinePreviewWith({
      env: delayedEnv,
      canvasHost: host,
      source: null,
      spineResourceName: 'hero.json',
      isCancelled: () => cancelled,
    });

    await Promise.resolve();
    cancelled = true;
    if (resolveSpine) resolveSpine(harness.spine);

    const result = await mountPromise;
    expect(result.status).toBe('cancelled');
    expect(harness.getDestroySpineCalls()).toEqual([SPINE_DESTROY_OPTIONS]);
    expect(host.childNodes.length).toBe(0);
  });

  it('computes rect unions and clamped zoom transforms', () => {
    expect(
      unionPreviewRects([null, { x: 0, y: 0, width: 0, height: 10 }])
    ).toBe(null);
    expect(
      unionPreviewRects([
        { x: -10, y: -20, width: 30, height: 40 },
        { x: 0, y: 10, width: 50, height: 30 },
      ])
    ).toEqual({ x: -10, y: -20, width: 60, height: 60 });

    const fit = computeSpineFit(
      { x: 0, y: 0, width: 100, height: 100 },
      240,
      240
    );
    expect(fit.scale).toBeCloseTo(2, 4);

    const zoomed = zoomPreviewViewTransform(
      fit,
      1000,
      { x: 120, y: 120 },
      fit.scale
    );
    expect(zoomed.scale).toBeCloseTo(fit.scale * 20, 4);
  });
});

describe('SpinePreview component', () => {
  let container: ?HTMLDivElement = null;
  let root: any = null;

  beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const newContainer = document.createElement('div');
    if (document.body) {
      document.body.appendChild(newContainer);
    }
    container = newContainer;
    root = createRoot(newContainer);
  });

  afterEach(() => {
    const currentContainer = container;
    const currentRoot = root;
    if (currentRoot) {
      act(() => {
        currentRoot.unmount();
      });
      root = null;
    }
    if (currentContainer) {
      currentContainer.remove();
      container = null;
    }
  });

  it('collects related spine, atlas, and texture resource names for external reload detection', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const resourcesManager = project.getResourcesManager();

    const imageResource = new gd.ImageResource();
    imageResource.setName('hero_page1.png');
    imageResource.setFile('assets/hero_page1.png');
    resourcesManager.addResource(imageResource);
    imageResource.delete();

    const atlasResource = new gd.AtlasResource();
    atlasResource.setName('hero.atlas');
    atlasResource.setFile('assets/hero.atlas');
    atlasResource.setMetadata(
      JSON.stringify({
        embeddedResourcesMapping: {
          'hero_page1.png': 'hero_page1.png',
        },
      })
    );
    resourcesManager.addResource(atlasResource);
    atlasResource.delete();

    const spineResource = new gd.SpineResource();
    spineResource.setName('hero.json');
    spineResource.setFile('assets/hero.json');
    spineResource.setMetadata(
      JSON.stringify({
        embeddedResourcesMapping: {
          'hero.atlas': 'hero.atlas',
        },
      })
    );
    resourcesManager.addResource(spineResource);
    spineResource.delete();

    const related = getRelatedSpineResourceNames(project, 'hero.json');
    expect(Array.from(related).sort()).toEqual([
      'hero.atlas',
      'hero.json',
      'hero_page1.png',
    ]);

    project.delete();
  });

  it('renders animation, skin, speed, and playback controls and disposes cleanly on unmount', async () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const harness = createFakeHarness({
      version: '3.8.99',
    });

    if (!container) throw new Error('Missing test container.');
    const rootContainer = container;

    await act(async () => {
      root.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          <ThemeProvider theme={createMuiTheme()}>
            <SpinePreview
              project={project}
              resourceName="hero.json"
              environment={harness.env}
            />
          </ThemeProvider>
        </I18nProvider>
      );
    });

    const animationSelect: any = rootContainer.querySelector(
      '#spine-preview-animation-select'
    );
    const skinSelect: any = rootContainer.querySelector(
      '#spine-preview-skin-select'
    );
    const speedSelect: any = rootContainer.querySelector(
      '#spine-preview-speed-select'
    );
    expect(animationSelect).not.toBeNull();
    expect(skinSelect).not.toBeNull();
    expect(speedSelect).not.toBeNull();
    expect(animationSelect.value).toBe('idle');
    expect(skinSelect.value).toBe('default');
    expect(speedSelect.value).toBe('1');

    // Non-4.2 Spine warning is shown.
    expect(rootContainer.textContent).toContain('3.8.99');

    // Toggle pause button.
    const pauseButton = rootContainer.querySelector('[aria-label="Pause"]');
    expect(pauseButton).not.toBeNull();
    act(() => {
      if (pauseButton) pauseButton.click();
    });
    expect(rootContainer.querySelector('[aria-label="Play"]')).not.toBeNull();

    // Unmount disposes renderer and spine without destroying shared textures.
    act(() => {
      root.unmount();
      root = null;
    });
    expect(harness.getDestroySpineCalls()).toEqual([SPINE_DESTROY_OPTIONS]);
    expect(harness.getDestroyRendererCalls()).toEqual([true]);

    project.delete();
  });

  it('displays an informative failure message when Spine data fails to load', async () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const harness = createFakeHarness();
    const failingEnv: SpinePreviewEnvironment<any> = {
      ...harness.env,
      getSpineData: async () => ({
        aliases: null,
        loadingError: new Error('Unexpected skeleton format'),
        loadingErrorReason: 'spine-resource-loading-error',
      }),
    };

    if (!container) throw new Error('Missing test container.');
    const rootContainer = container;

    await act(async () => {
      root.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          <ThemeProvider theme={createMuiTheme()}>
            <SpinePreview
              project={project}
              resourceName="broken.json"
              environment={failingEnv}
            />
          </ThemeProvider>
        </I18nProvider>
      );
    });

    expect(rootContainer.textContent).toContain(
      'Error while loading the Spine resource'
    );
    expect(rootContainer.textContent).toContain('Unexpected skeleton format');

    project.delete();
  });

  it('disposes the active session before reloading PixiResourcesLoader when a related file changes externally', async () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const resourcesManager = project.getResourcesManager();

    const imageResource = new gd.ImageResource();
    imageResource.setName('hero.png');
    imageResource.setFile('assets/hero.png');
    resourcesManager.addResource(imageResource);
    imageResource.delete();

    const atlasResource = new gd.AtlasResource();
    atlasResource.setName('hero.atlas');
    atlasResource.setFile('assets/hero.atlas');
    atlasResource.setMetadata(
      JSON.stringify({
        embeddedResourcesMapping: { 'hero.png': 'hero.png' },
      })
    );
    resourcesManager.addResource(atlasResource);
    atlasResource.delete();

    const spineResource = new gd.SpineResource();
    spineResource.setName('hero.json');
    spineResource.setFile('assets/hero.json');
    spineResource.setMetadata(
      JSON.stringify({
        embeddedResourcesMapping: { 'hero.atlas': 'hero.atlas' },
      })
    );
    resourcesManager.addResource(spineResource);
    spineResource.delete();

    const callOrder: Array<string> = [];
    const harness = createFakeHarness();
    const PIXI = require('pixi.js-legacy');
    PIXI.autoDetectRenderer.mockImplementation((opts: any) =>
      harness.env.createRenderer(opts.width, opts.height)
    );
    PIXI.Container.mockImplementation(() => harness.env.createContainer());
    (PixiResourcesLoader: any).getSpineData.mockImplementation(() =>
      harness.env.getSpineData(project, 'hero.json')
    );
    (PixiResourcesLoader: any).createSpine.mockImplementation(async () => {
      const baseSpine = await harness.env.createSpine(project, 'hero.json');
      if (!baseSpine) return null;
      return {
        ...baseSpine,
        destroy: opts => {
          callOrder.push('destroy-spine');
          baseSpine.destroy(opts);
        },
      };
    });
    (PixiResourcesLoader: any).reloadResource.mockImplementation(
      async (_proj, name) => {
        callOrder.push(`reload:${name}`);
      }
    );

    if (!container) throw new Error('Missing test container.');

    await act(async () => {
      root.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          <ThemeProvider theme={createMuiTheme()}>
            <SpinePreview project={project} resourceName="hero.json" />
          </ThemeProvider>
        </I18nProvider>
      );
    });

    await act(async () => {
      triggerOnResourceExternallyChanged({ identifier: 'assets/hero.png' });
    });

    expect(callOrder[0]).toBe('destroy-spine');
    expect(callOrder).toContain('reload:hero.png');

    project.delete();
  });
});
