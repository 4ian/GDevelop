// @flow
import { type I18n as I18nType } from '@lingui/core';
import { t } from '@lingui/macro';
import { Trans } from '@lingui/macro';

import * as React from 'react';
import newNameGenerator from '../Utils/NewNameGenerator';
import Clipboard from '../Utils/Clipboard';
import { SafeExtractor } from '../Utils/SafeExtractor';
import {
  serializeToJSObject,
  unserializeFromJSObject,
} from '../Utils/Serializer';
import { type HTMLDataset } from '../Utils/HTMLDataset';
import {
  makeThumbnailFromUrl,
  type Thumbnail,
} from '../ObjectsRendering/Thumbnail';
import {
  type TreeViewItemContent,
  type TreeItemProps,
  extensionBehaviorsRootFolderId,
} from '.';
import Tooltip from '@material-ui/core/Tooltip';
import VisibilityOff from '../UI/CustomSvgIcons/VisibilityOff';
import Add from '../UI/CustomSvgIcons/Add';
import { expandAllSubfolders } from './EventsFunctionFolderTreeViewItemContent';

const gd: libGDevelop = global.gd;

const EVENTS_BASED_BEHAVIOR_CLIPBOARD_KIND = 'Events Based Behavior';

const styles = {
  tooltip: { marginRight: 5, verticalAlign: 'bottom' },
};

export const getEventsBasedBehaviorTreeViewItemId = (
  eventsBasedBehavior: gdEventsBasedBehavior
): string => {
  // Pointers are used because they stay the same even when the names are
  // changed.
  return 'behavior-' + eventsBasedBehavior.ptr;
};

export type EventsBasedBehaviorCallbacks = {|
  onSelectEventsBasedBehavior: (
    eventsBasedBehavior: ?gdEventsBasedBehavior
  ) => void,
  onDeleteEventsBasedBehavior: (
    eventsBasedBehavior: gdEventsBasedBehavior,
    cb: (boolean) => void
  ) => void,
  onRenameEventsBasedBehavior: (
    eventsBasedBehavior: gdEventsBasedBehavior,
    newName: string,
    cb: (boolean) => void
  ) => void,
  onEventsBasedBehaviorRenamed: (
    eventsBasedBehavior: gdEventsBasedBehavior
  ) => void,
  onEventsBasedBehaviorPasted: (
    eventsBasedBehavior: gdEventsBasedBehavior,
    sourceExtensionName: string,
    sourceEventsBasedBehaviorName: string
  ) => void,
  moveEventsBasedBehaviorTo: (
    eventsBasedBehavior: gdEventsBasedBehavior,
    (destinationExtensionName: string) => void
  ) => void,
  onEventsBasedBehaviorMoved: (
    oldExtensionName: string,
    newExtensionName: string,
    oldObjectName: string,
    newObjectName: string
  ) => void,
|};

export type EventsBasedBehaviorProps = {|
  ...TreeItemProps,
  ...EventsBasedBehaviorCallbacks,
  addNewEventsFunction: ({|
    itemContent: ?TreeViewItemContent,
    eventsBasedBehavior: ?gdEventsBasedBehavior,
    eventsBasedObject: ?gdEventsBasedObject,
    parentFolder: gdFunctionFolderOrFunction,
  |}) => void,
  addFolder: (
    items: Array<gdFunctionFolderOrFunction>,
    eventsBasedBehavior?: ?gdEventsBasedBehavior,
    eventsBasedObject?: ?gdEventsBasedObject
  ) => void,
  expandFolders: (
    functionFolderOrFunctionList: Array<gdFunctionFolderOrFunction>
  ) => void,
  eventsBasedBehaviorsList: gdEventsBasedBehaviorsList,
|};

