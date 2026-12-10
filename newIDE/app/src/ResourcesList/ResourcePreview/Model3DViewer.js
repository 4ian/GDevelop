// @flow
import * as React from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import Model3DPreview from './Model3DPreview';
import CheckeredBackground from '../CheckeredBackground';
import { checkIfCredentialsRequired } from '../../Utils/CrossOrigin';
import { dracoDecoderPath } from '../../Utils/DracoDecoder';
import { traverseToRemoveMetalnessFromMeshes } from '../../ObjectsRendering/PixiResourcesLoader';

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

let dracoLoader = null;
const getOrCreateDracoLoader = () => {
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoDecoderPath);
  }
  return dracoLoader;
};

// $FlowFixMe[value-as-type]
const disposeModel = (model: THREE.Object3D) => {
  model.traverse(node => {
    if (node.geometry) node.geometry.dispose();
    // The bones of skinned meshes are stored in a texture.
    if (node.skeleton) node.skeleton.dispose();
    if (!node.material) return;
    const materials = Array.isArray(node.material)
      ? node.material
      : [node.material];
    materials.forEach(material => {
      Object.keys(material).forEach(key => {
        const value = material[key];
        if (!value || !value.isTexture) return;
        // GLTFLoader decodes textures as ImageBitmaps, which are not freed by
        // the garbage collector: close them explicitly.
        if (value.image && typeof value.image.close === 'function') {
          value.image.close();
        }
        value.dispose();
      });
      material.dispose();
    });
  });
};

// Same light as the one used to render the previews
// (see Resource3DPreview.worker.js).
const createLight = () => {
  const light = new THREE.HemisphereLight();
  light.intensity = Math.PI;
  light.color = new THREE.Color(1, 1, 1);
  light.groundColor = new THREE.Color(0.25, 0.25, 0.25);
  light.position.set(0, 0, 1);
  const lightGroup = new THREE.Group();
  lightGroup.rotation.order = 'ZYX';
  lightGroup.rotation.x = Math.PI / 4;
  lightGroup.add(light);
  return lightGroup;
};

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
  modelUrl: string,
|};

/**
 * Display a 3D model that can be rotated, zoomed and moved. The preview image
 * of the model is displayed while the model is loading, and stays displayed if
 * the model can't be loaded or rendered.
 */
const Model3DViewer = ({ modelUrl }: Props): React.Node => {
  const viewerContainerRef = React.useRef<?HTMLDivElement>(null);
  const [displayedModelUrl, setDisplayedModelUrl] = React.useState<?string>(
    null
  );
  const isModelDisplayed = !!modelUrl && displayedModelUrl === modelUrl;

  React.useEffect(
    () => {
      const viewerContainer = viewerContainerRef.current;
      if (!modelUrl || !viewerContainer) return;

      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch (error) {
        console.error('Unable to create the 3D model viewer:', error);
        return;
      }
      renderer.setPixelRatio(window.devicePixelRatio);
      const canvas = renderer.domElement;
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      viewerContainer.appendChild(canvas);

      const scene = new THREE.Scene();
      scene.add(createLight());
      const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
      const controls = new OrbitControls(camera, canvas);

      let isDisposed = false;
      let model = null;
      let animationFrameId: ?AnimationFrameID = null;

      const updateSize = () => {
        const width = viewerContainer.clientWidth;
        const height = viewerContainer.clientHeight;
        if (!width || !height) return false;

        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        return true;
      };

      // The scene is only rendered when something changed.
      const requestRender = () => {
        if (animationFrameId) return;
        animationFrameId = requestAnimationFrame(() => {
          animationFrameId = null;
          renderer.render(scene, camera);
        });
      };
      controls.addEventListener('change', requestRender);

      const resizeObserver = new ResizeObserver(() => {
        if (model && updateSize()) requestRender();
      });
      resizeObserver.observe(viewerContainer);

      const onContextLost = () => {
        if (!isDisposed) setDisplayedModelUrl(null);
      };
      canvas.addEventListener('webglcontextlost', onContextLost);

      const loader = new GLTFLoader();
      loader.setDRACOLoader(getOrCreateDracoLoader());
      loader.setWithCredentials(checkIfCredentialsRequired(modelUrl));
      loader.load(
        modelUrl,
        gltf => {
          if (isDisposed) {
            disposeModel(gltf.scene);
            return;
          }

          model = gltf.scene;
          try {
            // Like in the scene editor and in the game.
            traverseToRemoveMetalnessFromMeshes(model);
            scene.add(model);
            updateSize();
            frameModel(model, camera, controls);
            renderer.render(scene, camera);
            setDisplayedModelUrl(modelUrl);
          } catch (error) {
            console.error('Unable to display the 3D model:', error);
          }
        },
        undefined,
        error => {
          console.error('Unable to load the 3D model:', error);
        }
      );

      return () => {
        isDisposed = true;
        if (animationFrameId) cancelAnimationFrame(animationFrameId);
        resizeObserver.disconnect();
        canvas.removeEventListener('webglcontextlost', onContextLost);
        controls.dispose();
        if (model) disposeModel(model);
        renderer.dispose();
        // Browsers only allow a few WebGL contexts at the same time: free it
        // without waiting for the garbage collector.
        renderer.forceContextLoss();
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      };
    },
    [modelUrl]
  );

  return (
    <div style={styles.container}>
      {isModelDisplayed ? (
        <CheckeredBackground borderRadius={4} />
      ) : (
        <Model3DPreview modelUrl={modelUrl} expand />
      )}
      <div
        ref={viewerContainerRef}
        style={{
          ...styles.viewerContainer,
          visibility: isModelDisplayed ? 'visible' : 'hidden',
        }}
      />
    </div>
  );
};

export default Model3DViewer;
