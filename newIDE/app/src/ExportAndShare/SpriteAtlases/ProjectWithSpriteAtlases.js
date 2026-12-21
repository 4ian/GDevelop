// @flow
import optionalRequire from '../../Utils/OptionalRequire';
import {
  setBlobUrlFileName,
  removeBlobUrlFileName,
} from '../BrowserExporters/BrowserFileSystem';
import {
  generateSpriteAtlases,
  forEachSpriteObject,
  forEachSpriteFrame,
  spriteAtlasImageKey,
  type SpriteAtlasPage,
} from './SpriteAtlasGenerator';

const fs = optionalRequire('fs');
const os = optionalRequire('os');
const path = optionalRequire('path');

const gd: libGDevelop = global.gd;

export type ProjectWithSpriteAtlases = {|
  /** The project to export: the original project if no atlas was generated. */
  project: gdProject,
  /** Release the copy of the project and the files of the atlases. */
  dispose: () => void,
|};

/**
 * Where the images of the atlases are stored until the export is done:
 * temporary files on desktop (read by the exporter from the disk), blob URLs
 * on the web (downloaded by the exporter like the resources of the project).
 */
type AtlasImageStorage = {|
  store: (imageBlob: Blob, fileName: string) => Promise<string>,
  dispose: () => void,
|};

const makeTemporaryFilesStorage = (): AtlasImageStorage => {
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'gdevelop-sprite-atlases-')
  );
  let storedImagesCount = 0;
  return {
    store: async (imageBlob, fileName) => {
      // Each image gets its own folder, so that the exported file keeps its
      // name even if objects of different scenes have the same name.
      const imageDirectory = path.join(
        temporaryDirectory,
        String(storedImagesCount++)
      );
      fs.mkdirSync(imageDirectory);
      const filePath = path.join(imageDirectory, fileName);
      fs.writeFileSync(filePath, Buffer.from(await imageBlob.arrayBuffer()));
      return filePath;
    },
    dispose: () => {
      try {
        fs.rmSync(temporaryDirectory, { recursive: true, force: true });
      } catch (error) {
        console.warn('Unable to remove the temporary sprite atlases.', error);
      }
    },
  };
};

const makeBlobUrlsStorage = (): AtlasImageStorage => {
  const blobUrls = [];
  return {
    store: async (imageBlob, fileName) => {
      const blobUrl = URL.createObjectURL(imageBlob);
      blobUrls.push(blobUrl);
      // Export the image with a name, instead of the id of the blob URL.
      setBlobUrlFileName(blobUrl, fileName);
      return blobUrl;
    },
    dispose: () => {
      blobUrls.forEach(blobUrl => {
        URL.revokeObjectURL(blobUrl);
        removeBlobUrlFileName(blobUrl);
      });
    },
  };
};

const toFileName = (name: string): string =>
  name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'sprite';

const getUniqueResourceName = (
  resourcesManager: gdResourcesContainer,
  baseName: string
): string => {
  let resourceName = baseName;
  for (let suffix = 2; resourcesManager.hasResource(resourceName); suffix++) {
    resourceName = `${baseName} ${suffix}`;
  }
  return resourceName;
};

/**
 * Add the resources of an atlas page to the project: its image, and a
 * spritesheet resource without file, describing its frames in its metadata.
 * Return the name of the spritesheet resource.
 */
const addAtlasPageResources = (
  project: gdProject,
  page: SpriteAtlasPage,
  baseResourceName: string,
  imageFile: string
): string => {
  const resourcesManager = project.getResourcesManager();

  const imageResourceName = getUniqueResourceName(
    resourcesManager,
    baseResourceName
  );
  const imageResource = new gd.ImageResource();
  imageResource.setName(imageResourceName);
  imageResource.setFile(imageFile);
  imageResource.setSmooth(page.isSmooth);
  resourcesManager.addResource(imageResource);
  imageResource.delete();

  const spritesheetResourceName = getUniqueResourceName(
    resourcesManager,
    `${baseResourceName} frames`
  );
  const spritesheetResource = new gd.SpritesheetResource();
  spritesheetResource.setName(spritesheetResourceName);
  spritesheetResource.setFile('');
  spritesheetResource.setMetadata(
    JSON.stringify({
      embeddedResourcesMapping: { [spriteAtlasImageKey]: imageResourceName },
      spritesheetData: {
        frames: page.frames,
        meta: {
          image: spriteAtlasImageKey,
          size: { w: page.width, h: page.height },
          scale: '1',
        },
      },
    })
  );
  resourcesManager.addResource(spritesheetResource);
  spritesheetResource.delete();

  return spritesheetResourceName;
};

