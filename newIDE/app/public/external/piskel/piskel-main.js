import {
  closeWindow,
  onMessageFromParentEditor,
  sendMessageToParentEditor,
  setTitle,
} from '../utils/parent-editor-interface.js';
import { createExternalEditorHeader } from '../utils/external-editor-header.js';
import {
  getFrameOrigin,
  keepFrameOrigins,
  restartHistory,
  setFrameOrigins,
} from './piskel-frame-origins.js';

// Repeatedly try to gain access to piskel's control element and its methods
// When succeeded, stop trying.
const editorFrameEl = document.getElementById('piskel-frame');
let pskl = document.querySelector('#piskel-frame').contentWindow.pskl;
editorFrameEl.onload = () => {
  const tryToGetPiskel = () => {
    pskl = document.querySelector('#piskel-frame').contentWindow.pskl;
    if (typeof pskl === 'object') {
      sendMessageToParentEditor('external-editor-ready');

      clearInterval(retryToGetPiskel);
    }
  };
  let retryToGetPiskel = setInterval(tryToGetPiskel, 100);
};
editorFrameEl.src = 'piskel-editor/index.html';

const saveToGDevelop = async externalEditorHeader => {
  const editorFrameEl = document.querySelector('#piskel-frame');
  const pskl = editorFrameEl.contentWindow.pskl;
  const layers = pskl.app.piskelController.getLayers();
  const { state } = externalEditorHeader;

  // Save the images to resource using data URLs to
  // send them back to GDevelop.
  const resources = [];
  const usedResourceNames = new Set();
  const usedLocalFilePaths = new Set();
  for (let i = 0; i < pskl.app.piskelController.getFrameCount(); i++) {
    // If a frame was made in piskel, it has no origin: `name` and `localFilePath` will be undefined.
    const frameOrigin = getFrameOrigin(layers, i) || {};
    // If the user chose to create a new resource, they will also be undefined.
    const originalResourceName = state.isOverwritingExistingResource
      ? frameOrigin.resourceName
      : undefined;
    const originalLocalFilePath = state.isOverwritingExistingResource
      ? frameOrigin.localFilePath
      : undefined;
    // A resource or a file shared by several frames is only overwritten by the first one.
    const name = usedResourceNames.has(originalResourceName)
      ? undefined
      : originalResourceName;
    const localFilePath =
      !name || usedLocalFilePaths.has(originalLocalFilePath)
        ? undefined
        : originalLocalFilePath;
    usedResourceNames.add(name);
    usedLocalFilePaths.add(localFilePath);
    const originalIndex = frameOrigin.index;

    const canvas = pskl.app.piskelController.renderFrameAt(i, true);
    const dataUrl = canvas.toDataURL('image/png');

    resources.push({
      name,
      dataUrl,
      localFilePath,
      originalIndex,
      extension: '.png',
    });
  }

  // If more than one layer is used, save the full Piskel data to try to preserve
  // layers.
  let externalEditorData = {};
  const piskelData = pskl.app.piskelController.getPiskel();
  if (piskelData.layers.length > 1) {
    externalEditorData = {
      // Preserve the layers in the `data`.
      data: pskl.utils.serialization.Serializer.serialize(piskelData),
      // Also save the ordered resource names to be able to restore them later.
      // (by keeping the resource names, we know if resources were moved/added/deleted).
      resourceNames: resources.map(({ name }) => name),
      name: state.name,
    };
  }

  sendMessageToParentEditor('save-external-editor-output', {
    resources,
    baseNameForNewResources: state.name,
    externalEditorData,
  });

  // Tell Piskel we saved the changes so that it does not try to prevent closing the window.
  // We could override the "Unload service" private functions - but it seems even more hacky.
  pskl.app.savedStatusService.onPiskelSaved();
  closeWindow();
};

// Create an empty piskel document to satisfy initiation when no data is given
const createEmptyAnimation = () => {
  const sprite = {
    modelVersion: 2,
    piskel: {
      name: 'New Animation',
      description: '',
      fps: 12,
      height: 64,
      width: 64,
      layers: [
        '{"name":"Layer 1","frameCount":1,"base64PNG":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAQAAAAAYLlVAAAAOUlEQVR42u3OIQEAAAACIP1/2hkWWEBzVgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAYF3YDicAEE8VTiYAAAAAElFTkSuQmCC"}',
      ],
    },
  };
  const piskel = sprite.piskel;
  const descriptor = new pskl.model.piskel.Descriptor(
    piskel.name,
    piskel.description,
    true
  );
  pskl.utils.serialization.Deserializer.deserialize(sprite, piskel => {
    piskel.setDescriptor(descriptor);
    pskl.app.piskelController.setPiskel(piskel);
    pskl.app.piskelController.setFPS(sprite.fps);
  });
  pskl.app.settingsController.settingsContainer
    .getElementsByClassName('tool-icon  icon-settings-resize-white')[0]
    .click(); // call resize window
  pskl.app.settingsController.settingsContainer
    .getElementsByClassName('textfield resize-size-field')[0]
    .focus();
};

