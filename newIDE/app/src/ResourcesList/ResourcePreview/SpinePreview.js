// @flow
import * as React from 'react';
import { I18n } from '@lingui/react';
import { t, Trans } from '@lingui/macro';
import Measure from 'react-measure';
import * as PIXI from 'pixi.js-legacy';
import PixiResourcesLoader, {
  readEmbeddedResourcesMapping,
} from '../../ObjectsRendering/PixiResourcesLoader';
import {
  registerOnResourceExternallyChangedCallback,
  unregisterOnResourceExternallyChangedCallback,
} from '../../MainFrame/ResourcesWatcher';
import CheckeredBackground from '../CheckeredBackground';
import IconButton from '../../UI/IconButton';
import CompactSelectField from '../../UI/CompactSelectField';
import SelectOption from '../../UI/SelectOption';
import Slider from '../../UI/Slider';
import Text from '../../UI/Text';
import PlaceholderLoader from '../../UI/PlaceholderLoader';
import PlaceholderMessage from '../../UI/PlaceholderMessage';
import AlertMessage from '../../UI/AlertMessage';
import ZoomIn from '../../UI/CustomSvgIcons/ZoomIn';
import ZoomOut from '../../UI/CustomSvgIcons/ZoomOut';
import Maximize from '../../UI/CustomSvgIcons/Maximize';
import Play from '../../UI/CustomSvgIcons/Play';
import Pause from '../../UI/CustomSvgIcons/Pause';
import Refresh from '../../UI/CustomSvgIcons/Refresh';
import {
  getWheelStepZoomFactor,
  zoomInFactor,
  zoomOutFactor,
} from '../../Utils/ZoomUtils';
import {
  mountSpinePreviewWith,
  formatSpineTime,
  isSpinePlaybackShortcut,
  SPINE_SPEED_OPTIONS,
  type SpineLoadingErrorReason,
  type SpinePreviewController,
  type SpinePreviewEnvironment,
  type SpinePreviewFacts,
  type SpinePreviewTick,
} from './SpinePreviewCore';

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    flex: 1,
    minHeight: 200,
    width: '100%',
    outline: 'none',
  },
  toolbarRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    padding: '4px 8px',
    minHeight: 32,
  },
  animationSelectContainer: {
    flex: '1 1 130px',
    minWidth: 100,
  },
  skinSelectContainer: {
    flex: '1 1 100px',
    minWidth: 85,
  },
  viewButtonsContainer: {
    display: 'flex',
    alignItems: 'center',
    marginLeft: 'auto',
    flexShrink: 0,
  },
  versionWarningContainer: {
    padding: '0 8px 4px 8px',
  },
  stageContainer: {
    position: 'relative',
    flex: 1,
    minHeight: 120,
    width: '100%',
    overflow: 'hidden',
  },
  stageViewport: {
    position: 'relative',
    width: '100%',
    height: '100%',
    outline: 'none',
    touchAction: 'none',
  },
  canvasHost: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    lineHeight: 0,
    touchAction: 'none',
  },
  loaderContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  errorDetailContainer: {
    marginTop: 4,
  },
  transportRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    padding: '4px 8px',
  },
  scrubberContainer: {
    flex: '1 1 80px',
    minWidth: 70,
    display: 'flex',
    alignItems: 'center',
    padding: '0 6px',
  },
  speedSelectContainer: {
    width: 68,
    flexShrink: 0,
  },
};

export const getRelatedSpineResourceNames = (
  project: gdProject,
  spineResourceName: string
): Set<string> => {
  const relatedNames = new Set<string>([spineResourceName]);
  const resourcesManager = project.getResourcesManager();
  if (!resourcesManager.hasResource(spineResourceName)) {
    return relatedNames;
  }

  const spineResource = resourcesManager.getResource(spineResourceName);
  const spineMapping = readEmbeddedResourcesMapping(spineResource);
  if (!spineMapping) {
    return relatedNames;
  }

  Object.values(spineMapping).forEach(atlasResourceName => {
    if (typeof atlasResourceName !== 'string') return;
    relatedNames.add(atlasResourceName);
    if (!resourcesManager.hasResource(atlasResourceName)) return;

    const atlasResource = resourcesManager.getResource(atlasResourceName);
    const atlasMapping = readEmbeddedResourcesMapping(atlasResource);
    if (!atlasMapping) return;

    Object.values(atlasMapping).forEach(textureResourceName => {
      if (typeof textureResourceName === 'string') {
        relatedNames.add(textureResourceName);
      }
    });
  });

  return relatedNames;
};

