// @flow
import * as React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import Model3DPreview from './Model3DPreview';
import Model3DRendererContext from './Model3DRendererContext';
import {
  createLight,
  disposeModel,
  uploadTexturesAndFreeImages,
} from './Model3DRenderingUtils';
import CheckeredBackground from '../CheckeredBackground';
import { load3DModel } from '../../ObjectsRendering/PixiResourcesLoader';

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

// Wait for the selection to settle before loading a model, so that browsing
// the resources does not load every model on the way.
const modelLoadingDelayInMs = 150;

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
 * of the model is displayed while the model is loading, and stays displayed if
 * the model can't be loaded or rendered.
 *
 * The model only exists while the viewer is visible: it's freed when it's
 * hidden (like when the editor tab is not the active one). The model is not the
 * one cached for the scene editor, so that it can be entirely freed.
 * The renderer is shared with the viewers displayed before and after this one
 * (see Model3DRendererProvider).
 */
const Model3DViewer = ({ project, resourceName, modelUrl }: Props) => {
  const sharedRenderer = React.useContext(Model3DRendererContext);
  const viewerContainerRef = React.useRef<?HTMLDivElement>(null);
  const [isContainerVisible, setIsContainerVisible] = React.useState(false);
  const [isModelDisplayed, setIsModelDisplayed] = React.useState(false);
  const [hasLostContext, setHasLostContext] = React.useState(false);

  React.useEffect(() => {
    const viewerContainer = viewerContainerRef.current;
    if (!viewerContainer) return;
    const resizeObserver = new ResizeObserver(() => {
      setIsContainerVisible(
        viewerContainer.clientWidth > 0 && viewerContainer.clientHeight > 0
      );
    });
    resizeObserver.observe(viewerContainer);
    return () => resizeObserver.disconnect();
  }, []);

  React.useEffect(
    () => {
      const viewerContainer = viewerContainerRef.current;
      if (!sharedRenderer || !viewerContainer || !isContainerVisible) return;
      setIsModelDisplayed(false);

      let isCancelled = false;
      let gltf = null;
      let controls = null;
      let resizeObserver = null;
      let animationFrameId: ?AnimationFrameID = null;

      const onContextLost = () => {
        setIsModelDisplayed(false);
        // The textures can't be uploaded again to another context.
        releaseModel();
        // Load the model again, but only once, with a new context.
        setHasLostContext(true);
      };

      const displayModel = () => {
        if (!gltf) return;
        const model = gltf.scene;
        const renderer = sharedRenderer.attach(viewerContainer, onContextLost);

        const scene = new THREE.Scene();
        scene.add(createLight());
        scene.add(model);
        const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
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
        uploadTexturesAndFreeImages(renderer, model, gltf.scenes);
        render();
        setIsModelDisplayed(true);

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
        if (resizeObserver) resizeObserver.disconnect();
        if (controls) controls.dispose();
        sharedRenderer.detach(viewerContainer);
        // All the scenes of the file are loaded, even if only one is displayed.
        if (gltf) gltf.scenes.forEach(disposeModel);
        resizeObserver = null;
        controls = null;
        gltf = null;
      };

      const loadingTimeoutId = setTimeout(async () => {
        try {
          const loadedGltf = await load3DModel(project, resourceName);
          if (isCancelled) {
            loadedGltf.scenes.forEach(disposeModel);
            return;
          }
          gltf = loadedGltf;
          displayModel();
        } catch (error) {
          if (isCancelled) return;
          console.error('Unable to display the 3D model:', error);
          // The preview image stays displayed.
          releaseModel();
        }
      }, modelLoadingDelayInMs);

      return () => {
        isCancelled = true;
        clearTimeout(loadingTimeoutId);
        releaseModel();
      };
    },
    [project, resourceName, isContainerVisible, hasLostContext, sharedRenderer]
  );

  const isViewerDisplayed = isModelDisplayed && isContainerVisible;
  return (
    <div style={styles.container}>
      {isViewerDisplayed ? (
        <CheckeredBackground borderRadius={4} />
      ) : (
        <Model3DPreview modelUrl={modelUrl} expand />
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
