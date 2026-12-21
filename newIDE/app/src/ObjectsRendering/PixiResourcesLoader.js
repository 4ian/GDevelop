// @flow
import slugs from 'slugs';
import axios from 'axios';
import * as PIXI from 'pixi.js-legacy';
import { Spine, TextureAtlas } from '@esotericsoftware/spine-pixi-v7';
import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader';
import ResourcesLoader from '../ResourcesLoader';
import { loadFontFace } from '../Utils/FontFaceLoader';
import { checkIfCredentialsRequired } from '../Utils/CrossOrigin';
import { dracoDecoderPath } from '../Utils/DracoDecoder';
import { type ResourceKind } from '../ResourcesList/ResourceSource';
import {
  type PixiSpritesheetData,
  makePixiSpritesheetDataFromGrid,
  normalizeSpritesheetJsonData,
  readSpritesheetEmbeddedData,
  readSpritesheetGrid,
  spritesheetGridImageKey,
} from '../ObjectEditor/Editors/Spritesheet/SpritesheetData';
const gd: libGDevelop = global.gd;

type SpineTextureAtlasOrLoadingError = {|
  // $FlowFixMe[value-as-type]
  textureAtlas: ?TextureAtlas,
  atlasAlias: ?string,
  loadingError: ?Error,
  loadingErrorReason:
    | null
    | 'invalid-atlas-resource'
    | 'missing-texture-resources'
    | 'atlas-resource-loading-error',
|};

/**
 * Aliases registered into `PIXI.Assets`. Pass them to `Spine.from(...)` to
 * instantiate a Spine container.
 */
export type SpineAliases = {|
  skeletonAlias: string,
  atlasAlias: string,
|};

export type SpineDataOrLoadingError = {|
  aliases: ?SpineAliases,
  loadingError: ?Error,
  loadingErrorReason:
    | null
    | 'invalid-spine-resource'
    | 'missing-texture-atlas-name'
    | 'spine-resource-loading-error'
    // Atlas loading error reasons:
    | 'invalid-atlas-resource'
    | 'missing-texture-resources'
    | 'atlas-resource-loading-error',
|};

export type SpritesheetOrLoadingError = {|
  spritesheet: ?PIXI.Spritesheet,
  loadingError: ?Error,
  loadingErrorReason:
    | null
    | 'invalid-spritesheet-resource'
    | 'spritesheet-json-loading-error'
    | 'missing-spritesheet-image-field'
    | 'invalid-spritesheet-image-resource'
    | 'spritesheet-pixi-loading-error',
|};

type ResourcePromise<T> = { [resourceName: string]: Promise<T> };

/**
 * Release the GPU memory of a 3D model, and the decoded images of its
 * textures: they would otherwise stay in memory until garbage collected.
 */
// $FlowFixMe[value-as-type]
const dispose3DModel = (model: THREE.THREE_ADDONS.GLTF) => {
  model.scene.traverse(object => {
    if (object.geometry) object.geometry.dispose();
    const materials = Array.isArray(object.material)
      ? object.material
      : object.material
      ? [object.material]
      : [];
    for (const material of materials) {
      for (const key in material) {
        const texture = material[key];
        if (!texture || !texture.isTexture) continue;
        texture.dispose();
        const image = texture.image;
        if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap)
          image.close();
      }
      material.dispose();
    }
  });
};

let loadedBitmapFonts = {};
let loadedFontFamilies = {};

type LoadedTexture = {|
  pixiTexture: any,
  // The URL the texture was loaded from. Left undefined when it's not meaningful
  // for change detection (the invalid placeholder texture, video textures…).
  // When set, it's used to detect whether a resource actually changed and skip
  // reload when we can.
  loadedFromUrl?: string,
|};

// The PIXI textures loaded (or loading) for image/video resources, by name.
const loadedOrLoadingPixiTextures = (() => {
  let entriesByResourceName: { [resourceName: string]: LoadedTexture } = {};
  return {
    clear() {
      entriesByResourceName = {};
    },
    getAllEntries(): Array<LoadedTexture> {
      return Object.keys(entriesByResourceName).map(
        resourceName => entriesByResourceName[resourceName]
      );
    },
    get(resourceName: string): LoadedTexture | void {
      return entriesByResourceName[resourceName];
    },
    getPixiTexture(resourceName: string): any {
      const entry = entriesByResourceName[resourceName];
      return entry ? entry.pixiTexture : undefined;
    },
    // Store a texture, optionally with the URL it was loaded from. Omit
    // `loadedFromUrl` for textures whose changes must never be detected from the
    // URL (the invalid placeholder, video textures…), so they're always reloaded.
    set({
      resourceName,
      pixiTexture,
      loadedFromUrl,
    }: {|
      resourceName: string,
      pixiTexture: any,
      loadedFromUrl?: string,
    |}) {
      entriesByResourceName[resourceName] = { pixiTexture, loadedFromUrl };
    },
    delete(resourceName: string) {
      delete entriesByResourceName[resourceName];
    },
    // Names of resources (other than `resourceName`) whose texture is the
    // very same object, i.e. that point to the same loaded file/URL.
    getResourceNamesSharingPixiTexture(
      resourceName: string,
      pixiTexture: any
    ): Array<string> {
      return Object.keys(entriesByResourceName).filter(
        otherName =>
          otherName !== resourceName &&
          entriesByResourceName[otherName].pixiTexture === pixiTexture
      );
    },
  };
})();

const invalidTexture = PIXI.Texture.from('res/invalid_texture.png');
const loadingTexture = PIXI.Texture.from(
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAAA1BMVEXX19f5cgrAAAAAAXRSTlMz/za5cAAAAApJREFUCNdjQAMAABAAAbSqgB8AAAAASUVORK5CYII='
);
// $FlowFixMe[value-as-type]
let loadedOrLoadingThreeTextures: ResourcePromise<THREE.Texture> = {};
// $FlowFixMe[value-as-type]
let loadedOrLoadingThreeMaterials: ResourcePromise<THREE.Material> = {};
// $FlowFixMe[value-as-type]
let loadedOrLoading3DModelPromises: ResourcePromise<THREE.THREE_ADDONS.GLTF> = {};
let spineAtlasPromises: ResourcePromise<SpineTextureAtlasOrLoadingError> = {};
let spineDataPromises: ResourcePromise<SpineDataOrLoadingError> = {};
let spritesheetPromises: ResourcePromise<SpritesheetOrLoadingError> = {};

/** Promise to serialize reloads of resources, to avoid race conditions. */
let ongoingResourceReloads: Promise<void> | null = null;

/**
 * Ensure only one reload of a resource is being done at a time.
 * Avoid race conditions when multiple SceneEditors are open.
 */
let pendingResourceReloadPromises: {
  [resourceName: string]: Promise<void>,
} = {};

/**
 * Pending cleanup timers for the dedup entries above. We hold each entry for a
 * short window after a reload completes so that other editors which call
 * `reloadResource` shortly after still dedup against the resolved promise
 * instead of starting a fresh `_doReloadResource` that would re-destroy the
 * just-loaded texture (and crash any tab still rendering it).
 */
