// @flow
import { type I18n as I18nType } from '@lingui/core';
import { t } from '@lingui/macro';

import * as React from 'react';
import { unserializeFromJSObject } from '../Utils/Serializer';
import {
  type TreeViewItemContent,
  type TreeItemProps,
  extensionsRootFolderId,
} from '.';
import { ProjectItemInFolder } from './ProjectItemInFolder';
import {
  type ProjectItemFoldersKind,
  type ProjectItemFolderOrItem,
} from './ProjectItemFolders';
import { isExtensionNameTaken } from './EventFunctionExtensionNameVerifier';
import { type HTMLDataset } from '../Utils/HTMLDataset';
import {
  makeThumbnailFromUrl,
  type Thumbnail,
} from '../ObjectsRendering/Thumbnail';

const gd: libGDevelop = global.gd;

export type ExtensionTreeViewItemCallbacks = {|
  // Resolves to true once removed (after the user confirmed).
  onDeleteEventsFunctionsExtensions: (
    Array<gdEventsFunctionsExtension>,
    options?: {| folderName?: string |}
  ) => Promise<boolean>,
  onRenameEventsFunctionsExtension: (string, string) => void,
  onOpenEventsFunctionsExtension: string => void,
  onReloadEventsFunctionsExtensions: () => void,
|};

export type ExtensionTreeViewItemCommonProps = {|
  ...TreeItemProps,
  ...ExtensionTreeViewItemCallbacks,
|};

export type ExtensionTreeViewItemProps = {|
  ...ExtensionTreeViewItemCommonProps,
  project: gdProject,
  onEditEventsFunctionExtensionOrSeeDetails: (
    eventsFunctionsExtension: gdEventsFunctionsExtension
  ) => void,
  expandFolders: (folderIds: Array<string>) => void,
  onMovedFolderOrItemToAnotherFolder: (
    kind: ProjectItemFoldersKind,
    destinationFolder: ProjectItemFolderOrItem
  ) => void,
  onNewFolderCreated: (
    kind: ProjectItemFoldersKind,
    newFolder: ProjectItemFolderOrItem
  ) => void,
|};

export const getExtensionTreeViewItemId = (
  eventsFunctionsExtension: gdEventsFunctionsExtension
): string => {
  // Pointers are used because they stay the same even when the names are
  // changed.
  return `extension-${eventsFunctionsExtension.ptr}`;
};

export const extensionFoldersKind: ProjectItemFoldersKind = {
  name: 'extension',
  getRootId: () => extensionsRootFolderId,
  getRootFolder: project => project.getEventsFunctionsExtensionsRootFolder(),
  // Built-in extensions names are taken too.
  hasItemNamed: (project, name) => isExtensionNameTaken(name, project),
  getItemTreeViewItemId: getExtensionTreeViewItemId,
  insertItemFromSerializedContent: (project, name, serializedItem) => {
    const newEventsFunctionsExtension = project.insertNewEventsFunctionsExtension(
      name,
      project.getEventsFunctionsExtensionsCount()
    );
    unserializeFromJSObject(
      newEventsFunctionsExtension,
      serializedItem,
      'unserializeFrom',
      project
    );
    // Unserialization has overwritten the name.
    const oldName = newEventsFunctionsExtension.getName();
    newEventsFunctionsExtension.setName(name);
    if (name !== oldName) {
      // A renamed copy is not the extension of the store anymore.
      newEventsFunctionsExtension.setOrigin('', '');
      gd.WholeProjectRefactorer.updateExtensionNameInExtension(
        project,
        newEventsFunctionsExtension,
        oldName
      );
    }
    return newEventsFunctionsExtension;
  },
  legacyClipboard: {
    kind: 'Events Functions Extension',
    itemProperty: 'eventsFunctionsExtension',
  },
  addItemLabel: t`Create or search for new extensions`,
};

