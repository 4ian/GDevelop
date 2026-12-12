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
  copyAllToProjectFolder,
} from './ResourceUtils';
import optionalRequire from '../Utils/OptionalRequire';
const gd: libGDevelop = global.gd;
const fs = optionalRequire('fs');
const os = optionalRequire('os');
const path = optionalRequire('path');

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

  describe('copyAllToProjectFolder', () => {
    let tmpDir = '';
    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gdevelop-copy-test-'));
    });
    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('gives a different file to each resource when re-importing files with names already in the project', async () => {
      const projectFolder = path.join(tmpDir, 'My Project');
      const outsideFolder = path.join(tmpDir, 'Downloads');
      fs.mkdirSync(projectFolder);
      fs.mkdirSync(outsideFolder);
      const project = gd.ProjectHelper.createNewGDJSProject();
      project.setProjectFile(path.join(projectFolder, 'game.json'));

      // Frames of an animation, already imported once in the project folder...
      const fileNames = Array.from(
        { length: 8 },
        (_, index) => `hero_run_0${index}.png`
      );
      fileNames.forEach(fileName =>
        fs.writeFileSync(path.join(projectFolder, fileName), 'old ' + fileName)
      );
      // ...and a new version of them, imported from outside the project.
      const importedFilePaths = fileNames.map(fileName => {
        const filePath = path.join(outsideFolder, fileName);
        fs.writeFileSync(filePath, 'new ' + fileName);
        return filePath;
      });

      const newToOldFilePaths = new Map<string, string>();
      const copiedFilePaths = await copyAllToProjectFolder(
        project,
        importedFilePaths,
        newToOldFilePaths
      );

      expect(new Set(copiedFilePaths).size).toBe(fileNames.length);
      copiedFilePaths.forEach((copiedFilePath, index) => {
        expect(path.dirname(copiedFilePath)).toBe(projectFolder);
        expect(fs.readFileSync(copiedFilePath, 'utf8')).toBe(
          'new ' + fileNames[index]
        );
        expect(newToOldFilePaths.get(copiedFilePath)).toBe(
          importedFilePaths[index]
        );
      });
      // Files already in the project are left untouched.
      fileNames.forEach(fileName =>
        expect(
          fs.readFileSync(path.join(projectFolder, fileName), 'utf8')
        ).toBe('old ' + fileName)
      );

      project.delete();
    });
  });
});
