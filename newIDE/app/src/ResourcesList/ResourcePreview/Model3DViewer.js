// @flow
import * as React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import Model3DPreview from './Model3DPreview';
import Model3DRendererContext, {
  type LoadedModel3D,
} from './Model3DRendererContext';
import {
  disposeModel,
  uploadTexturesAndFreeImages,
} from './Model3DRenderingUtils';
import CheckeredBackground from '../CheckeredBackground';
import PlaceholderLoader from '../../UI/PlaceholderLoader';

const styles = {
  container: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    flex: 1,
    minHeight: 0,
  },
  viewerContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    cursor: 'grab',
  },
};

// A context lost sooner after the model is displayed was probably lost because
// of the model itself (not enough memory): it would be lost again and again.
const delayBeforeDisplayIsSuccessfulInMs = 5000;

/**
 * Place the camera so that the whole model is visible, seen from the same
 * direction as in the previews (see Resource3DPreview.worker.js), and make
 * the controls orbit around the center of the model.
 */
const frameModel = (
  // $FlowFixMe[value-as-type]
  model: THREE.Object3D,
  // $FlowFixMe[value-as-type]
  camera: THREE.PerspectiveCamera,
  // $FlowFixMe[value-as-type]
  controls: OrbitControls
) => {
  const boundingSphere = new THREE.Box3()
    .setFromObject(model)
    .getBoundingSphere(new THREE.Sphere());
  const radius = boundingSphere.radius;
  if (!(radius > 0)) {
    throw new Error('The 3D model has no visible mesh.');
  }

  const tanHalfVerticalFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const halfSmallestFov = Math.atan(
    tanHalfVerticalFov * Math.min(1, camera.aspect)
  );
  const cameraDistance = radius / Math.sin(halfSmallestFov);

  camera.near = radius / 100;
  camera.far = radius * 100;
  camera.position
    .copy(boundingSphere.center)
    .addScaledVector(new THREE.Vector3(-1, 1, 2).normalize(), cameraDistance);
  camera.updateProjectionMatrix();

  controls.target.copy(boundingSphere.center);
  controls.minDistance = radius / 10;
  controls.maxDistance = radius * 20;
  controls.update();
};

type Props = {|
  project: gdProject,
  resourceName: string,
  modelUrl: string,
|};

/**
 * Display a 3D model that can be rotated, zoomed and moved. The preview image
 * of the model is only displayed if the model can't be loaded or rendered: it
 * would otherwise be briefly visible before each model.
 *
 * The model only exists while the viewer is visible: it's freed when it's
 * hidden (like when the editor tab or the page is not visible). The model is not
 * the one cached for the scene editor, so that it can be entirely freed.
 * The renderer, the scene and the camera are shared with the viewers displayed
 * before and after this one (see Model3DRendererProvider).
 */