const createDefaultSpinePreviewEnvironment = (): SpinePreviewEnvironment<gdProject> => ({
  getSpineData: (project, name) =>
    PixiResourcesLoader.getSpineData(project, name),
  createSpine: (project, name) =>
    PixiResourcesLoader.createSpine(project, name),
  createRenderer: (width, height) => {
    const renderer = PIXI.autoDetectRenderer({
      width,
      height,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution:
        (typeof window !== 'undefined' && window.devicePixelRatio) || 1,
    });
    // Disable PixiJS's global accessibility Tab handler so it does not hijack
    // keyboard navigation in the IDE.
    if (renderer.plugins && renderer.plugins.accessibility) {
      renderer.plugins.accessibility.destroy();
      delete renderer.plugins.accessibility;
    }
    return renderer;
  },
  createContainer: () => new PIXI.Container(),
  requestFrame: callback => window.requestAnimationFrame(callback),
  cancelFrame: handle => window.cancelAnimationFrame(handle),
  isDocumentHidden: () =>
    typeof document !== 'undefined' ? Boolean(document.hidden) : false,
});

const errorReasonIncludesDetail = (
  loadingErrorReason: ?SpineLoadingErrorReason
): boolean =>
  loadingErrorReason === 'spine-resource-loading-error' ||
  loadingErrorReason === 'atlas-resource-loading-error';

const renderFailureReason = (
  loadingErrorReason: ?SpineLoadingErrorReason,
  errorDetail: ?string
): React.Node => {
  switch (loadingErrorReason) {
    case 'invalid-spine-resource':
      return (
        <Trans>The selected resource is not a proper Spine resource.</Trans>
      );
    case 'missing-texture-atlas-name':
      return <Trans>Missing texture atlas name in the Spine file.</Trans>;
    case 'spine-resource-loading-error':
      return (
        <Trans>
          Error while loading the Spine resource (
          {errorDetail || 'Unknown error'}).
        </Trans>
      );
    case 'invalid-atlas-resource':
      return (
        <Trans>The Atlas embedded in the Spine fine can't be located.</Trans>
      );
    case 'missing-texture-resources':
      return <Trans>Missing texture for an atlas in the Spine file.</Trans>;
    case 'atlas-resource-loading-error':
      return (
        <Trans>
          Error while loading the Spine Texture Atlas resource (
          {errorDetail || 'Unknown error'}).
        </Trans>
      );
    case 'renderer-creation-error':
      return (
        <Trans>
          Unable to create a rendering surface for the Spine preview.
        </Trans>
      );
    case 'spine-instantiation-error':
    default:
      return <Trans>Unable to display the Spine preview.</Trans>;
  }
};

type PreviewPhaseState =
  | {| phase: 'loading' |}
  | {|
      phase: 'failed',
      loadingErrorReason: ?SpineLoadingErrorReason,
      errorDetail: ?string,
    |}
  | {|
      phase: 'ready',
      facts: SpinePreviewFacts,
      controller: SpinePreviewController,
      tick: SpinePreviewTick,
    |};

type Props = {|
  project: gdProject,
  resourceName: string,
  environment?: SpinePreviewEnvironment<gdProject>,
|};