const copyProject = (project: gdProject): gdProject => {
  const projectCopy = gd.ProjectHelper.createNewGDJSProject();
  const serializedProject = new gd.SerializerElement();
  project.serializeTo(serializedProject);
  projectCopy.unserializeFrom(serializedProject);
  serializedProject.delete();
  // Relative resource files are resolved from the project file.
  projectCopy.setProjectFile(project.getProjectFile());
  return projectCopy;
};

/**
 * Prepare a project to be exported with the frames of its Sprite objects
 * packed in atlases: one image per object (more only if its frames don't fit
 * in one image), instead of one image per frame.
 *
 * The atlases are generated from the animations at each export, so they are
 * always up to date. The opened project is never modified: the atlases are
 * added to a copy of it, where the frames are changed to read them, and where
 * the images only used by these frames are removed (so they are not exported).
 */
export const makeProjectWithSpriteAtlases = async (
  project: gdProject,
  onProgress: (count: number, total: number) => void
): Promise<ProjectWithSpriteAtlases> => {
  const spriteObjectsWithAtlas = await generateSpriteAtlases(
    project,
    onProgress
  );
  if (!spriteObjectsWithAtlas.length) {
    return { project, dispose: () => {} };
  }

  const imageStorage =
    fs && os && path ? makeTemporaryFilesStorage() : makeBlobUrlsStorage();
  const projectCopy = copyProject(project);
  const dispose = () => {
    projectCopy.delete();
    imageStorage.dispose();
  };

  try {
    // Store the images and add the resources of the atlases.
    const atlasPagesByObjectKey = new Map<
      string,
      Array<{| spritesheetResourceName: string, page: SpriteAtlasPage |}>
    >();
    for (const { objectKey, objectName, pages } of spriteObjectsWithAtlas) {
      const atlasPages = [];
      for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
        const page = pages[pageIndex];
        const pageSuffix = pages.length > 1 ? `-${pageIndex + 1}` : '';
        const imageFile = await imageStorage.store(
          page.imageBlob,
          `${toFileName(objectName)}-atlas${pageSuffix}.png`
        );
        atlasPages.push({
          spritesheetResourceName: addAtlasPageResources(
            projectCopy,
            page,
            `${objectName} atlas${pageSuffix}`,
            imageFile
          ),
          page,
        });
      }
      atlasPagesByObjectKey.set(objectKey, atlasPages);
    }

    // Make the frames read the atlases.
    const packedImageResourceNames = new Set<string>();
    forEachSpriteObject(projectCopy, (objectKey, object) => {
      const atlasPages = atlasPagesByObjectKey.get(objectKey);
      if (!atlasPages) return;
      forEachSpriteFrame(object, sprite => {
        if (sprite.usesSpritesheetFrame()) return;
        const imageResourceName = sprite.getImageName();
        const atlasPage = atlasPages.find(
          ({ page }) => !!page.frames[imageResourceName]
        );
        if (!atlasPage) return;
        sprite.setSpritesheetResourceName(atlasPage.spritesheetResourceName);
        sprite.setSpritesheetFrameName(imageResourceName);
        sprite.setImageName('');
        packedImageResourceNames.add(imageResourceName);
      });
    });

    // The images now only read from the atlases don't need to be exported.
    const resourcesManager = projectCopy.getResourcesManager();
    const unusedImageResourceNames = gd.ProjectResourcesAdder.getAllUseless(
      projectCopy,
      'image'
    ).toJSArray();
    for (const imageResourceName of unusedImageResourceNames) {
      if (packedImageResourceNames.has(imageResourceName)) {
        resourcesManager.removeResource(imageResourceName);
      }
    }
  } catch (error) {
    dispose();
    throw error;
  }

  return { project: projectCopy, dispose };
};
