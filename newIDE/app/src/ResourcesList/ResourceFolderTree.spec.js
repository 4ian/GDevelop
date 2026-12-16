// @flow
import {
  extractRelativeFolderSegments,
  getResourceFolderSegments,
  getResourceDisplayNameInFolder,
  getRenamedResourceNameInFolder,
  buildResourceFolderTree,
  collectFolderResources,
  collectFolderAndSubfolderIds,
  getAncestorFolderIdsForLeaf,
  dropDescendantsOfRemovedFolders,
  getInitiallyOpenedFolderIds,
  computeFolderErrorStatusByPath,
  getFolderTreeItemId,
  getResourceTreeItemId,
} from './ResourceFolderTree';
import { filterResourcesList } from './EnumerateResources';

const makeMockResource = (
  name: string,
  file: string,
  kind: string = 'image'
): gdResource =>
  // $FlowFixMe[incompatible-type] - lightweight gdResource stub for pure unit tests
  ({
    getName: () => name,
    getFile: () => file,
    getKind: () => kind,
  }: any);

describe('ResourceFolderTree', () => {
  describe('extractRelativeFolderSegments', () => {
    it('extracts normalized folder segments from POSIX and Windows relative paths', () => {
      expect(
        extractRelativeFolderSegments('assets/symbols/wild/icon.png')
      ).toEqual(['assets', 'symbols', 'wild']);
      expect(
        extractRelativeFolderSegments('assets\\audio\\sfx\\click.mp3')
      ).toEqual(['assets', 'audio', 'sfx']);
      expect(
        extractRelativeFolderSegments('./assets//ui/./button.png')
      ).toEqual(['assets', 'ui']);
    });

    it('returns an empty array for root files, URLs, absolute paths, and parent traversals', () => {
      expect(extractRelativeFolderSegments('player.png')).toEqual([]);
      expect(extractRelativeFolderSegments('./player.png')).toEqual([]);
      expect(extractRelativeFolderSegments('')).toEqual([]);
      expect(
        extractRelativeFolderSegments(
          'https://project-resources.gdevelop-app.com/abc/assets/hero.png'
        )
      ).toEqual([]);
      expect(
        extractRelativeFolderSegments('/Users/me/Desktop/hero.png')
      ).toEqual([]);
      expect(extractRelativeFolderSegments('C:\\Users\\me\\hero.png')).toEqual(
        []
      );
      expect(extractRelativeFolderSegments('../shared/hero.png')).toEqual([]);
      expect(
        extractRelativeFolderSegments('assets/../../outside/hero.png')
      ).toEqual([]);
    });
  });

  describe('getResourceFolderSegments', () => {
    it('uses resource file path for local resources and falls back to resource name for Cloud URLs', () => {
      const localResource = makeMockResource(
        'HeroIdle',
        'assets/characters/hero/idle.png'
      );
      expect(getResourceFolderSegments(localResource)).toEqual([
        'assets',
        'characters',
        'hero',
      ]);

      const cloudResourceWithPathName = makeMockResource(
        'assets/sprites/coin.png',
        'https://project-resources.gdevelop-app.com/12345/coin.png'
      );
      expect(getResourceFolderSegments(cloudResourceWithPathName)).toEqual([
        'assets',
        'sprites',
      ]);

      const cloudRootResource = makeMockResource(
        'coin.png',
        'https://project-resources.gdevelop-app.com/12345/coin.png'
      );
      expect(getResourceFolderSegments(cloudRootResource)).toEqual([]);
    });
  });

  describe('getResourceDisplayNameInFolder and getRenamedResourceNameInFolder', () => {
    it('strips matching folder prefix while keeping deduplicated suffixes and custom logical names', () => {
      const pathNamedResource = makeMockResource(
        'assets/symbols/wild.png',
        'assets/symbols/wild.png'
      );
      expect(
        getResourceDisplayNameInFolder(pathNamedResource, 'assets/symbols')
      ).toBe('wild.png');

      const deduplicatedResource = makeMockResource(
        'assets/symbols/wild.png2',
        'assets/symbols/wild.png'
      );
      expect(
        getResourceDisplayNameInFolder(deduplicatedResource, 'assets/symbols')
      ).toBe('wild.png2');

      const customNamedResource = makeMockResource(
        'HeroMainSprite',
        'assets/symbols/wild.png'
      );
      expect(
        getResourceDisplayNameInFolder(customNamedResource, 'assets/symbols')
      ).toBe('HeroMainSprite');
    });

    it('preserves folder prefix when renaming a path-prefixed resource to a bare filename', () => {
      const pathNamedResource = makeMockResource(
        'assets/symbols/wild.png',
        'assets/symbols/wild.png'
      );
      expect(
        getRenamedResourceNameInFolder(
          pathNamedResource,
          'assets/symbols',
          'scatter.png'
        )
      ).toBe('assets/symbols/scatter.png');

      expect(
        getRenamedResourceNameInFolder(
          pathNamedResource,
          'assets/symbols',
          'custom/scatter.png'
        )
      ).toBe('custom/scatter.png');

      const customNamedResource = makeMockResource(
        'WildSymbol',
        'assets/symbols/wild.png'
      );
      expect(
        getRenamedResourceNameInFolder(
          customNamedResource,
          'assets/symbols',
          'ScatterSymbol'
        )
      ).toBe('ScatterSymbol');
    });
  });

  describe('buildResourceFolderTree', () => {
    it('orders folders before leaves, sorts naturally, and links parent references', () => {
      const resources = [
        makeMockResource('root_zeta.png', 'root_zeta.png'),
        makeMockResource(
          'assets/icons/icon_10.png',
          'assets/icons/icon_10.png'
        ),
        makeMockResource('assets/icons/icon_2.png', 'assets/icons/icon_2.png'),
        makeMockResource('assets/bg.png', 'assets/bg.png'),
        makeMockResource('audio/music.mp3', 'audio/music.mp3'),
        makeMockResource('root_alpha.png', 'root_alpha.png'),
      ];

      const tree = buildResourceFolderTree(resources);

      expect(tree.items.map(item => `${item.kind}:${item.name}`)).toEqual([
        'folder:assets',
        'folder:audio',
        'resource:root_alpha.png',
        'resource:root_zeta.png',
      ]);

      const assetsFolder = tree.folderByPath.get('assets');
      if (!assetsFolder) throw new Error('Expected assets folder');
      expect(
        assetsFolder.children.map(item => `${item.kind}:${item.name}`)
      ).toEqual(['folder:icons', 'resource:bg.png']);

      const iconsFolder = tree.folderByPath.get('assets/icons');
      if (!iconsFolder) throw new Error('Expected assets/icons folder');
      expect(iconsFolder.parent).toBe(assetsFolder);
      expect(iconsFolder.children.map(item => item.name)).toEqual([
        'icon_2.png',
        'icon_10.png',
      ]);

      const icon2Leaf = tree.leafByResourceName.get('assets/icons/icon_2.png');
      if (!icon2Leaf) throw new Error('Expected icon_2 leaf');
      expect(getAncestorFolderIdsForLeaf(icon2Leaf)).toEqual([
        getFolderTreeItemId('assets'),
        getFolderTreeItemId('assets/icons'),
      ]);
      expect(collectFolderAndSubfolderIds(assetsFolder)).toEqual([
        getFolderTreeItemId('assets'),
        getFolderTreeItemId('assets/icons'),
      ]);
      expect(
        collectFolderResources(assetsFolder).map(resource => resource.getName())
      ).toEqual([
        'assets/icons/icon_2.png',
        'assets/icons/icon_10.png',
        'assets/bg.png',
      ]);
    });

    it('prunes non-matching folders when built from filtered search results', () => {
      const resources = [
        makeMockResource('assets/symbols/wild.png', 'assets/symbols/wild.png'),
        makeMockResource(
          'assets/audio/spin.mp3',
          'assets/audio/spin.mp3',
          'audio'
        ),
        makeMockResource('HeroCustomName', 'assets/characters/hero.png'),
      ];

      const filteredByFolder = filterResourcesList(resources, 'characters');
      const prunedTree = buildResourceFolderTree(filteredByFolder);

      expect(Array.from(prunedTree.folderByPath.keys())).toEqual([
        'assets',
        'assets/characters',
      ]);
      expect(prunedTree.leafByResourceName.has('HeroCustomName')).toBe(true);

      const filteredByKind = filterResourcesList(resources, '', ['audio']);
      const kindPrunedTree = buildResourceFolderTree(filteredByKind);

      expect(Array.from(kindPrunedTree.folderByPath.keys())).toEqual([
        'assets',
        'assets/audio',
      ]);
      expect(
        kindPrunedTree.leafByResourceName.has('assets/audio/spin.mp3')
      ).toBe(true);
    });
  });

  describe('dropDescendantsOfRemovedFolders', () => {
    it('drops descendant folders and leaves when a parent folder is deselected', () => {
      const r1 = makeMockResource('assets/ui/btn.png', 'assets/ui/btn.png');
      const r2 = makeMockResource('root.png', 'root.png');
      const tree = buildResourceFolderTree([r1, r2]);

      const assetsFolder = tree.folderByPath.get('assets');
      const uiFolder = tree.folderByPath.get('assets/ui');
      const btnLeaf = tree.leafByResourceName.get('assets/ui/btn.png');
      const rootLeaf = tree.leafByResourceName.get('root.png');
      if (!assetsFolder || !uiFolder || !btnLeaf || !rootLeaf) {
        throw new Error('Expected tree nodes');
      }

      const remaining = dropDescendantsOfRemovedFolders(
        [uiFolder, btnLeaf, rootLeaf],
        [assetsFolder]
      );
      expect(remaining.map(item => item.id)).toEqual([
        getResourceTreeItemId('root.png'),
      ]);

      const remainingAfterLeafDeselect = dropDescendantsOfRemovedFolders(
        [assetsFolder, uiFolder, rootLeaf],
        [btnLeaf]
      );
      expect(remainingAfterLeafDeselect.map(item => item.id)).toEqual([
        getResourceTreeItemId('root.png'),
      ]);
    });
  });

  describe('getInitiallyOpenedFolderIds', () => {
    it('opens a single top-level wrapper folder on large projects and opens selected ancestors', () => {
      const resources = [];
      for (let i = 0; i < 20; i++) {
        resources.push(
          makeMockResource(
            `assets/symbols/sym_${i}.png`,
            `assets/symbols/sym_${i}.png`
          )
        );
      }
      const tree = buildResourceFolderTree(resources);

      expect(
        getInitiallyOpenedFolderIds({
          tree,
          totalResourceCount: resources.length,
          selectedResources: [],
        })
      ).toEqual([getFolderTreeItemId('assets')]);

      expect(
        getInitiallyOpenedFolderIds({
          tree,
          totalResourceCount: resources.length,
          selectedResources: [resources[0]],
        })
      ).toEqual([
        getFolderTreeItemId('assets'),
        getFolderTreeItemId('assets/symbols'),
      ]);
    });
  });

  describe('computeFolderErrorStatusByPath', () => {
    it('propagates warning and error statuses bottom-up with error precedence', () => {
      const resources = [
        makeMockResource(
          'assets/sprites/hero/idle.png',
          'assets/sprites/hero/idle.png'
        ),
        makeMockResource(
          'assets/sprites/enemies/slime.png',
          'assets/sprites/enemies/slime.png'
        ),
        makeMockResource('assets/audio/music.mp3', 'assets/audio/music.mp3'),
        makeMockResource('assets/clean/bg.png', 'assets/clean/bg.png'),
      ];
      const tree = buildResourceFolderTree(resources);

      const statusByPath = computeFolderErrorStatusByPath(tree.items, {
        'assets/sprites/hero/idle.png': 'warning',
        'assets/sprites/enemies/slime.png': 'error',
        'assets/audio/music.mp3': 'warning',
        'assets/clean/bg.png': '',
      });

      expect(statusByPath.get('assets/sprites/hero')).toBe('warning');
      expect(statusByPath.get('assets/sprites/enemies')).toBe('error');
      expect(statusByPath.get('assets/sprites')).toBe('error');
      expect(statusByPath.get('assets/audio')).toBe('warning');
      expect(statusByPath.get('assets')).toBe('error');
      expect(statusByPath.has('assets/clean')).toBe(false);
    });
  });
});
