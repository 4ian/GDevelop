// @flow
import * as React from 'react';
import * as THREE from 'three';
import {
  createLight,
  disposeModel,
  uploadTexturesAndFreeImages,
} from './Model3DRenderingUtils';
import { load3DModel } from '../../ObjectsRendering/PixiResourcesLoader';

type Model3DStage = {|
  // $FlowFixMe[value-as-type]
  renderer: THREE.WebGLRenderer,
  // $FlowFixMe[value-as-type]
  scene: THREE.Scene,
  // $FlowFixMe[value-as-type]
  camera: THREE.PerspectiveCamera,
|};

export type SharedModel3DRenderer = {|
  /**
   * Load a model which is likely to be displayed soon. Only one model is
   * preloaded at a time: the previous one is freed.
   */
  preloadModel: (project: gdProject, resourceName: string) => void,
  /** Free the preloaded model, if it was not given by `loadModel`. */
  cancelPreloading: () => void,
  /** Get the preloaded model or load it. The caller must free it. */
  loadModel: (
    project: gdProject,
    resourceName: string
    // $FlowFixMe[value-as-type]
  ) => Promise<THREE.THREE_ADDONS.GLTF>,
  /**
   * Put the canvas of the renderer in the container, and the model in the
   * scene. The renderer, the scene (with its light) and the camera are created
   * if needed, which throws if WebGL is not available.
   */
  attach: (
    container: HTMLElement,
    // $FlowFixMe[value-as-type]
    model: THREE.Object3D,
    onContextLost: () => void
  ) => Model3DStage,
  /**
   * Remove the canvas from the container and the model from the scene, but keep
   * the renderer, the scene and the camera. The model is not disposed.
   */
  detach: (container: HTMLElement) => void,
  /**
   * Free the renderer and the preloaded model. A new renderer is created the
   * next time it's attached.
   */
  release: () => void,
|};

const createStage = (): Model3DStage => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';

  const scene = new THREE.Scene();
  scene.add(createLight());
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
  return { renderer, scene, camera };
};

// Don't load all the models the cursor goes over when it crosses the list.
const preloadingDelayInMs = 60;

const createSharedModel3DRenderer = (): SharedModel3DRenderer => {
  let stage: ?Model3DStage = null;
  // $FlowFixMe[value-as-type]
  let currentModel: ?THREE.Object3D = null;
  let currentContainer: ?HTMLElement = null;
  let currentOnContextLost: ?() => void = null;
  let preloadedResourceName: ?string = null;
  let preloadingTimeoutId: ?TimeoutID = null;
  // $FlowFixMe[value-as-type]
  let preloadingPromise: ?Promise<THREE.THREE_ADDONS.GLTF> = null;

  const detach = (container: HTMLElement) => {
    // Another viewer may already be using the renderer.
    if (container !== currentContainer) return;
    if (stage) {
      const { renderer, scene } = stage;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      if (currentModel) scene.remove(currentModel);
      // The objects of the last render are otherwise referenced until the next
      // one, which would keep the model in memory while no model is displayed.
      renderer.renderLists.dispose();
    }
    currentModel = null;
    currentContainer = null;
    currentOnContextLost = null;
  };

  const release = () => {
    cancelPreloading();
    if (currentContainer) detach(currentContainer);
    if (!stage) return;
    const { renderer } = stage;
    renderer.domElement.removeEventListener(
      'webglcontextlost',
      handleContextLost
    );
    renderer.dispose();
    // Free the WebGL context without waiting for the garbage collector:
    // browsers only allow a few of them at the same time.
    renderer.forceContextLoss();
    stage = null;
  };

  const handleContextLost = () => {
    // Let the viewer free the model while the canvas is still attached.
    if (currentOnContextLost) currentOnContextLost();
    // The context may never be restored (like when the browser frees it
    // because there are too many of them): a new renderer must be created.
    release();
  };

  const getOrCreateStage = (): Model3DStage => {
    if (stage) return stage;

    const newStage = createStage();
    newStage.renderer.domElement.addEventListener(
      'webglcontextlost',
      handleContextLost
    );
    stage = newStage;
    return newStage;
  };

  const cancelPreloading = () => {
    if (preloadingTimeoutId) clearTimeout(preloadingTimeoutId);
    if (preloadingPromise) {
      preloadingPromise.then(
        gltf => gltf.scenes.forEach(disposeModel),
        () => {}
      );
    }
    preloadedResourceName = null;
    preloadingPromise = null;
  };

  const preloadModel = (project: gdProject, resourceName: string) => {
    if (resourceName === preloadedResourceName) return;
    cancelPreloading();
    preloadedResourceName = resourceName;
    preloadingTimeoutId = setTimeout(async () => {
      const promise = load3DModel(project, resourceName);
      preloadingPromise = promise;
      try {
        const gltf = await promise;
        // The model may have been freed or displayed in the meantime.
        if (preloadingPromise !== promise) return;
        const { renderer, scene, camera } = getOrCreateStage();
        renderer.compile(gltf.scene, camera, scene);
        uploadTexturesAndFreeImages(renderer, gltf.scene, gltf.scenes);
      } catch (error) {
        // The error will be handled if the model is displayed.
        console.warn('Unable to preload the 3D model:', error);
      }
    }, preloadingDelayInMs);
  };

  const loadModel = (project: gdProject, resourceName: string) => {
    if (resourceName !== preloadedResourceName) {
      return load3DModel(project, resourceName);
    }
    if (preloadingTimeoutId) clearTimeout(preloadingTimeoutId);
    const promise = preloadingPromise || load3DModel(project, resourceName);
    preloadingPromise = null;
    return promise;
  };

  const attach = (
    container: HTMLElement,
    // $FlowFixMe[value-as-type]
    model: THREE.Object3D,
    onContextLost: () => void
  ) => {
    // Never keep the model of a previous viewer in the scene.
    if (currentContainer) detach(currentContainer);

    const attachedStage = getOrCreateStage();
    container.appendChild(attachedStage.renderer.domElement);
    attachedStage.scene.add(model);
    currentModel = model;
    currentContainer = container;
    currentOnContextLost = onContextLost;
    return attachedStage;
  };

  return {
    preloadModel,
    cancelPreloading,
    loadModel,
    attach,
    detach,
    release,
  };
};

const Model3DRendererContext: React.Context<?SharedModel3DRenderer> = React.createContext<?SharedModel3DRenderer>(
  null
);

type Model3DRendererProviderProps = {|
  isActive: boolean,
  children: React.Node,
|};

/**
 * Keep a single renderer, scene and camera for all the 3D models displayed by
 * the children, so that only the model changes when another one is displayed,
 * even if other kinds of resources were displayed in between.
 * The renderer is created when a first model is preloaded or displayed, and freed
 * when the provider is unmounted or not active.
 */
export const Model3DRendererProvider = ({
  isActive,
  children,
}: Model3DRendererProviderProps): React.Node => {
  // Changing the value lets the viewer know that its renderer is freed.
  const sharedRenderer = React.useMemo(
    () => (isActive ? createSharedModel3DRenderer() : null),
    [isActive]
  );

  React.useEffect(
    () => {
      if (!sharedRenderer) return;
      return () => sharedRenderer.release();
    },
    [sharedRenderer]
  );

  return (
    <Model3DRendererContext.Provider value={sharedRenderer}>
      {children}
    </Model3DRendererContext.Provider>
  );
};

export default Model3DRendererContext;
