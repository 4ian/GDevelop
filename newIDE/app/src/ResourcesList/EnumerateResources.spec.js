// @flow
import {
  countResourcesByKind,
  filterResourcesList,
  toggleResourceKindFilter,
} from './EnumerateResources';
import {
  allResourceKindsAndMetadata,
  createNewResource,
  type ResourceKind,
} from './ResourceSource';

const gd: libGDevelop = global.gd;

const makeMockResource = (
  name: string,
  file: string,
  kind: ResourceKind
): gdResource =>
  // $FlowFixMe[incompatible-type] - lightweight gdResource stub for pure unit tests
  ({
    getName: () => name,
    getFile: () => file,
    getKind: () => kind,
  }: any);

describe('EnumerateResources', () => {
  describe('allResourceKindsAndMetadata', () => {
    it('instantiates resources with matching gdResource.getKind() for every supported kind', () => {
      const project = gd.ProjectHelper.createNewGDJSProject();
      try {
        const resourcesManager = project.getResourcesManager();
        allResourceKindsAndMetadata.forEach(({ kind }, index) => {
          const resource = createNewResource(kind);
          if (!resource) {
            throw new Error(`Expected resource constructor for kind "${kind}"`);
          }
          expect(resource.getKind()).toBe(kind);
          resource.setName(`res_${index}_${kind}`);
          resourcesManager.addResource(resource);
          resource.delete();
        });

        const projectResources = resourcesManager
          .getAllResourceNames()
          .toJSArray()
          .map(name => resourcesManager.getResource(name));

        const counts = countResourcesByKind(projectResources);
        expect(counts.size).toBe(allResourceKindsAndMetadata.length);
        allResourceKindsAndMetadata.forEach(({ kind }) => {
          expect(counts.get(kind)).toBe(1);
          // $FlowFixMe[incompatible-type]
          const typedKind: ResourceKind = kind;
          const matches = filterResourcesList(projectResources, '', [
            typedKind,
          ]);
          expect(matches).toHaveLength(1);
          expect(matches[0].getKind()).toBe(kind);
        });
      } finally {
        project.delete();
      }
    });
  });

  describe('countResourcesByKind', () => {
    it('counts resources per kind and returns an empty map for an empty list', () => {
      expect(countResourcesByKind([]).size).toBe(0);

      const resources = [
        makeMockResource('hero.png', 'assets/hero.png', 'image'),
        makeMockResource('bg.webp', 'assets/bg.webp', 'image'),
        makeMockResource('bgm.ogg', 'assets/bgm.ogg', 'audio'),
        makeMockResource('symbol.json', 'assets/symbols/S1.json', 'spine'),
        makeMockResource('config.json', 'assets/config.json', 'json'),
      ];

      const counts = countResourcesByKind(resources);
      expect(counts.get('image')).toBe(2);
      expect(counts.get('audio')).toBe(1);
      expect(counts.get('spine')).toBe(1);
      expect(counts.get('json')).toBe(1);
      expect(counts.get('video')).toBeUndefined();
    });
  });

  describe('toggleResourceKindFilter', () => {
    it('adds absent kinds and removes already-selected kinds without mutating input', () => {
      const initial: Array<ResourceKind> = [];
      const withSpine = toggleResourceKindFilter(initial, 'spine');
      expect(initial).toEqual([]);
      expect(withSpine).toEqual(['spine']);

      const withSpineAndAtlas = toggleResourceKindFilter(withSpine, 'atlas');
      expect(withSpineAndAtlas).toEqual(['spine', 'atlas']);

      const withoutSpine = toggleResourceKindFilter(withSpineAndAtlas, 'spine');
      expect(withoutSpine).toEqual(['atlas']);

      const cleared = toggleResourceKindFilter(withoutSpine, 'atlas');
      expect(cleared).toEqual([]);
    });
  });

  describe('filterResourcesList', () => {
    const resources = [
      makeMockResource('wild_sprite', 'assets/symbols/wild/wild.png', 'image'),
      makeMockResource('wild_spine', 'assets/symbols/wild/wild.json', 'spine'),
      makeMockResource('wild_atlas', 'assets/symbols/wild/wild.atlas', 'atlas'),
      makeMockResource(
        'wild_particles',
        'assets/particles/wild_burst.json',
        'json'
      ),
      makeMockResource('spin_sfx', 'assets\\audio\\spin.wav', 'audio'),
      makeMockResource(
        'cloud_music',
        'https://project-resources.gdevelop-app.com/abc/bgm.mp3',
        'audio'
      ),
      makeMockResource(
        'win_font',
        'assets/fonts/win_counter.fnt',
        'bitmapFont'
      ),
    ];

    it('returns the original array reference when neither search text nor kind filter is active', () => {
      expect(filterResourcesList(resources, '')).toBe(resources);
      expect(filterResourcesList(resources, '', [])).toBe(resources);
      expect(filterResourcesList(resources, '', null)).toBe(resources);
    });

    it('distinguishes resources sharing the .json extension by their ResourceKind', () => {
      const spineOnly = filterResourcesList(resources, '', ['spine']);
      expect(spineOnly.map(r => r.getName())).toEqual(['wild_spine']);

      const jsonOnly = filterResourcesList(resources, '', ['json']);
      expect(jsonOnly.map(r => r.getName())).toEqual(['wild_particles']);

      const spineBundle = filterResourcesList(resources, '', [
        'spine',
        'atlas',
      ]);
      expect(spineBundle.map(r => r.getName())).toEqual([
        'wild_spine',
        'wild_atlas',
      ]);
    });

    it('composes search text and resource kind filters with logical AND', () => {
      const wildSpineAndJson = filterResourcesList(resources, 'wild', [
        'spine',
        'json',
      ]);
      expect(wildSpineAndJson.map(r => r.getName())).toEqual([
        'wild_spine',
        'wild_particles',
      ]);

      const audioInSubfolder = filterResourcesList(resources, 'audio/spin', [
        'audio',
      ]);
      expect(audioInSubfolder.map(r => r.getName())).toEqual(['spin_sfx']);

      const noMatches = filterResourcesList(resources, 'wild', ['audio']);
      expect(noMatches).toEqual([]);
    });

    it('does not match URL hostnames for cloud-backed file URLs while still matching by kind and name', () => {
      expect(filterResourcesList(resources, 'gdevelop-app', ['audio'])).toEqual(
        []
      );
      expect(
        filterResourcesList(resources, 'cloud_music', ['audio']).map(r =>
          r.getName()
        )
      ).toEqual(['cloud_music']);
    });
  });
});