const pendingResourceReloadCleanupTimers: {
  [resourceName: string]: TimeoutID,
} = {};
const RESOURCE_RELOAD_DEDUP_COOLDOWN_MS = 500;

// $FlowFixMe[value-as-type]
const createInvalidModel = (): GLTF => {
  /**
   * The invalid model is a box with magenta (#ff00ff) faces, to be
   * easily spotted if rendered on screen.
   */
  const group = new THREE.Group();
  group.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: '#ff00ff' })
    )
  );
  return {
    scene: group,
    animations: [],
    cameras: [],
    scenes: [],
    asset: {},
    userData: {},
    parser: null,
  };
};
// $FlowFixMe[value-as-type]
const invalidModel: GLTF = createInvalidModel();

let gltfLoader = null;
const getOrCreateGltfLoader = () => {
  if (!gltfLoader) {
    gltfLoader = new GLTFLoader();
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoDecoderPath);
    gltfLoader.setDRACOLoader(dracoLoader);
  }
  return gltfLoader;
};

const load3DModel = (
  project: gdProject,
  resourceName: string
  // $FlowFixMe[value-as-type]
): Promise<THREE.THREE_ADDONS.GLTF> => {
  if (
    resourceName.length === 0 ||
    !project.getResourcesManager().hasResource(resourceName)
  )
    return Promise.resolve(invalidModel);

  const resource = project.getResourcesManager().getResource(resourceName);
  if (resource.getKind() !== 'model3D') return Promise.resolve(invalidModel);

  const url = ResourcesLoader.getResourceFullUrl(project, resourceName, {
    isResourceForPixi: true,
  });

  const gltfLoader = getOrCreateGltfLoader();
  gltfLoader.withCredentials = checkIfCredentialsRequired(url);
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      gltf => {
        traverseToRemoveMetalnessFromMeshes(gltf.scene);
        resolve(gltf);
      },
      undefined,
      error => {
        reject(error);
      }
    );
  });
};

const determineCrossOrigin = (url: string) => {
  // Any resource stored on the GDevelop Cloud buckets needs the "credentials" of the user,
  // i.e: its gdevelop.io cookie, to be passed.
  if (checkIfCredentialsRequired(url)) return 'use-credentials';

  // For other resources, use "anonymous" as done by default by PixiJS. Note that using `false`
  // to not having `crossorigin` at all would NOT work because the browser would taint the
  // loaded resource so that it can't be read/used in a canvas (it's only working for display `<img>` on screen).
  return 'anonymous';
};

const getPixiScaleMode = (imageResource: gdImageResource): number =>
  imageResource.isSmooth() ? PIXI.SCALE_MODES.LINEAR : PIXI.SCALE_MODES.NEAREST;

const applyPixiTextureSettings = (resource: gdResource, texture: any) => {
  if (resource.getKind() !== 'image') return;

  texture.baseTexture.scaleMode = getPixiScaleMode(
    gd.asImageResource(resource)
  );
};

const applyThreeTextureSettings = (
  resource: gdResource,
  // $FlowFixMe[value-as-type]
  threeTexture: THREE.Texture
) => {
  if (resource.getKind() !== 'image') return;

  const imageResource = gd.asImageResource(resource);
  const filter = imageResource.isSmooth()
    ? THREE.LinearFilter
    : THREE.NearestFilter;
  threeTexture.magFilter = filter;
  threeTexture.minFilter = filter;
};

// If modifying this function, make sure to update Resource3DPreview.worker.js copy.
// $FlowFixMe[value-as-type]
const removeMetalness = (material: THREE.Material): void => {
  if (material.metalness) {
    material.metalness = 0;
  }
};

// If modifying this function, make sure to update Resource3DPreview.worker.js copy.
// $FlowFixMe[value-as-type]
const removeMetalnessFromMesh = (node: THREE.Object3D): void => {
  // $FlowFixMe[value-as-type]
  const mesh = (node: THREE.Mesh);
  if (!mesh.material) {
    return;
  }
  if (Array.isArray(mesh.material)) {
    for (let index = 0; index < mesh.material.length; index++) {
      removeMetalness(mesh.material[index]);
    }
  } else {
    removeMetalness(mesh.material);
  }
};

// $FlowFixMe[value-as-type]
const traverseToRemoveMetalnessFromMeshes = (node: THREE.Object3D) =>
  node.traverse(removeMetalnessFromMesh);

export const readEmbeddedResourcesMapping = (
  resource: gdResource
): {} | null => {
  const metadataString = resource.getMetadata();
  try {
    const metadata = JSON.parse(metadataString);
    if (
      !metadata.embeddedResourcesMapping ||
      typeof metadata.embeddedResourcesMapping !== 'object'
    ) {
      return null;
    }

    return metadata.embeddedResourcesMapping;
  } catch (err) {
    return null;
  }
};

const getEmbedderResources = (
  project: gdProject,
  embeddedResourceName: string,
  embedderResourceKind: ResourceKind
): Array<gdResource> => {
  const resourcesManager = project.getResourcesManager();
  const embedderResources: Array<gdResource> = [];

  for (const resourceName of resourcesManager
    .getAllResourceNames()
    .toJSArray()) {
    if (embeddedResourceName === resourceName) {
      continue;
    }

    const possibleEmbedderResource = resourcesManager.getResource(resourceName);
    if (possibleEmbedderResource.getKind() !== embedderResourceKind) {
      continue;
    }

    const embeddedResourcesMapping = readEmbeddedResourcesMapping(
      possibleEmbedderResource
    );
    if (!embeddedResourcesMapping) {
      continue;
    }

    const mappedResources = Object.values(embeddedResourcesMapping);
    if (mappedResources.includes(embeddedResourceName)) {
      embedderResources.push(possibleEmbedderResource);
    }
  }

  return embedderResources;
};

/**
 * Expose functions to load PIXI textures or fonts, given the names of
 * resources and a gd.Project.
 *
 * This internally uses ResourcesLoader to get the URL of the resources.
 */
