// @flow
import { makeTestProject } from '../fixtures/TestProject';
import { convertDataURLtoBlob } from '../Utils/BlobDownloader';
import { saveBlobUrlsFromExternalEditorBase64Resources } from './ResourceExternalEditor';

const gd: libGDevelop = global.gd;

jest.mock('../Utils/BlobDownloader');

const mockFn = (fn: Function): JestMockFn<any, any> => fn;

describe('ResourceExternalEditor', () => {
  describe('saveBlobUrlsFromExternalEditorBase64Resources', () => {
    const originalCreateObjectURL = URL.createObjectURL;
    let project: gdProject;
    beforeEach(() => {
      mockFn(convertDataURLtoBlob).mockReturnValue({ content: 'fake-blob' });
      // $FlowFixMe[cannot-write]
      URL.createObjectURL = jest.fn(() => 'blob:fake-url');
      project = makeTestProject(gd).project;
    });
    afterEach(() => {
      // $FlowFixMe[cannot-write]
      URL.createObjectURL = originalCreateObjectURL;
      project.delete();
    });

    const addImageResource = (name: string) => {
      const resource = new gd.ImageResource();
      resource.setName(name);
      resource.setFile(`assets/${name}`);
      project.getResourcesManager().addResource(resource);
      resource.delete();
    };

    const saveImages = async (
      baseNameForNewResources: string,
      names: Array<?string>
    ): Promise<Array<string>> => {
      const savedResources = await saveBlobUrlsFromExternalEditorBase64Resources(
        {
          project,
          baseNameForNewResources,
          resources: names.map(name => ({
            name,
            dataUrl: 'data:image/png;base64,AAAA',
            extension: '.png',
          })),
          resourceKind: 'image',
        }
      );
      return savedResources.map(({ resource }) => {
        expect(resource.getFile()).toBe('blob:fake-url');
        return resource.getName();
      });
    };

    it('overwrites an existing resource, whatever its extension', async () => {
      addImageResource('Hero.png');
      addImageResource('Photo.jpg');
      const resourcesCount = project
        .getResourcesManager()
        .getAllResourceNames()
        .size();

      expect(await saveImages('Hero.png', ['Hero.png'])).toEqual(['Hero.png']);
      expect(await saveImages('Photo.jpg', ['Photo.jpg'])).toEqual([
        'Photo.jpg',
      ]);
      expect(
        project
          .getResourcesManager()
          .getAllResourceNames()
          .size()
      ).toBe(resourcesCount);
    });

    it('names new resources with the extension of their file', async () => {
      expect(await saveImages('Jump', [null, undefined])).toEqual([
        'Jump.png',
        'Jump2.png',
      ]);
      expect(await saveImages('', [null])).toEqual(['Untitled.png']);
    });

    it('does not repeat the extension', async () => {
      addImageResource('New image.png');
      expect(await saveImages('New image.png', [null])).toEqual([
        'New image2.png',
      ]);
      // A name entered by the user, not used by any resource.
      expect(await saveImages('Enemy.PNG', [null])).toEqual(['Enemy.png']);
    });

    it('replaces the extension of the edited resource', async () => {
      addImageResource('Photo.jpg');
      expect(await saveImages('Photo.jpg', [null])).toEqual(['Photo.png']);
    });

    it('keeps names containing a dot which is not an extension', async () => {
      expect(await saveImages('Walk v1.5', [null])).toEqual(['Walk v1.5.png']);
    });
  });
});
