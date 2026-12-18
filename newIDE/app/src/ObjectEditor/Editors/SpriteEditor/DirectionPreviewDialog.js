// @flow
import { Trans } from '@lingui/macro';
import * as React from 'react';
import Dialog, { DialogPrimaryButton } from '../../../UI/Dialog';
import AnimationPreview from './AnimationPreview';
import ResourcesLoader from '../../../ResourcesLoader';
import {
  isProjectImageResourceSmooth,
  type SpritesheetFrameForPreview,
} from '../../../ResourcesList/ResourcePreview/ImagePreview';
import PixiResourcesLoader from '../../../ObjectsRendering/PixiResourcesLoader';
import { isSpritesheetResourceSmooth } from '../Spritesheet/SpritesheetData';
import { mapFor } from '../../../Utils/MapFor';
import useForceUpdate from '../../../Utils/UseForceUpdate';

type Props = {|
  animationName: string,
  direction: gdDirection,
  resourcesLoader: typeof ResourcesLoader,
  project: gdProject,
  onDirectionUpdated?: () => void,
  onClose: () => void,
|};

/**
 * Play the frames of a direction (images or spritesheet frames), and let the
 * user change the time between frames.
 */
const DirectionPreviewDialog = ({
  animationName,
  direction,
  resourcesLoader,
  project,
  onDirectionUpdated,
  onClose,
}: Props): React.Node => {
  const forceUpdate = useForceUpdate();
  const currentTimeBetweenFrames = direction.getTimeBetweenFrames();

  // State for caching loaded spritesheet frame data
  const [spritesheetFrameCache, setSpritesheetFrameCache] = React.useState<{
    [key: string]: {|
      frameData: SpritesheetFrameForPreview,
      imageSrc: string,
    |},
  }>({});

  // Build sprite info for the animation preview
  // We create a list of "resource identifiers" that can be either:
  // - Regular image resource names
  // - Spritesheet frame identifiers in format "spritesheetName:frameName"
  // TODO: entirely remove the need for this "spriteInfo". Use "direction" directly instead.
  const currentSpriteInfo = mapFor(0, direction.getSpritesCount(), i => {
    const sprite = direction.getSprite(i);
    const isSpritesheetFrame = sprite.usesSpritesheetFrame();
    const spritesheetResourceName = isSpritesheetFrame
      ? sprite.getSpritesheetResourceName()
      : '';
    return {
      identifier: isSpritesheetFrame
        ? `${spritesheetResourceName}:${sprite.getSpritesheetFrameName()}`
        : sprite.getImageName(),
      isSpritesheetFrame,
      spritesheetResourceName,
    };
  });
  // Keep the same array while the sprites are the same, as effects depend on it.
  const spriteInfoKey = currentSpriteInfo
    .map(info => info.identifier)
    .join('\n');
  const spriteInfo = React.useMemo(
    () => currentSpriteInfo,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spriteInfoKey]
  );

  // Load the spritesheets used by the frames.
  React.useEffect(
    () => {
      // Find all unique spritesheets that need to be loaded
      const spritesheetsToLoad = new Set<string>();
      spriteInfo.forEach(info => {
        if (info.isSpritesheetFrame) {
          spritesheetsToLoad.add(info.spritesheetResourceName);
        }
      });

      if (spritesheetsToLoad.size === 0) return;

      let cancelled = false;

      (async () => {
        const newCache: {
          [key: string]: {|
            frameData: SpritesheetFrameForPreview,
            imageSrc: string,
          |},
        } = {};

        for (const spritesheetName of spritesheetsToLoad) {
          const spritesheetOrLoadingError = await PixiResourcesLoader.getSpritesheet(
            project,
            spritesheetName
          );
          if (cancelled) return;

          const spritesheet = spritesheetOrLoadingError.spritesheet;
          if (!spritesheet) continue;

          // Get the image source
          let imageSrc = '';
          const firstTexture = Object.values(spritesheet.textures)[0];
          if (
            firstTexture &&
            firstTexture.baseTexture &&
            firstTexture.baseTexture.resource &&
            firstTexture.baseTexture.resource.source instanceof HTMLImageElement
          ) {
            imageSrc = firstTexture.baseTexture.resource.source.src;
          }

          // Cache all frames from this spritesheet
          Object.keys(spritesheet.textures).forEach(frameName => {
            const texture = spritesheet.textures[frameName];
            if (texture && texture.frame) {
              const key = `${spritesheetName}:${frameName}`;
              newCache[key] = {
                frameData: {
                  x: texture.frame.x,
                  y: texture.frame.y,
                  width: texture.frame.width,
                  height: texture.frame.height,
                },
                imageSrc,
              };
            }
          });
        }

        if (!cancelled) {
          setSpritesheetFrameCache(prevCache => ({
            ...prevCache,
            ...newCache,
          }));
        }
      })();

      return () => {
        cancelled = true;
      };
    },
    [spriteInfo, project]
  );

  // Callbacks for AnimationPreview
  const resourceNames = spriteInfo.map(info => info.identifier);

  const getImageResourceSource = React.useCallback(
    (identifier: string) => {
      // Check if this is a spritesheet frame
      const cached = spritesheetFrameCache[identifier];
      if (cached) {
        return cached.imageSrc;
      }
      // Regular image resource
      return resourcesLoader.getResourceFullUrl(project, identifier, {});
    },
    [spritesheetFrameCache, resourcesLoader, project]
  );

  const getSpritesheetFrame = React.useCallback(
    (identifier: string): ?SpritesheetFrameForPreview => {
      const cached = spritesheetFrameCache[identifier];
      return cached ? cached.frameData : null;
    },
    [spritesheetFrameCache]
  );

  const isImageResourceSmoothCallback = React.useCallback(
    (identifier: string) => {
      // For spritesheet frames, check the spritesheet resource
      const info = spriteInfo.find(i => i.identifier === identifier);
      if (info && info.isSpritesheetFrame) {
        return isSpritesheetResourceSmooth(
          project,
          info.spritesheetResourceName
        );
      }
      // Regular image
      return isProjectImageResourceSmooth(project, identifier);
    },
    [spriteInfo, project]
  );

  const saveTimeBetweenFrames = (newTimeBetweenFrames: number) => {
    if (
      !Number.isFinite(newTimeBetweenFrames) ||
      newTimeBetweenFrames <= 0 ||
      newTimeBetweenFrames === currentTimeBetweenFrames
    )
      return;
    direction.setTimeBetweenFrames(newTimeBetweenFrames);
    if (onDirectionUpdated) onDirectionUpdated();
    forceUpdate();
  };

  return (
    <Dialog
      title={<Trans>Preview {animationName}</Trans>}
      actions={[
        <DialogPrimaryButton
          label={<Trans>Ok</Trans>}
          primary
          onClick={onClose}
          key="ok"
        />,
      ]}
      onRequestClose={onClose}
      onApply={onClose}
      open
      fullHeight
      flexBody
    >
      <AnimationPreview
        animationName={animationName}
        resourceNames={resourceNames}
        getImageResourceSource={getImageResourceSource}
        isImageResourceSmooth={isImageResourceSmoothCallback}
        getSpritesheetFrame={getSpritesheetFrame}
        timeBetweenFrames={currentTimeBetweenFrames}
        onChangeTimeBetweenFrames={saveTimeBetweenFrames}
        isLooping={direction.isLooping()}
        hideAnimationLoader // No need to show a loader in the Direction Tools.
      />
    </Dialog>
  );
};

export default DirectionPreviewDialog;