export class ExtensionTreeViewItemContent implements TreeViewItemContent {
  eventsFunctionsExtension: gdEventsFunctionsExtension;
  // The node of the folder structure holding this item.
  folderOrItem: ProjectItemFolderOrItem;
  inFolder: ProjectItemInFolder;
  props: ExtensionTreeViewItemProps;

  constructor(
    eventsFunctionsExtension: gdEventsFunctionsExtension,
    folderOrItem: ProjectItemFolderOrItem,
    props: ExtensionTreeViewItemProps
  ) {
    this.eventsFunctionsExtension = eventsFunctionsExtension;
    this.folderOrItem = folderOrItem;
    this.inFolder = new ProjectItemInFolder(
      extensionFoldersKind,
      folderOrItem,
      props,
      // Pasted extensions must be loaded to be usable.
      () => props.onReloadEventsFunctionsExtensions()
    );
    this.props = props;
  }

  isDescendantOf(itemContent: TreeViewItemContent): boolean {
    return this.inFolder.isDescendantOf(itemContent);
  }

  getFolderOrItem(): ProjectItemFolderOrItem {
    return this.folderOrItem;
  }

  getRootId(): string {
    return extensionsRootFolderId;
  }

  getName(): string | React.Node {
    return this.eventsFunctionsExtension.getName();
  }

  getId(): string {
    return getExtensionTreeViewItemId(this.eventsFunctionsExtension);
  }

  getHtmlId(index: number): ?string {
    return `extension-item-${index}`;
  }

  getDataSet(): ?HTMLDataset {
    return {
      extension: this.eventsFunctionsExtension.getName(),
    };
  }

  getThumbnail(): ?Thumbnail {
    return makeThumbnailFromUrl(
      this.eventsFunctionsExtension.getIconUrl() ||
        'res/functions/extension_black.svg'
    );
  }

  onClick(): void {
    this.props.onEditEventsFunctionExtensionOrSeeDetails(
      this.eventsFunctionsExtension
    );
  }

  rename(newName: string): void {
    const oldName = this.eventsFunctionsExtension.getName();
    if (oldName === newName) {
      return;
    }
    this.eventsFunctionsExtension.setOrigin('', '');
    this.props.onRenameEventsFunctionsExtension(oldName, newName);
  }

  edit(): void {
    this.props.editName(this.getId());
  }

  buildMenuTemplate(i18n: I18nType, index: number): any {
    return [
      this.inFolder.buildMoveToFolderMenuItem(i18n),
      {
        type: 'separator',
      },
      {
        label: i18n._(t`Rename`),
        click: () => this.edit(),
        accelerator: 'F2',
      },
      {
        label: i18n._(t`Delete`),
        click: () => this.delete(),
        accelerator: 'Backspace',
      },
      {
        type: 'separator',
      },
      {
        label: i18n._(t`Copy`),
        click: () => this.copy(),
        accelerator: 'CmdOrCtrl+C',
      },
      {
        label: i18n._(t`Cut`),
        click: () => this.cut(),
        accelerator: 'CmdOrCtrl+X',
      },
      this.inFolder.buildPasteMenuItem(i18n, () => this.paste()),
      {
        label: i18n._(t`Duplicate`),
        click: () => this._duplicate(),
      },
    ];
  }

  renderRightComponent(i18n: I18nType): ?React.Node {
    return null;
  }

  delete(): void {
    this.props.onDeleteEventsFunctionsExtensions([
      this.eventsFunctionsExtension,
    ]);
  }

  getIndex(): number {
    return this.inFolder.getIndex();
  }

  // Moves are done by the project manager, on the folder structure.
  moveAt(destinationIndex: number): void {}

  copy(): void {
    this.inFolder.copy();
  }

  cut(): void {
    this.copy();
    this.delete();
  }

  paste(): void {
    this.inFolder.paste();
  }

  _duplicate(): void {
    this.copy();
    this.paste();
  }

  getRightButton(i18n: I18nType): any {
    return null;
  }
}
