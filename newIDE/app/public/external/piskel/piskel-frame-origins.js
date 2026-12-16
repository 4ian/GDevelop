/**
 * The "origin" of a frame is the GDevelop resource it was loaded from, stored on
 * the Piskel frame itself. It's used when saving, to overwrite the original resource
 * instead of creating a new one.
 *
 * Piskel is not aware of it, and replaces frames by new ones in various operations (resize,
 * crop, undo/redo, merge of layers...). The functions of this file make sure that the
 * origin is not lost, as this would duplicate the resource and its file.
 */

const copyFrameOrigin = (sourceFrame, targetFrame) => {
  targetFrame.originalResourceName = sourceFrame.originalResourceName;
  targetFrame.originalLocalFilePath = sourceFrame.originalLocalFilePath;
  targetFrame.originalIndex = sourceFrame.originalIndex;
};

const hasFrameOrigin = frame => !!frame && frame.originalIndex !== undefined;

/**
 * Get the origin of the frame at the given index. Layers can be added, moved or removed
 * so the origin can be stored in any of them.
 * Properties are undefined if the frame was created in Piskel.
 */
export const getFrameOrigin = (layers, frameIndex) => {
  const origin = {};
  const frameWithOrigin = layers
    .map(layer => layer.getFrameAt(frameIndex))
    .find(hasFrameOrigin);
  if (frameWithOrigin) copyFrameOrigin(frameWithOrigin, origin);
  return origin;
};

/**
 * Give their origin to the frames which don't have any, on all the layers.
 */
const restoreFrameOrigins = (layers, frameOrigins) => {
  layers.forEach(layer => {
    layer.getFrames().forEach((frame, frameIndex) => {
      const frameOrigin = frameOrigins[frameIndex];
      if (frameOrigin && !hasFrameOrigin(frame))
        copyFrameOrigin(frameOrigin, frame);
    });
  });
};

const getFrameOrigins = layers =>
  layers[0]
    .getFrames()
    .map((frame, frameIndex) => getFrameOrigin(layers, frameIndex));

/**
 * Patch Piskel so that frames keep their origin whatever the operation done by the user.
 */
export const keepFrameOrigins = pskl => {
  // Resize, crop and import of an image bigger than the frames.
  const { ResizeUtils } = pskl.utils;
  const resizeFrame = ResizeUtils.resizeFrame;
  ResizeUtils.resizeFrame = (frame, options) => {
    const resizedFrame = resizeFrame(frame, options);
    copyFrameOrigin(frame, resizedFrame);
    return resizedFrame;
  };

  // Removal of a layer, and merge of two layers (which are both replaced by a new one).
  // This must be done on the wrapped controller, as it's the one used by the history.
  const piskelController = pskl.app.piskelController.getWrappedPiskelController();
  const removeLayerAt = piskelController.removeLayerAt;
  piskelController.removeLayerAt = function(index) {
    const frameOrigins = getFrameOrigins(this.getLayers());
    removeLayerAt.call(this, index);
    restoreFrameOrigins(this.getLayers(), frameOrigins);
  };

  // Undo and redo: they load a serialized Piskel document, then replay the next actions.
  const { historyService } = pskl.app;
  const saveState = historyService.saveState;
  historyService.saveState = function(action) {
    saveState.call(this, action);
    const savedState = this.stateQueue[this.stateQueue.length - 1];
    if (savedState.piskel) {
      savedState.frameOrigins = getFrameOrigins(
        this.piskelController.getLayers()
      );
    }
  };
  const onPiskelLoaded = historyService.onPiskelLoaded_;
  historyService.onPiskelLoaded_ = function(index, snapshotIndex, piskel) {
    const { frameOrigins } = this.stateQueue[snapshotIndex];
    if (frameOrigins) restoreFrameOrigins(piskel.getLayers(), frameOrigins);
    onPiskelLoaded.call(this, index, snapshotIndex, piskel);
  };
};

/**
 * Forget the history, so that the user can't undo the loading of the images
 * (which would replace them by an empty image).
 */
export const restartHistory = pskl => {
  const { historyService } = pskl.app;
  historyService.stateQueue = [];
  historyService.currentIndex = -1;
  historyService.saveState({ type: pskl.service.HistoryService.SNAPSHOT });
};