// Load flattened images into Piskel
const loadImagesIntoPiskel = async externalEditorInput => {
  // If no resources are being loaded, create a new animation
  if (externalEditorInput.resources.length === 0) {
    createEmptyAnimation();
    return;
  }

  const piskelController = pskl.app.piskelController;
  piskelController.setFPS(externalEditorInput.fps);

  // Load all the images into a DOM `Image` (`null` if it can't be loaded).
  const loadedImages = (await Promise.all(
    externalEditorInput.resources.map(
      ({ name, localFilePath, dataUrl }, index) =>
        new Promise(resolve => {
          const image = new Image();
          image.onload = () =>
            resolve({
              image,
              origin: { resourceName: name, localFilePath, index },
            });
          image.onerror = event => {
            console.error('Unable to load ', name, event);
            resolve(null);
          };
          image.src = dataUrl;
        })
    )
  )).filter(Boolean);
  if (loadedImages.length === 0) {
    createEmptyAnimation();
    return;
  }
  const images = loadedImages.map(({ image }) => image);

  // Finally load the `Image` objects into Piskel.
  const piskelFile = pskl.service.ImportService.prototype.createPiskelFromImages_(
    images,
    externalEditorInput.name,
    Math.max(...images.map(({ width }) => width)),
    Math.max(...images.map(({ height }) => height)),
    false
  );
  piskelController.setPiskel(piskelFile, {});

  // Store the origin of the imported frames, so we can overwrite them later when saving changes.
  const layer = piskelController.getLayerAt(0);
  loadedImages.forEach(({ origin }, frameIndex) => {
    layer.getFrameAt(frameIndex).origin = origin;
  });

  restartHistory(pskl);
};

// Load Layered Piskel document that was stored in GD as metadata
const loadPiskelDataFromGd = externalEditorInput => {
  const piskelController = pskl.app.piskelController;
  piskelController.setFPS(externalEditorInput.fps);

  let receivedPiskelData;
  try {
    receivedPiskelData = JSON.parse(
      externalEditorInput.externalEditorData.data
    );
  } catch (e) {
    console.error(e);
    console.info('Parsing json failed. Loading flattened images instead...');
    loadImagesIntoPiskel(externalEditorInput);
    return;
  }

  // Get back the resource names and local file paths, if any,
  // previously saved when editing these.
  const savedResourceNames =
    externalEditorInput.externalEditorData.resourceNames;

  if (!savedResourceNames) {
    console.info('Missing resourceNames. Loading flattened images instead...');
    loadImagesIntoPiskel(externalEditorInput);
    return;
  }

  // Create a Piskel Document from the saved Piskel data that was stored by GDevelop.
  pskl.utils.serialization.Deserializer.deserialize(
    receivedPiskelData,
    piskel => {
      piskelController.setPiskel(piskel);

      // Find the resource of each saved frame. Their index can have changed in GDevelop, and
      // the same resource can be used by several frames: match each of them separately.
      const matchedIndexes = new Set();
      const frameOrigins = savedResourceNames.map(resourceName => {
        const index = externalEditorInput.resources.findIndex(
          (resource, i) =>
            resource.name === resourceName && !matchedIndexes.has(i)
        );
        if (index === -1) return undefined;
        matchedIndexes.add(index);
        const { localFilePath } = externalEditorInput.resources[index];
        return { resourceName, localFilePath, index };
      });
      setFrameOrigins(piskelController.getLayers(), frameOrigins);

      // Remove any frames that were removed in GDevelop.
      for (let i = frameOrigins.length - 1; i >= 0; i--) {
        if (frameOrigins[i]) continue;
        // Piskel does not support having no frames: insert an empty one.
        if (piskelController.getFrameCount() === 1) {
          piskelController.addFrameAt(1);
        }
        piskelController.removeFrameAt(i);
      }

      // Put frames in the same order as they are in GDevelop.
      const getFrameOrder = frame => (frame.origin ? frame.origin.index : -1);
      const sortFrames = () =>
        piskelController.getLayers().forEach(layer => {
          layer.getFrames().sort((a, b) => getFrameOrder(a) - getFrameOrder(b));
        });
      sortFrames();

      // Import any frames that were added in GDevelop.
      externalEditorInput.resources.forEach((resource, index) => {
        if (matchedIndexes.has(index)) return;
        pskl.utils.BlobUtils.dataToBlob(
          resource.dataUrl,
          'image/png',
          imageBlob => {
            pskl.utils.FileUtils.readImageFile(imageBlob, image => {
              const newIndex = piskelController.getFrameCount();
              piskelController.addFrameAt(newIndex);
              piskelController.setCurrentFrameIndex(newIndex);
              const newFrame = piskelController.getCurrentFrame();
              pskl.utils.FrameUtils.addImageToFrame(newFrame, image, 0, 0);
              pskl.tools.transform.TransformUtils.center(newFrame);
              piskelController.getLayers().forEach(layer => {
                layer.getFrameAt(newIndex).origin = {
                  resourceName: resource.name,
                  localFilePath: resource.localFilePath,
                  index,
                };
              });
              sortFrames();
              restartHistory(pskl);
            });
          }
        );
      });

      restartHistory(pskl);
    },
    // If Piskel serializer fails to deserialize, revert to loading flattened images
    error => {
      console.error(error);
      console.info(
        'Loading piskel data failed. Loading flattened images instead...'
      );
      loadImagesIntoPiskel(externalEditorInput);
    }
  );
};

