// @flow
import {
  getLocalResourceFullPath,
  parseLocalFilePathOrExtensionFromMetadata,
  getFilenameFromResourceNameAndExtension,
  renameResourcesInProject,
  updateResourceJsonMetadata,
  getResourceCustomProperties,
  getResourceCustomPropertyValue,
  setResourceCustomPropertyValue,
  getAvailableResourceSourcesForResource,
  chooseAndReplaceResourceFile,
  getReplacementDestinationFolderRelativePath,
  copyAllToProjectFolder,
} from './ResourceUtils';
import { t } from '@lingui/macro';
// $FlowFixMe[cannot-resolve-module]
import fs from 'fs';
// $FlowFixMe[cannot-resolve-module]
import os from 'os';
// $FlowFixMe[cannot-resolve-module]
import path from 'path';
import { emptyStorageProvider } from '../ProjectsStorage/ProjectStorageProviders';
import {
  type ChooseResourceFunction,
  type ResourceManagementProps,
  type ResourceSource,
} from './ResourceSource';
const gd: libGDevelop = global.gd;

const addNewAnimationWithImageToSpriteObject = (
  object: gdObject,
  imageName: string
) => {
  const spriteObject = gd.asSpriteConfiguration(object.getConfiguration());
  const animations = spriteObject.getAnimations();

  const animation = new gd.Animation();
  animation.setDirectionsCount(1);
  const sprite = new gd.Sprite();
  sprite.setImageName(imageName);
  animation.getDirection(0).addSprite(sprite);
  animations.addAnimation(animation);
};

