// @flow
import * as React from 'react';
import { Trans } from '@lingui/macro';
import { type I18n as I18nType } from '@lingui/core';
import { type MenuItemTemplate } from './Menu/Menu.flow';
import Container from '@material-ui/core/Container';
import { ColumnStackLayout } from './Layout';
import { ResponsiveLineStackLayout } from './Layout';
import RaisedButton from '../UI/RaisedButton';
import FlatButton from '../UI/FlatButton';
import { Column, LargeSpacer } from './Grid';
import HelpButton from '../UI/HelpButton';
import Text from '../UI/Text';
import TutorialButton from './TutorialButton';
import CircularProgress from './CircularProgress';
import Add from './CustomSvgIcons/Add';
import RaisedButtonWithSplitMenu from './RaisedButtonWithSplitMenu';
import { textEllipsisStyle } from './TextEllipsis';

type Props = {|
  title: React.Node,
  description: React.Node,
  helpPagePath?: string,
  helpPageAnchor?: string,
  tutorialId?: string,
  isLoading?: boolean,
  actionButtonId?: string,
  actionLabel: React.Node,
  actionIcon?: React.Node,
  actionBuildSplitMenuTemplate?: (i18n: I18nType) => Array<MenuItemTemplate>,
  onAction: () => void,
  secondaryActionLabel?: React.Node,
  secondaryActionIcon?: React.Node,
  onSecondaryAction?: () => void,
  /**
   * An action next to the main one, with a split menu listing the ways to do
   * it. When set, the secondary action is displayed below them.
   */
  extraActionLabel?: React.Node,
  extraActionIcon?: React.Node,
  onExtraAction?: () => void,
  extraActionBuildSplitMenuTemplate?: (
    i18n: I18nType
  ) => Array<MenuItemTemplate>,
|};

const DefaultHelpButton = ({
  helpPagePath,
  helpPageAnchor,
}: {
  helpPagePath?: string,
  helpPageAnchor?: string,
}) => (
  <HelpButton
    label={<Trans>Read the doc</Trans>}
    helpPagePath={helpPagePath}
    anchor={helpPageAnchor}
  />
);

const hasExtraAction = (props: Props): boolean =>
  !!props.extraActionLabel && !!props.onExtraAction;

const renderSecondaryAction = (props: Props): React.Node =>
  props.secondaryActionLabel && props.onSecondaryAction ? (
    <FlatButton
      label={props.secondaryActionLabel}
      primary
      onClick={props.onSecondaryAction}
      disabled={!!props.isLoading}
      leftIcon={props.secondaryActionIcon}
    />
  ) : null;

/**
 * A placeholder for when there is no content to display.
 * Also take a look at EmptyMessage for a less visible message.
 */
export const EmptyPlaceholder = (props: Props): React.Node => (
  <Column alignItems="center" noOverflowParent noMargin>
    <Container
      style={{
        maxWidth: '480px',
        whiteSpace: 'normal',
      }}
    >
      <Column noOverflowParent noMargin>
        <Text
          size="block-title"
          align="center"
          style={{
            ...textEllipsisStyle,
            flex: 1,
          }}
        >
          {props.title}
        </Text>
        <Text
          align="center"
          noMargin
          style={{
            flex: 1,
            // Wrap rather than cut: descriptions can be long once translated.
            overflowWrap: 'break-word',
          }}
        >
          {props.description}
        </Text>
        <LargeSpacer />
        <ColumnStackLayout alignItems="center" noMargin>
          <ResponsiveLineStackLayout noMargin noResponsiveLandscape>
            {!hasExtraAction(props) && renderSecondaryAction(props)}
            {props.actionBuildSplitMenuTemplate ? (
              <RaisedButtonWithSplitMenu
                label={props.actionLabel}
                primary
                onClick={props.onAction}
                disabled={!!props.isLoading}
                icon={
                  props.isLoading ? (
                    <CircularProgress size={24} />
                  ) : props.actionIcon ? (
                    props.actionIcon
                  ) : (
                    <Add />
                  )
                }
                id={props.actionButtonId}
                buildMenuTemplate={props.actionBuildSplitMenuTemplate}
              />
            ) : (
              <RaisedButton
                label={props.actionLabel}
                primary
                onClick={props.onAction}
                disabled={!!props.isLoading}
                icon={
                  props.isLoading ? (
                    <CircularProgress size={24} />
                  ) : props.actionIcon ? (
                    props.actionIcon
                  ) : (
                    <Add />
                  )
                }
                id={props.actionButtonId}
              />
            )}
            {props.extraActionLabel &&
              props.onExtraAction &&
              (props.extraActionBuildSplitMenuTemplate ? (
                <RaisedButtonWithSplitMenu
                  label={props.extraActionLabel}
                  primary
                  onClick={props.onExtraAction}
                  disabled={!!props.isLoading}
                  icon={props.extraActionIcon || <Add />}
                  buildMenuTemplate={props.extraActionBuildSplitMenuTemplate}
                />
              ) : (
                <RaisedButton
                  label={props.extraActionLabel}
                  primary
                  onClick={props.onExtraAction}
                  disabled={!!props.isLoading}
                  icon={props.extraActionIcon || <Add />}
                />
              ))}
          </ResponsiveLineStackLayout>
          {hasExtraAction(props) && renderSecondaryAction(props)}
          {props.tutorialId ? (
            <TutorialButton
              tutorialId={props.tutorialId}
              label={<Trans>Watch tutorial</Trans>}
              renderIfNotFound={
                <DefaultHelpButton
                  helpPagePath={props.helpPagePath}
                  helpPageAnchor={props.helpPageAnchor}
                />
              }
            />
          ) : (
            <DefaultHelpButton
              helpPagePath={props.helpPagePath}
              helpPageAnchor={props.helpPageAnchor}
            />
          )}
        </ColumnStackLayout>
      </Column>
    </Container>
  </Column>
);
