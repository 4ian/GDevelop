// @flow
import * as React from 'react';
import {
  type ResourceSource,
  type ResourceManagementProps,
} from '../../../ResourcesList/ResourceSource';
import { applyResourceDefaults } from '../../../ResourcesList/ResourceUtils';
import SpritesheetFramesSelectorDialog, {
  type SpritesheetSelectionResult,
} from './SpritesheetFramesSelectorDialog';
import SpritesheetSlicerDialog, {
  type SpritesheetSlicerResult,
} from './SpritesheetSlicerDialog';
import {
  type SpritesheetAnimation,
  type SpritesheetGrid,
  type DirectionGridSource,
  getOrCreateGridSpritesheetResource,
  type SpritesheetSheet,
} from './SpritesheetData';
import { t } from '@lingui/macro';
import { type I18n as I18nType } from '@lingui/core';
import { type MenuItemTemplate } from '../../../UI/Menu/Menu.flow';

/**
 * The ways to import frames from a sprite sheet, as menu items. Used everywhere
 * an import from a sprite sheet is proposed, so that the choices are the same.
 * Without `onSliceImage` (when a button next to the menu already slices an
 * image), only the import from a sprite sheet file is listed.
 */
export const buildSpritesheetImportMenuTemplate = (
  i18n: I18nType,
  {
    onSliceImage,
    canSliceImage,
    onChooseSpritesheetFile,
    canChooseSpritesheetFile,
  }: {|
    onSliceImage?: () => void,
    canSliceImage?: boolean,
    onChooseSpritesheetFile: () => void,
    canChooseSpritesheetFile: boolean,
  |}
): Array<MenuItemTemplate> => [
  ...(onSliceImage
    ? [
        {
          label: i18n._(t`From an image to slice in a grid...`),
          click: onSliceImage,
          enabled: !!canSliceImage,
        },
      ]
    : []),
  {
    label: i18n._(t`From a sprite sheet file (TexturePacker, Aseprite)...`),
    click: onChooseSpritesheetFile,
    enabled: canChooseSpritesheetFile,
  },
];

type SpritesheetDialogState =
  | {|
      kind: 'slicer',
      /** Null until the user chooses the image in the dialog. */
      imageResourceName: ?string,
      /** The grid of the image, if it was already sliced. */
      initialGrid: ?SpritesheetGrid,
      frameEdition: ?{| grid: SpritesheetGrid, frameNames: Array<string> |},
    |}
  | {| kind: 'frames-selector', spritesheetResourceName: string |};

type Props = {|
  project: gdProject,
  resourceManagementProps: ResourceManagementProps,
  animations: gdSpriteAnimationList,
  /** The animation proposed first to receive the frames of a sliced image. */
  currentAnimationIndex: number,
  /** Called with the spritesheet resource created (or reused) for the sliced image. */
  onSlicingApplied: (
    spritesheetResourceName: string,
    result: SpritesheetSlicerResult
  ) => void,
  onFramesSelected: (
    spritesheetResourceName: string,
    selection: SpritesheetSelectionResult
  ) => void,
  onImportAllAnimations: (
    spritesheetResourceName: string,
    spritesheetAnimations: Array<SpritesheetAnimation>
  ) => void,
|};

/**
 * Let the user choose an image to slice in frames, or a spritesheet file to
 * choose frames from, and display the dialog to do it.
 */