describe('ResourceUtils', () => {
  it('gives the path on disk of a local resource, even with special characters', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    project.setProjectFile('/home/user/My Project/game.json');
    const resource = new gd.AudioResource();
    resource.setName('Track #3');
    resource.setFile('assets/Track #3 (100%).wav');
    project.getResourcesManager().addResource(resource);
    const urlResource = new gd.ImageResource();
    urlResource.setName('Remote');
    urlResource.setFile('https://example.com/a%23b.png');
    project.getResourcesManager().addResource(urlResource);

    expect(getLocalResourceFullPath(project, 'Track #3')).toBe(
      '/home/user/My Project/assets/Track #3 (100%).wav'
    );
    expect(getLocalResourceFullPath(project, 'Remote')).toBe(
      'https://example.com/a%23b.png'
    );
    expect(getLocalResourceFullPath(project, 'Unknown')).toBe('');

    project.delete();
  });

  it('can rename a resource in the whole project', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();

    // Add some fake resources
    const resource1 = new gd.ImageResource();
    const resource2 = new gd.ImageResource();
    const audioResource1 = new gd.AudioResource();
    const audioResource2 = new gd.AudioResource();
    resource1.setName('fake-image1.png');
    resource1.setFile('fake-image1.png');
    resource2.setName('fake-image2.png');
    resource2.setFile('fake-image2.png');
    audioResource1.setName('fake-audio1.mp3');
    audioResource1.setFile('fake-audio1.mp3');
    audioResource2.setName('fake-audio2.mp3');
    audioResource2.setFile('fake-audio2.mp3');
    project.getResourcesManager().addResource(resource1);
    project.getResourcesManager().addResource(resource2);
    project.getResourcesManager().addResource(audioResource1);
    project.getResourcesManager().addResource(audioResource2);

    // Add objects using these resources
    const globalObject = project
      .getObjects()
      .insertNewObject(project, 'Sprite', 'MyGlobalObject', 0);
    addNewAnimationWithImageToSpriteObject(globalObject, 'fake-image1.png');

    const scene = project.insertNewLayout('MyScene', 0);
    const object = scene
      .getObjects()
      .insertNewObject(project, 'Sprite', 'MyObject', 0);
    addNewAnimationWithImageToSpriteObject(object, 'fake-image1.png');

    // Also add an event referring to these resources.
    const event = new gd.StandardEvent();
    const action = new gd.Instruction();
    action.setType('PlaySound');
    action.setParametersCount(5);
    action.setParameter(0, ''); // The runtime scene passed as parameter
    action.setParameter(1, 'fake-audio1.mp3');
    action.setParameter(2, 'no');
    action.setParameter(3, '100');
    action.setParameter(4, '1');
    event.getActions().insert(action, 0);
    scene.getEvents().insertEvent(event, 0);

    // Rename some resources
    project.getResourcesManager().renameResource('fake-image1.png', 'Image1');
    project.getResourcesManager().renameResource('fake-audio1.mp3', 'Audio1');
    renameResourcesInProject(project, {
      'fake-image1.png': 'Image1',
      'fake-audio1.mp3': 'Audio1',
    });

    expect(project.getResourcesManager().hasResource('fake-image1.png')).toBe(
      false
    );
    expect(project.getResourcesManager().hasResource('Image1')).toBe(true);
    expect(project.getResourcesManager().hasResource('fake-audio1.mp3')).toBe(
      false
    );
    expect(project.getResourcesManager().hasResource('Audio1')).toBe(true);

    // Verify files have not changed:
    expect(
      project
        .getResourcesManager()
        .getResource('Image1')
        .getFile()
    ).toBe('fake-image1.png');
    expect(
      project
        .getResourcesManager()
        .getResource('Audio1')
        .getFile()
    ).toBe('fake-audio1.mp3');

    // Verify renaming was done in objects and in events.
    expect(
      gd
        .asSpriteConfiguration(globalObject.getConfiguration())
        .getAnimations()
        .getAnimation(0)
        .getDirection(0)
        .getSprite(0)
        .getImageName()
    ).toBe('Image1');
    expect(
      gd
        .asSpriteConfiguration(object.getConfiguration())
        .getAnimations()
        .getAnimation(0)
        .getDirection(0)
        .getSprite(0)
        .getImageName()
    ).toBe('Image1');
    expect(
      gd
        .asStandardEvent(scene.getEvents().getEventAt(0))
        .getActions()
        .get(0)
        .getParameter(1)
        .getPlainString()
    ).toBe('Audio1');
  });

  describe('Resource metadata', () => {
    let resource = null;
    afterEach(() => {
      if (resource) resource.delete();
      resource = null;
    });

    it('can update a resource metadata', () => {
      resource = new gd.Resource();
      updateResourceJsonMetadata(resource, { test: 123, test2: { '4': '56' } });
      // $FlowFixMe[incompatible-use]
      expect(resource.getMetadata()).toMatchInlineSnapshot(
        `"{\\"test\\":123,\\"test2\\":{\\"4\\":\\"56\\"}}"`
      );
      // $FlowFixMe[incompatible-type]
      updateResourceJsonMetadata(resource, { test2: 789 });
      // $FlowFixMe[incompatible-use]
      expect(resource.getMetadata()).toMatchInlineSnapshot(
        `"{\\"test\\":123,\\"test2\\":789}"`
      );

      // $FlowFixMe[incompatible-use]
      resource.setMetadata('invalid json');
      // $FlowFixMe[incompatible-type]
      updateResourceJsonMetadata(resource, {
        test3: 'this overwrote everything',
      });
      // $FlowFixMe[incompatible-use]
      expect(resource.getMetadata()).toMatchInlineSnapshot(
        `"{\\"test3\\":\\"this overwrote everything\\"}"`
      );
    });

    it('can extract "localFilePath" and "extension" from the metadata (used for Blob uploads)', () => {
      resource = new gd.Resource();

      // No extension and no localFilePath found.
      updateResourceJsonMetadata(resource, { other: 'thing' });
      // $FlowFixMe[incompatible-type]
      expect(parseLocalFilePathOrExtensionFromMetadata(resource))
        .toMatchInlineSnapshot(`
        Object {
          "extension": null,
          "localFilePath": null,
        }
      `);

      // Just an extension found.
      // $FlowFixMe[incompatible-type]
      updateResourceJsonMetadata(resource, {
        extension: '.png',
        other: 'thing',
      });
      // $FlowFixMe[incompatible-type]
      expect(parseLocalFilePathOrExtensionFromMetadata(resource))
        .toMatchInlineSnapshot(`
        Object {
          "extension": ".png",
          "localFilePath": null,
        }
      `);

      // Both found.
      // $FlowFixMe[incompatible-type]
      updateResourceJsonMetadata(resource, {
        localFilePath: 'test',
        extension: '.png',
        other: 'thing',
      });
      // $FlowFixMe[incompatible-type]
      expect(parseLocalFilePathOrExtensionFromMetadata(resource))
        .toMatchInlineSnapshot(`
        Object {
          "extension": ".png",
          "localFilePath": "test",
        }
      `);

      // Both found but not the proper type.
      // $FlowFixMe[incompatible-type]
      updateResourceJsonMetadata(resource, {
        localFilePath: 456,
        extension: 123,
        other: 'thing',
      });
      // $FlowFixMe[incompatible-type]
      expect(parseLocalFilePathOrExtensionFromMetadata(resource))
        .toMatchInlineSnapshot(`
        Object {
          "extension": null,
          "localFilePath": null,
        }
      `);
    });
  });

  describe('Resource custom properties', () => {
    let resource = null;
    afterEach(() => {
      if (resource) resource.delete();
      resource = null;
    });

    it('returns an empty object when no custom properties are set', () => {
      const r = (resource = new gd.Resource());
      expect(getResourceCustomProperties(r)).toEqual({});
    });

    it('can set and read custom property values of different types', () => {
      const r = (resource = new gd.Resource());
      setResourceCustomPropertyValue(r, 'scale-multiplier', 0.3);
      setResourceCustomPropertyValue(r, 'no-resize', true);
      setResourceCustomPropertyValue(r, 'no-atlas', false);

      expect(getResourceCustomProperties(r)).toEqual({
        'scale-multiplier': 0.3,
        'no-resize': true,
        'no-atlas': false,
      });
      expect(getResourceCustomPropertyValue(r, 'scale-multiplier', null)).toBe(
        0.3
      );
      expect(getResourceCustomPropertyValue(r, 'no-resize', null)).toBe(true);
      expect(getResourceCustomPropertyValue(r, 'no-atlas', null)).toBe(false);
    });

    it('falls back to the provided default when a property is not set', () => {
      const r = (resource = new gd.Resource());
      expect(getResourceCustomPropertyValue(r, 'scale-multiplier', 1)).toBe(1);
      expect(getResourceCustomPropertyValue(r, 'missing', null)).toBeNull();
    });

    it('does not collide with other metadata keys', () => {
      const r = (resource = new gd.Resource());
      updateResourceJsonMetadata(r, { localFilePath: 'test' });
      setResourceCustomPropertyValue(r, 'no-atlas', true);

      // $FlowFixMe[incompatible-type]
      expect(parseLocalFilePathOrExtensionFromMetadata(r)).toEqual({
        extension: null,
        localFilePath: 'test',
      });
      expect(getResourceCustomProperties(r)).toEqual({ 'no-atlas': true });
    });
  });

  describe('getFilenameFromResourceNameAndExtension', () => {
    it('adds the extension only if the name does not end with it', () => {
      expect(getFilenameFromResourceNameAndExtension('Table', '.png')).toBe(
        'Table.png'
      );
      expect(getFilenameFromResourceNameAndExtension('Table.png', '.png')).toBe(
        'Table.png'
      );
      expect(getFilenameFromResourceNameAndExtension('Table.PNG', '.png')).toBe(
        'Table.PNG'
      );
      expect(getFilenameFromResourceNameAndExtension('Table', null)).toBe(
        'Table'
      );
    });
  });

  describe('chooseAndReplaceResourceFile', () => {
    const makeResourceSource = (
      overrides: Partial<ResourceSource>
    ): ResourceSource => ({
      name: 'local-file-opener-image',
      displayName: t`File(s) from your device`,
      displayTab: 'import',
      shouldCreateResource: true,
      shouldGuessAnimationsFromName: true,
      kind: 'image',
      renderComponent: () => null,
      ...overrides,
    });

    const makeResourceManagementProps = (
      resourceSources: Array<ResourceSource>,
      onChooseResource: ChooseResourceFunction
    ): ResourceManagementProps => ({
      getStorageProvider: () => ({
        ...emptyStorageProvider,
        internalName: 'LocalFile',
      }),
      onFetchNewlyAddedResources: jest.fn<[], Promise<void>>(async () => {}),
      resourceSources,
      onChooseResource,
      resourceExternalEditors: [],
      getStorageProviderResourceOperations: () => null,
      canInstallPrivateAsset: () => false,
      onNewResourcesAdded: jest.fn<[], void>(),
      onResourceUsageChanged: jest.fn<[], void>(),
      resourceCustomPropertyConfigs: [],
    });

    it('filters available resource sources by kind, storage provider, and visibility', () => {
      const localImageSource = makeResourceSource({
        name: 'local-image',
        kind: 'image',
        onlyForStorageProvider: 'LocalFile',
      });
      const cloudImageSource = makeResourceSource({
        name: 'cloud-image',
        kind: 'image',
        onlyForStorageProvider: 'Cloud',
      });
      const hiddenProjectImageSource = makeResourceSource({
        name: 'project-resources-image',
        kind: 'image',
        hideInResourceEditor: true,
      });
      const localAudioSource = makeResourceSource({
        name: 'local-audio',
        kind: 'audio',
      });

      const noopChooseResource: ChooseResourceFunction = async () => ({
        selectedResources: [],
        selectedSourceName: '',
      });
      const resourceManagementProps = makeResourceManagementProps(
        [
          localImageSource,
          cloudImageSource,
          hiddenProjectImageSource,
          localAudioSource,
        ],
        noopChooseResource
      );

      expect(getAvailableResourceSourcesForResource(null, 'image')).toEqual([]);
      expect(
        getAvailableResourceSourcesForResource(resourceManagementProps, 'image')
      ).toEqual([localImageSource]);
      expect(
        getAvailableResourceSourcesForResource(resourceManagementProps, 'audio')
      ).toEqual([localAudioSource]);
    });

    it('replaces the resource file while keeping its resource name, custom properties, and freeing temporary resources', async () => {
      const project = gd.ProjectHelper.createNewGDJSProject();
      try {
        const existingResource = new gd.SpineResource();
        existingResource.setName('HeroSpine');
        existingResource.setFile('assets/hero/old_hero.json');
        setResourceCustomPropertyValue(existingResource, 'no-atlas', true);
        project.getResourcesManager().addResource(existingResource);
        existingResource.delete();

        const resourceInProject = project
          .getResourcesManager()
          .getResource('HeroSpine');

        const chosenTempResource = new gd.SpineResource();
        chosenTempResource.setName('assets/hero/new_hero.json');
        chosenTempResource.setFile('assets/hero/new_hero.json');
        chosenTempResource.setOrigin(
          'gdevelop-asset-store',
          'https://example.com/new_hero.json'
        );
        chosenTempResource.setMetadata(
          JSON.stringify({
            embeddedResourcesMapping: { 'hero.atlas': 'HeroAtlas' },
          })
        );
        const deleteSpy = jest.spyOn(chosenTempResource, 'delete');

        const spineSource = makeResourceSource({
          name: 'local-file-opener-spine',
          kind: 'spine',
          onlyForStorageProvider: 'LocalFile',
        });
        const onChooseResource = jest.fn<any, any>(async () => ({
          selectedResources: ([chosenTempResource]: Array<gdResource>),
          selectedSourceName: spineSource.name,
        }));
        const resourceManagementProps = makeResourceManagementProps(
          [spineSource],
          onChooseResource
        );
        const onResourceExternallyChanged = jest.fn<
          [{| identifier: string |}],
          void
        >();
        const onResourcePathUpdated = jest.fn<[], void>();

        const didReplace = await chooseAndReplaceResourceFile({
          project,
          resource: resourceInProject,
          initialResourceSource: spineSource,
          resourceManagementProps,
          onResourceExternallyChanged,
          onResourcePathUpdated,
        });

        expect(didReplace).toBe(true);
        expect(onChooseResource).toHaveBeenCalledWith({
          initialSourceName: 'local-file-opener-spine',
          multiSelection: false,
          resourceKind: 'spine',
          destinationFolderRelativePath: 'assets/hero',
        });
        expect(deleteSpy).toHaveBeenCalledTimes(1);

        const updatedResource = project
          .getResourcesManager()
          .getResource('HeroSpine');
        expect(updatedResource.getName()).toBe('HeroSpine');
        expect(updatedResource.getFile()).toBe('assets/hero/new_hero.json');
        expect(updatedResource.getOriginName()).toBe('gdevelop-asset-store');
        expect(updatedResource.getOriginIdentifier()).toBe(
          'https://example.com/new_hero.json'
        );
        expect(getResourceCustomProperties(updatedResource)).toEqual({
          'no-atlas': true,
        });
        expect(JSON.parse(updatedResource.getMetadata())).toMatchObject({
          embeddedResourcesMapping: { 'hero.atlas': 'HeroAtlas' },
        });
        expect(onResourceExternallyChanged).toHaveBeenCalledWith({
          identifier: 'assets/hero/new_hero.json',
        });
        expect(onResourcePathUpdated).toHaveBeenCalledTimes(1);
        expect(
          resourceManagementProps.onFetchNewlyAddedResources
        ).toHaveBeenCalledTimes(1);
        expect(
          resourceManagementProps.onNewResourcesAdded
        ).toHaveBeenCalledTimes(1);
      } finally {
        project.delete();
      }
    });

    it('frees temporary chosen resources even if the resource was deleted before selection resolved', async () => {
      const project = gd.ProjectHelper.createNewGDJSProject();
      try {
        const existingResource = new gd.ImageResource();
        existingResource.setName('HeroSprite');
        existingResource.setFile('assets/hero.png');
        project.getResourcesManager().addResource(existingResource);
        existingResource.delete();

        const resourceInProject = project
          .getResourcesManager()
          .getResource('HeroSprite');

        const chosenTempResource = new gd.ImageResource();
        chosenTempResource.setName('assets/new_hero.png');
        chosenTempResource.setFile('assets/new_hero.png');
        const deleteSpy = jest.spyOn(chosenTempResource, 'delete');

        const imageSource = makeResourceSource({
          name: 'local-file-opener-image',
          kind: 'image',
        });
        const onChooseResource = jest.fn<any, any>(async () => {
          project.getResourcesManager().removeResource('HeroSprite');
          return {
            selectedResources: ([chosenTempResource]: Array<gdResource>),
            selectedSourceName: imageSource.name,
          };
        });
        const resourceManagementProps = makeResourceManagementProps(
          [imageSource],
          onChooseResource
        );
        const onResourceExternallyChanged = jest.fn<
          [{| identifier: string |}],
          void
        >();

        const didReplace = await chooseAndReplaceResourceFile({
          project,
          resource: resourceInProject,
          initialResourceSource: imageSource,
          resourceManagementProps,
          onResourceExternallyChanged,
        });

        expect(didReplace).toBe(false);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(onResourceExternallyChanged).not.toHaveBeenCalled();
      } finally {
        project.delete();
      }
    });

    it('notifies resource watchers with the final fetched file path after downloading URL resources', async () => {
      const project = gd.ProjectHelper.createNewGDJSProject();
      try {
        const existingResource = new gd.AudioResource();
        existingResource.setName('JumpSfx');
        existingResource.setFile('assets/audio/jump.wav');
        project.getResourcesManager().addResource(existingResource);
        existingResource.delete();

        const resourceInProject = project
          .getResourcesManager()
          .getResource('JumpSfx');

        const chosenStoreResource = new gd.AudioResource();
        chosenStoreResource.setName('jump_store.wav');
        chosenStoreResource.setFile('https://example.com/jump_store.wav');

        const storeSource = makeResourceSource({
          name: 'resource-store-audio',
          kind: 'audio',
        });
        const onChooseResource = jest.fn<any, any>(async () => ({
          selectedResources: ([chosenStoreResource]: Array<gdResource>),
          selectedSourceName: storeSource.name,
        }));
        const resourceManagementProps: ResourceManagementProps = {
          ...makeResourceManagementProps([storeSource], onChooseResource),
          onFetchNewlyAddedResources: jest.fn<[], Promise<void>>(async () => {
            project
              .getResourcesManager()
              .getResource('JumpSfx')
              .setFile('assets/jump_store.wav');
          }),
        };
        const onResourceExternallyChanged = jest.fn<
          [{| identifier: string |}],
          void
        >();

        const didReplace = await chooseAndReplaceResourceFile({
          project,
          resource: resourceInProject,
          initialResourceSource: storeSource,
          resourceManagementProps,
          onResourceExternallyChanged,
        });

        expect(didReplace).toBe(true);
        expect(onResourceExternallyChanged).toHaveBeenCalledWith({
          identifier: 'assets/jump_store.wav',
        });
      } finally {
        project.delete();
      }
    });

    it('resolves replacement destination folder from existing file subfolder, resource name subfolder, or assets fallback', () => {
      const resourceInSubfolder = new gd.ImageResource();
      resourceInSubfolder.setName('HeroIdle');
      resourceInSubfolder.setFile('assets/reels/icons/sym_1.png');

      const resourceWithFolderInName = new gd.ImageResource();
      resourceWithFolderInName.setName('assets/sprites/hero.png');
      resourceWithFolderInName.setFile('hero.png');

      const rootResource = new gd.ImageResource();
      rootResource.setName('Hero');
      rootResource.setFile('hero.png');

      try {
        expect(
          getReplacementDestinationFolderRelativePath(resourceInSubfolder)
        ).toBe('assets/reels/icons');
        expect(
          getReplacementDestinationFolderRelativePath(resourceWithFolderInName)
        ).toBe('assets/sprites');
        expect(getReplacementDestinationFolderRelativePath(rootResource)).toBe(
          'assets'
        );
      } finally {
        resourceInSubfolder.delete();
        resourceWithFolderInName.delete();
        rootResource.delete();
      }
    });

    it('copies external replacement files into the target assets subfolder instead of the project root', async () => {
      const tempRoot = fs.mkdtempSync(
        path.join(os.tmpdir(), 'gdevelop-replace-test-')
      );
      const projectDir = path.join(tempRoot, 'project');
      const externalDir = path.join(tempRoot, 'external');
      fs.mkdirSync(projectDir, { recursive: true });
      fs.mkdirSync(externalDir, { recursive: true });

      const externalFilePath = path.join(externalDir, 'new_symbol.png');
      fs.writeFileSync(externalFilePath, 'png-bytes');

      const project = gd.ProjectHelper.createNewGDJSProject();
      project.setProjectFile(path.join(projectDir, 'game.json'));

      try {
        const newToOldFilePaths = new Map<string, string>();
        const copiedPaths = await copyAllToProjectFolder(
          project,
          [externalFilePath],
          newToOldFilePaths,
          'assets/reels/icons'
        );

        const expectedCopiedPath = path.join(
          projectDir,
          'assets',
          'reels',
          'icons',
          'new_symbol.png'
        );
        expect(copiedPaths).toEqual([expectedCopiedPath]);
        expect(fs.existsSync(expectedCopiedPath)).toBe(true);
        expect(fs.existsSync(path.join(projectDir, 'new_symbol.png'))).toBe(
          false
        );
        expect(newToOldFilePaths.get(expectedCopiedPath)).toBe(
          externalFilePath
        );
      } finally {
        project.delete();
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    });
  });
});