export default class PixiResourcesLoader {
  /**
   * Forget and unload everything that was loaded (typically, when a project is closed).
   *
   * Just dropping the references is not enough: PIXI.Assets (and PIXI.utils caches)
   * keep the textures, and so their decoded images, alive - which would accumulate
   * the textures of every project opened during the session.
   */
  static async burstCache(): Promise<void> {
    const pixiTextureEntries = loadedOrLoadingPixiTextures.getAllEntries();
    const threeTexturePromises = Object.keys(loadedOrLoadingThreeTextures).map(
      key => loadedOrLoadingThreeTextures[key]
    );
    const threeMaterialPromises = Object.keys(
      loadedOrLoadingThreeMaterials
    ).map(key => loadedOrLoadingThreeMaterials[key]);
    const threeModelPromises = Object.keys(loadedOrLoading3DModelPromises).map(
      key => loadedOrLoading3DModelPromises[key]
    );
    const spineAliases = [
      ...Object.keys(spineAtlasPromises),
      ...Object.keys(spineDataPromises),
    ];

    loadedBitmapFonts = {};
    loadedFontFamilies = {};
    loadedOrLoadingPixiTextures.clear();
    loadedOrLoadingThreeTextures = {};
    loadedOrLoadingThreeMaterials = {};
    loadedOrLoading3DModelPromises = {};
    spineAtlasPromises = {};
    spineDataPromises = {};
    ongoingResourceReloads = null;
    pendingResourceReloadPromises = {};

    const logUnloadError = (error: Error) => {
      console.warn('Error while unloading a resource (ignored):', error);
    };

    // Several resources can share the same texture (same file): unload it once.
    const unloadedPixiTextures = new Set<any>();
    const pixiTextureUnloadPromises = pixiTextureEntries.map(
      async ({ pixiTexture, loadedFromUrl }) => {
        if (
          !pixiTexture ||
          pixiTexture === invalidTexture ||
          pixiTexture === loadingTexture ||
          unloadedPixiTextures.has(pixiTexture)
        )
          return;
        unloadedPixiTextures.add(pixiTexture);

        if (
          loadedFromUrl &&
          PIXI.Assets.cache.has(loadedFromUrl) &&
          PIXI.Assets.cache.get(loadedFromUrl) === pixiTexture
        ) {
          // Loaded with PIXI.Assets.load: let it remove it from its cache.
          await PIXI.Assets.unload(loadedFromUrl);
        } else if (!pixiTexture.destroyed) {
          // Created with PIXI.Texture.from (videos, textures loaded synchronously):
          // destroying the base texture removes it from PIXI.utils caches.
          pixiTexture.destroy(true);
        }
      }
    );

    // Three.js textures, materials and models are only cached here (already
    // emptied above): release them when they are loaded, without waiting for
    // it, as some of them may never finish loading (e.g. a failed image).
    threeTexturePromises.forEach(promise =>
      promise.then(threeTexture => threeTexture.dispose(), logUnloadError)
    );
    threeMaterialPromises.forEach(promise =>
      promise.then(material => material.dispose(), logUnloadError)
    );
    threeModelPromises.forEach(promise =>
      promise.then(model => {
        if (model !== invalidModel) dispose3DModel(model);
      }, logUnloadError)
    );

    // Wait for PIXI.Assets to forget the unloaded files, so that a file used
    // by the next project (e.g. from the asset store) is loaded again instead
    // of reusing a texture being destroyed.
    await Promise.all([
      ...pixiTextureUnloadPromises.map(promise =>
        promise.catch(logUnloadError)
      ),
      ...spineAliases.map(alias =>
        PIXI.Assets.unload(alias).catch(logUnloadError)
      ),
    ]);

    if (spineAliases.length > 0) {
      for (const cacheKey of Object.keys(Spine.skeletonCache)) {
        delete Spine.skeletonCache[cacheKey];
      }
      // See _doReloadResource: PIXI.Assets.resolver keeps data passed to `PIXI.Assets.add`.
      PIXI.Assets.resolver.prefer();
    }
  }

  static async _reloadEmbedderResources(
    project: gdProject,
    embeddedResourceName: string,
    embedderResourceKind: ResourceKind
  ) {
    const embeddedResources = getEmbedderResources(
      project,
      embeddedResourceName,
      embedderResourceKind
    );

    if (embeddedResources.length === 0) {
      return;
    }

    console.log(
      `Reloading resources embedding ${embeddedResourceName}: ${embeddedResources
        .map(embeddedResource => embeddedResource.getName())
        .join(', ')}`
    );
    await Promise.all(
      embeddedResources.map(async embeddedResource => {
        const result = await this._doReloadResource(
          project,
          embeddedResource.getName()
        );
        return result;
      })
    );
    console.log(
      `Finished reloading resources embedding ${embeddedResourceName}.`
    );
  }