export const useSpritesheetImport = ({
  project,
  resourceManagementProps,
  animations,
  currentAnimationIndex,
  onSlicingApplied,
  onFramesSelected,
  onImportAllAnimations,
}: Props): {|
  getResourceSources: (
    resourceKind: 'image' | 'spritesheet'
  ) => Array<ResourceSource>,
  openSpritesheetSlicer: (sheet?: ?SpritesheetSheet) => void,
  openSpritesheetSlicerToEditFrames: (source: DirectionGridSource) => void,
  openSpritesheetFileFramesSelector: (
    resourceSource: ResourceSource
  ) => Promise<void>,
  renderSpritesheetDialogs: () => React.Node,
|} => {
  const [
    spritesheetDialog,
    setSpritesheetDialog,
  ] = React.useState<?SpritesheetDialogState>(null);

  const getResourceSources = React.useCallback(
    (resourceKind: 'image' | 'spritesheet') => {
      const storageProvider = resourceManagementProps.getStorageProvider();
      return resourceManagementProps.resourceSources
        .filter(source => source.kind === resourceKind)
        .filter(
          ({ onlyForStorageProvider }) =>
            !onlyForStorageProvider ||
            onlyForStorageProvider === storageProvider.internalName
        );
    },
    [resourceManagementProps]
  );

  /**
   * Let the user choose a resource of the given kind, adding it to the
   * project if it's a new one. Returns its name.
   */
  const chooseSingleResource = React.useCallback(
    async (
      resourceSource: ResourceSource,
      resourceKind: 'image' | 'spritesheet'
    ): Promise<?string> => {
      const {
        selectedResources,
        selectedSourceName,
      } = await resourceManagementProps.onChooseResource({
        initialSourceName: resourceSource.name,
        multiSelection: false,
        resourceKind,
      });
      if (!selectedResources.length) return null;
      const selectedResourceSource = resourceManagementProps.resourceSources.find(
        source => source.name === selectedSourceName
      );
      const resourceName = selectedResources[0].getName();
      if (
        selectedResourceSource &&
        selectedResourceSource.shouldCreateResource
      ) {
        let hasCreatedAnyResource = false;
        selectedResources.forEach(resource => {
          applyResourceDefaults(project, resource);
          const hasCreatedResource = project
            .getResourcesManager()
            .addResource(resource);
          hasCreatedAnyResource = hasCreatedAnyResource || hasCreatedResource;
        });
        // Important, we are responsible for deleting the resources that were given to us.
        // Otherwise we have a memory leak, as calling addResource is making a copy of the resource.
        selectedResources.forEach(resource => resource.delete());
        if (hasCreatedAnyResource) {
          await resourceManagementProps.onFetchNewlyAddedResources();
          resourceManagementProps.onNewResourcesAdded();
        }
      }
      return resourceName;
    },
    [project, resourceManagementProps]
  );

  // The image is chosen in the dialog.
  /** Open the dialog with a sheet, or without image to let the user choose it. */
  const openSpritesheetSlicer = React.useCallback(
    (sheet?: ?SpritesheetSheet) => {
      setSpritesheetDialog({
        kind: 'slicer',
        imageResourceName: sheet ? sheet.imageResourceName : null,
        initialGrid: sheet ? sheet.grid : null,
        frameEdition: null,
      });
    },
    []
  );

  const chooseImageForSlicer = React.useCallback(
    async (from: 'file' | 'project-resources'): Promise<?string> => {
      const imageResourceSources = getResourceSources('image');
      const resourceSource =
        from === 'project-resources'
          ? imageResourceSources.find(
              source => source.name === 'project-resources-image'
            )
          : imageResourceSources.find(source => source.displayTab === 'import');
      if (!resourceSource) return null;
      return chooseSingleResource(resourceSource, 'image');
    },
    [getResourceSources, chooseSingleResource]
  );

  const openSpritesheetSlicerToEditFrames = React.useCallback(
    ({ imageResourceName, grid, frameNames }: DirectionGridSource) => {
      setSpritesheetDialog({
        kind: 'slicer',
        imageResourceName,
        initialGrid: null,
        frameEdition: { grid, frameNames },
      });
    },
    []
  );

  const openSpritesheetFileFramesSelector = React.useCallback(
    async (resourceSource: ResourceSource) => {
      const spritesheetResourceName = await chooseSingleResource(
        resourceSource,
        'spritesheet'
      );
      if (spritesheetResourceName)
        setSpritesheetDialog({
          kind: 'frames-selector',
          spritesheetResourceName,
        });
    },
    [chooseSingleResource]
  );

  const applySlicing = (result: SpritesheetSlicerResult) => {
    const { resourceName, isNew } = getOrCreateGridSpritesheetResource(
      project,
      result.imageResourceName,
      result.grid
    );
    if (isNew) resourceManagementProps.onNewResourcesAdded();
    onSlicingApplied(resourceName, result);
  };

  const renderSpritesheetDialogs = () => {
    if (!spritesheetDialog) return null;
    if (spritesheetDialog.kind === 'slicer') {
      const {
        imageResourceName,
        initialGrid,
        frameEdition,
      } = spritesheetDialog;
      return (
        <SpritesheetSlicerDialog
          project={project}
          initialImageResourceName={imageResourceName}
          initialGrid={initialGrid}
          onChooseImage={chooseImageForSlicer}
          animations={animations}
          currentAnimationIndex={currentAnimationIndex}
          frameEdition={frameEdition}
          onApply={result => {
            setSpritesheetDialog(null);
            applySlicing(result);
          }}
          onAddFrames={applySlicing}
          onClose={() => setSpritesheetDialog(null)}
        />
      );
    }
    const { spritesheetResourceName } = spritesheetDialog;
    return (
      <SpritesheetFramesSelectorDialog
        project={project}
        spritesheetResourceName={spritesheetResourceName}
        onSelect={selection => {
          setSpritesheetDialog(null);
          onFramesSelected(spritesheetResourceName, selection);
        }}
        onImportAllAnimations={spritesheetAnimations => {
          setSpritesheetDialog(null);
          onImportAllAnimations(spritesheetResourceName, spritesheetAnimations);
        }}
        onRequestClose={() => setSpritesheetDialog(null)}
      />
    );
  };

  return {
    getResourceSources,
    openSpritesheetSlicer,
    openSpritesheetSlicerToEditFrames,
    openSpritesheetFileFramesSelector,
    renderSpritesheetDialogs,
  };
};