const Model3DViewer = ({
  project,
  resourceName,
  modelUrl,
}: Props): React.Node => {
  const sharedRenderer = React.useContext(Model3DRendererContext);
  const viewerContainerRef = React.useRef<?HTMLDivElement>(null);
  const [isContainerVisible, setIsContainerVisible] = React.useState(false);
  const [modelStatus, setModelStatus] = React.useState<
    'loading' | 'displayed' | 'failed'
  >('loading');
  const hasLostContextRef = React.useRef<boolean>(false);
  const [reloadsCount, setReloadsCount] = React.useState<number>(0);

  React.useLayoutEffect(() => {
    const viewerContainer = viewerContainerRef.current;
    if (!viewerContainer) return;
    const updateContainerVisibility = () => {
      setIsContainerVisible(
        viewerContainer.clientWidth > 0 && viewerContainer.clientHeight > 0
      );
    };
    // Start loading the model without waiting for the first notification of the
    // observer, which is sent after the next frame is laid out.
    updateContainerVisibility();
    const resizeObserver = new ResizeObserver(updateContainerVisibility);
    resizeObserver.observe(viewerContainer);
    return () => resizeObserver.disconnect();
  }, []);

  // Use a layout effect so that the cleanup is done while the canvas is still
  // in the document: OrbitControls can't remove its listener from the document
  // otherwise, which would keep the model in memory.
  React.useLayoutEffect(
    () => {
      const viewerContainer = viewerContainerRef.current;
      if (!sharedRenderer || !viewerContainer || !isContainerVisible) return;
      setModelStatus('loading');

      let isCancelled = false;
      let loadedModel: ?LoadedModel3D = null;
      let controls = null;
      let resizeObserver = null;
      let animationFrameId: ?AnimationFrameID = null;
      let successfulDisplayTimeoutId: ?TimeoutID = null;

      const onContextLost = () => {
        // The textures can't be uploaded again to another context.
        releaseModel();
        if (hasLostContextRef.current) {
          setModelStatus('failed');
          return;
        }
        // Load the model again, but only once until it's successfully displayed,
        // with a new context.
        hasLostContextRef.current = true;
        setModelStatus('loading');
        setReloadsCount(count => count + 1);
      };

      const displayModel = () => {
        if (!loadedModel) return;
        const { scene: model, scenes } = loadedModel;
        const { renderer, scene, camera } = sharedRenderer.attach(
          viewerContainer,
          model,
          onContextLost
        );

        // The controls are not shared: they keep the state of the pointers,
        // which would be wrong if the model changes during a drag.
        const newControls = new OrbitControls(camera, renderer.domElement);
        controls = newControls;

        const render = () => renderer.render(scene, camera);
        const updateSize = () => {
          const width = viewerContainer.clientWidth;
          const height = viewerContainer.clientHeight;
          if (!width || !height) return false;
          renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          return true;
        };

        updateSize();
        frameModel(model, camera, newControls);
        uploadTexturesAndFreeImages(renderer, model, scenes);
        render();
        setModelStatus('displayed');
        successfulDisplayTimeoutId = setTimeout(() => {
          hasLostContextRef.current = false;
        }, delayBeforeDisplayIsSuccessfulInMs);

        // The scene is only rendered when something changed.
        newControls.addEventListener('change', () => {
          if (animationFrameId) return;
          animationFrameId = requestAnimationFrame(() => {
            animationFrameId = null;
            render();
          });
        });
        resizeObserver = new ResizeObserver(() => {
          // Render immediately: resizing the canvas clears it.
          if (updateSize()) render();
        });
        resizeObserver.observe(viewerContainer);
      };

      const releaseModel = () => {
        if (animationFrameId) cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
        if (successfulDisplayTimeoutId)
          clearTimeout(successfulDisplayTimeoutId);
        successfulDisplayTimeoutId = null;
        if (resizeObserver) resizeObserver.disconnect();
        if (controls) controls.dispose();
        sharedRenderer.detach(viewerContainer);
        // All the scenes of the file are loaded, even if only one is displayed.
        if (loadedModel) loadedModel.scenes.forEach(disposeModel);
        resizeObserver = null;
        controls = null;
        loadedModel = null;
      };

      const loadModel = async () => {
        try {
          const newModel = await sharedRenderer.loadModel(
            project,
            resourceName
          );
          if (isCancelled) {
            newModel.scenes.forEach(disposeModel);
            return;
          }
          loadedModel = newModel;
          displayModel();
        } catch (error) {
          if (isCancelled) return;
          console.error('Unable to display the 3D model:', error);
          releaseModel();
          setModelStatus('failed');
        }
      };

      loadModel();

      return () => {
        isCancelled = true;
        releaseModel();
      };
    },
    [project, resourceName, isContainerVisible, reloadsCount, sharedRenderer]
  );

  const isViewerDisplayed = modelStatus === 'displayed' && isContainerVisible;
  return (
    <div style={styles.container}>
      {!sharedRenderer || modelStatus === 'failed' ? (
        <Model3DPreview modelUrl={modelUrl} expand />
      ) : (
        <>
          <CheckeredBackground borderRadius={4} />
          {modelStatus === 'loading' && <PlaceholderLoader />}
        </>
      )}
      <div
        ref={viewerContainerRef}
        style={{
          ...styles.viewerContainer,
          visibility: isViewerDisplayed ? 'visible' : 'hidden',
        }}
      />
    </div>
  );
};

export default Model3DViewer;