  static async _doReloadResource(project: gdProject, resourceName: string) {
    const loadedEntry = loadedOrLoadingPixiTextures.get(resourceName);
    const loadedTexture = loadedEntry ? loadedEntry.pixiTexture : undefined;

    // Optimization: if this is an image resource whose resolved URL did not
    // change since it was loaded, its content is identical and there's no need
    // to unload and re-fetch it (which is expensive and visually disruptive).
    // This makes reloading "every resource of an edited object" cheap when only
    // a few of them actually changed: editing one animation no longer re-fetches
    // every other animation's frames.
    //
    // It's only safe to skip when we are *certain* the content is unchanged:
    // - cloud projects: any change yields a new immutable URL;
    // - local files: the URL carries a cache-busting token that only changes
    //   when `burstUrlsCacheForResources`/`burstAllUrlsCache` was called (which
    //   every "resource content changed" code path does).
    // In any other case (texture not loaded yet, invalid/loading texture, no
    // recorded URL, or a non-image resource), we fall back to a full reload.
    //
    // A change of settings (like the smoothing) also does a full reload: the
    // texture is replaced instead of having its parameters changed, as the
    // parameters of a texture already on the GPU are not always taken into
    // account by the scene editor.
    const resourcesManager = project.getResourcesManager();
    if (
      loadedEntry &&
      loadedEntry.loadedFromUrl !== undefined &&
      loadedEntry.pixiTexture !== invalidTexture &&
      loadedEntry.pixiTexture !== loadingTexture &&
      loadedEntry.pixiTexture.baseTexture &&
      !loadedEntry.pixiTexture.baseTexture.destroyed &&
      resourcesManager.hasResource(resourceName) &&
      resourcesManager.getResource(resourceName).getKind() === 'image'
    ) {
      const currentUrl = ResourcesLoader.getResourceFullUrl(
        project,
        resourceName,
        { isResourceForPixi: true }
      );
      const imageResource = gd.asImageResource(
        resourcesManager.getResource(resourceName)
      );
      if (
        currentUrl === loadedEntry.loadedFromUrl &&
        loadedEntry.pixiTexture.baseTexture.scaleMode ===
          getPixiScaleMode(imageResource)
      ) {
        console.info(
          `Resource "${resourceName}" file/URL and settings are unchanged: keeping the already loaded texture (no reload needed).`
        );
        return;
      }
    }

    if (loadedTexture) {
      // Remove the cached texture (and its URL) BEFORE awaiting the unload.
      // PIXI.Assets.unload destroys the BaseTexture synchronously, which sets
      // baseTexture to null on the texture. If getPIXITexture is called before
      // the cache entry is removed, it would return the destroyed texture.
      loadedOrLoadingPixiTextures.delete(resourceName);

      // Check if another resource still references the same texture object
      // (happens when multiple resources point to the same file/URL).
      // If so, skip PIXI.Assets.unload to avoid destroying the shared
      // BaseTexture — the other resource's entry still needs it.
      const otherResourcesWithSameLoadedTexture = loadedOrLoadingPixiTextures.getResourceNamesSharingPixiTexture(
        resourceName,
        loadedTexture
      );

      if (otherResourcesWithSameLoadedTexture.length > 0) {
        console.info(
          `Texture for resource "${resourceName}", which being reloaded, is still referenced by other resources: ${otherResourcesWithSameLoadedTexture.join(
            ', '
          )}. Skipping unload for it.`
        );
        return;
      } else {
        // Texture should be unloaded.
        if (
          loadedTexture.textureCacheIds &&
          loadedTexture !== invalidTexture &&
          loadedTexture !== loadingTexture
        ) {
          console.info(
            `Unloading texture cache for resource "${resourceName}".`
          );
          // The property textureCacheIds indicates that the PIXI.Texture object has some
          // items cached in PIXI caches (PIXI.utils.BaseTextureCache and PIXI.utils.TextureCache).
          // PIXI.Assets.unload will handle the clearing of those caches.
          await PIXI.Assets.unload(loadedTexture.textureCacheIds);
        } else {
          console.info(
            `Texture for resource "${resourceName}" was invalid or has no textureCacheIds (so nothing to unload).`
          );
        }
      }

      // Also reload any resource embedding this resource:
      await this._reloadEmbedderResources(project, resourceName, 'atlas');
      await this._reloadEmbedderResources(project, resourceName, 'spritesheet');
    }

    await PixiResourcesLoader.loadTextures(project, [resourceName]);

    if (loadedOrLoading3DModelPromises[resourceName]) {
      delete loadedOrLoading3DModelPromises[resourceName];
    }
    // $FlowFixMe[invalid-computed-prop]
    if (loadedFontFamilies[resourceName]) {
      // $FlowFixMe[prop-missing]
      delete loadedFontFamilies[resourceName];
    }
    // $FlowFixMe[invalid-computed-prop]
    if (loadedBitmapFonts[resourceName]) {
      // $FlowFixMe[prop-missing]
      delete loadedBitmapFonts[resourceName];
    }
    if (loadedOrLoadingThreeTextures[resourceName]) {
      const threeTexture = await loadedOrLoadingThreeTextures[resourceName];
      threeTexture.dispose();
      delete loadedOrLoadingThreeTextures[resourceName];
    }
    if (spineAtlasPromises[resourceName]) {
      // TODO: only unload if no other resources pointing to the same Spine Atlas?
      await PIXI.Assets.unload(resourceName).catch(() => {});
      delete spineAtlasPromises[resourceName];

      // Also reload any resource embedding this resource:
      await this._reloadEmbedderResources(project, resourceName, 'spine');
    }
    if (spineDataPromises[resourceName]) {
      // Drop SkeletonData entries cached by Spine.from for this skeleton alias,
      // so that next instantiation re-parses with the (possibly updated) atlas.
      const cachePrefix = `${resourceName}-`;
      for (const cacheKey of Object.keys(Spine.skeletonCache)) {
        if (cacheKey.startsWith(cachePrefix)) {
          delete Spine.skeletonCache[cacheKey];
        }
      }

      await PIXI.Assets.unload(resourceName);
      delete spineDataPromises[resourceName];

      // This line allows us to avoid issue https://github.com/pixijs/pixijs/issues/10069.
      // PIXI.Assets.resolver caches data that was passed to `PIXI.Assets.add`, even if resource was unloaded.
      // So every time we unload spine resources, we need to call it to clean the resolver cache
      // and pick up fresh data next time we call `getSpineData`.
      PIXI.Assets.resolver.prefer();
    }
    if (spritesheetPromises[resourceName]) {
      delete spritesheetPromises[resourceName];
    }

    const matchingMaterialCacheKeys = Object.keys(
      loadedOrLoadingThreeMaterials
    ).filter(key => key.startsWith(resourceName));
    if (matchingMaterialCacheKeys.length > 0) {
      await Promise.all(
        matchingMaterialCacheKeys.map(async key => {
          const material = await loadedOrLoadingThreeMaterials[key];
          material.dispose();
          delete loadedOrLoadingThreeMaterials[key];
        })
      );
    }
  }

  static async reloadResource(project: gdProject, resourceName: string) {
    // If a reload for this specific resource is already pending (still
    // running, or recently completed within the cooldown window), wait for
    // it instead of queuing a duplicate. This prevents a race condition when
    // multiple SceneEditors are open: both get notified of a resource change
    // and both call reloadResource. Without deduplication, the second reload
    // would unload the texture that was just freshly loaded by the first,
    // destroying textures that active renderers are already using.
    if (pendingResourceReloadPromises[resourceName]) {
      await pendingResourceReloadPromises[resourceName];
      return;
    }

    const currentReload = (ongoingResourceReloads || Promise.resolve()).then(
      () => {
        console.log(`Starting reload of resource "${resourceName}".`);
        return this._doReloadResource(project, resourceName);
      }
    );
    ongoingResourceReloads = currentReload;
    pendingResourceReloadPromises[resourceName] = currentReload;
    try {
      await currentReload;
    } finally {
      console.log(`Finished reload of resource "${resourceName}".`);
      // Keep the dedup entry alive for a short cooldown so other editors
      // calling reloadResource right after completion still dedup against
      // the resolved promise. The timer is cancelled if a fresh reload is
      // requested in the meantime.
      if (pendingResourceReloadCleanupTimers[resourceName]) {
        clearTimeout(pendingResourceReloadCleanupTimers[resourceName]);
      }
      pendingResourceReloadCleanupTimers[resourceName] = setTimeout(() => {
        if (pendingResourceReloadPromises[resourceName] === currentReload) {
          delete pendingResourceReloadPromises[resourceName];
        }
        delete pendingResourceReloadCleanupTimers[resourceName];
      }, RESOURCE_RELOAD_DEDUP_COOLDOWN_MS);
      if (ongoingResourceReloads === currentReload) {
        ongoingResourceReloads = null;
        console.log(`No more reload are queued.`);
      }
    }
  }
  /**
   * (Re)load the PIXI texture represented by the given resources.
   */
  static async loadTextures(
    project: gdProject,
    resourceNames: Array<string>
  ): Promise<void> {
    const resourcesManager = project.getResourcesManager();

    const imageResources = resourceNames
      .map(resourceName => {
        if (!resourcesManager.hasResource(resourceName)) {
          return null;
        }
        const resource = resourcesManager.getResource(resourceName);
        if (resource.getKind() !== 'image') {
          return null;
        }
        return resource;
      })
      .filter(Boolean);
    const videoResources = resourceNames
      .map(resourceName => {
        if (!resourcesManager.hasResource(resourceName)) {
          return null;
        }
        const resource = resourcesManager.getResource(resourceName);
        if (resource.getKind() !== 'video') {
          return null;
        }
        return resource;
      })
      .filter(Boolean);

    const allResources = [...imageResources, ...videoResources];
    if (allResources.length === 0) {
      return;
    }

    console.log(
      `Loading textures for resources ${allResources
        .map(resource => resource.getName())
        .join(', ')}...`
    );

    await Promise.all([
      ...imageResources.map(async resource => {
        const resourceName = resource.getName();
        try {
          const url = ResourcesLoader.getResourceFullUrl(
            project,
            resourceName,
            {
              isResourceForPixi: true,
            }
          );
          PIXI.Assets.setPreferences({
            preferWorkers: false,
            preferCreateImageBitmap: false,
            crossOrigin: determineCrossOrigin(url),
          });
          const loadedTexture = await PIXI.Assets.load(url);
          if (!loadedTexture) {
            throw new Error(
              `Texture loading for "${url}" returned null/undefined.`
            );
          }

          loadedOrLoadingPixiTextures.set({
            resourceName,
            pixiTexture: loadedTexture,
            loadedFromUrl: url,
          });
          // TODO What if 2 assets share the same file with different settings?
          applyPixiTextureSettings(resource, loadedTexture);
        } catch (error) {
          loadedOrLoadingPixiTextures.set({
            resourceName,
            pixiTexture: invalidTexture,
          });
          console.error(
            `Unable to load file ${resource.getFile()} for image resource ${resourceName}:`,
            error ? error : '(unknown error)'
          );
        }
      }),
      ...videoResources.map(async resource => {
        const resourceName = resource.getName();
        try {
          const url = ResourcesLoader.getResourceFullUrl(
            project,
            resourceName,
            {
              isResourceForPixi: true,
            }
          );

          const videoTexture = PIXI.Texture.from(url, {
            scaleMode: PIXI.SCALE_MODES.LINEAR,
            resourceOptions: {
              autoPlay: false,
              // If autoLoad is set to false (instinctive choice given that the code
              // calls the load method on the base texture), the video is displayed
              // as a black rectangle.
              autoLoad: true,
              // crossorigin does not have a typo (with regards to PIXI.Assets.setPreferences that
              // uses a crossOrigin parameter). See https://pixijs.download/dev/docs/PIXI.html#autoDetectResource.
              crossorigin: determineCrossOrigin(url),
            },
          });
          if (!videoTexture) {
            console.error(`Texture loading for ${url} returned nothing`);
            loadedOrLoadingPixiTextures.set({
              resourceName,
              pixiTexture: invalidTexture,
            });
          } else {
            loadedOrLoadingPixiTextures.set({
              resourceName,
              pixiTexture: videoTexture,
            });
            videoTexture.baseTexture.resource.load().catch(error => {
              console.error(
                `Unable to load video texture from url ${url}:`,
                error
              );
              loadedOrLoadingPixiTextures.set({
                resourceName,
                pixiTexture: invalidTexture,
              });
            });
          }
        } catch (error) {
          console.error(
            `Unable to load file ${resource.getFile()} for video resource ${resourceName}:`,
            error ? error : '(unknown error)'
          );
        }
      }),
    ]);
  }