/**
 * Inject custom buttons in Piskel's header,
 * get rid of the new file button,
 * make animation name and path editable
 */
onMessageFromParentEditor('open-external-editor-input', externalEditorInput => {
  const editorContentDocument = document.getElementById('piskel-frame')
    .contentDocument;
  const newButton = editorContentDocument.getElementsByClassName(
    'new-piskel-desktop button button-primary'
  )[0];
  const oldPiskelNameLabel = editorContentDocument.getElementsByClassName(
    'piskel-name'
  )[0];
  newButton.style.display = 'none';
  oldPiskelNameLabel.style.display = 'none';
  const piskelAppHeader = editorContentDocument.getElementsByClassName(
    'fake-piskelapp-header'
  )[0];
  piskelAppHeader.style.display = 'none';

  // Load a custom save file(s) header
  const pathEditorHeaderDiv = document.getElementById('external-editor-header');
  const externalEditorHeader = createExternalEditorHeader({
    parentElement: pathEditorHeaderDiv,
    editorContentDocument: document,
    onSaveChanges: () => saveToGDevelop(externalEditorHeader),
    onCancelChanges: () => {
      // Tell Piskel we saved the changes so that it does not try to prevent closing the window.
      // We could override the "Unload service" private functions - but it seems even more hacky.
      pskl.app.savedStatusService.onPiskelSaved();
      closeWindow();
    },
    name: externalEditorInput.name,
  });

  // Set piskel to tiled mode when editing a singleFrame object
  pskl.UserSettings.set(
    pskl.UserSettings.SEAMLESS_MODE,
    externalEditorInput.singleFrame
  );

  setTitle('GDevelop Image Editor (Piskel) - ' + externalEditorInput.name);

  keepFrameOrigins(pskl);

  // If there were no resources sent by GD, create an empty piskel document
  if (externalEditorInput.resources.length === 0) {
    createEmptyAnimation();
  } else if (externalEditorInput.externalEditorData) {
    // If there is metadata from GD, use it to load the pskl document with frames with layers
    // Note that metadata will be saved only if the user has more than one layers
    loadPiskelDataFromGd(externalEditorInput);

    externalEditorHeader.setOverwriteExistingResource();
  } else {
    // If there are resources, but no metadata, load the images that were received from GD
    loadImagesIntoPiskel(externalEditorInput);

    externalEditorHeader.setOverwriteExistingResource();
  }

  // Remove the list of frames in case we're editing a single frame and not an animation.
  setTimeout(() => {
    const editorContentDocument = document.getElementById('piskel-frame')
      .contentDocument;
    if (externalEditorInput.singleFrame) {
      editorContentDocument.getElementsByClassName(
        'preview-list-wrapper'
      )[0].style.display = 'none';
    }
  });
});
