// @flow
import * as React from 'react';
import { type HTMLDataset } from '../../Utils/HTMLDataset';
import { type EnumeratedInstructionMetadata } from '../../InstructionOrExpression/EnumeratedInstructionOrExpressionMetadata';
import { type InstructionOrExpressionTreeNode } from '../../InstructionOrExpression/CreateTree';
import {
  makeThumbnailFromUrl,
  type Thumbnail,
} from '../../ObjectsRendering/Thumbnail';

export const getInstructionGroupId = (
  groupName: string,
  parentId?: ?string
): string => `${parentId ? `${parentId}-` : ''}instruction-group-${groupName}`;

export interface TreeViewItemContent {
  applySearch: boolean;
  getName(): string | React.Node;
  getDescription(): string | null;
  getId(): string;
  getHtmlId(index: number): ?string;
  getDataSet(): ?HTMLDataset;
  getThumbnail(): ?Thumbnail;
}

export interface TreeViewItem {
  isRoot?: boolean;
  displayAsPrimaryButton?: boolean;
  openWithSingleClick?: boolean;
  +content: TreeViewItemContent;
  getChildren(): ?Array<TreeViewItem>;
}

// $FlowFixMe[incompatible-type]
export class LeafTreeViewItem implements TreeViewItem {
  content: TreeViewItemContent;
  displayAsPrimaryButton: boolean;

  constructor(content: TreeViewItemContent, displayAsPrimaryButton?: boolean) {
    this.content = content;
    this.displayAsPrimaryButton = !!displayAsPrimaryButton;
  }

  getChildren(): ?Array<TreeViewItem> {
    return null;
  }
}

type FreeInstructionProps = {|
  getGroupIconSrc: string => string,
  parentGroupIconSrc?: string,
  parentId?: string,
|};

export const createFreeInstructionTreeViewItem = ({
  instructionOrGroup,
  freeInstructionProps,
}: {|
  instructionOrGroup: InstructionOrExpressionTreeNode,
  freeInstructionProps: FreeInstructionProps,
|}): TreeViewItem[] => {
  return Object.entries(instructionOrGroup).map(
    ([categoryName, subInstructionOrGroup]) => {
      // In theory, we should have a way to distinguish
      // between instruction (leaf nodes) and group (nodes). We use
      // the "type" properties, but this will fail if a group is called "type"
      // (hence the flow errors, which are valid warnings)
      // $FlowFixMe[incompatible-type]
      if (typeof subInstructionOrGroup.type === 'string') {
        // $FlowFixMe[incompatible-type] - see above
        // $FlowFixMe[incompatible-indexer]
        const instructionMetadata: EnumeratedInstructionMetadata = subInstructionOrGroup;
        return new LeafTreeViewItem(
          new InstructionTreeViewItemContent(instructionMetadata)
        );
      }
      // $FlowFixMe[incompatible-type] - see above
      const groupOfInstructionInformation: InstructionOrExpressionTreeNode = subInstructionOrGroup;
      const parentGroupIconSrc =
        freeInstructionProps.getGroupIconSrc(categoryName) ||
        freeInstructionProps.parentGroupIconSrc;
      const subFreeInstructionProps = {
        ...freeInstructionProps,
        parentGroupIconSrc,
      };
      const content = new InstructionGroupTreeViewItemContent(
        categoryName,
        subFreeInstructionProps
      );

      const childFreeInstructionProps = {
        ...subFreeInstructionProps,
        parentId: content.getId(),
      };

      return new InstructionGroupTreeViewItem(
        content,
        createFreeInstructionTreeViewItem({
          instructionOrGroup: groupOfInstructionInformation,
          freeInstructionProps: childFreeInstructionProps,
        })
      );
    }
  );
};

// $FlowFixMe[incompatible-type]
export class InstructionCategoryTreeViewItem implements TreeViewItem {
  content: TreeViewItemContent;
  children: TreeViewItem[];
  isRoot = true;

  constructor(content: TreeViewItemContent, children: TreeViewItem[]) {
    this.content = content;
    this.children = children;
  }

  getChildren(): ?Array<TreeViewItem> {
    return this.children;
  }
}
// $FlowFixMe[incompatible-type]
export class InstructionGroupTreeViewItem implements TreeViewItem {
  content: TreeViewItemContent;
  children: TreeViewItem[];
  isRoot = false;
  openWithSingleClick = true;

  constructor(content: TreeViewItemContent, children: TreeViewItem[]) {
    this.content = content;
    this.children = children;
  }

  getChildren(): ?Array<TreeViewItem> {
    return this.children;
  }
}

export class InstructionGroupTreeViewItemContent
  implements TreeViewItemContent {
  name: string;
  props: FreeInstructionProps;
  applySearch = false;

  constructor(name: string, props: FreeInstructionProps) {
    this.name = name;
    this.props = props;
  }

  getName(): any {
    return this.name;
  }
  getDescription(): string | null {
    return null;
  }

  getId(): any {
    return getInstructionGroupId(this.name, this.props.parentId);
  }

  getHtmlId(): any {
    return null;
  }
  getDataSet(): any {
    return {
      group: this.name,
    };
  }
  getThumbnail(): ?Thumbnail {
    const src = !this.props.parentId
      ? 'NONE'
      : this.props.getGroupIconSrc(this.name) || this.props.parentGroupIconSrc;
    return src ? makeThumbnailFromUrl(src) : null;
  }
}

export class InstructionTreeViewItemContent implements TreeViewItemContent {
  instructionMetadata: EnumeratedInstructionMetadata;
  applySearch = false;
  constructor(instructionMetadata: EnumeratedInstructionMetadata) {
    this.instructionMetadata = instructionMetadata;
  }
  getInstructionMetadata(): any {
    return this.instructionMetadata;
  }
  getName(): any {
    return this.instructionMetadata.displayedName;
  }
  getDescription(): string | null {
    return null;
  }

  getId(): any {
    return `instruction-item-${this.instructionMetadata.type.replace(
      /:/g,
      '-'
    )}`;
  }
  getHtmlId(): any {
    return this.getId();
  }
  getDataSet(): any {
    return {
      instructionType: this.instructionMetadata.type.replace(/:/g, '-'),
      object: this.instructionMetadata.scope.objectMetadata
        ? this.instructionMetadata.scope.objectMetadata.name.replace(
            /:/g,
            '-'
          ) + '-'
        : undefined,
    };
  }
  getThumbnail(): ?Thumbnail {
    const src = this.instructionMetadata.iconFilename;
    return src ? makeThumbnailFromUrl(src) : null;
  }
}

export class MoreResultsTreeViewItemContent implements TreeViewItemContent {
  applySearch = false;
  name: React.Node;
  onClick: () => void;

  constructor(name: React.Node, onClick: () => void) {
    this.name = name;
    this.onClick = onClick;
  }

  getName(): any {
    return this.name;
  }
  getDescription(): string | null {
    return null;
  }

  getId(): any {
    return `more-instructions`;
  }
  getHtmlId(): any {
    return null;
  }
  getDataSet(): any {
    return {};
  }
  getThumbnail(): ?Thumbnail {
    return makeThumbnailFromUrl('res/share-external_black.svg');
  }
}