  /**
   * Return the PIXI texture represented by the given resource.
   * If not loaded, it will load it.
   * @returns The PIXI.Texture to be used. It can be loading, so you
   * should listen to PIXI.Texture `update` event, and refresh your object
   * if this event is triggered.
   */
  static getPIXITexture(project: gdProject, resourceName: string): any {
    const existingPixiTexture = loadedOrLoadingPixiTextures.getPixiTexture(
      resourceName
    );
    if (existingPixiTexture) {
      // Extra safety: If the texture's baseTexture was destroyed somehow,
      // evict it from the cache and recreate it below.
      if (
        !existingPixiTexture.baseTexture ||
        existingPixiTexture.baseTexture.destroyed
      ) {
        console.warn(
          `Texture for resource "${resourceName}" was requested but destroyed. Evicting it from the cache and recreating it.`
        );
        loadedOrLoadingPixiTextures.delete(resourceName);

        // Then we let the new texture be loaded below.
      } else {
        return existingPixiTexture;
      }
    }

    if (
      resourceName.length === 0 ||
      !project.getResourcesManager().hasResource(resourceName)
    )
      return invalidTexture;

    const resource = project.getResourcesManager().getResource(resourceName);
    if (resource.getKind() !== 'image') return invalidTexture;

    const url = ResourcesLoader.getResourceFullUrl(project, resourceName, {
      isResourceForPixi: true,
    });
    const pixiTexture = PIXI.Texture.from(url, {
      resourceOptions: {
        crossorigin: determineCrossOrigin(url),
        autoLoad: false,
      },
    });
    if (!pixiTexture) {
      console.error(`Texture loading for ${url} returned nothing`);
      loadedOrLoadingPixiTextures.set({
        resourceName,
        pixiTexture: invalidTexture,
      });
      return invalidTexture;
    }
    loadedOrLoadingPixiTextures.set({
      resourceName,
      pixiTexture,
      loadedFromUrl: url,
    });
    pixiTexture.baseTexture.resource.load().catch(error => {
      console.error(`Unable to load texture from url ${url}:`, error);
      loadedOrLoadingPixiTextures.set({
        resourceName,
        pixiTexture: invalidTexture,
      });
    });

    applyPixiTextureSettings(resource, pixiTexture);

    if (!pixiTexture.baseTexture || pixiTexture.baseTexture.destroyed) {
      console.error(
        `Texture for resource "${resourceName}" was requested, loaded, but still has no baseTexture.`
      );
      return invalidTexture;
    }

    return pixiTexture;
  }

  /**
   * Return the three.js texture associated to the specified resource name.
   * Returns a placeholder texture if not found.
   * @param project The project
   * @param resourceName The name of the resource
   * @returns The requested texture, or a placeholder if not found.
   */
  static async getThreeTexture(
    project: gdProject,
    resourceName: string
    // $FlowFixMe[value-as-type]
  ): Promise<THREE.Texture> {
    const loadedOrLoadingPromise = loadedOrLoadingThreeTextures[resourceName];
    // $FlowFixMe[constant-condition]
    if (loadedOrLoadingPromise) return loadedOrLoadingPromise;

    // Texture is not loaded, load it now from the PixiJS texture.
    // TODO (3D) - optimization: don't load the PixiJS Texture if not used by PixiJS.
    // TODO (3D) - optimization: Ideally we could even share the same WebGL texture.
    const pixiTexture = PixiResourcesLoader.getPIXITexture(
      project,
      resourceName
    );

    if (!pixiTexture.baseTexture.valid) {
      // Post pone texture update if texture is not loaded.
      return new Promise(resolve => {
        pixiTexture.once('update', () =>
          resolve(this.getThreeTexture(project, resourceName))
        );
      });
    }

    // @ts-ignore - source does exist on resource.
    const image = pixiTexture.baseTexture.resource.source;
    if (!(image instanceof HTMLImageElement)) {
      throw new Error(
        `Can't load texture for resource "${resourceName}" as it's not an image.`
      );
    }

    const threeTexture = new THREE.Texture(image);
    threeTexture.wrapS = THREE.RepeatWrapping;
    threeTexture.wrapT = THREE.RepeatWrapping;
    threeTexture.colorSpace = THREE.SRGBColorSpace;
    threeTexture.needsUpdate = true;

    const resource = project.getResourcesManager().getResource(resourceName);
    applyThreeTextureSettings(resource, threeTexture);

    return (loadedOrLoadingThreeTextures[resourceName] = Promise.resolve(
      threeTexture
    ));
  }