const SpinePreview = ({
  project,
  resourceName,
  environment,
}: Props): React.Node => {
  const env = React.useMemo(
    () => environment || createDefaultSpinePreviewEnvironment(),
    [environment]
  );

  const [state, setState] = React.useState<PreviewPhaseState>({
    phase: 'loading',
  });
  const [reloadVersion, setReloadVersion] = React.useState<number>(0);
  const [isDragging, setIsDragging] = React.useState<boolean>(false);

  const containerRef = React.useRef<?HTMLDivElement>(null);
  const canvasHostRef = React.useRef<?HTMLDivElement>(null);
  const controllerRef = React.useRef<?SpinePreviewController>(null);
  const dragCoordsRef = React.useRef<?{| x: number, y: number |}>(null);
  const hasMeasuredPositiveSizeRef = React.useRef<boolean>(false);
  const latestSizeRef = React.useRef<{| width: number, height: number |}>({
    width: 0,
    height: 0,
  });

  // Mount and dispose the Spine session whenever the target resource or reload
  // counter changes.
  React.useEffect(
    () => {
      const canvasHost = canvasHostRef.current;
      if (!canvasHost) return;

      let cancelled = false;
      let unsubscribe: ?() => void = null;
      setState({ phase: 'loading' });

      (async () => {
        const result = await mountSpinePreviewWith({
          env,
          canvasHost,
          source: project,
          spineResourceName: resourceName,
          isCancelled: () => cancelled,
        });

        if (cancelled || result.status === 'cancelled') {
          if (result.status === 'ready') {
            result.controller.dispose();
          }
          return;
        }

        if (result.status === 'failed') {
          setState({
            phase: 'failed',
            loadingErrorReason: result.loadingErrorReason,
            errorDetail: result.errorDetail,
          });
          return;
        }

        const { controller, facts } = result;
        controllerRef.current = controller;

        // Apply latest measured size (or pause if the tab collapsed / hid) while
        // asynchronous Spine loading was in flight.
        const { width, height } = latestSizeRef.current;
        if (width > 0 && height > 0) {
          controller.setSurfaceVisible(true);
          controller.resize(width, height);
        } else if (hasMeasuredPositiveSizeRef.current) {
          controller.setSurfaceVisible(false);
        }

        unsubscribe = controller.subscribe(nextTick => {
          if (cancelled) return;
          setState(previousState =>
            previousState.phase === 'ready' &&
            previousState.controller === controller
              ? {
                  ...previousState,
                  tick: nextTick,
                }
              : previousState
          );
        });

        setState({
          phase: 'ready',
          facts,
          controller,
          tick: controller.getTick(),
        });
      })();

      return () => {
        cancelled = true;
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        if (controllerRef.current) {
          controllerRef.current.dispose();
          controllerRef.current = null;
        }
      };
    },
    [env, project, resourceName, reloadVersion]
  );

  // Reload cached Spine / Atlas / Texture data when underlying files change on
  // disk or in ResourcePropertiesEditor (even if no SceneEditor is open).
  React.useEffect(
    () => {
      if (environment) {
        // Custom environments (tests / stories) manage their own data source.
        return;
      }
      let isMounted = true;
      const callbackId = registerOnResourceExternallyChangedCallback(
        async (resourceInfo: {| identifier: string |}) => {
          if (!resourceInfo || !resourceInfo.identifier) return;
          const changedNames = project
            .getResourcesManager()
            .getResourceNamesWithFile(resourceInfo.identifier)
            .toJSArray();
          if (changedNames.length === 0) return;

          const relatedNames = getRelatedSpineResourceNames(
            project,
            resourceName
          );
          const matchingNames = changedNames.filter(name =>
            relatedNames.has(name)
          );
          if (matchingNames.length === 0) return;

          // Dispose our Spine renderer before unloading shared Pixi assets so
          // no frame renders against mid-reload textures.
          if (controllerRef.current) {
            controllerRef.current.dispose();
            controllerRef.current = null;
          }

          for (const matchingName of matchingNames) {
            await PixiResourcesLoader.reloadResource(project, matchingName);
          }

          if (isMounted) {
            setReloadVersion(version => version + 1);
          }
        }
      );

      return () => {
        isMounted = false;
        unregisterOnResourceExternallyChangedCallback(callbackId);
      };
    },
    [environment, project, resourceName]
  );

  const activeController = state.phase === 'ready' ? state.controller : null;

  // Non-passive wheel listener so zooming over the stage never scrolls parent
  // containers or triggers browser swipe navigation.
  React.useEffect(
    () => {
      const canvasHost = canvasHostRef.current;
      if (!activeController || !canvasHost) return;

      const handleWheel = (event: WheelEvent) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.deltaY === 0) return;
        const rect = canvasHost.getBoundingClientRect();
        activeController.zoomBy(getWheelStepZoomFactor(-event.deltaY), {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
      };

      canvasHost.addEventListener('wheel', handleWheel, { passive: false });
      return () => {
        canvasHost.removeEventListener('wheel', handleWheel);
      };
    },
    [activeController]
  );

  const handleTogglePlayback = React.useCallback(
    () => {
      if (!activeController) return;
      const currentTick = activeController.getTick();
      if (currentTick.playing) {
        activeController.pause();
      } else {
        activeController.play();
      }
    },
    [activeController]
  );

  const handleKeyDown = React.useCallback(
    (event: SyntheticKeyboardEvent<HTMLDivElement>) => {
      if (!activeController) return;
      if (
        isSpinePlaybackShortcut({
          key: event.key,
          target: event.target,
          defaultPrevented: event.isDefaultPrevented(),
          repeat: Boolean(event.nativeEvent && event.nativeEvent.repeat),
        })
      ) {
        event.preventDefault();
        handleTogglePlayback();
      }
    },
    [activeController, handleTogglePlayback]
  );

  const handlePointerDown = React.useCallback(
    (event: SyntheticPointerEvent<HTMLDivElement>) => {
      if (containerRef.current) {
        containerRef.current.focus();
      }
      if (!activeController || event.button !== 0) return;
      const targetElement: any = event.currentTarget;
      if (
        targetElement &&
        typeof targetElement.setPointerCapture === 'function'
      ) {
        try {
          targetElement.setPointerCapture(event.pointerId);
        } catch (error) {
          // Ignore pointer capture errors in synthetic test environments.
        }
      }
      dragCoordsRef.current = { x: event.clientX, y: event.clientY };
      setIsDragging(true);
    },
    [activeController]
  );

  const handlePointerMove = React.useCallback(
    (event: SyntheticPointerEvent<HTMLDivElement>) => {
      const previous = dragCoordsRef.current;
      if (!activeController || !previous) return;
      activeController.panBy(
        event.clientX - previous.x,
        event.clientY - previous.y
      );
      dragCoordsRef.current = { x: event.clientX, y: event.clientY };
    },
    [activeController]
  );

  const handlePointerEnd = React.useCallback(
    (event: SyntheticPointerEvent<HTMLDivElement>) => {
      dragCoordsRef.current = null;
      setIsDragging(false);
      const targetElement: any = event.currentTarget;
      if (
        targetElement &&
        typeof targetElement.hasPointerCapture === 'function' &&
        targetElement.hasPointerCapture(event.pointerId)
      ) {
        try {
          targetElement.releasePointerCapture(event.pointerId);
        } catch (error) {
          // Ignore pointer capture errors.
        }
      }
    },
    []
  );

  const readyFacts = state.phase === 'ready' ? state.facts : null;
  const readyTick = state.phase === 'ready' ? state.tick : null;
  const spineVersion = readyFacts ? readyFacts.version : null;
  const hasAnimations = !!readyFacts && readyFacts.animations.length > 0;
  const showSkinSelector = !!readyFacts && readyFacts.skins.length > 1;

  return (
    <I18n>
      {({ i18n }) => (
        <div
          ref={containerRef}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          style={styles.container}
          data-testid="spine-resource-preview"
        >
          <div style={styles.toolbarRow}>
            {readyFacts && activeController && hasAnimations && readyTick && (
              <div style={styles.animationSelectContainer}>
                <CompactSelectField
                  id="spine-preview-animation-select"
                  value={readyTick.animation || ''}
                  onChange={animationName => {
                    activeController.setAnimation(animationName);
                  }}
                >
                  {readyFacts.animations.map(animation => (
                    <SelectOption
                      key={animation.name}
                      value={animation.name}
                      label={`${animation.name} (${formatSpineTime(
                        animation.duration
                      )})`}
                      shouldNotTranslate
                    />
                  ))}
                </CompactSelectField>
              </div>
            )}
            {readyFacts && activeController && showSkinSelector && readyTick && (
              <div style={styles.skinSelectContainer}>
                <CompactSelectField
                  id="spine-preview-skin-select"
                  value={readyTick.skin || ''}
                  onChange={skinName => {
                    activeController.setSkin(skinName);
                  }}
                >
                  {readyFacts.skins.map(skinName => (
                    <SelectOption
                      key={skinName}
                      value={skinName}
                      label={skinName}
                      shouldNotTranslate
                    />
                  ))}
                </CompactSelectField>
              </div>
            )}
            <div style={styles.viewButtonsContainer}>
              <IconButton
                size="small"
                disabled={!activeController}
                onClick={() => {
                  if (activeController) activeController.zoomBy(zoomOutFactor);
                }}
                tooltip={t`Zoom out (you can also use mouse wheel)`}
                aria-label={i18n._(t`Zoom out`)}
              >
                <ZoomOut />
              </IconButton>
              <IconButton
                size="small"
                disabled={!activeController}
                onClick={() => {
                  if (activeController) activeController.zoomBy(zoomInFactor);
                }}
                tooltip={t`Zoom in (you can also use mouse wheel)`}
                aria-label={i18n._(t`Zoom in`)}
              >
                <ZoomIn />
              </IconButton>
              <IconButton
                size="small"
                disabled={!activeController}
                onClick={() => {
                  if (activeController) activeController.fit();
                }}
                tooltip={t`Fit content to window`}
                aria-label={i18n._(t`Fit content to window`)}
              >
                <Maximize />
              </IconButton>
            </div>
          </div>

          {spineVersion && !spineVersion.startsWith('4.2') && (
            <div style={styles.versionWarningContainer}>
              <AlertMessage kind="warning">
                <Trans>
                  This Spine resource was exported with Spine {spineVersion}.
                  The runtime requires data exported from Spine 4.2. Animations
                  may not work correctly — please re-export from Spine 4.2.
                </Trans>
              </AlertMessage>
            </div>
          )}

          <div style={styles.stageContainer}>
            <CheckeredBackground />
            <Measure
              bounds
              onResize={contentRect => {
                const width = contentRect.bounds ? contentRect.bounds.width : 0;
                const height = contentRect.bounds
                  ? contentRect.bounds.height
                  : 0;
                latestSizeRef.current = { width, height };
                const currentController = controllerRef.current;
                if (width > 0 && height > 0) {
                  hasMeasuredPositiveSizeRef.current = true;
                  if (currentController) {
                    currentController.setSurfaceVisible(true);
                    currentController.resize(width, height);
                  }
                } else if (
                  hasMeasuredPositiveSizeRef.current &&
                  currentController
                ) {
                  currentController.setSurfaceVisible(false);
                }
              }}
            >
              {({ measureRef }) => (
                <div ref={measureRef} dir="ltr" style={styles.stageViewport}>
                  <div
                    ref={canvasHostRef}
                    style={{
                      ...styles.canvasHost,
                      cursor: activeController
                        ? isDragging
                          ? 'grabbing'
                          : 'grab'
                        : 'default',
                    }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerEnd}
                    data-testid="spine-preview-canvas-host"
                  />
                  {state.phase === 'loading' && (
                    <div style={styles.loaderContainer}>
                      <PlaceholderLoader />
                    </div>
                  )}
                  {state.phase === 'failed' && (
                    <PlaceholderMessage>
                      <Text noMargin>
                        {renderFailureReason(
                          state.loadingErrorReason,
                          state.errorDetail
                        )}
                      </Text>
                      {state.errorDetail &&
                        !errorReasonIncludesDetail(
                          state.loadingErrorReason
                        ) && (
                          <div style={styles.errorDetailContainer}>
                            <Text
                              size="body-small"
                              color="secondary"
                              noMargin
                              allowSelection
                              style={{
                                whiteSpace: 'pre-wrap',
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {state.errorDetail}
                            </Text>
                          </div>
                        )}
                    </PlaceholderMessage>
                  )}
                </div>
              )}
            </Measure>
          </div>

          {activeController && hasAnimations && readyTick && (
            <div style={styles.transportRow}>
              <IconButton
                size="small"
                onClick={handleTogglePlayback}
                tooltip={readyTick.playing ? t`Pause (Space)` : t`Play (Space)`}
                aria-label={
                  readyTick.playing ? i18n._(t`Pause`) : i18n._(t`Play`)
                }
              >
                {readyTick.playing ? <Pause /> : <Play />}
              </IconButton>
              {readyTick.duration > 0 && (
                <div style={styles.scrubberContainer}>
                  <Slider
                    value={Math.min(readyTick.time, readyTick.duration)}
                    min={0}
                    max={readyTick.duration}
                    step={0.005}
                    onChange={value => {
                      activeController.pause();
                      activeController.seek(value);
                    }}
                  />
                </div>
              )}
              <Text
                size="body-small"
                color="secondary"
                noMargin
                noShrink
                style={{
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                }}
              >
                {`${formatSpineTime(readyTick.time)} / ${formatSpineTime(
                  readyTick.duration
                )}`}
              </Text>
              <IconButton
                size="small"
                selected={readyTick.loop}
                onClick={() => {
                  activeController.setLoop(!readyTick.loop);
                }}
                tooltip={t`Loop`}
                aria-label={i18n._(t`Loop`)}
              >
                <Refresh />
              </IconButton>
              <div style={styles.speedSelectContainer}>
                <CompactSelectField
                  id="spine-preview-speed-select"
                  value={String(readyTick.speed)}
                  onChange={value => {
                    activeController.setSpeed(Number(value));
                  }}
                >
                  {SPINE_SPEED_OPTIONS.map(speedOption => (
                    <SelectOption
                      key={speedOption}
                      value={String(speedOption)}
                      label={`${speedOption}x`}
                      shouldNotTranslate
                    />
                  ))}
                </CompactSelectField>
              </div>
            </div>
          )}
        </div>
      )}
    </I18n>
  );
};

export default SpinePreview;
