// @flow
import * as React from 'react';
import * as THREE from 'three';

export type SharedModel3DRenderer = {|
  /**
   * Put the canvas of the renderer in the container. The renderer is created
   * if needed, which throws if WebGL is not available.
   */
  attach: (
    container: HTMLElement,
    onContextLost: () => void
    // $FlowFixMe[value-as-type]
  ) => THREE.WebGLRenderer,
  /** Remove the canvas from the container, but keep the renderer. */
  detach: (container: HTMLElement) => void,
  /** Free the renderer. A new one is created the next time it's attached. */
  release: () => void,
|};

const createSharedModel3DRenderer = (): SharedModel3DRenderer => {
  // $FlowFixMe[value-as-type]
  let renderer: ?THREE.WebGLRenderer = null;
  let currentContainer: ?HTMLElement = null;
  let currentOnContextLost: ?() => void = null;

  const detach = (container: HTMLElement) => {
    // Another viewer may already be using the renderer.
    if (container !== currentContainer) return;
    if (renderer && renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
    currentContainer = null;
    currentOnContextLost = null;
  };

  const release = () => {
    if (currentContainer) detach(currentContainer);
    if (!renderer) return;
    renderer.domElement.removeEventListener(
      'webglcontextlost',
      handleContextLost
    );
    renderer.dispose();
    // Free the WebGL context without waiting for the garbage collector:
    // browsers only allow a few of them at the same time.
    renderer.forceContextLoss();
    renderer = null;
  };

  const handleContextLost = () => {
    const onContextLost = currentOnContextLost;
    // The context may never be restored (like when the browser frees it
    // because there are too many of them): a new renderer must be created.
    release();
    if (onContextLost) onContextLost();
  };

  const attach = (container: HTMLElement, onContextLost: () => void) => {
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      const canvas = renderer.domElement;
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.addEventListener('webglcontextlost', handleContextLost);
    }
    container.appendChild(renderer.domElement);
    currentContainer = container;
    currentOnContextLost = onContextLost;
    return renderer;
  };

  return { attach, detach, release };
};

const Model3DRendererContext: React.Context<?SharedModel3DRenderer> = React.createContext<?SharedModel3DRenderer>(
  null
);

type Model3DRendererProviderProps = {|
  isActive: boolean,
  children: React.Node,
|};

/**
 * Keep a single renderer for all the 3D models displayed by the children, so
 * that a WebGL context is not created each time another model is displayed.
 * The renderer is created when a first model is displayed, and freed when the
 * provider is unmounted or not active.
 */
export const Model3DRendererProvider = ({
  isActive,
  children,
}: Model3DRendererProviderProps): React.Node => {
  const [sharedRenderer] = React.useState(createSharedModel3DRenderer);

  React.useEffect(
    () => {
      if (!isActive) return;
      return () => sharedRenderer.release();
    },
    [isActive, sharedRenderer]
  );

  return (
    <Model3DRendererContext.Provider value={sharedRenderer}>
      {children}
    </Model3DRendererContext.Provider>
  );
};

export default Model3DRendererContext;