  /**
   * Return the three.js material associated to the specified resource name.
   * @param project The project
   * @param resourceName The name of the resource
   * @param options Set if the material should be transparent or not.
   * @returns The requested material.
   */
  static async getThreeMaterial(
    project: gdProject,
    resourceName: string,
    {
      useTransparentTexture,
      forceBasicMaterial,
    }: {|
      useTransparentTexture: boolean,
      forceBasicMaterial: boolean,
    |}
  ): // $FlowFixMe[value-as-type]
  Promise<THREE.Material> {
    const cacheKey = `${resourceName}|transparent:${useTransparentTexture.toString()}|basic:${forceBasicMaterial.toString()}`;
    const loadedOrLoadingPromise = loadedOrLoadingThreeMaterials[cacheKey];
    // $FlowFixMe[constant-condition]
    if (loadedOrLoadingPromise) return loadedOrLoadingPromise;

    return (loadedOrLoadingThreeMaterials[cacheKey] = this.getThreeTexture(
      project,
      resourceName
    ).then(texture => {
      const material = forceBasicMaterial
        ? new THREE.MeshBasicMaterial({
            map: texture,
            side: useTransparentTexture ? THREE.DoubleSide : THREE.FrontSide,
            transparent: useTransparentTexture,
            vertexColors: true,
          })
        : new THREE.MeshStandardMaterial({
            map: texture,
            side: useTransparentTexture ? THREE.DoubleSide : THREE.FrontSide,
            transparent: useTransparentTexture,
            metalness: 0,
            vertexColors: true,
          });

      return material;
    }));
  }

  /**
   * Return the three.js material associated to the specified resource name.
   * @param project The project
   * @param resourceName The name of the resource
   * @param options
   * @returns The requested material.
   */
  static get3DModel(
    project: gdProject,
    resourceName: string
    // $FlowFixMe[value-as-type]
  ): Promise<THREE.THREE_ADDONS.GLTF> {
    const promise = loadedOrLoading3DModelPromises[resourceName];
    // $FlowFixMe[constant-condition]
    if (promise) return promise;

    const loadingPromise = load3DModel(project, resourceName);
    loadedOrLoading3DModelPromises[resourceName] = loadingPromise;
    return loadingPromise;
  }

  /**
   * Pre-load the texture atlas for a Spine asset and register it in PIXI.Assets
   * under the resource name as alias.
   *
   * The texture pages already loaded by ImageManager are forwarded via the
   * `data.images` metadata so the v7 atlas loader does not re-fetch them.
   *
   * @param project The project
   * @param spineTextureAtlasName The name of the atlas texture resource.
   */
  static async _getSpineTextureAtlas(
    project: gdProject,
    spineTextureAtlasName: string
  ): Promise<SpineTextureAtlasOrLoadingError> {
    const promise = spineAtlasPromises[spineTextureAtlasName];
    // $FlowFixMe[constant-condition]
    if (promise) return promise;

    if (!spineTextureAtlasName) {
      return {
        textureAtlas: null,
        atlasAlias: null,
        loadingError: null,
        loadingErrorReason: 'invalid-atlas-resource',
      };
    }

    const resourceManager = project.getResourcesManager();
    if (
      spineTextureAtlasName.length === 0 ||
      !resourceManager.hasResource(spineTextureAtlasName)
    ) {
      return {
        textureAtlas: null,
        atlasAlias: null,
        loadingError: null,
        loadingErrorReason: 'invalid-atlas-resource',
      };
    }

    const resource = resourceManager.getResource(spineTextureAtlasName);
    if (resource.getKind() !== 'atlas') {
      return {
        textureAtlas: null,
        atlasAlias: null,
        loadingError: null,
        loadingErrorReason: 'invalid-atlas-resource',
      };
    }

    const embeddedResourcesMapping = readEmbeddedResourcesMapping(resource);
    const textureAtlasMappingEntries = embeddedResourcesMapping
      ? Object.entries(embeddedResourcesMapping)
      : [];
    if (!textureAtlasMappingEntries.length) {
      return {
        textureAtlas: null,
        atlasAlias: null,
        loadingError: null,
        loadingErrorReason: 'missing-texture-resources',
      };
    }

    // The v7 atlas loader expects BaseTexture instances when sharing pages
    // with already-loaded textures.
    const images = textureAtlasMappingEntries.reduce(
      (imagesMapping, [relatedPath, resourceName]) => {
        if (typeof resourceName === 'string') {
          imagesMapping[relatedPath] = this.getPIXITexture(
            project,
            resourceName
          ).baseTexture;
        }
        return imagesMapping;
      },
      {}
    );

    return (spineAtlasPromises[spineTextureAtlasName] = new Promise(resolve => {
      const atlasUrl = ResourcesLoader.getResourceFullUrl(
        project,
        spineTextureAtlasName,
        {
          isResourceForPixi: true,
        }
      );
      PIXI.Assets.setPreferences({
        preferWorkers: false,
        crossOrigin: checkIfCredentialsRequired(atlasUrl)
          ? 'use-credentials'
          : 'anonymous',
      });
      PIXI.Assets.add({
        alias: spineTextureAtlasName,
        src: atlasUrl,
        data: { images },
      });
      PIXI.Assets.load(spineTextureAtlasName).then(
        textureAtlas => {
          resolve({
            textureAtlas,
            atlasAlias: spineTextureAtlasName,
            loadingError: null,
            loadingErrorReason: null,
          });
        },
        err => {
          console.error(
            `Error while loading Spine atlas "${spineTextureAtlasName}": ${err}.\nCheck if you selected the correct pair of atlas and image files.`
          );
          resolve({
            textureAtlas: null,
            atlasAlias: null,
            loadingError: err,
            loadingErrorReason: 'atlas-resource-loading-error',
          });
        }
      );
    }));
  }

  /**
   * Pre-load a Spine skeleton (`.json`/`.skel`) and its atlas, registering both
   * in `PIXI.Assets`. The returned aliases can be passed directly to
   * `Spine.from(...)` to instantiate a Spine container.
   *
   * @param project The project
   * @param spineName The name of the spine resource
   */
  static async getSpineData(
    project: gdProject,
    spineName: string
  ): Promise<SpineDataOrLoadingError> {
    const promise = spineDataPromises[spineName];
    // $FlowFixMe[constant-condition]
    if (promise) return promise;

    const resourceManager = project.getResourcesManager();
    if (!spineName || !resourceManager.hasResource(spineName)) {
      return {
        aliases: null,
        loadingError: null,
        loadingErrorReason: 'invalid-spine-resource',
      };
    }

    const resource = resourceManager.getResource(spineName);
    if (resource.getKind() !== 'spine') {
      return {
        aliases: null,
        loadingError: null,
        loadingErrorReason: 'invalid-spine-resource',
      };
    }

    const embeddedResourcesMapping = readEmbeddedResourcesMapping(resource);
    const spineTextureAtlasName = embeddedResourcesMapping
      ? Object.values(embeddedResourcesMapping)[0]
      : null;
    if (typeof spineTextureAtlasName !== 'string') {
      return {
        aliases: null,
        loadingError: null,
        loadingErrorReason: 'missing-texture-atlas-name',
      };
    }

    return (spineDataPromises[spineName] = new Promise(resolve => {
      this._getSpineTextureAtlas(project, spineTextureAtlasName).then(
        textureAtlasOrLoadingError => {
          if (!textureAtlasOrLoadingError.atlasAlias) {
            return resolve({
              aliases: null,
              loadingError: textureAtlasOrLoadingError.loadingError,
              loadingErrorReason: textureAtlasOrLoadingError.loadingErrorReason,
            });
          }

          const atlasAlias = textureAtlasOrLoadingError.atlasAlias;
          const spineUrl = ResourcesLoader.getResourceFullUrl(
            project,
            spineName,
            {
              isResourceForPixi: true,
            }
          );
          PIXI.Assets.setPreferences({
            preferWorkers: false,
            crossOrigin: checkIfCredentialsRequired(spineUrl)
              ? 'use-credentials'
              : 'anonymous',
          });
          PIXI.Assets.add({
            alias: spineName,
            src: spineUrl,
          });
          PIXI.Assets.load(spineName).then(
            () => {
              resolve({
                aliases: { skeletonAlias: spineName, atlasAlias },
                loadingError: null,
                loadingErrorReason: null,
              });
            },
            err => {
              console.error(
                `Error while loading Spine data "${spineName}": ${err}.\nCheck if you selected correct files. Note that spine-pixi-v7 only supports skeletons exported from Spine 4.2.`
              );
              resolve({
                aliases: null,
                loadingError: err,
                loadingErrorReason: 'spine-resource-loading-error',
              });
            }
          );
        }
      );
    }));
  }