export class EventsBasedBehaviorTreeViewItemContent
  implements TreeViewItemContent {
  eventsBasedBehavior: gdEventsBasedBehavior;
  props: EventsBasedBehaviorProps;

  constructor(
    eventsBasedBehavior: gdEventsBasedBehavior,
    props: EventsBasedBehaviorProps
  ) {
    this.eventsBasedBehavior = eventsBasedBehavior;
    this.props = props;
  }

  getEventsFunctionsContainer(): gdEventsFunctionsContainer {
    return this.eventsBasedBehavior.getEventsFunctions();
  }

  getFunctionFolderOrFunction(): gdFunctionFolderOrFunction | null {
    return null;
  }

  getEventsFunction(): ?gdEventsFunction {
    return null;
  }

  getEventsBasedBehavior(): ?gdEventsBasedBehavior {
    return this.eventsBasedBehavior;
  }

  getEventsBasedObject(): ?gdEventsBasedObject {
    return null;
  }

  isDescendantOf(itemContent: TreeViewItemContent): boolean {
    return itemContent.getId() === extensionBehaviorsRootFolderId;
  }

  getName(): string | React.Node {
    return this.eventsBasedBehavior.getName();
  }

  getId(): string {
    return getEventsBasedBehaviorTreeViewItemId(this.eventsBasedBehavior);
  }

  getHtmlId(index: number): ?string {
    return `behavior-item-${index}`;
  }

  getThumbnail(): ?Thumbnail {
    return makeThumbnailFromUrl('res/functions/behavior_black.svg');
  }

  getDataset(): ?HTMLDataset {
    return null;
  }

  // Must stay side-effect free: also triggered when a drag starts.
  onSelect(): void {}

  onClick(): void {
    this.props.onSelectEventsBasedBehavior(this.eventsBasedBehavior);
  }

  rename(newName: string): void {
    if (this.eventsBasedBehavior.getName() === newName) return;

    this.props.onRenameEventsBasedBehavior(
      this.eventsBasedBehavior,
      newName,
      doRename => {
        if (!doRename) return;

        this._onEventsBasedBehaviorModified();
        this.props.onEventsBasedBehaviorRenamed(this.eventsBasedBehavior);
      }
    );
  }

  _moveTo(): void {
    const { eventsBasedBehaviorsList, project } = this.props;

    this.props.moveEventsBasedBehaviorTo(
      this.eventsBasedBehavior,
      destinationExtensionName => {
        const extension = project.getEventsFunctionsExtension(
          destinationExtensionName
        );
        const eventsBasedBehavior = extension
          .getEventsBasedBehaviors()
          .insertNew(
            newNameGenerator(this.eventsBasedBehavior.getName(), name =>
              extension.getEventsBasedBehaviors().has(name)
            ),
            extension.getEventsBasedBehaviors().getCount()
          );
        unserializeFromJSObject(
          eventsBasedBehavior,
          serializeToJSObject(this.eventsBasedBehavior),
          'unserializeFrom',
          project
        );
        const oldExtensionName = this.props.eventsFunctionsExtension.getName();
        const newExtensionName = extension.getName();
        const oldObjectName = this.eventsBasedBehavior.getName();
        const newObjectName = eventsBasedBehavior.getName();
        gd.WholeProjectRefactorer.moveEventsBasedBehavior(
          project,
          this.props.eventsFunctionsExtension,
          oldExtensionName,
          newExtensionName,
          oldObjectName,
          newObjectName
        );
        // Rebuild tabs with the newly created custom object.
        this.props.onEventsBasedBehaviorMoved(
          oldExtensionName,
          newExtensionName,
          oldObjectName,
          newObjectName
        );
        // We can now safely remove the old custom object
        // since it's no longer used in the UI.
        eventsBasedBehaviorsList.remove(this.eventsBasedBehavior.getName());
        this._onEventsBasedBehaviorModified();
      }
    );
  }

  edit(): void {
    this.props.editName(this.getId());
  }

  buildMenuTemplate(i18n: I18nType, index: number): any {
    return [
      {
        label: i18n._(t`Add a function`),
        click: () => this.addFunctionAtSelection(),
      },
      {
        label: i18n._(t`Add a new folder`),
        click: () =>
          this.props.addFolder(
            [this.eventsBasedBehavior.getEventsFunctions().getRootFolder()],
            this.eventsBasedBehavior,
            null
          ),
      },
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
        label: this.eventsBasedBehavior.isPrivate()
          ? i18n._(t`Make public`)
          : i18n._(t`Make private`),
        click: () => this._togglePrivate(),
      },
      {
        label: i18n._(t`Move to...`),
        click: () => this._moveTo(),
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
      {
        label: i18n._(t`Paste`),
        enabled: Clipboard.has(EVENTS_BASED_BEHAVIOR_CLIPBOARD_KIND),
        click: () => this.paste(),
        accelerator: 'CmdOrCtrl+V',
      },
      { type: 'separator' },
      {
        label: i18n._(t`Expand all sub folders`),
        click: () =>
          expandAllSubfolders(
            this.getEventsFunctionsContainer().getRootFolder(),
            this.props.expandFolders
          ),
      },
    ];
  }

  renderRightComponent(i18n: I18nType): ?React.Node {
    return this.eventsBasedBehavior.isPrivate() ? (
      <Tooltip
        title={
          <Trans>
            This behavior won't be visible in the scene and events editors.
          </Trans>
        }
      >
        <VisibilityOff
          fontSize="small"
          style={{
            ...styles.tooltip,
            color: this.props.gdevelopTheme.text.color.disabled,
          }}
        />
      </Tooltip>
    ) : null;
  }

  delete(): void {
    this._deleteEventsBasedBehavior({
      askForConfirmation: true,
    });
  }

  async _deleteEventsBasedBehavior({
    askForConfirmation,
  }: {|
    askForConfirmation: boolean,
  |}): Promise<void> {
    const { eventsBasedBehaviorsList } = this.props;

    if (askForConfirmation) {
      const answer = await this.props.showDeleteConfirmation({
        title: t`Remove behavior`,
        message: t`Are you sure you want to remove this behavior? This can't be undone.`,
      });
      if (!answer) return;
    }

    this.props.onDeleteEventsBasedBehavior(
      this.eventsBasedBehavior,
      doRemove => {
        if (!doRemove) return;

        eventsBasedBehaviorsList.remove(this.eventsBasedBehavior.getName());
        this._onEventsBasedBehaviorModified();
      }
    );
  }

  _togglePrivate(): void {
    this.eventsBasedBehavior.setPrivate(!this.eventsBasedBehavior.isPrivate());
    this.props.forceUpdateEditor();
  }

  getIndex(): number {
    return this.props.eventsBasedBehaviorsList.getPosition(
      this.eventsBasedBehavior
    );
  }

  moveAt(
    destinationItemContent: TreeViewItemContent,
    where: 'before' | 'inside' | 'after',
    animateFolder: (folder: gdFunctionFolderOrFunction) => void
  ): void {
    const originIndex = this.getIndex();
    const destinationIndex =
      destinationItemContent.getIndex() + (where === 'after' ? 1 : 0);
    this.props.eventsBasedBehaviorsList.move(
      originIndex,
      // When moving the item down, it must not be counted.
      destinationIndex + (destinationIndex <= originIndex ? 0 : -1)
    );
  }

  copy(): void {
    Clipboard.set(EVENTS_BASED_BEHAVIOR_CLIPBOARD_KIND, {
      eventsBasedBehavior: serializeToJSObject(this.eventsBasedBehavior),
      name: this.eventsBasedBehavior.getName(),
      extensionName: this.props.eventsFunctionsExtension.getName(),
    });
  }

  cut(): void {
    this.copy();
    this._deleteEventsBasedBehavior({
      askForConfirmation: false,
    });
  }

  paste(): void {
    if (!Clipboard.has(EVENTS_BASED_BEHAVIOR_CLIPBOARD_KIND)) return;

    const clipboardContent = Clipboard.get(
      EVENTS_BASED_BEHAVIOR_CLIPBOARD_KIND
    );
    const sourceEventsBasedBehavior = SafeExtractor.extractObjectProperty(
      clipboardContent,
      'eventsBasedBehavior'
    );
    const sourceEventsBasedBehaviorName = SafeExtractor.extractStringProperty(
      clipboardContent,
      'name'
    );
    if (!sourceEventsBasedBehaviorName || !sourceEventsBasedBehavior) return;

    const { project, eventsBasedBehaviorsList } = this.props;

    const newName = newNameGenerator(sourceEventsBasedBehaviorName, name =>
      eventsBasedBehaviorsList.has(name)
    );

    const newEventsBasedBehavior = eventsBasedBehaviorsList.insertNew(
      newName,
      this.getIndex() + 1
    );

    unserializeFromJSObject(
      newEventsBasedBehavior,
      sourceEventsBasedBehavior,
      'unserializeFrom',
      project
    );
    newEventsBasedBehavior.setName(newName);

    const sourceExtensionName = SafeExtractor.extractStringProperty(
      clipboardContent,
      'extensionName'
    );
    if (sourceExtensionName) {
      this.props.onEventsBasedBehaviorPasted(
        newEventsBasedBehavior,
        sourceExtensionName,
        sourceEventsBasedBehaviorName
      );
    }

    this._onEventsBasedBehaviorModified();
    this.props.onSelectEventsBasedBehavior(newEventsBasedBehavior);
    this.props.editName(
      getEventsBasedBehaviorTreeViewItemId(newEventsBasedBehavior)
    );
  }

  _addNewEventsBasedBehavior(): void {
    const { eventsBasedBehaviorsList } = this.props;

    const name = newNameGenerator('MyBehavior', name =>
      eventsBasedBehaviorsList.has(name)
    );
    const newEventsBasedBehavior = eventsBasedBehaviorsList.insertNew(
      name,
      eventsBasedBehaviorsList.getCount()
    );
    this._onEventsBasedBehaviorModified();

    const newEventsBasedBehaviorId = getEventsBasedBehaviorTreeViewItemId(
      newEventsBasedBehavior
    );
    // Scroll to the new behavior.
    // Ideally, we'd wait for the list to be updated to scroll, but
    // to simplify the code, we just wait a few ms for a new render
    // to be done.
    setTimeout(() => {
      this.props.scrollToItem(newEventsBasedBehaviorId);
    }, 100); // A few ms is enough for a new render to be done.

    // We focus it so the user can edit the name directly.
    this.props.onSelectEventsBasedBehavior(newEventsBasedBehavior);
    this.props.editName(newEventsBasedBehaviorId);
  }

  _onEventsBasedBehaviorModified(): void {
    if (this.props.unsavedChanges)
      this.props.unsavedChanges.triggerUnsavedChanges();
    this.props.forceUpdate();
  }

  getRightButton(i18n: I18nType): any {
    return {
      icon: <Add />,
      label: i18n._(t`Add a function`),
      click: () => this.addFunctionAtSelection(),
    };
  }

  addFunctionAtSelection(): void {
    this.props.addNewEventsFunction({
      itemContent: this,
      eventsBasedBehavior: this.eventsBasedBehavior,
      eventsBasedObject: null,
      parentFolder: this.eventsBasedBehavior
        .getEventsFunctions()
        .getRootFolder(),
    });
  }
}
