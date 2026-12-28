// @flow
// IMPORTANT: this file is imported by Resource3DPreview.worker.js, which is
// compiled by `worker-loader` without Babel: it must stay plain JavaScript.
// In particular, no Flow syntax can be used, apart from comment types.
import * as THREE from 'three';

/**
 * Free the GPU memory (geometries, skeletons, textures, materials) used by
 * a 3D model, which is not freed by the garbage collector.
 */
export const disposeModel = (model /*: any */) /*: void */ => {
  model.traverse(node => {
    if (node.geometry) node.geometry.dispose();
    // The bones of skinned meshes are stored in a texture.
    if (node.skeleton) node.skeleton.dispose();
    // The buffers of the instances are only freed when the mesh is disposed.
    if (node.isInstancedMesh) node.dispose();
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

const forEachTexture = (model /*: any */, callback /*: any => void */) => {
  model.traverse(node => {
    if (!node.material) return;
    const materials = Array.isArray(node.material)
      ? node.material
      : [node.material];
    materials.forEach(material => {
      Object.keys(material).forEach(key => {
        const value = material[key];
        if (value && value.isTexture) callback(value);
      });
    });
  });
};

/**
 * Downscale the images of the textures bigger than the given size. To be called
 * before the textures are uploaded to the GPU.
 */
export const downscaleTextures = async (
  modelFileScenes /*: Array<any> */,
  maxSize /*: number */
) /*: Promise<void> */ => {
  // Textures with different settings can share the same image.
  const sources /*: Set<any> */ = new Set();
  modelFileScenes.forEach(scene =>
    forEachTexture(scene, texture => {
      sources.add(texture.source);
    })
  );

  // Images are downscaled one at a time to limit the memory used.
  for (const source of sources) {
    const image = source.data;
    if (!image) continue;
    const scale = maxSize / Math.max(image.width, image.height);
    if (scale >= 1) continue;

    // $FlowFixMe[cannot-resolve-name]
    source.data = await createImageBitmap(image, {
      resizeWidth: Math.max(1, Math.round(image.width * scale)),
      resizeHeight: Math.max(1, Math.round(image.height * scale)),
      resizeQuality: 'high',
      premultiplyAlpha: 'none',
    });
    if (typeof image.close === 'function') image.close();
  }
};

/**
 * Upload the textures of the displayed model to the GPU now, and free the
 * decoded images of all the scenes of its file: they would otherwise stay in
 * memory for as long as the model, in addition to the GPU copy (like in the
 * game engine on mobile, see Model3DManager.ts).
 *
 * The textures can't be uploaded again: the model must be loaded again if
 * the WebGL context is lost.
 */
export const uploadTexturesAndFreeImages = (
  renderer /*: any */,
  displayedModel /*: any */,
  modelFileScenes /*: Array<any> */
) /*: void */ => {
  // Upload all the textures before freeing any image, as textures with
  // different settings can share the same image.
  forEachTexture(displayedModel, texture => renderer.initTexture(texture));
  modelFileScenes.forEach(scene =>
    forEachTexture(scene, texture => {
      if (texture.image && typeof texture.image.close === 'function') {
        texture.image.close();
      }
    })
  );
};

/**
 * Create the light used to render the 3D models, both in the previews and
 * in the viewer.
 */
export const createLight = () /*: any */ => {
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