  static async getSpritesheet(
    project: gdProject,
    spritesheetName: string
  ): Promise<SpritesheetOrLoadingError> {
    const promise = spritesheetPromises[spritesheetName];
    if (promise) return promise;

    return (spritesheetPromises[spritesheetName] = (async () => {
      const resourceManager = project.getResourcesManager();
      if (!spritesheetName || !resourceManager.hasResource(spritesheetName)) {
        return {
          spritesheet: null,
          loadingError: null,
          loadingErrorReason: 'invalid-spritesheet-resource',
        };
      }

      const resource = resourceManager.getResource(spritesheetName);
      if (resource.getKind() !== 'spritesheet') {
        return {
          spritesheet: null,
          loadingError: null,
          loadingErrorReason: 'invalid-spritesheet-resource',
        };
      }

      let spritesheetJsonData: ?PixiSpritesheetData = null;
      // A grid slicing an image, or the frames of an atlas, can be stored in
      // the resource metadata, without file.
      const embeddedSpritesheetData = readSpritesheetEmbeddedData(resource);
      const spritesheetGrid = embeddedSpritesheetData
        ? null
        : readSpritesheetGrid(resource);
      if (embeddedSpritesheetData) {
        spritesheetJsonData = embeddedSpritesheetData;
      } else if (spritesheetGrid) {
        spritesheetJsonData = makePixiSpritesheetDataFromGrid(
          spritesheetGrid,
          spritesheetGridImageKey
        );
      } else {
        const fullUrl = ResourcesLoader.getResourceFullUrl(
          project,
          resource.getName(),
          {
            isResourceForPixi: true,
          }
        );

        spritesheetJsonData = normalizeSpritesheetJsonData(
          await axios
            .get(fullUrl, {
              withCredentials: checkIfCredentialsRequired(fullUrl),
            })
            .then(response => response.data, error => null)
        );
      }
      if (!spritesheetJsonData) {
        return {
          spritesheet: null,
          loadingError: null,
          loadingErrorReason: 'spritesheet-json-loading-error',
        };
      }

      const imageField =
        spritesheetJsonData.meta && spritesheetJsonData.meta.image;
      const embeddedResourcesMapping = readEmbeddedResourcesMapping(resource);
      const spritesheetImageName =
        embeddedResourcesMapping && imageField
          ? embeddedResourcesMapping[imageField]
          : null;
      if (typeof spritesheetImageName !== 'string') {
        return {
          spritesheet: null,
          loadingError: null,
          loadingErrorReason: 'missing-spritesheet-image-field',
        };
      }

      if (
        spritesheetImageName.length === 0 ||
        !resourceManager.hasResource(spritesheetImageName)
      ) {
        return {
          spritesheet: null,
          loadingError: null,
          loadingErrorReason: 'invalid-spritesheet-image-resource',
        };
      }

      const spritesheetImageResource = resourceManager.getResource(
        spritesheetImageName
      );
      if (spritesheetImageResource.getKind() !== 'image') {
        return {
          spritesheet: null,
          loadingError: null,
          loadingErrorReason: 'invalid-spritesheet-image-resource',
        };
      }

      const spritesheetTexture = this.getPIXITexture(
        project,
        spritesheetImageName
      );
      if (!spritesheetTexture) {
        return {
          spritesheet: null,
          loadingError: null,
          loadingErrorReason: 'invalid-spritesheet-image-resource',
        };
      }

      try {
        // Wait for the image so that the frames are checked against its real size.
        const { baseTexture } = spritesheetTexture;
        if (!baseTexture.valid) {
          await new Promise((resolve, reject) => {
            baseTexture.once('loaded', resolve);
            baseTexture.once('error', reject);
          });
        }
        if (spritesheetGrid) {
          // Frames cut by the edge of the image must be clamped to it.
          spritesheetJsonData = makePixiSpritesheetDataFromGrid(
            spritesheetGrid,
            spritesheetGridImageKey,
            {
              width: baseTexture.realWidth,
              height: baseTexture.realHeight,
            }
          );
        }
        const spritesheet = new PIXI.Spritesheet(
          baseTexture,
          // $FlowFixMe[incompatible-type] - Pixi types are stricter than the JSON formats accepted.
          spritesheetJsonData
        );
        await spritesheet.parse();

        return {
          spritesheet,
          loadingError: null,
          loadingErrorReason: null,
        };
      } catch (error) {
        return {
          spritesheet: null,
          loadingError: error,
          loadingErrorReason: 'spritesheet-pixi-loading-error',
        };
      }
    })());
  }

  static async getSpritesheetFramePIXITexture(
    project: gdProject,
    spritesheetName: string,
    frameName: string
  ): Promise<PIXI.Texture> {
    const spritesheetOrLoadingError = await this.getSpritesheet(
      project,
      spritesheetName
    );
    const spritesheet = spritesheetOrLoadingError.spritesheet;
    if (!spritesheet) {
      return invalidTexture;
    }
    return spritesheet.textures[frameName] || invalidTexture;
  }

  /**
   * Instantiate a Spine container from the loaded skeleton + atlas resources.
   * Returns `null` if the resource cannot be loaded.
   *
   * @param project The project
   * @param spineName The name of the spine resource
   */
  static async createSpine(
    project: gdProject,
    spineName: string
    // $FlowFixMe[value-as-type]
  ): Promise<Spine | null> {
    const result = await this.getSpineData(project, spineName);
    if (!result.aliases) {
      console.error(
        `Unable to load Spine "${spineName}" (${result.loadingErrorReason ||
          'unknown reason'})`,
        result.loadingError
      );
      return null;
    }
    try {
      return Spine.from({
        skeleton: result.aliases.skeletonAlias,
        atlas: result.aliases.atlasAlias,
      });
    } catch (error) {
      console.error(
        `Exception while instantiating Spine "${spineName}":`,
        error
      );
      return null;
    }
  }

  /**
   * Return the PIXI video texture represented by the given resource.
   * If not loaded, it will load it.
   * @returns The PIXI.Texture to be used. It can be loading, so you
   * should listen to PIXI.Texture `update` event, and refresh your object
   * if this event is triggered.
   */
  static getPIXIVideoTexture(project: gdProject, resourceName: string): any {
    const existingPixiTexture = loadedOrLoadingPixiTextures.getPixiTexture(
      resourceName
    );
    if (existingPixiTexture) {
      // Extra safety: If the texture's baseTexture was destroyed somehow,
      // evict it from the cache and recreate it below.
      if (
        !existingPixiTexture.baseTexture ||
        existingPixiTexture.baseTexture.destroyed
      ) {
        console.warn(
          `Texture for resource "${resourceName}" was requested but destroyed. Evicting it from the cache and recreating it.`
        );
        loadedOrLoadingPixiTextures.delete(resourceName);

        // Then we let the new texture be loaded below.
      } else {
        return existingPixiTexture;
      }
    }

    if (
      resourceName.length === 0 ||
      !project.getResourcesManager().hasResource(resourceName)
    )
      return invalidTexture;

    const resource = project.getResourcesManager().getResource(resourceName);
    if (resource.getKind() !== 'video') return invalidTexture;

    const url = ResourcesLoader.getResourceFullUrl(project, resourceName, {
      isResourceForPixi: true,
    });

    const videoTexture = PIXI.Texture.from(url, {
      scaleMode: PIXI.SCALE_MODES.LINEAR,
      resourceOptions: {
        autoPlay: false,
        // If autoLoad is set to false (instinctive choice given that the code
        // calls the load method on the base texture), the video is displayed
        // as a black rectangle.
        autoLoad: true,
        crossorigin: determineCrossOrigin(url),
      },
    });
    if (!videoTexture) {
      console.error(`Texture loading for ${url} returned nothing`);
      loadedOrLoadingPixiTextures.set({
        resourceName,
        pixiTexture: invalidTexture,
      });
      return invalidTexture;
    }

    loadedOrLoadingPixiTextures.set({
      resourceName,
      pixiTexture: videoTexture,
    });
    videoTexture.baseTexture.resource.load().catch(error => {
      console.error(`Unable to load video texture from url ${url}:`, error);
      loadedOrLoadingPixiTextures.set({
        resourceName,
        pixiTexture: invalidTexture,
      });
    });

    return videoTexture;
  }

  /**
   * Load the given font from its url/filename.
   * @returns a Promise that resolves with the font-family to be used
   * to render a text with the font.
   */
  static loadFontFamily(
    project: gdProject,
    resourceName: string
  ): Promise<string> {
    // Avoid reloading a font if it's already cached
    // $FlowFixMe[invalid-computed-prop]
    if (loadedFontFamilies[resourceName]) {
      return Promise.resolve(loadedFontFamilies[resourceName]);
    }

    const fontFamily = slugs(resourceName);
    let fullFilename = null;
    if (
      resourceName.length > 0 &&
      project.getResourcesManager().hasResource(resourceName)
    ) {
      const resource = project.getResourcesManager().getResource(resourceName);
      if (resource.getKind() === 'font') {
        fullFilename = ResourcesLoader.getResourceFullUrl(
          project,
          resourceName,
          {
            isResourceForPixi: true,
          }
        );
      }
    } else {
      // Compatibility with GD <= 5.0-beta56
      // Assume resourceName is just the filename to the font
      fullFilename = ResourcesLoader.getFullUrl(project, resourceName, {
        isResourceForPixi: true,
      });
      // end of compatibility code
    }

    if (!fullFilename) {
      // If no resource is found/resource is not a font, default to Arial,
      // as done by the game engine too.
      return Promise.resolve('Arial');
    }

    return loadFontFace(fontFamily, fullFilename).then(loadedFace => {
      // $FlowFixMe[prop-missing]
      loadedFontFamilies[resourceName] = fontFamily;

      return fontFamily;
    });
  }

  /**
   * Get the font family name for the given font resource.
   * The font won't be loaded.
   * @returns The font-family to be used to render a text with the font.
   */
  static getFontFamily(project: gdProject, resourceName: string): any {
    // $FlowFixMe[invalid-computed-prop]
    if (loadedFontFamilies[resourceName]) {
      return loadedFontFamilies[resourceName];
    }

    const fontFamily = slugs(resourceName);
    return fontFamily;
  }

  /**
   * Get the data from a bitmap font file (fnt/xml) resource in the IDE.
   */
  static getBitmapFontData(
    project: gdProject,
    resourceName: string
  ): Promise<any> {
    // $FlowFixMe[invalid-computed-prop]
    if (loadedBitmapFonts[resourceName]) {
      return Promise.resolve(loadedBitmapFonts[resourceName].data);
    }

    if (
      resourceName.length === 0 ||
      !project.getResourcesManager().hasResource(resourceName)
    )
      return Promise.reject(
        new Error(`Can't find resource called ${resourceName}.`)
      );

    const resource = project.getResourcesManager().getResource(resourceName);
    // $FlowFixMe[invalid-compare]
    if (resource.getKind() !== 'bitmapFont')
      return Promise.reject(
        new Error(
          `The resource called ${resourceName} is not a bitmap font file. Require .fnt or .xml format.`
        )
      );

    const fullUrl = ResourcesLoader.getResourceFullUrl(project, resourceName, {
      isResourceForPixi: true,
    });
    if (!fullUrl) {
      return Promise.reject(
        new Error(
          `The resource called ${resourceName} was no found.\nThe default bitmap font will be used.`
        )
      );
    }

    return (
      axios
        // $FlowFixMe[underconstrained-implicit-instantiation]
        .get(fullUrl, {
          withCredentials: checkIfCredentialsRequired(fullUrl),
        })
        .then(response => {
          // $FlowFixMe[prop-missing]
          loadedBitmapFonts[resourceName] = response;
          return response.data;
        })
    );
  }

  static getInvalidPIXITexture(): any {
    return invalidTexture;
  }

  static getLoadingPIXITexture(): any {
    return loadingTexture;
  }

  /**
   * Get the data from a json resource in the IDE.
   */
  static getResourceJsonData(
    project: gdProject,
    resourceName: string
  ): Promise<any> {
    if (
      resourceName.length === 0 ||
      !project.getResourcesManager().hasResource(resourceName)
    )
      return Promise.reject(
        new Error(`Can't find resource called ${resourceName}.`)
      );

    const resource = project.getResourcesManager().getResource(resourceName);
    if (
      resource.getKind() !== 'json' &&
      resource.getKind() !== 'tilemap' &&
      resource.getKind() !== 'tileset'
    )
      return Promise.reject(
        new Error(`The resource called ${resourceName} is not a json file.`)
      );

    const fullUrl = ResourcesLoader.getResourceFullUrl(project, resourceName, {
      isResourceForPixi: true,
    });
    return (
      axios
        // $FlowFixMe[underconstrained-implicit-instantiation]
        .get(fullUrl, {
          withCredentials: checkIfCredentialsRequired(fullUrl),
        })
        .then(response => response.data)
    );
  }
}
